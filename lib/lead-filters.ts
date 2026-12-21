import type { JobLead } from "./types.ts";
import { SUGGESTED_BOARDS } from "./job-sources.ts";
import { tierOf } from "./shortlist.ts";

/** Filters for the Discover lead lists. Pure, so they are unit-tested and shared by Discover and Focus. */
export type LeadFilters = {
  query: string;
  group: string;
  company: string;
  country: string;
  role: string;
  seniority: string;
  workMode: string;
  posted: string;
  topic: string;
  minFit: number;
  hideLanguage: boolean;
  hideNoVisa: boolean;
  fundedOnly: boolean;
  /** Shortlist gates: "pass" = only roles that clear experience, seniority, language and visa; "skip" = the rest. */
  gate: "" | "pass" | "skip";
  tier: "" | "A" | "B" | "C";
  sort: "fit" | "newest";
};

export const EMPTY_FILTERS: LeadFilters = { query: "", group: "", company: "", country: "", role: "", seniority: "", workMode: "", posted: "", topic: "", minFit: 0, hideLanguage: false, hideNoVisa: false, fundedOnly: false, gate: "", tier: "", sort: "fit" };

export const ROLE_TYPES: { id: string; label: string; pattern: RegExp }[] = [
  { id: "ai", label: "AI / LLM engineering", pattern: /\b(?:ai|a\.i\.|llm|genai|generative|gen ai|agent(?:ic|s)?|nlp|rag|prompt|applied scientist|research (?:engineer|scientist))\b/i },
  { id: "ml", label: "Machine learning", pattern: /\b(?:machine learning|ml|deep learning|computer vision|perception|recommend(?:er|ation)s?|ranking)\b/i },
  { id: "data-eng", label: "Data engineering", pattern: /\b(?:data (?:engineer|platform|infrastructure|architect|ops)|analytics engineer|etl|dataops|big data)\b/i },
  { id: "data-sci", label: "Data science & analytics", pattern: /\b(?:data scien(?:ce|tist)|analyst|analytics|statistic|quantitative|decision scien)/i },
  { id: "mlops", label: "MLOps & platform", pattern: /\b(?:mlops|ml ?ops|platform|infrastructure|devops|sre|site reliability|cloud|inference)\b/i },
  { id: "software", label: "Software engineering", pattern: /\b(?:software|backend|back-end|full[- ]?stack|developer|programmer)\b/i },
];

export const SENIORITY: { id: string; label: string }[] = [
  { id: "junior", label: "Junior / graduate" },
  { id: "mid", label: "Mid-level" },
  { id: "senior", label: "Senior" },
  { id: "lead", label: "Lead / Staff" },
];

export function seniorityOf(title: string) {
  if (/\b(?:staff|lead|principal|head|manager|architect|distinguished)\b/i.test(title)) return "lead";
  if (/\b(?:senior|sr\.?|snr|expert|iii|iv)\b/i.test(title)) return "senior";
  if (/\b(?:junior|jr\.?|graduate|entry|associate|trainee|new grad|early career|i)\b/i.test(title)) return "junior";
  return "mid";
}

export function workModeOf(lead: Pick<JobLead, "location" | "country" | "title">) {
  if (lead.country === "Remote (EU)" || /\bremote\b/i.test(`${lead.location} ${lead.title}`)) return "remote";
  if (/\bhybrid\b/i.test(`${lead.location} ${lead.title}`)) return "hybrid";
  return "onsite";
}

const GROUP_BY_BOARD = new Map(SUGGESTED_BOARDS.map((board) => [`${board.provider}:${board.slug}`.toLowerCase(), board.group as string]));
/** Lead ids are "<provider>:<board slug>:<job id>"; feed leads use "<provider>:feed:<id>"; PhD leads add a "phd:" prefix. */
export function groupOf(lead: Pick<JobLead, "id" | "provider">) {
  if (lead.id.startsWith("phd:")) return lead.provider === "feed" ? "University feeds" : lead.provider === "arbeitnow" ? "Job feeds" : "Industry PhDs";
  if (lead.id.split(":")[1] === "feed") return "Job feeds";
  for (const [key, group] of GROUP_BY_BOARD) if (lead.id.toLowerCase().startsWith(`${key}:`)) return group;
  return "Boards you added";
}

const DAY = 86_400_000;
export function filterLeads(leads: JobLead[], filters: LeadFilters, now = Date.now(), tiers: Record<string, string> = {}) {
  const query = filters.query.trim().toLowerCase();
  const role = ROLE_TYPES.find((entry) => entry.id === filters.role);
  const maxAge = { "1": DAY, "2": 2 * DAY, "7": 7 * DAY, "30": 30 * DAY }[filters.posted];
  return leads.filter((lead) => {
    if (query && !`${lead.title} ${lead.company} ${lead.location} ${lead.snippet}`.toLowerCase().includes(query)) return false;
    if (filters.group && groupOf(lead) !== filters.group) return false;
    if (filters.company && lead.company !== filters.company) return false;
    if (filters.country && lead.country !== filters.country) return false;
    if (role && !role.pattern.test(lead.title)) return false;
    if (filters.seniority && seniorityOf(lead.title) !== filters.seniority) return false;
    if (filters.workMode && workModeOf(lead) !== filters.workMode) return false;
    if (maxAge) { const time = Date.parse(lead.postedAt || lead.firstSeenAt); if (!Number.isFinite(time) || now - time > maxAge) return false; }
    if (filters.topic && !lead.snippet.split(" — ")[0].split(", ").includes(filters.topic)) return false;
    if (lead.fitScore < filters.minFit) return false;
    if (filters.hideLanguage && /German required|Dutch required/.test(lead.languageSignal)) return false;
    if (filters.hideNoVisa && lead.visaSignal === "No sponsorship") return false;
    if (filters.fundedOnly && lead.visaSignal !== "Funded") return false;
    if (filters.gate || filters.tier) {
      const { tier, gate } = tierOf(lead, tiers);
      if (filters.gate && gate.pass !== (filters.gate === "pass")) return false;
      if (filters.tier && tier !== filters.tier) return false;
    }
    return true;
  }).sort(filters.sort === "newest"
    ? (a, b) => (b.postedAt || b.firstSeenAt).localeCompare(a.postedAt || a.firstSeenAt) || b.fitScore - a.fitScore
    : (a, b) => b.fitScore - a.fitScore || b.firstSeenAt.localeCompare(a.firstSeenAt));
}

/** How many filters differ from the defaults (sort and the shortlist gate excluded), for the "Clear filters" button. */
export function activeFilterCount(filters: LeadFilters) {
  return (Object.keys(EMPTY_FILTERS) as (keyof LeadFilters)[]).filter((key) => key !== "sort" && key !== "gate" && filters[key] !== EMPTY_FILTERS[key]).length;
}
