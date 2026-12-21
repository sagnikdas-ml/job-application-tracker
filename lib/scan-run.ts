import { fetchArbeitnow, fetchBoard, type Fetcher, type Provider, type RawJob } from "./job-sources.ts";
import { fundingSettings, lookupStartup, parseFundingFeed, fundingDetails, type FundingRound } from "./funding.ts";
import { isPhdPosition, PHD_SECTION_ENABLED, phdSettings, scorePhd } from "./phd.ts";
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
/** "all" scans everything (Discover, the daily scan); "phd" and "funding" only their own sources, for those pages' Scan buttons. */
export type ScanScope = "all" | "phd" | "funding";
type RadarInput = { boards: Board[]; settings: unknown; phdFeeds?: Board[]; phd?: unknown; fundingFeeds?: Board[]; funding?: unknown; fundingContacts?: Record<string, unknown> };
/** Startups looked up (job board, website, emails) per scan, newest rounds first. Each lookup is a dozen small requests. */
const LOOKUPS_PER_SCAN = 6;

export async function runScan(radar: RadarInput, fetcher: Fetcher, post: RadarPost, onProgress?: (done: number, total: number) => void, scope: ScanScope = "all"): Promise<ScanReport> {
  const settings = radarSettings(radar.settings);
  const stored = phdSettings(radar.phd);
  const phd = { ...stored, enabled: stored.enabled && PHD_SECTION_ENABLED };
  const funding = fundingSettings(radar.funding);
  const phdFeeds = radar.phdFeeds || [];
  const fundingFeeds = (scope === "funding" || (scope === "all" && funding.enabled) ? radar.fundingFeeds || [] : []).filter((board) => board.enabled);
  const boards = (scope === "phd" ? (PHD_SECTION_ENABLED ? phdFeeds : []) : scope === "funding" ? [] : [...radar.boards, ...(phd.enabled ? phdFeeds : [])]).filter((board) => board.enabled).sort((a, b) => a.lastScannedAt.localeCompare(b.lastScannedAt));
  // Big employers are searched by keyword: add the PhD terms so industrial PhD roles (Bosch, BMW, SAP…) turn up too.
  const terms = [...settings.keywords.slice(0, 6), ...(phd.enabled && phd.industry ? phd.searchTerms : [])];
  /** Every posting is either a PhD position (scored against the research profile) or a job (scored as before). */
  const score = (jobs: RawJob[], provider: string, source: string, feedOnly = false) => [
    ...(feedOnly ? [] : scoreJobs(phd.enabled ? jobs.filter((job) => !isPhdPosition(job.title, job.description)) : jobs, provider, source, settings)),
    ...((phd.enabled || scope === "phd") && (feedOnly || phd.industry || provider === "arbeitnow") ? scorePhd(jobs, provider, source, phd) : []),
  ];
  const feeds: { name: string; provider: string; source: string; run: () => Promise<RawJob[]> }[] = settings.publicFeeds && scope === "all" ? [
    // Bundesagentur's public job-search API answers 403 to its documented key (checked Dec 2026), so it is skipped.
    { name: "Arbeitnow", provider: "arbeitnow", source: "feed", run: () => fetchArbeitnow(2, fetcher) },
  ] : [];
  const report: ScanReport = { boardsScanned: 0, feedsScanned: 0, matched: 0, newLeads: 0, errors: [] };
  const total = boards.length + feeds.length + fundingFeeds.length;
  let done = 0;
  const tick = () => { done += 1; onProgress?.(done, total); };

  await pool(boards, 4, async (board) => {
    let leads: ReturnType<typeof score> = [];
    let error = "";
    try { leads = score(await fetchBoard(board.provider as Provider, board.slug, board.company, fetcher, terms), board.provider, board.slug, board.provider === "feed"); report.boardsScanned += 1; }
    catch (cause) { error = message(cause); report.errors.push({ source: board.company, error }); }
    try {
      const saved = await post<{ newLeads: number }>({ action: "saveBoardScan", boardId: board.id, leads, error });
      report.matched += leads.length;
      report.newLeads += saved.newLeads;
    } catch (cause) { report.errors.push({ source: `${board.company} (saving)`, error: message(cause) }); }
    tick();
  });

  // Feeds overlap (same job under several keywords), so dedupe before saving.
  const feedLeads = new Map<string, ReturnType<typeof score>[number]>();
  await pool(feeds, 3, async (feed) => {
    try { score(await feed.run(), feed.provider, feed.source).forEach((lead) => feedLeads.set(lead.id, lead)); report.feedsScanned += 1; }
    catch (cause) { report.errors.push({ source: feed.name, error: message(cause) }); }
    tick();
  });
  const leads = [...feedLeads.values()];
  for (let start = 0; start < leads.length; start += 40) {
    const chunk = leads.slice(start, start + 40);
    try { report.newLeads += (await post<{ newLeads: number }>({ action: "saveBoardScan", leads: chunk })).newLeads; report.matched += chunk.length; }
    catch (cause) { report.errors.push({ source: "Feeds (saving)", error: message(cause) }); }
  }

  // Funding news: German startups that just raised money. The same company can appear in several feeds: keep the newest.
  const rounds = new Map<string, FundingRound>();
  await pool(fundingFeeds, 3, async (feed) => {
    let error = "";
    try { parseFundingFeed(feed.slug, feed.company, await fetcher(feed.slug), funding).forEach((round) => { const known = rounds.get(round.id); if (!known || known.postedAt < round.postedAt) rounds.set(round.id, round); }); report.feedsScanned += 1; }
    catch (cause) { error = message(cause); report.errors.push({ source: feed.company, error }); }
    try { await post({ action: "saveBoardScan", boardId: feed.id, leads: [], error }); } catch { /* the rounds are saved below */ }
    tick();
  });
  const found = [...rounds.values()];
  for (let start = 0; start < found.length; start += 40) {
    const chunk = found.slice(start, start + 40);
    try { report.newLeads += (await post<{ newLeads: number }>({ action: "saveBoardScan", leads: chunk })).newLeads; report.matched += chunk.length; }
    catch (cause) { report.errors.push({ source: "Funding (saving)", error: message(cause) }); }
  }
  // Look up the newest startups' job boards and contact emails, so the list shows who is hiring without a click.
  const known = radar.fundingContacts || {};
  const toLookUp = found.filter((round) => !known[round.id]).sort((a, b) => b.postedAt.localeCompare(a.postedAt)).slice(0, LOOKUPS_PER_SCAN);
  await pool(toLookUp, 2, async (round) => {
    try { await post({ action: "saveFundingContact", id: round.id, contact: await lookupStartup(round.company, fundingDetails(round.snippet).website, fetcher) }); }
    catch (cause) { report.errors.push({ source: `${round.company} (lookup)`, error: message(cause) }); }
  });
  return report;
}
