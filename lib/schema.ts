/**
 * D1 schema. The same statements live in drizzle/0000_init.sql so that
 * `wrangler d1 migrations apply` (migrations_dir = drizzle) and the hosting
 * platform can apply them. Every statement is idempotent, so the Worker also
 * runs them once per isolate as a safety net (see lib/db.ts ensureSchema).
 * lib/schema.test.mjs fails if the two copies drift apart.
 */
export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY,
  company TEXT NOT NULL,
  position TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  work_mode TEXT NOT NULL DEFAULT '',
  job_url TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  salary_range TEXT NOT NULL DEFAULT '',
  salary_min INTEGER,
  contact_name TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Applied',
  priority INTEGER NOT NULL DEFAULT 2,
  resume_version TEXT NOT NULL DEFAULT '',
  visa_sponsorship TEXT NOT NULL DEFAULT 'Unknown',
  language_requirement TEXT NOT NULL DEFAULT 'Unknown',
  fit_score INTEGER,
  applied_at TEXT NOT NULL,
  last_follow_up_at TEXT NOT NULL DEFAULT '',
  next_action_at TEXT NOT NULL DEFAULT '',
  next_action TEXT NOT NULL DEFAULT '',
  deadline_at TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS applications_active_idx ON applications (archived, applied_at)`,
  `CREATE TABLE IF NOT EXISTS follow_ups (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  occurred_at TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS follow_ups_application_idx ON follow_ups (application_id, occurred_at)`,
  `CREATE TABLE IF NOT EXISTS interviews (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  scheduled_at TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT '',
  with_whom TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS interviews_application_idx ON interviews (application_id, scheduled_at)`,
  `CREATE TABLE IF NOT EXISTS status_history (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  from_status TEXT NOT NULL DEFAULT '',
  to_status TEXT NOT NULL,
  changed_at TEXT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS status_history_application_idx ON status_history (application_id, changed_at)`,
  `CREATE TABLE IF NOT EXISTS company_decisions (
  company_key TEXT PRIMARY KEY,
  dismissed INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS discovered_companies (
  company_key TEXT PRIMARY KEY,
  company TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS job_boards (
  id TEXT PRIMARY KEY,
  company TEXT NOT NULL,
  provider TEXT NOT NULL,
  slug TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_scanned_at TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS job_leads (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  company TEXT NOT NULL,
  title TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  posted_at TEXT NOT NULL DEFAULT '',
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  snippet TEXT NOT NULL DEFAULT '',
  fit_score INTEGER NOT NULL DEFAULT 0,
  visa_signal TEXT NOT NULL DEFAULT '',
  language_signal TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'new',
  application_id TEXT NOT NULL DEFAULT ''
)`,
  `CREATE INDEX IF NOT EXISTS job_leads_state_idx ON job_leads (state, fit_score)`,
  `CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
];
