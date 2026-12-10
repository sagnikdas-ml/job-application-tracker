import { getSettings, listBoards, markBoardScanned, upsertLeads, type Db } from "./db.ts";
import { analyzeJob } from "./fit.ts";
import { EUROPE, fetchArbeitnow, fetchBoard, fetchBundesagentur, type Provider, type RawJob } from "./job-sources.ts";

export type RadarSettings = {
  keywords: string[];
  excludeTitle: string[];
  countries: string[];
  remoteEurope: boolean;
  publicFeeds: boolean;
  minScore: number;
};

export const DEFAULT_RADAR_SETTINGS: RadarSettings = {
  keywords: ["AI Engineer", "Machine Learning Engineer", "LLM Engineer", "NLP Engineer", "Data Engineer", "Applied Scientist", "MLOps Engineer"],
  excludeTitle: ["intern", "internship", "werkstudent", "working student", "praktikum", "thesis", "abschlussarbeit", "director", "head of", "vp", "principal"],
  countries: ["Germany", "Netherlands", "Ireland"],
  remoteEurope: true,
  publicFeeds: true,
  minScore: 45,
};

export function radarSettings(stored: unknown): RadarSettings {
  const value = stored && typeof stored === "object" ? stored as Partial<RadarSettings> : {};
  const list = (input: unknown, fallback: string[]) => Array.isArray(input) ? input.map(String).map((item) => item.trim()).filter(Boolean).slice(0, 40) : fallback;
  return {
    keywords: list(value.keywords, DEFAULT_RADAR_SETTINGS.keywords),
    excludeTitle: list(value.excludeTitle, DEFAULT_RADAR_SETTINGS.excludeTitle),
    countries: list(value.countries, DEFAULT_RADAR_SETTINGS.countries),
    remoteEurope: typeof value.remoteEurope === "boolean" ? value.remoteEurope : DEFAULT_RADAR_SETTINGS.remoteEurope,
    publicFeeds: typeof value.publicFeeds === "boolean" ? value.publicFeeds : DEFAULT_RADAR_SETTINGS.publicFeeds,
    minScore: Number.isFinite(Number(value.minScore)) ? Math.max(0, Math.min(100, Number(value.minScore))) : DEFAULT_RADAR_SETTINGS.minScore,
  };
}

function escapeRegExp(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

/** Applies location/title filters and scores what remains. Pure, so it is unit-tested. */
export function scoreJobs(jobs: RawJob[], provider: string, source: string, settings: RadarSettings) {
  const exclude = settings.excludeTitle.length ? new RegExp(`\\b(?:${settings.excludeTitle.map(escapeRegExp).join("|")})\\b`, "i") : null;
  const countries = new Set(settings.countries);
  const out = [];
  for (const job of jobs) {
    if (exclude?.test(job.title)) continue;
    const locations = job.location.split(";").map((part) => part.trim());
    const inCountry = countries.has(job.country) || locations.some((part) => [...countries].some((country) => part.toLowerCase().includes(country.toLowerCase())));
    const remoteOk = settings.remoteEurope && (job.country === "Remote (EU)" || (job.remote && (EUROPE.has(job.country) || !job.country)) || /\b(?:remote)\b[^;]*\b(?:eu|europe|emea)\b/i.test(job.location));
    if (!inCountry && !remoteOk) continue;
    const analysis = analyzeJob({ title: job.title, text: job.description, country: job.country });
    if (analysis.roleMatch === "weak" || analysis.score < settings.minScore) continue;
    out.push({
      id: `${provider}:${source}:${job.externalId}`.slice(0, 300), provider, company: job.company || source, title: job.title, location: job.location, country: job.country,
      url: job.url, postedAt: job.postedAt, snippet: [analysis.matched.slice(0, 8).join(", "), analysis.flags.map((flag) => flag.text).join(" · ")].filter(Boolean).join(" — "),
      fitScore: analysis.score, visaSignal: analysis.visa === "Unknown" ? "" : analysis.visa, languageSignal: analysis.language === "Unknown" ? "" : analysis.language,
    });
  }
  return out;
}

async function pool<T, R>(items: T[], size: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (index < items.length) { const item = items[index++]; results.push(await worker(item)); }
  }));
  return results;
}

export type ScanReport = { boardsScanned: number; feedsScanned: number; matched: number; newLeads: number; errors: { source: string; error: string }[] };

/**
 * Scans the least recently scanned boards (capped, to stay within Worker subrequest limits)
 * plus the public feeds, then stores matching leads.
 */
export async function scanRadar(db: Db, options: { maxBoards?: number } = {}): Promise<ScanReport> {
  const settings = radarSettings((await getSettings(db)).radar);
  const boards = (await listBoards(db)).filter((board) => board.enabled).sort((a, b) => a.lastScannedAt.localeCompare(b.lastScannedAt)).slice(0, options.maxBoards ?? 30);
  const report: ScanReport = { boardsScanned: 0, feedsScanned: 0, matched: 0, newLeads: 0, errors: [] };
  const leads: ReturnType<typeof scoreJobs> = [];

  await pool(boards, 6, async (board) => {
    try {
      const jobs = await fetchBoard(board.provider as Provider, board.slug, board.company);
      leads.push(...scoreJobs(jobs, board.provider, board.slug, settings));
      await markBoardScanned(db, board.id);
      report.boardsScanned += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await markBoardScanned(db, board.id, message);
      report.errors.push({ source: board.company, error: message });
    }
  });

  if (settings.publicFeeds) {
    const feeds: { name: string; run: () => Promise<RawJob[]>; provider: string; source: string }[] = [
      ...settings.keywords.slice(0, 8).map((keyword) => ({ name: `Bundesagentur: ${keyword}`, provider: "bundesagentur", source: "de", run: () => fetchBundesagentur(keyword) })),
      { name: "Arbeitnow", provider: "arbeitnow", source: "feed", run: () => fetchArbeitnow(2) },
    ];
    await pool(feeds, 4, async (feed) => {
      try { leads.push(...scoreJobs(await feed.run(), feed.provider, feed.source, settings)); report.feedsScanned += 1; }
      catch (error) { report.errors.push({ source: feed.name, error: error instanceof Error ? error.message : String(error) }); }
    });
  }

  const unique = [...new Map(leads.map((lead) => [lead.id, lead])).values()];
  report.matched = unique.length;
  report.newLeads = await upsertLeads(db, unique);
  return report;
}
