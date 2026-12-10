import { SCHEMA_STATEMENTS } from "./schema.ts";
import type { Application, FollowUp, Interview, JobBoard, JobLead, StatusChange } from "./types.ts";

/** Minimal subset of the D1 API used here, so tests can pass a SQLite shim. */
export type Db = Pick<D1Database, "prepare" | "batch">;
type Row = Record<string, unknown>;

const schemaReady = new WeakMap<object, Promise<void>>();

/** Idempotent CREATE ... IF NOT EXISTS, once per isolate and database handle. */
export function ensureSchema(db: Db): Promise<void> {
  let ready = schemaReady.get(db);
  if (!ready) {
    ready = db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql))).then(() => undefined);
    ready.catch(() => schemaReady.delete(db));
    schemaReady.set(db, ready);
  }
  return ready;
}

export function newId() { return crypto.randomUUID(); }
function nowIso() { return new Date().toISOString(); }

// ---------- input sanitising ----------

const TEXT_FIELDS = {
  company: 200, position: 200, city: 120, country: 80, workMode: 40, jobUrl: 2000, source: 80,
  salaryRange: 120, contactName: 160, contactEmail: 200, contactUrl: 500, status: 60, resumeVersion: 40,
  visaSponsorship: 60, languageRequirement: 60, nextAction: 300, notes: 60_000,
} as const;
type TextField = keyof typeof TEXT_FIELDS;

const COLUMN: Record<string, string> = {
  company: "company", position: "position", city: "city", country: "country", workMode: "work_mode", jobUrl: "job_url",
  source: "source", salaryRange: "salary_range", salaryMin: "salary_min", contactName: "contact_name",
  contactEmail: "contact_email", contactUrl: "contact_url", status: "status", priority: "priority",
  resumeVersion: "resume_version", visaSponsorship: "visa_sponsorship", languageRequirement: "language_requirement",
  fitScore: "fit_score", appliedAt: "applied_at", lastFollowUpAt: "last_follow_up_at", nextActionAt: "next_action_at",
  nextAction: "next_action", deadlineAt: "deadline_at", notes: "notes", archived: "archived",
};

/** Accepts ISO strings or YYYY-MM-DD (stored as local noon UTC to avoid day shifts). Empty stays empty. */
export function normalizeDate(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return `${raw}T12:00:00.000Z`;
  const time = new Date(raw).getTime();
  return Number.isNaN(time) ? "" : new Date(time).toISOString();
}

function intOrNull(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Math.round(Number(String(value).replace(/[^\d.-]/g, "")));
  if (!Number.isFinite(number)) return null;
  return Math.min(max, Math.max(min, number));
}

/** Converts untrusted input (form strings, Sheet rows, backups) into column values. Unknown keys are dropped. */
export function sanitizeChanges(input: Record<string, unknown>): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const [key, value] of Object.entries(input || {})) {
    if (key in TEXT_FIELDS) {
      out[COLUMN[key]] = String(value ?? "").trim().slice(0, TEXT_FIELDS[key as TextField]);
    } else if (key === "salaryMin") {
      out.salary_min = intOrNull(value, 0, 10_000_000);
    } else if (key === "fitScore") {
      out.fit_score = intOrNull(value, 0, 100);
    } else if (key === "priority") {
      out.priority = intOrNull(value, 1, 3) ?? 2;
    } else if (key === "archived") {
      out.archived = value === true || value === 1 || value === "true" ? 1 : 0;
    } else if (key === "appliedAt" || key === "lastFollowUpAt" || key === "nextActionAt" || key === "deadlineAt") {
      out[COLUMN[key]] = normalizeDate(value);
    }
  }
  if (out.applied_at === "") delete out.applied_at;
  return out;
}

// ---------- row mapping ----------

const s = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const n = (value: unknown) => (value === null || value === undefined || value === "" ? null : Number(value));

