# Sagnik’s Job Hunt

A private, Cloudflare Worker-compatible job application portal styled to match the visual language of [sagnikdas.com](https://sagnikdas.com): pale sky surfaces, indigo/cyan accents, editorial headings, compact mono labels, and playful motion.

## What it tracks

- Company, position, city, work mode, source, job URL, salary range, contact details, notes, and status
- An application timestamp created automatically by Google Apps Script
- Status changes from Applied through interview stages, offer/selected, rejected, or withdrawn
- Follow-up history, last follow-up date, and the next 14-day follow-up date
- Applications by German city on a map and totals per company
- In-app and browser reminders after 14 quiet days
- Optional daily reminder emails from Apps Script

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

The fixed fallback portal password is stored in the Worker-only auth module as requested. The portal uses an HTTP-only 12-hour session cookie; the password is not included in the browser JavaScript bundle.

Without `APPS_SCRIPT_URL`, the portal opens with clearly labelled preview data. Add/update/status/follow-up interactions still work for the current preview session, but durable storage starts once Apps Script is connected.

## Connect Google Sheets

Follow [google-apps-script/README.md](google-apps-script/README.md). Add these Worker environment values after deploying the Apps Script Web App:

```dotenv
APPS_SCRIPT_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
APPS_SCRIPT_TOKEN=***REMOVED***
PORTAL_PASSWORD=***REMOVED***
```

The browser calls same-origin `/api/jobs`. The Worker checks the password session, then calls Apps Script with its private URL/token. This avoids browser CORS problems and does not expose the Sheets endpoint in the client bundle.

## Production

```bash
npm run build
```

The Vinext/Vite output is Cloudflare Worker-compatible ESM. Configure the three environment values above in the hosting environment before publishing for live Sheet storage.
