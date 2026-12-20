# Sagnik’s Job Hunt

A private job-search command centre for a move to Europe. It runs as a Cloudflare Worker and stores everything in **Cloudflare D1**.

## What it does

The app is organised into four spaces plus Settings. Press **⌘K** (or **/**) anywhere to search applications and leads or run a command, and **N** to add an application. It works on a phone too, with a bottom tab bar, and has light and dark themes.

- **Focus:** what needs you today.
  - The week's pace against your goal, conversations in progress, and your reply rate.
  - A queue of interviews, thank-you notes, planned next steps, deadlines, offers and follow-ups. Follow-ups come 7 days after applying, then 14 days after each touch; 5 days in a live conversation; 2 days for an offer. Each item can be done in one click or snoozed.
  - **Gone quiet:** applications with no reply after 30 days. Nudge them, or close them all as *Ghosted* in one click (with undo).
  - The best fresh leads, and an 18-week rhythm of when you applied.
- **Pipeline:** a searchable list beside a detail pane.
  - Filter by Active, In talks, Waiting, Closed or All; by country; and sort by activity, date, fit or company. Dream roles are pinned to the top.
  - The pane has a clickable stage stepper (or keys 1–6), a *Close* menu (rejected, ghosted, withdrew), the next step, and tabs for the activity timeline, drafted emails, interviews, the job description with its fit analysis, and the details.
  - Keys: J/K to move, E to edit, F to search.
- **Add an application:** paste a job link or the job description.
  - It pulls the posting (ATS APIs and schema.org JobPosting) and fills in the fields.
  - It scores fit against your profile, flags German or visa requirements, seniority and missing skills, and recommends a résumé version (26a/26b for Germany, 26c elsewhere, with a "data" variant).
  - It checks the salary against the 2026/2027 EU Blue Card and Dutch HSM / Irish CSEP thresholds, and warns if you already applied to that role.
- **Discover:** new roles, scored.
  - Scans Greenhouse, Lever, Ashby, Personio, Recruitee, SmartRecruiters, Workable and Teamtailor boards, plus the Arbeitnow feed.
  - **Daily scan:** `.github/workflows/daily-scan.yml` runs `scripts/scheduled-scan.mjs` every day at 10:00 Berlin time (and on demand from the Actions tab). It signs in with the `PORTAL_PASSWORD` repository secret, scans every enabled board from GitHub's runner and saves the matches through the app's API, so it works while the app is closed and stays off the Worker's CPU limit.
  - Also searches big employers' career sites (Workday, SAP SuccessFactors, Eightfold and Amazon Jobs) once per search keyword: SAP, BMW, Audi, CARIAD, Siemens, Infineon, Bosch, Deutsche Bank, Microsoft, Amazon, NVIDIA, Salesforce and more. **Sources & filters** has one-click lists: European AI startups, German corporates, European tech and Global tech. Google, Apple, Meta and Mercedes-Benz have no public job feed, so they can't be scanned.
  - The relay only sends POST requests to Workday's job-search API (`*.myworkdayjobs.com`) and Ashby's job-board API (`jobs.ashbyhq.com`, used as a compact fallback for very large boards); everything else is GET. It buffers each response and sends it in one piece, so large boards aren't cut off by the free plan's CPU limit. It runs when you open the app and the last scan is over 20 hours old, or on demand.
  - Triage with A (applied, which opens a prefilled application), S (save) and D (dismiss).
  - A companies shortlist, and **Sources & filters** for the boards, countries, minimum score and remote preference.
  - The browser does the parsing and scoring; the Worker only relays requests (`/api/relay`) and stores matches. This keeps it within the Workers Free plan's 10 ms CPU limit.
- **Progress:** the funnel, weekly pace against your goal, reply time, what gets replies by source, country, résumé, language and fit, and tips drawn from your own data.
- **Settings:** copyable form answers (synced through D1), import from CSV or the old Google Sheet, JSON backup and restore, CSV export, theme, weekly goal and lock.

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

Target countries, minimum score and remote preference are set in **Discover → Sources & filters**.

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
- Job-board parsers follow each provider's public API. A board that changes its format shows an error on its row in **Discover → Sources & filters** and leaves the other boards working.
- The portal uses an HTTP-only 12-hour session cookie. The password, the Apps Script URL and its token stay on the Worker and never reach the browser.
- The briefcase favicon adapts Tabler Icons’ MIT-licensed [Briefcase 2](https://tabler.io/icons/icon/briefcase-2) glyph.
