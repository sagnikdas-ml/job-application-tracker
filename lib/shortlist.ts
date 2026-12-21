import { CONVERSATION_STATUSES, isTerminal, SILENT_STATUSES, type Application, type JobLead } from "./types.ts";

/**
 * Shortlisting: hard gates first (experience, seniority, language, visa), then a tier from the fit score.
 * Pure, so unit-tested and shared by Discover, the add sheet and Progress.
 */

export const MAX_YEARS = 3;
export const FRESH_HOURS = 48;
/** Tier A is the 5–8 best roles a week that get a tailored CV, a cover note and a referral attempt. */
export const TIER_A_WEEKLY = { min: 5, max: 8 };
export const QUALIFIED_BATCH = 30;

export type Tier = "A" | "B" | "C";
export type Gate = { pass: boolean; reasons: string[]; notes: string[] };

const HOUR = 3_600_000;
const abroad = (country: string) => Boolean(country) && !/germany|deutschland/i.test(country);

/** Reads the scan's flags (kept in the snippet after " — ") instead of re-fetching the posting. */
export function gateLead(lead: Pick<JobLead, "title" | "country" | "snippet" | "languageSignal" | "visaSignal">): Gate {
  const reasons: string[] = [];
  const notes: string[] = [];
  const flags = lead.snippet.includes(" — ") ? lead.snippet.split(" — ").slice(1).join(" — ") : lead.snippet;

  const years = Math.max(0, ...[...flags.matchAll(/(\d{1,2})\+ years/g)].map((match) => Number(match[1])));
  if (years > MAX_YEARS) reasons.push(`Asks for ${years}+ years`);
  else if (years) notes.push(`${years}+ years asked`);

  if (/\b(?:staff|lead|principal|head|manager|director|architect|distinguished)\b/i.test(lead.title)) reasons.push("Lead / staff title");
  else if (/\b(?:senior|sr\.?|snr|expert)\b/i.test(lead.title)) reasons.push("Senior title");
  else if (/\b(?:junior|jr\.?|graduate|entry[- ]level|berufseinsteiger|new grad|early career)\b/i.test(lead.title)) notes.push("Entry-level title");

  if (/Dutch required/.test(lead.languageSignal)) reasons.push("Dutch required");
  else if (/German required/.test(lead.languageSignal)) {
    const asked = flags.match(/German (B1|B2) requested/);
    if (asked) notes.push(`German ${asked[1]} asked`);
    else reasons.push("Fluent German required");
  }

  if (lead.visaSignal === "No sponsorship" && abroad(lead.country)) reasons.push("No visa sponsorship");
  return { pass: reasons.length === 0, reasons, notes };
}

export function suggestTier(lead: Pick<JobLead, "fitScore">, gate: Gate): Tier {
  if (!gate.pass) return "C";
  return lead.fitScore >= 75 ? "A" : lead.fitScore >= 60 ? "B" : "C";
}

/** The tier you picked wins over the suggestion. */
export function tierOf(lead: Pick<JobLead, "id" | "fitScore" | "title" | "country" | "snippet" | "languageSignal" | "visaSignal">, overrides: Record<string, string> = {}): { tier: Tier; suggested: Tier; manual: boolean; gate: Gate } {
  const gate = gateLead(lead);
  const suggested = suggestTier(lead, gate);
  const picked = overrides[lead.id];
  return picked === "A" || picked === "B" || picked === "C" ? { tier: picked, suggested, manual: picked !== suggested, gate } : { tier: suggested, suggested, manual: false, gate };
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

/** Qualified = passed the gates (tier A or B). Older applications without a tier count when their fit was 60+. */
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
