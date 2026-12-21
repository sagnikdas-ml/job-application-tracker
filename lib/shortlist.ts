import { CONVERSATION_STATUSES, isTerminal, SILENT_STATUSES, type Application, type JobLead } from "./types.ts";

/**
 * Shortlisting that suggests, never filters: each lead gets plain-language hints tuned to Sagnik's CV
 * (6+ years of data engineering and software, newer to applied AI/LLMs, German B1, German residence permit)
 * and a suggested tier. Nothing is hidden. Pure, so unit-tested and shared by Discover, Focus and the add sheet.
 */

/** From the CV: six years of production data/software work (Wipro 2018 to Infosys 2024) plus applied-AI work since 2026. */
export const YOUR_YEARS = 6;
export const FRESH_HOURS = 48;
/** Top picks: the 5–8 best roles a week, worth a tailored CV, a cover note and a referral attempt. */
export const TIER_A_WEEKLY = { min: 5, max: 8 };
export const QUALIFIED_BATCH = 30;

export type Tier = "A" | "B" | "C";
export const TIER_NAME: Record<Tier, string> = { A: "Top pick", B: "Good match", C: "Long shot" };
export type Hint = { tone: "good" | "warn" | "bad"; text: string };

const HOUR = 3_600_000;
const abroad = (country: string) => Boolean(country) && !/germany|deutschland/i.test(country);
const DATA_ROLE = /\b(?:data|analytics|etl|bigquery|spark|platform|pipeline|bi)\b/i;

/** Reads the scan's flags (kept in the snippet after " — ") instead of re-fetching the posting. */
export function hintsFor(lead: Pick<JobLead, "title" | "country" | "snippet" | "languageSignal" | "visaSignal">): Hint[] {
  const hints: Hint[] = [];
  const flags = lead.snippet.includes(" — ") ? lead.snippet.split(" — ").slice(1).join(" — ") : lead.snippet;
  const dataRole = DATA_ROLE.test(lead.title);

  const years = Math.max(0, ...[...flags.matchAll(/(\d{1,2})\+ years/g)].map((match) => Number(match[1])));
  if (years > YOUR_YEARS + 1) hints.push({ tone: "warn", text: `Asks ${years}+ yrs (you have ${YOUR_YEARS})` });
  else if (years) hints.push({ tone: "good", text: `${years}+ yrs asked: you have ${YOUR_YEARS}` });

  if (/\b(?:principal|head|director|distinguished|vp)\b/i.test(lead.title)) hints.push({ tone: "warn", text: "Leadership title: a stretch" });
  else if (/\b(?:staff|lead|architect|manager)\b/i.test(lead.title)) hints.push({ tone: "warn", text: dataRole ? "Lead data role: possible with your 6 yrs" : "Lead title: a stretch" });
  else if (/\b(?:senior|sr\.?|snr)\b/i.test(lead.title)) hints.push(dataRole ? { tone: "good", text: "Senior data role: fits your 6 yrs" } : { tone: "warn", text: "Senior AI title: lead with your data years" });

  if (/Dutch required/.test(lead.languageSignal)) hints.push({ tone: "bad", text: "Needs Dutch" });
  else if (/German required/.test(lead.languageSignal)) {
    const asked = flags.match(/German (B1|B2|C1|C2) requested/);
    if (asked?.[1] === "B1") hints.push({ tone: "good", text: "German B1: you have it" });
    else if (asked?.[1] === "B2") hints.push({ tone: "warn", text: "German B2: you're at B1" });
    else hints.push({ tone: "bad", text: "Fluent German (you: B1)" });
  }

  const missing = flags.match(/Missing: ([^·]+)/);
  if (missing) hints.push({ tone: "warn", text: `Missing: ${missing[1].trim()}` });
  if (/Short posting/.test(flags)) hints.push({ tone: "warn", text: "Short posting: rough score" });

  if (lead.visaSignal === "No sponsorship" && abroad(lead.country)) hints.push({ tone: "bad", text: "No visa sponsorship" });
  else if (lead.visaSignal === "Sponsorship offered") hints.push({ tone: "good", text: "Visa support" });
  return hints;
}

/** From the fit score; each serious blocker (Dutch, fluent German, no visa abroad) moves it down one step. */
export function suggestTier(lead: Pick<JobLead, "fitScore">, hints: Hint[]): Tier {
  const start = lead.fitScore >= 75 ? 0 : lead.fitScore >= 60 ? 1 : 2;
  const blockers = hints.filter((hint) => hint.tone === "bad").length;
  return (["A", "B", "C"] as Tier[])[Math.min(2, start + blockers)];
}

