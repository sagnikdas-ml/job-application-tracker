# Google Sheets setup

1. Create or open the Google Sheet that should store the job tracker.
2. Open **Extensions → Apps Script**.
3. Replace `Code.gs` with the contents of this folder's `Code.gs`.
4. In **Project Settings**, enable “Show `appsscript.json` manifest file” and replace it with this folder's manifest.
5. Run `setup()` once and approve the Sheets permissions.
6. Choose **Deploy → New deployment → Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
7. Copy the `/exec` URL into the Cloudflare Worker environment as `APPS_SCRIPT_URL`.
8. Set `APPS_SCRIPT_TOKEN` to `***REMOVED***` (or call `setApiToken("another-token")` and use that value in Cloudflare).

For daily email reminders, put your email in the generated **Settings** sheet and run `setupDailyReminderTrigger()` once. The script emails you around 09:00 when an active application has not been followed up for 14 days.

The browser never talks to Apps Script directly. The password-protected Cloudflare Worker endpoint proxies the request and keeps the Apps Script URL/token out of the client bundle.
