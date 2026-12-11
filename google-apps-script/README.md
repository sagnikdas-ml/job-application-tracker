# Google Sheets setup (legacy)

> The app now runs on Cloudflare D1 (see the main README). Keep this deployment only until you have imported your history.

1. Create or open the Google Sheet that should store the job tracker.
2. Open **Extensions → Apps Script**.
3. Replace `Code.gs` with the contents of this folder's `Code.gs`.
4. In **Project Settings**, enable “Show `appsscript.json` manifest file” and replace it with this folder's manifest.
5. Run `setup()` once and approve the Sheets permissions. It creates the tracker tabs plus `CandidateProfile`, `DiscoveryRuns`, and `DiscoveryResults` for persistent job discovery data.
6. Choose **Deploy → New deployment → Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
7. Copy the `/exec` URL into the Cloudflare Worker environment as `APPS_SCRIPT_URL`.
8. Set the Worker secret `APPS_SCRIPT_TOKEN` to the script's API token (`npx wrangler secret put APPS_SCRIPT_TOKEN`; change it with `setApiToken("another-token")`).

For daily email reminders, put your email in the generated **Settings** sheet and run `setupDailyReminderTrigger()` once. The script emails you around 09:00 when an active application has not been followed up for 14 days.

The browser never talks to Apps Script directly. The password-protected Cloudflare Worker endpoint proxies the request and keeps the Apps Script URL/token out of the client bundle.

## Updating an already-deployed script

When you change `Code.gs` after it's already deployed (e.g. adding a new allowed status), don't create a new deployment — that generates a different `/exec` URL that won't match `APPS_SCRIPT_URL` in `lib/apps-script.ts`. Instead:

1. Paste the updated `Code.gs` into the same Apps Script project.
2. **Deploy → Manage deployments**.
3. Click the pencil/edit icon on the existing active deployment.
4. Set **Version** to **New version**, then **Deploy**.

This keeps the same URL and token, so nothing in the Worker needs to change.

Company preferences are stored in a `CompanyDecisions` tab in this same Google Sheet. The existing `DiscoveryRuns` and `DiscoveryResults` tabs remain available for historical company research through the current Apps Script actions. The tracker now stores its data in Cloudflare D1. This script is only needed for the one-time **Data → Import from Google Sheets** migration; after that the Sheet can be kept as an archive.
