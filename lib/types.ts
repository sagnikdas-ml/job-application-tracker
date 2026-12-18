// Shared between the Worker (API routes) and the browser. No server-only imports here.

export type FollowUp = {
  id: string;
  applicationId: string;
  occurredAt: string;
  method: string;
  notes: string;
};

export type Interview = {
  id: string;
  applicationId: string;
  scheduledAt: string;
  stage: string;
  format: string;
  withWhom: string;
  notes: string;
  outcome: string;
};

export type StatusChange = {
  id: string;
  applicationId: string;
  fromStatus: string;
  toStatus: string;
  changedAt: string;
};

export type Application = {
  id: string;
  company: string;
  position: string;
  city: string;
  country: string;
  workMode: string;
  jobUrl: string;
  source: string;
  salaryRange: string;
  salaryMin: number | null;
  contactName: string;
  contactEmail: string;
  contactUrl: string;
  status: string;
  priority: number;
  resumeVersion: string;
  visaSponsorship: string;
  languageRequirement: string;
  fitScore: number | null;
  appliedAt: string;
  lastFollowUpAt: string;
  nextActionAt: string;
  nextAction: string;
  deadlineAt: string;
  notes: string;
  updatedAt: string;
  followUps: FollowUp[];
  interviews: Interview[];
  statusHistory: StatusChange[];
};

export type JobLead = {
  id: string;
  provider: string;
  company: string;
  title: string;
  location: string;
  country: string;
  url: string;
  postedAt: string;
  firstSeenAt: string;
  lastSeenAt: string;
  snippet: string;
  fitScore: number;
  visaSignal: string;
  languageSignal: string;
  state: "new" | "saved" | "dismissed" | "applied";
  applicationId: string;
};

export type JobBoard = {
  id: string;
  company: string;
  provider: string;
  slug: string;
  enabled: boolean;
  lastScannedAt: string;
  lastError: string;
};

// "Rejected" (no stage) is the legacy Sheet value and is displayed as "Rejected – Application".
export const REJECTED_STATUSES = ["Rejected", "Rejected – Interview", "Rejected – Offer"];
export const ACTIVE_STATUSES = ["Applied", "Recruiter Screen", "Interview", "Technical Challenge", "Final Round", "Offer"];
export const CONVERSATION_STATUSES = ["Recruiter Screen", "Interview", "Technical Challenge", "Final Round"];
/** "Ghosted": closed by you after a long silence. It is not a reply, so analytics never count it as one. */
export const SILENT_STATUSES = ["Withdrawn", "Ghosted"];
export const ALL_STATUSES = [...ACTIVE_STATUSES, "Selected", ...REJECTED_STATUSES, ...SILENT_STATUSES];
export const TERMINAL_STATUSES = new Set(["Selected", ...SILENT_STATUSES, ...REJECTED_STATUSES]);

export const VISA_OPTIONS = ["Unknown", "Sponsorship offered", "No sponsorship", "Not needed"];
export const LANGUAGE_OPTIONS = ["Unknown", "English only", "German a plus", "German required", "Dutch required"];
export const RESUME_VERSIONS = ["26a", "26a data", "26b", "26b data", "26c", "26c data"];
export const COUNTRY_OPTIONS = ["Germany", "Netherlands", "Ireland", "Austria", "Switzerland", "Belgium", "Luxembourg", "France", "Spain", "Portugal", "Denmark", "Sweden", "Finland", "Poland", "Czechia", "United Kingdom", "Remote (EU)", "Other"];

export function isTerminal(status: string) { return TERMINAL_STATUSES.has(status); }
export function isRejected(status: string) { return REJECTED_STATUSES.includes(status); }