function toApplication(row: Row): Application {
  return {
    id: s(row.id), company: s(row.company), position: s(row.position), city: s(row.city), country: s(row.country),
    workMode: s(row.work_mode), jobUrl: s(row.job_url), source: s(row.source), salaryRange: s(row.salary_range),
    salaryMin: n(row.salary_min), contactName: s(row.contact_name), contactEmail: s(row.contact_email),
    contactUrl: s(row.contact_url), status: s(row.status) || "Applied", priority: Number(row.priority ?? 2),
    resumeVersion: s(row.resume_version), visaSponsorship: s(row.visa_sponsorship) || "Unknown",
    languageRequirement: s(row.language_requirement) || "Unknown", fitScore: n(row.fit_score),
    appliedAt: s(row.applied_at), lastFollowUpAt: s(row.last_follow_up_at), nextActionAt: s(row.next_action_at),
    nextAction: s(row.next_action), deadlineAt: s(row.deadline_at), notes: s(row.notes), updatedAt: s(row.updated_at),
    followUps: [], interviews: [], statusHistory: [],
  };
}
const toFollowUp = (row: Row): FollowUp => ({ id: s(row.id), applicationId: s(row.application_id), occurredAt: s(row.occurred_at), method: s(row.method), notes: s(row.notes) });
const toInterview = (row: Row): Interview => ({ id: s(row.id), applicationId: s(row.application_id), scheduledAt: s(row.scheduled_at), stage: s(row.stage), format: s(row.format), withWhom: s(row.with_whom), notes: s(row.notes), outcome: s(row.outcome) });
const toStatusChange = (row: Row): StatusChange => ({ id: s(row.id), applicationId: s(row.application_id), fromStatus: s(row.from_status), toStatus: s(row.to_status), changedAt: s(row.changed_at) });

async function all(db: Db, sql: string, ...params: unknown[]): Promise<Row[]> {
  const result = await db.prepare(sql).bind(...params).all<Row>();
  return result.results || [];
}

// ---------- applications ----------

export async function listApplications(db: Db): Promise<Application[]> {
  await ensureSchema(db);
  const [rows, followUps, interviews, history] = await Promise.all([
    all(db, "SELECT * FROM applications WHERE archived = 0 ORDER BY applied_at DESC"),
    all(db, "SELECT f.* FROM follow_ups f JOIN applications a ON a.id = f.application_id WHERE a.archived = 0 ORDER BY f.occurred_at"),
    all(db, "SELECT i.* FROM interviews i JOIN applications a ON a.id = i.application_id WHERE a.archived = 0 ORDER BY i.scheduled_at"),
    all(db, "SELECT h.* FROM status_history h JOIN applications a ON a.id = h.application_id WHERE a.archived = 0 ORDER BY h.changed_at"),
  ]);
  const byId = new Map(rows.map((row) => [s(row.id), toApplication(row)]));
  followUps.forEach((row) => byId.get(s(row.application_id))?.followUps.push(toFollowUp(row)));
  interviews.forEach((row) => byId.get(s(row.application_id))?.interviews.push(toInterview(row)));
  history.forEach((row) => byId.get(s(row.application_id))?.statusHistory.push(toStatusChange(row)));
  return [...byId.values()];
}

export async function getApplication(db: Db, id: string): Promise<Application | null> {
  await ensureSchema(db);
  const row = await db.prepare("SELECT * FROM applications WHERE id = ?").bind(id).first<Row>();
  if (!row) return null;
  const application = toApplication(row);
  const [followUps, interviews, history] = await Promise.all([
    all(db, "SELECT * FROM follow_ups WHERE application_id = ? ORDER BY occurred_at", id),
    all(db, "SELECT * FROM interviews WHERE application_id = ? ORDER BY scheduled_at", id),
    all(db, "SELECT * FROM status_history WHERE application_id = ? ORDER BY changed_at", id),
  ]);
  application.followUps = followUps.map(toFollowUp);
  application.interviews = interviews.map(toInterview);
  application.statusHistory = history.map(toStatusChange);
  return application;
}

export class ValidationError extends Error {}