/** The tier you picked wins over the suggestion. */
export function tierOf(lead: Pick<JobLead, "id" | "fitScore" | "title" | "country" | "snippet" | "languageSignal" | "visaSignal">, overrides: Record<string, string> = {}): { tier: Tier; suggested: Tier; manual: boolean; hints: Hint[] } {
  const hints = hintsFor(lead);
  const suggested = suggestTier(lead, hints);
  const picked = overrides[lead.id];
  return picked === "A" || picked === "B" || picked === "C" ? { tier: picked, suggested, manual: picked !== suggested, hints } : { tier: suggested, suggested, manual: false, hints };
}

export function leadAgeHours(lead: Pick<JobLead, "postedAt" | "firstSeenAt">, now = Date.now()) {
  const time = Date.parse(lead.postedAt || lead.firstSeenAt);
  return Number.isFinite(time) ? Math.max(0, (now - time) / HOUR) : null;
}

const companyKey = (name: string) => name.toLowerCase().replace(/\b(?:gmbh|ag|se|inc|ltd|llc|b\.?v\.?|co\.? kg|kg|group|holding)\b|[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
export const sameCompany = (a: string, b: string) => Boolean(companyKey(a)) && companyKey(a) === companyKey(b);

/** An open application at the same company: the "one role per company" rule. */
export function openAtCompany(company: string, applications: Application[], exceptId = "") {
  return applications.find((application) => application.id !== exceptId && !isTerminal(application.status) && sameCompany(application.company, company)) || null;
}

/** Per-application details kept in settings.appMeta, so no database migration is needed. */
export type Outreach = "" | "To contact" | "Sent" | "Replied" | "Referred";
export const OUTREACH: Exclude<Outreach, "">[] = ["To contact", "Sent", "Replied", "Referred"];
export type AppMeta = { tier?: Tier; postedAt?: string; qualified?: boolean; outreach?: Outreach; leadId?: string };

export function appMetaMap(stored: unknown): Record<string, AppMeta> {
  return stored && typeof stored === "object" && !Array.isArray(stored) ? stored as Record<string, AppMeta> : {};
}

/** Qualified = a top pick or good match (tier A or B). Older applications without a tier count when their fit was 60+. */
export function isQualified(application: Application, meta: AppMeta = {}) {
  if (typeof meta.qualified === "boolean") return meta.qualified;
  if (meta.tier) return meta.tier !== "C";
  return application.fitScore !== null && application.fitScore >= 60;
}

const NO_REPLY = new Set(["Applied", ...SILENT_STATUSES]);
export const responded = (application: Application) => !NO_REPLY.has(application.status) || application.statusHistory.some((change) => !NO_REPLY.has(change.toStatus));
const reached = (application: Application, statuses: string[]) => statuses.includes(application.status) || application.statusHistory.some((change) => statuses.includes(change.toStatus));
const SCREEN_PLUS = ["Recruiter Screen", ...CONVERSATION_STATUSES, "Offer", "Selected", "Rejected – Interview", "Rejected – Offer"];
const INTERVIEW_PLUS = [...CONVERSATION_STATUSES.filter((status) => status !== "Recruiter Screen"), "Offer", "Selected", "Rejected – Interview", "Rejected – Offer"];

/** Response rate per batch of 30 qualified applications, oldest batch first. The last batch may be partial. */
export function qualifiedBatches(applications: Application[], meta: Record<string, AppMeta>, size = QUALIFIED_BATCH) {
  const qualified = applications.filter((application) => isQualified(application, meta[application.id])).sort((a, b) => a.appliedAt.localeCompare(b.appliedAt));
  const batches: { from: string; to: string; total: number; responded: number; rate: number; complete: boolean }[] = [];
  for (let index = 0; index < qualified.length; index += size) {
    const batch = qualified.slice(index, index + size);
    const count = batch.filter(responded).length;
    batches.push({ from: batch[0].appliedAt, to: batch[batch.length - 1].appliedAt, total: batch.length, responded: count, rate: count / batch.length, complete: batch.length === size });
  }
  return batches;
}

/** Applications grouped by the week they were sent (Monday start), with how far each week's batch got. */
export function weeklyFunnel(applications: Application[], weeks: number, weekStartOf: (time: number) => number, now = Date.now()) {
  const current = weekStartOf(now);
  return Array.from({ length: weeks }, (_, index) => {
    const start = current - (weeks - 1 - index) * 7 * 86_400_000;
    const end = start + 7 * 86_400_000;
    const sent = applications.filter((application) => { const time = Date.parse(application.appliedAt); return time >= start && time < end; });
    return {
      start, applied: sent.length, responded: sent.filter(responded).length,
      screen: sent.filter((application) => reached(application, SCREEN_PLUS) || application.interviews.length > 0).length,
      interview: sent.filter((application) => reached(application, INTERVIEW_PLUS) || application.interviews.length > 0).length,
    };
  });
}
