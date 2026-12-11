# Sagnik’s Job Hunt

A private job-search command centre for a move to Europe. It runs as a Cloudflare Worker and stores everything in **Cloudflare D1**. The visual style follows [sagnikdas.com](https://sagnikdas.com).

## What it does

- **Today:** a prioritised queue of what to do now. It covers interviews today or tomorrow, thank-you notes, overdue next steps, deadlines, offers, and follow-up nudges on a cadence:
  - 7 days after applying, then 14 days after each touch.
  - 5 days in a live conversation, 2 days for an offer.
  - Unanswered applications older than 30 days move to **Gone cold** and leave the queue.
- **Applications:** a table or a drag-and-drop board.
  - Each application tracks source, URL, salary, contact, résumé version, visa sponsorship, German requirement, fit score, next step and deadline.
  - Each one has a timeline of status changes, logged touches, interviews with prep notes, and outreach templates (follow-up, check-in, thank-you, referral ask, offer timeline) that open in your mail client.
- **Paste a job link or a JD** into a new application:
  - It pulls the posting (schema.org JobPosting, so most ATS pages work).
  - It scores fit against your profile and flags German or visa requirements, seniority, and missing skills.
  - It recommends a résumé version (26a/26b for Germany, 26c elsewhere, with a "data" variant).
  - It checks the salary against the 2026/2027 EU Blue Card and Dutch HSM / Irish CSEP thresholds.
  - It warns if you already applied to that role.
- **Job radar:** scans Greenhouse, Lever, Ashby, Personio, Recruitee, SmartRecruiters, Workable and Teamtailor boards, plus the Arbeitnow feed.
  - Runs automatically when you open the app and the last scan is over 20 hours old, or on demand.
  - Keeps only roles in your countries, scores them, and lets you save, dismiss or track a lead in one click.
  - The browser does the parsing and scoring; the Worker only relays requests (`/api/relay`) and stores matches. This keeps it within the Workers Free plan's 10 ms CPU limit. Importing a job from its link works the same way.
- **Insights:** a funnel, response time, conversion by source, country, résumé version, German requirement and fit, a weekly goal and streak, and tips drawn from your own data.
- **Companies, Gone cold, Map, Form details:** the existing views. Form details now syncs through D1, so it follows you across devices.
- **Data:** import a CSV export or the old Google Sheet, download or restore a JSON backup, and export a CSV.

## Set up D1 (one time)

```bash
npm install
npx wrangler login
npx wrangler d1 create job-tracker
```

Copy the `database_id` it prints into `wrangler.json` under `d1_databases`. The live deployment uses database `job-tracker` (`a22beb1d-…`, Western Europe).

Applying migrations is optional, because the app creates its tables on first use. To apply them explicitly:

```bash
npx wrangler d1 migrations apply job-tracker --remote
```

Then deploy:

```bash
npm run build && npx wrangler deploy
```

If your host deploys from `.openai/hosting.json` rather than `wrangler.json`, bind the same D1 database there as `DB`.

### Bring your history across

Pick one route. Every route is safe to re-run, and records already in D1 are never duplicated.

- **From a CSV export:** open **Data**, choose **Import CSV**, and upload it. To do it from your terminal instead:

  ```bash
  node scripts/csv-to-d1.mjs applications.csv .private/migration
  ```

  ```bash
  npx wrangler d1 execute job-tracker --remote --file=.private/migration/seed.sql
  ```

  The script also writes `backup.json`, which **Data → Restore from file** accepts. `.private/` is gitignored, so keep personal data there.
- **From Google Sheets:** open **Data** and choose **Import from Google Sheets**. It reads applications, follow-ups, company choices and saved discoveries through the existing Apps Script deployment and leaves the Sheet untouched.

Running the Sheets import after a CSV import **fills in** the URLs, sources, contacts and follow-up notes that the CSV lacked. It matches the same records by company, role and applied date, and never overwrites a field you have already set.

### Settings and secrets

| Name | Where | Purpose |
| --- | --- | --- |
| `DB` | D1 binding in `wrangler.json` | All data |
| `PORTAL_PASSWORD` | `npx wrangler secret put PORTAL_PASSWORD` | **Required.** The portal password; login is disabled until it is set |
| `SESSION_VERSION` | Worker secret (optional) | Change it to sign every browser out without changing the password |
| `APPS_SCRIPT_TOKEN` (and optionally `APPS_SCRIPT_URL`) | Worker secrets | Only for **Import from Google Sheets** |

Target countries, minimum score and remote preference are set in the **Job radar** view.

**Background scans:** `worker/index.ts` has a `scheduled` handler that scans on the server. It needs the Workers Paid plan, because a full scan uses far more than the Free plan's 10 ms CPU. Without the paid plan, it fails with error 1102. On the paid plan, enable it by adding this to `wrangler.json`:

```json
"triggers": { "crons": ["17 6 * * *"] }
```

**Bundesagentur für Arbeit:** the parser is still in `lib/job-sources.ts`, but scans skip it. Since December 2026 the public job-search API answers 403 to its documented key.

## Run locally

```bash
npm run dev
```

Wrangler gives the dev server a local D1, stored in `.wrangler/`. Put `PORTAL_PASSWORD=…` in `.dev.vars` (gitignored) to log in locally. Without a D1 binding, the app shows preview data and says so.

```bash
npm test
```

```bash
npm run lint && npx tsc --noEmit
```

The tests run on Node 22 against an in-memory SQLite stand-in for D1.

## Notes

- Visa thresholds live in `lib/visa.ts`, with sources and effective dates. Check the official pages (make-it-in-germany.com, ind.nl, enterprise.gov.ie) before relying on a number, because they change every January (Ireland: March).
- Job-board parsers follow each provider's public API. A board that changes its format shows an error on its row in **Job radar** and leaves the other boards working.
- The portal uses an HTTP-only 12-hour session cookie. The password, the Apps Script URL and its token stay on the Worker and never reach the browser.
- The briefcase favicon adapts Tabler Icons’ MIT-licensed [Briefcase 2](https://tabler.io/icons/icon/briefcase-2) glyph.