export async function createApplication(db: Db, input: Record<string, unknown>, options: { id?: string; createdAt?: string; updatedAt?: string } = {}): Promise<Application> {
  await ensureSchema(db);
  const values = sanitizeChanges(input);
  if (!values.company || !values.position) throw new ValidationError("Company and position are required");
  const now = nowIso();
  const id = options.id || newId();
  const row: Record<string, string | number | null> = {
    status: "Applied", priority: 2, visa_sponsorship: "Unknown", language_requirement: "Unknown",
    applied_at: now, ...values, id, archived: 0, created_at: options.createdAt || now, updated_at: options.updatedAt || now,
  };
  const columns = Object.keys(row);
  await db.batch([
    db.prepare(`INSERT INTO applications (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...columns.map((column) => row[column])),
    db.prepare("INSERT INTO status_history (id, application_id, from_status, to_status, changed_at) VALUES (?, ?, '', ?, ?)").bind(newId(), id, row.status, row.applied_at),
  ]);
  return (await getApplication(db, id))!;
}

export async function updateApplication(db: Db, id: string, changes: Record<string, unknown>): Promise<Application | null> {
  await ensureSchema(db);
  const current = await db.prepare("SELECT status FROM applications WHERE id = ?").bind(id).first<Row>();
  if (!current) return null;
  const values = sanitizeChanges(changes);
  if ("company" in values && !values.company) throw new ValidationError("Company cannot be empty");
  if ("position" in values && !values.position) throw new ValidationError("Position cannot be empty");
  const now = nowIso();
  values.updated_at = now;
  const columns = Object.keys(values);
  const statements = [db.prepare(`UPDATE applications SET ${columns.map((column) => `${column} = ?`).join(", ")} WHERE id = ?`).bind(...columns.map((column) => values[column]), id)];
  if (typeof values.status === "string" && values.status && values.status !== s(current.status)) {
    statements.push(db.prepare("INSERT INTO status_history (id, application_id, from_status, to_status, changed_at) VALUES (?, ?, ?, ?, ?)").bind(newId(), id, s(current.status), values.status, now));
  }
  await db.batch(statements);
  return getApplication(db, id);
}

export async function addFollowUp(db: Db, input: { applicationId: string; occurredAt: unknown; method?: unknown; notes?: unknown }): Promise<Application | null> {
  await ensureSchema(db);
  const occurredAt = normalizeDate(input.occurredAt) || nowIso();
  const exists = await db.prepare("SELECT id FROM applications WHERE id = ?").bind(input.applicationId).first();
  if (!exists) return null;
  await db.batch([
    db.prepare("INSERT INTO follow_ups (id, application_id, occurred_at, method, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(newId(), input.applicationId, occurredAt, s(input.method).slice(0, 60), s(input.notes).slice(0, 5000), nowIso()),
    db.prepare("UPDATE applications SET last_follow_up_at = CASE WHEN last_follow_up_at > ? THEN last_follow_up_at ELSE ? END, updated_at = ? WHERE id = ?")
      .bind(occurredAt, occurredAt, nowIso(), input.applicationId),
  ]);
  return getApplication(db, input.applicationId);
}

export async function deleteFollowUp(db: Db, followUpId: string): Promise<Application | null> {
  await ensureSchema(db);
  const row = await db.prepare("SELECT application_id FROM follow_ups WHERE id = ?").bind(followUpId).first<Row>();
  if (!row) return null;
  const applicationId = s(row.application_id);
  await db.batch([
    db.prepare("DELETE FROM follow_ups WHERE id = ?").bind(followUpId),
    db.prepare("UPDATE applications SET last_follow_up_at = COALESCE((SELECT MAX(occurred_at) FROM follow_ups WHERE application_id = ?), ''), updated_at = ? WHERE id = ?").bind(applicationId, nowIso(), applicationId),
  ]);
  return getApplication(db, applicationId);
}

const INTERVIEW_FIELDS: Record<string, [string, number]> = { stage: ["stage", 80], format: ["format", 80], withWhom: ["with_whom", 300], notes: ["notes", 10_000], outcome: ["outcome", 80] };

export async function saveInterview(db: Db, input: Record<string, unknown>): Promise<Application | null> {
  await ensureSchema(db);
  const applicationId = s(input.applicationId);
  const exists = await db.prepare("SELECT id FROM applications WHERE id = ?").bind(applicationId).first();
  if (!exists) return null;
  const values: Record<string, string> = {};
  for (const [key, [column, max]] of Object.entries(INTERVIEW_FIELDS)) if (key in input) values[column] = s(input[key]).trim().slice(0, max);
  if ("scheduledAt" in input) {
    values.scheduled_at = normalizeDate(input.scheduledAt);
    if (!values.scheduled_at) throw new ValidationError("Interview date is required");
  }
  const now = nowIso();
  const id = s(input.id);
  if (id) {
    const columns = Object.keys(values);
    if (columns.length) await db.prepare(`UPDATE interviews SET ${columns.map((column) => `${column} = ?`).join(", ")}, updated_at = ? WHERE id = ? AND application_id = ?`).bind(...columns.map((column) => values[column]), now, id, applicationId).run();
  } else {
    if (!values.scheduled_at) throw new ValidationError("Interview date is required");
    const row = { stage: "", format: "", with_whom: "", notes: "", outcome: "", ...values, id: newId(), application_id: applicationId, created_at: now, updated_at: now };
    const columns = Object.keys(row) as (keyof typeof row)[];
    await db.prepare(`INSERT INTO interviews (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...columns.map((column) => row[column])).run();
  }
  await db.prepare("UPDATE applications SET updated_at = ? WHERE id = ?").bind(now, applicationId).run();
  return getApplication(db, applicationId);
}

export async function deleteInterview(db: Db, interviewId: string): Promise<Application | null> {
  await ensureSchema(db);
  const row = await db.prepare("SELECT application_id FROM interviews WHERE id = ?").bind(interviewId).first<Row>();
  if (!row) return null;
  await db.prepare("DELETE FROM interviews WHERE id = ?").bind(interviewId).run();
  return getApplication(db, s(row.application_id));
}

// ---------- company decisions & discoveries ----------

export async function listDismissedCompanies(db: Db): Promise<string[]> {
  await ensureSchema(db);
  return (await all(db, "SELECT company_key FROM company_decisions WHERE dismissed = 1 ORDER BY company_key")).map((row) => s(row.company_key));
}

export async function setCompanyDecision(db: Db, companyKey: string, dismissed: boolean): Promise<string[]> {
  await ensureSchema(db);
  await db.prepare("INSERT INTO company_decisions (company_key, dismissed, updated_at) VALUES (?, ?, ?) ON CONFLICT(company_key) DO UPDATE SET dismissed = excluded.dismissed, updated_at = excluded.updated_at")
    .bind(companyKey, dismissed ? 1 : 0, nowIso()).run();
  return listDismissedCompanies(db);
}

export async function listDiscoveredCompanies(db: Db): Promise<Record<string, unknown>[]> {
  await ensureSchema(db);
  return (await all(db, "SELECT company, payload FROM discovered_companies ORDER BY company")).map((row) => {
    try { return { ...JSON.parse(s(row.payload)), company: s(row.company) }; } catch { return { company: s(row.company) }; }
  });
}

// ---------- settings ----------

export async function getSettings(db: Db): Promise<Record<string, unknown>> {
  await ensureSchema(db);
  const settings: Record<string, unknown> = {};
  for (const row of await all(db, "SELECT key, value FROM settings")) {
    try { settings[s(row.key)] = JSON.parse(s(row.value)); } catch { /* ignore corrupt values */ }
  }
  return settings;
}

export async function setSettings(db: Db, values: Record<string, unknown>): Promise<Record<string, unknown>> {
  await ensureSchema(db);
  const now = nowIso();
  const statements = Object.entries(values).filter(([key]) => /^[a-zA-Z][\w.-]{0,63}$/.test(key)).map(([key, value]) =>
    db.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
      .bind(key, JSON.stringify(value ?? null).slice(0, 200_000), now));
  if (statements.length) await db.batch(statements);
  return getSettings(db);
}

// ---------- job radar ----------

const toBoard = (row: Row): JobBoard => ({ id: s(row.id), company: s(row.company), provider: s(row.provider), slug: s(row.slug), enabled: Number(row.enabled) === 1, lastScannedAt: s(row.last_scanned_at), lastError: s(row.last_error) });
const toLead = (row: Row): JobLead => ({ id: s(row.id), provider: s(row.provider), company: s(row.company), title: s(row.title), location: s(row.location), country: s(row.country), url: s(row.url), postedAt: s(row.posted_at), firstSeenAt: s(row.first_seen_at), lastSeenAt: s(row.last_seen_at), snippet: s(row.snippet), fitScore: Number(row.fit_score || 0), visaSignal: s(row.visa_signal), languageSignal: s(row.language_signal), state: (s(row.state) || "new") as JobLead["state"], applicationId: s(row.application_id) });

export async function listBoards(db: Db): Promise<JobBoard[]> {
  await ensureSchema(db);
  return (await all(db, "SELECT * FROM job_boards ORDER BY company")).map(toBoard);
}

export async function upsertBoard(db: Db, board: { company: string; provider: string; slug: string; enabled?: boolean }): Promise<JobBoard[]> {
  await ensureSchema(db);
  const id = `${board.provider}:${board.slug}`.toLowerCase();
  await db.prepare("INSERT INTO job_boards (id, company, provider, slug, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET company = excluded.company, enabled = excluded.enabled")
    .bind(id, board.company.slice(0, 200), board.provider, board.slug.slice(0, 200), board.enabled === false ? 0 : 1, nowIso()).run();
  return listBoards(db);
}

export async function deleteBoard(db: Db, id: string): Promise<JobBoard[]> {
  await ensureSchema(db);
  await db.prepare("DELETE FROM job_boards WHERE id = ?").bind(id).run();
  return listBoards(db);
}

export async function markBoardScanned(db: Db, id: string, error = "") {
  await db.prepare("UPDATE job_boards SET last_scanned_at = ?, last_error = ? WHERE id = ?").bind(nowIso(), error.slice(0, 500), id).run();
}

export async function listLeads(db: Db, states: string[] = ["new", "saved"]): Promise<JobLead[]> {
  await ensureSchema(db);
  return (await all(db, `SELECT * FROM job_leads WHERE state IN (${states.map(() => "?").join(", ")}) ORDER BY fit_score DESC, first_seen_at DESC LIMIT 500`, ...states)).map(toLead);
}

/** Inserts new leads and refreshes known ones without touching the user's triage state. Returns the count of new leads. */
export async function upsertLeads(db: Db, leads: Omit<JobLead, "firstSeenAt" | "lastSeenAt" | "state" | "applicationId">[]): Promise<number> {
  await ensureSchema(db);
  if (!leads.length) return 0;
  const now = nowIso();
  const ids = leads.map((lead) => lead.id);
  const known = new Set<string>();
  for (let offset = 0; offset < ids.length; offset += 90) {
    const chunk = ids.slice(offset, offset + 90);
    (await all(db, `SELECT id FROM job_leads WHERE id IN (${chunk.map(() => "?").join(", ")})`, ...chunk)).forEach((row) => known.add(s(row.id)));
  }
  const statements = leads.map((lead) => db.prepare(`INSERT INTO job_leads (id, provider, company, title, location, country, url, posted_at, first_seen_at, last_seen_at, snippet, fit_score, visa_signal, language_signal)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, location = excluded.location, country = excluded.country, url = excluded.url, last_seen_at = excluded.last_seen_at, snippet = excluded.snippet, fit_score = excluded.fit_score, visa_signal = excluded.visa_signal, language_signal = excluded.language_signal`)
    .bind(lead.id, lead.provider, lead.company.slice(0, 200), lead.title.slice(0, 300), lead.location.slice(0, 200), lead.country.slice(0, 80), lead.url.slice(0, 2000), lead.postedAt, now, now, lead.snippet.slice(0, 2000), lead.fitScore, lead.visaSignal, lead.languageSignal));
  for (let offset = 0; offset < statements.length; offset += 50) await db.batch(statements.slice(offset, offset + 50));
  return ids.filter((id) => !known.has(id)).length;
}

export async function setLeadState(db: Db, id: string, state: JobLead["state"], applicationId = ""): Promise<void> {
  await ensureSchema(db);
  await db.prepare("UPDATE job_leads SET state = ?, application_id = CASE WHEN ? = '' THEN application_id ELSE ? END WHERE id = ?").bind(state, applicationId, applicationId, id).run();
}

// ---------- snapshot import / export (backups and the Google Sheets migration) ----------

export type Snapshot = {
  version?: number;
  exportedAt?: string;
  applications?: Partial<Application>[];
  dismissedCompanies?: string[];
  discoveredCompanies?: Record<string, unknown>[];
  settings?: Record<string, unknown>;
  boards?: JobBoard[];
};

export async function exportSnapshot(db: Db): Promise<Snapshot> {
  await ensureSchema(db);
  const archived = (await all(db, "SELECT id FROM applications WHERE archived = 1")).map((row) => s(row.id));
  const archivedApps = (await Promise.all(archived.map((id) => getApplication(db, id)))).filter(Boolean).map((application) => ({ ...application!, archived: true }));
  return {
    version: 1,
    exportedAt: nowIso(),
    applications: [...await listApplications(db), ...archivedApps],
    dismissedCompanies: await listDismissedCompanies(db),
    discoveredCompanies: await listDiscoveredCompanies(db),
    settings: await getSettings(db),
    boards: await listBoards(db),
  };
}

export type ImportReport = { applications: { inserted: number; enriched: number; skipped: number }; followUps: number; interviews: number; dismissedCompanies: number; discoveredCompanies: number; settings: number; boards: number };

// Columns an import may fill on an existing record when they are still empty there.
const ENRICHABLE = ["country", "work_mode", "job_url", "source", "salary_range", "salary_min", "contact_name", "contact_email", "contact_url", "resume_version", "fit_score", "next_action", "next_action_at", "deadline_at", "notes", "visa_sponsorship", "language_requirement"];
const isBlank = (value: unknown) => value === null || value === undefined || value === "" || value === "Unknown";
const dayKey = (iso: string, offsetDays = 0) => (iso ? new Date(new Date(iso).getTime() + offsetDays * 86_400_000).toISOString().slice(0, 10) : "");
const naturalKey = (company: unknown, position: unknown, day: string) => `${s(company).trim().toLowerCase()}|${s(position).trim().toLowerCase()}|${day}`;

/**
 * Merges a snapshot into D1. Records are matched by id, or by company + position + applied day
 * (±1 day, for time-zone differences between exports). A matched record is never duplicated or
 * overwritten: only its empty fields are filled, and touches it lacks are added. So the CSV import,
 * the Sheets import and backup restores can all be run, in any order, any number of times.
 */
export async function importSnapshot(db: Db, snapshot: Snapshot): Promise<ImportReport> {
  await ensureSchema(db);
  const report: ImportReport = { applications: { inserted: 0, enriched: 0, skipped: 0 }, followUps: 0, interviews: 0, dismissedCompanies: 0, discoveredCompanies: 0, settings: 0, boards: 0 };
  const existingRows = await all(db, `SELECT id, company, position, applied_at, ${ENRICHABLE.join(", ")} FROM applications`);
  const existingIds = new Set(existingRows.map((row) => s(row.id)));
  const byId = new Map(existingRows.map((row) => [s(row.id), row]));
  const byNaturalKey = new Map(existingRows.map((row) => [naturalKey(row.company, row.position, dayKey(s(row.applied_at))), row]));
  const followUpRows = await all(db, "SELECT id, application_id, occurred_at, method FROM follow_ups");
  const existingFollowUps = new Set(followUpRows.map((row) => s(row.id)));
  const followUpDays = new Map(followUpRows.map((row) => [`${s(row.application_id)}|${dayKey(s(row.occurred_at))}`, row]));
  const existingInterviews = new Set((await all(db, "SELECT id FROM interviews")).map((row) => s(row.id)));
  const statements: D1PreparedStatement[] = [];
  const now = nowIso();

  for (const raw of snapshot.applications || []) {
    if (!raw || typeof raw !== "object") continue;
    const id = s(raw.id).slice(0, 100) || newId();
    const values = sanitizeChanges(raw as Record<string, unknown>);
    if (!values.company || !values.position) { report.applications.skipped += 1; continue; }
    const incomingDay = dayKey(s(values.applied_at));
    const match = byId.get(id) || (incomingDay ? [0, -1, 1].map((offset) => byNaturalKey.get(naturalKey(values.company, values.position, dayKey(s(values.applied_at), offset)))).find(Boolean) : undefined);
    if (match) {
      const matchId = s(match.id);
      const fills = Object.fromEntries(ENRICHABLE.filter((column) => isBlank(match[column]) && !isBlank(values[column])).map((column) => [column, values[column]]));
      if (Object.keys(fills).length) {
        const columns = Object.keys(fills);
        statements.push(db.prepare(`UPDATE applications SET ${columns.map((column) => `${column} = ?`).join(", ")} WHERE id = ?`).bind(...columns.map((column) => fills[column]), matchId));
        Object.assign(match, fills);
      }
      let addedTouch = false;
      for (const followUp of Array.isArray(raw.followUps) ? raw.followUps : []) {
        const occurredAt = normalizeDate(followUp?.occurredAt);
        if (!occurredAt || existingFollowUps.has(s(followUp?.id))) continue;
        const sameDay = followUpDays.get(`${matchId}|${dayKey(occurredAt)}`);
        if (sameDay) {
          // Replace a placeholder touch (from the CSV export) with the real details.
          if (s(sameDay.method) === "Recorded touch" && s(followUp.method) && s(followUp.method) !== "Recorded touch") {
            statements.push(db.prepare("UPDATE follow_ups SET method = ?, notes = ? WHERE id = ?").bind(s(followUp.method).slice(0, 60), s(followUp.notes).slice(0, 5000), s(sameDay.id)));
            sameDay.method = s(followUp.method);
            addedTouch = true;
          }
          continue;
        }
        const followUpId = s(followUp?.id).slice(0, 100) || newId();
        existingFollowUps.add(followUpId);
        followUpDays.set(`${matchId}|${dayKey(occurredAt)}`, { id: followUpId, method: s(followUp.method) });
        statements.push(db.prepare("INSERT INTO follow_ups (id, application_id, occurred_at, method, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(followUpId, matchId, occurredAt, s(followUp.method).slice(0, 60), s(followUp.notes).slice(0, 5000), now));
        statements.push(db.prepare("UPDATE applications SET last_follow_up_at = CASE WHEN last_follow_up_at > ? THEN last_follow_up_at ELSE ? END WHERE id = ?").bind(occurredAt, occurredAt, matchId));
        report.followUps += 1;
        addedTouch = true;
      }
      if (Object.keys(fills).length || addedTouch) report.applications.enriched += 1;
      else report.applications.skipped += 1;
      continue;
    }
    const appliedAt = s(values.applied_at) || normalizeDate(raw.updatedAt) || now;
    const updatedAt = normalizeDate(raw.updatedAt) || appliedAt;
    const row: Record<string, string | number | null> = { status: "Applied", priority: 2, visa_sponsorship: "Unknown", language_requirement: "Unknown", ...values, applied_at: appliedAt, id, archived: values.archived ?? 0, created_at: appliedAt, updated_at: updatedAt };
    const columns = Object.keys(row);
    statements.push(db.prepare(`INSERT INTO applications (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...columns.map((column) => row[column])));
    existingIds.add(id);
    const inserted = { ...row };
    byId.set(id, inserted);
    report.applications.inserted += 1;

    const history = Array.isArray(raw.statusHistory) && raw.statusHistory.length ? raw.statusHistory : [
      { fromStatus: "", toStatus: "Applied", changedAt: appliedAt },
      ...(row.status !== "Applied" ? [{ fromStatus: "Applied", toStatus: s(row.status), changedAt: updatedAt }] : []),
    ];
    for (const change of history) {
      statements.push(db.prepare("INSERT INTO status_history (id, application_id, from_status, to_status, changed_at) VALUES (?, ?, ?, ?, ?)")
        .bind(newId(), id, s(change.fromStatus).slice(0, 60), s(change.toStatus).slice(0, 60) || "Applied", normalizeDate(change.changedAt) || appliedAt));
    }
    for (const followUp of Array.isArray(raw.followUps) ? raw.followUps : []) {
      const followUpId = s(followUp?.id).slice(0, 100) || newId();
      if (existingFollowUps.has(followUpId)) continue;
      existingFollowUps.add(followUpId);
      followUpDays.set(`${id}|${dayKey(normalizeDate(followUp.occurredAt) || appliedAt)}`, { id: followUpId, method: s(followUp.method) });
      statements.push(db.prepare("INSERT INTO follow_ups (id, application_id, occurred_at, method, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(followUpId, id, normalizeDate(followUp.occurredAt) || appliedAt, s(followUp.method).slice(0, 60), s(followUp.notes).slice(0, 5000), now));
      report.followUps += 1;
    }
    for (const interview of Array.isArray(raw.interviews) ? raw.interviews : []) {
      const interviewId = s(interview?.id).slice(0, 100) || newId();
      if (existingInterviews.has(interviewId) || !normalizeDate(interview.scheduledAt)) continue;
      existingInterviews.add(interviewId);
      statements.push(db.prepare("INSERT INTO interviews (id, application_id, scheduled_at, stage, format, with_whom, notes, outcome, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(interviewId, id, normalizeDate(interview.scheduledAt), s(interview.stage).slice(0, 80), s(interview.format).slice(0, 80), s(interview.withWhom).slice(0, 300), s(interview.notes).slice(0, 10_000), s(interview.outcome).slice(0, 80), now, now));
      report.interviews += 1;
    }
  }

  for (const key of snapshot.dismissedCompanies || []) {
    if (typeof key !== "string" || !key.trim()) continue;
    statements.push(db.prepare("INSERT INTO company_decisions (company_key, dismissed, updated_at) VALUES (?, 1, ?) ON CONFLICT(company_key) DO NOTHING").bind(key.trim().slice(0, 200), now));
    report.dismissedCompanies += 1;
  }

  for (const company of snapshot.discoveredCompanies || []) {
    const name = s(company?.company).trim();
    if (!name) continue;
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    statements.push(db.prepare("INSERT INTO discovered_companies (company_key, company, payload, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(company_key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at")
      .bind(key, name.slice(0, 200), JSON.stringify(company).slice(0, 100_000), now));
    report.discoveredCompanies += 1;
  }

  for (const board of snapshot.boards || []) {
    if (!board?.provider || !board?.slug) continue;
    const id = `${board.provider}:${board.slug}`.toLowerCase();
    statements.push(db.prepare("INSERT INTO job_boards (id, company, provider, slug, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING").bind(id, s(board.company).slice(0, 200), s(board.provider), s(board.slug).slice(0, 200), board.enabled === false ? 0 : 1, now));
    report.boards += 1;
  }

  for (let offset = 0; offset < statements.length; offset += 50) await db.batch(statements.slice(offset, offset + 50));
  if (snapshot.settings && typeof snapshot.settings === "object") {
    const current = await getSettings(db);
    const missing = Object.fromEntries(Object.entries(snapshot.settings).filter(([key]) => !(key in current)));
    report.settings = Object.keys(missing).length;
    if (report.settings) await setSettings(db, missing);
  }
  return report;
}
