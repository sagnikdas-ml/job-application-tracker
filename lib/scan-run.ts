import { fetchArbeitnow, fetchBoard, type Fetcher, type Provider, type RawJob } from "./job-sources.ts";
import { radarSettings, scoreJobs } from "./radar.ts";

export type ScanReport = { boardsScanned: number; feedsScanned: number; matched: number; newLeads: number; errors: { source: string; error: string }[] };
type Board = { id: string; company: string; provider: string; slug: string; enabled: boolean; lastScannedAt: string };
/** Sends one action to /api/radar and returns its JSON. */
export type RadarPost = <T>(body: Record<string, unknown>) => Promise<T>;

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function pool<T>(items: T[], size: number, worker: (item: T) => Promise<void>) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (index < items.length) await worker(items[index++]);
  }));
}

/**
 * Scans every enabled board and the public feeds, scores the jobs and saves the matches through /api/radar.
 * Runs in the browser (fetching through the Worker relay) and in the daily GitHub Actions job (fetching directly):
 * the Worker itself only stores results, so scans never hit its CPU limit.
 */
export async function runScan(radar: { boards: Board[]; settings: unknown }, fetcher: Fetcher, post: RadarPost, onProgress?: (done: number, total: number) => void): Promise<ScanReport> {
  const settings = radarSettings(radar.settings);
  const boards = radar.boards.filter((board) => board.enabled).sort((a, b) => a.lastScannedAt.localeCompare(b.lastScannedAt));
  const feeds: { name: string; provider: string; source: string; run: () => Promise<RawJob[]> }[] = settings.publicFeeds ? [
    // Bundesagentur's public job-search API answers 403 to its documented key (checked Dec 2026), so it is skipped.
    { name: "Arbeitnow", provider: "arbeitnow", source: "feed", run: () => fetchArbeitnow(2, fetcher) },
  ] : [];
  const report: ScanReport = { boardsScanned: 0, feedsScanned: 0, matched: 0, newLeads: 0, errors: [] };
  const total = boards.length + feeds.length;
  let done = 0;
  const tick = () => { done += 1; onProgress?.(done, total); };

  await pool(boards, 4, async (board) => {
    let leads: ReturnType<typeof scoreJobs> = [];
    let error = "";
    try { leads = scoreJobs(await fetchBoard(board.provider as Provider, board.slug, board.company, fetcher, settings.keywords), board.provider, board.slug, settings); report.boardsScanned += 1; }
    catch (cause) { error = message(cause); report.errors.push({ source: board.company, error }); }
    try {
      const saved = await post<{ newLeads: number }>({ action: "saveBoardScan", boardId: board.id, leads, error });
      report.matched += leads.length;
      report.newLeads += saved.newLeads;
    } catch (cause) { report.errors.push({ source: `${board.company} (saving)`, error: message(cause) }); }
    tick();
  });

  // Feeds overlap (same job under several keywords), so dedupe before saving.
  const feedLeads = new Map<string, ReturnType<typeof scoreJobs>[number]>();
  await pool(feeds, 3, async (feed) => {
    try { scoreJobs(await feed.run(), feed.provider, feed.source, settings).forEach((lead) => feedLeads.set(lead.id, lead)); report.feedsScanned += 1; }
    catch (cause) { report.errors.push({ source: feed.name, error: message(cause) }); }
    tick();
  });
  const leads = [...feedLeads.values()];
  for (let start = 0; start < leads.length; start += 40) {
    const chunk = leads.slice(start, start + 40);
    try { report.newLeads += (await post<{ newLeads: number }>({ action: "saveBoardScan", leads: chunk })).newLeads; report.matched += chunk.length; }
    catch (cause) { report.errors.push({ source: "Feeds (saving)", error: message(cause) }); }
  }
  return report;
}
