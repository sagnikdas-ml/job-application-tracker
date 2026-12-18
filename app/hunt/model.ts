import { ACTIVE_STATUSES, CONVERSATION_STATUSES, isTerminal, type Application } from "../../lib/types";

/** The pipeline, in order. `tone` maps to a CSS colour token (--tone-*). */
export const STAGES = [
  { status: "Applied", short: "Applied", tone: "applied" },
  { status: "Recruiter Screen", short: "Screen", tone: "screen" },
  { status: "Interview", short: "Interview", tone: "interview" },
  { status: "Technical Challenge", short: "Technical", tone: "technical" },
  { status: "Final Round", short: "Final", tone: "final" },
  { status: "Offer", short: "Offer", tone: "offer" },
] as const;

export const CLOSE_OPTIONS = [
  { status: "Rejected", label: "Rejected after applying", tone: "rejected" },
  { status: "Rejected – Interview", label: "Rejected after interviews", tone: "rejected" },
  { status: "Rejected – Offer", label: "Offer fell through", tone: "rejected" },
  { status: "Ghosted", label: "No reply — ghosted", tone: "ghosted" },
  { status: "Withdrawn", label: "I withdrew", tone: "withdrawn" },
] as const;

const TONES: Record<string, string> = {
  Selected: "selected", Rejected: "rejected", "Rejected – Interview": "rejected", "Rejected – Offer": "rejected", Ghosted: "ghosted", Withdrawn: "withdrawn",
  ...Object.fromEntries(STAGES.map((stage) => [stage.status, stage.tone])),
};
const SHORT: Record<string, string> = {
  Selected: "Accepted", Rejected: "Rejected", "Rejected – Interview": "Rejected (interview)", "Rejected – Offer": "Offer lost", Ghosted: "Ghosted", Withdrawn: "Withdrawn",
  ...Object.fromEntries(STAGES.map((stage) => [stage.status, stage.short])),
};

export const toneOf = (status: string) => TONES[status] || "applied";
export const stageLabel = (status: string) => SHORT[status] || status;
export const stageIndex = (status: string) => STAGES.findIndex((stage) => stage.status === status);
export const isConversation = (status: string) => CONVERSATION_STATUSES.includes(status) || status === "Offer";
export const isActive = (status: string) => ACTIVE_STATUSES.includes(status);
export { isTerminal };

/** Filters shown above the pipeline list. */
export const PIPELINE_FILTERS = [
  { id: "active", label: "Active", test: (application: Application) => !isTerminal(application.status) },
  { id: "talks", label: "In talks", test: (application: Application) => isConversation(application.status) },
  { id: "waiting", label: "Waiting", test: (application: Application) => application.status === "Applied" },
  { id: "closed", label: "Closed", test: (application: Application) => isTerminal(application.status) },
  { id: "all", label: "All", test: () => true },
] as const;
export type PipelineFilter = (typeof PIPELINE_FILTERS)[number]["id"];

const FLAGS: Record<string, string> = {
  Germany: "🇩🇪", Netherlands: "🇳🇱", Ireland: "🇮🇪", Austria: "🇦🇹", Switzerland: "🇨🇭", Belgium: "🇧🇪", Luxembourg: "🇱🇺", France: "🇫🇷", Spain: "🇪🇸",
  Portugal: "🇵🇹", Italy: "🇮🇹", Denmark: "🇩🇰", Sweden: "🇸🇪", Finland: "🇫🇮", Norway: "🇳🇴", Poland: "🇵🇱", Czechia: "🇨🇿", "United Kingdom": "🇬🇧",
  "United States": "🇺🇸", Canada: "🇨🇦", India: "🇮🇳", Mexico: "🇲🇽", Estonia: "🇪🇪", Lithuania: "🇱🇹", Latvia: "🇱🇻", Romania: "🇷🇴", Greece: "🇬🇷", Hungary: "🇭🇺",
  "Remote (EU)": "🇪🇺",
};
export const flagOf = (country: string) => FLAGS[country] || (country ? "🏳️" : "");

export const DAY = 86_400_000;

export function daysSince(value: string, now = Date.now()) {
  if (!value) return Infinity;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? Infinity : Math.floor((now - time) / DAY);
}

/** "today", "3d", "2w", "4mo" — compact, for lists. */
export function ago(value: string, now = Date.now()) {
  const days = daysSince(value, now);
  if (!Number.isFinite(days)) return "—";
  if (days <= 0) return "today";
  if (days < 14) return `${days}d`;
  if (days < 60) return `${Math.round(days / 7)}w`;
  return `${Math.round(days / 30)}mo`;
}

/** "in 2 days", "tomorrow", "3 days ago" — for sentences. */
export function relative(value: string, now = Date.now()) {
  if (!value) return "";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "";
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const target = new Date(time); target.setHours(0, 0, 0, 0);
  const diff = Math.round((target.getTime() - start.getTime()) / DAY);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  return diff > 0 ? `in ${diff} days` : `${-diff} days ago`;
}

export function formatDate(value: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en-GB", options).format(date);
}
export const formatDateTime = (value: string) => formatDate(value, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const shortDate = (value: string) => formatDate(value, { day: "numeric", month: "short" });

/** yyyy-mm-dd in local time, for <input type="date">. */
export function dateInput(value: string | number = Date.now()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}
export function dateTimeInput(value: string | number) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
/** Local noon of a yyyy-mm-dd string, so the date never shifts across time zones. */
export const fromDateInput = (value: string) => (value ? new Date(`${value}T12:00:00`).toISOString() : "");
export const daysFromNow = (days: number) => dateInput(Date.now() + days * DAY);

/** Last activity: newest of applied, last touch, status change. */
export function lastActivity(application: Application) {
  return [application.appliedAt, application.lastFollowUpAt, application.updatedAt].filter(Boolean).sort().at(-1) || "";
}
export const isFuture = (value: string) => Boolean(value) && new Date(value).getTime() > Date.now();
export const quietDays = (application: Application) => daysSince(application.lastFollowUpAt || application.appliedAt);

/** A stable hue per company for avatars. */
export function hueOf(name: string) {
  let hash = 0;
  for (const char of name.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 360;
}
export const initialsOf = (name: string) => name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase() || "").join("") || "?";

export function weekStart(time = Date.now()) {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  const day = (date.getDay() + 6) % 7; // Monday-based weeks, as in Europe
  return date.getTime() - day * DAY;
}

/** Applications per ISO week, newest last. */
export function weeklyCounts(applications: Application[], weeks: number, now = Date.now()) {
  const thisWeek = weekStart(now);
  const counts = Array.from({ length: weeks }, () => 0);
  for (const application of applications) {
    const time = new Date(application.appliedAt).getTime();
    if (Number.isNaN(time)) continue;
    const index = weeks - 1 - Math.floor((thisWeek - weekStart(time)) / (7 * DAY));
    if (index >= 0 && index < weeks) counts[index] += 1;
  }
  return counts;
}

/** Consecutive weeks with at least one application; an empty current week doesn't break it yet. */
export function streakOf(counts: number[]) {
  let index = counts.length - 1;
  if (counts[index] === 0) index -= 1;
  let streak = 0;
  while (index >= 0 && counts[index] > 0) { streak += 1; index -= 1; }
  return streak;
}

export const pluralize = (count: number, word: string, plural = `${word}s`) => `${count} ${count === 1 ? word : plural}`;
