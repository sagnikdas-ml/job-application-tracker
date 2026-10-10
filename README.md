# Sagnik’s Job Hunt

A private, Cloudflare Worker-compatible job application portal styled to match the visual language of [sagnikdas.com](https://sagnikdas.com): pale sky surfaces, indigo/cyan accents, editorial headings, compact mono labels, and playful motion.

## What it tracks

- Company, position, city, work mode, source, job URL, salary range, contact details, notes, and status
- An application timestamp created automatically by Google Apps Script
- Status changes from Applied through interview stages, offer/selected, rejected, or withdrawn
- Follow-up history, last follow-up date, and the next 14-day follow-up date
- Applications by German and Irish city on switchable country maps, plus totals per company
- In-app and browser reminders after 14 quiet days
- Optional daily reminder emails from Apps Script

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

The fixed fallback portal password is stored in the Worker-only auth module as requested. The portal uses an HTTP-only 12-hour session cookie; the password is not included in the browser JavaScript bundle.

The Apps Script deployment URL and its API token are stored only in the Worker-side route. They are never sent to the browser or placed in a public URL.

## Connect Google Sheets

Follow [google-apps-script/README.md](google-apps-script/README.md). The current Apps Script deployment is already connected in the private Worker source, so Cloudflare runtime or build variables are not required.

The browser calls same-origin `/api/jobs`. The Worker checks the password session, then calls Apps Script with its server-only URL/token. This avoids browser CORS problems and does not expose the Sheets endpoint in the client bundle.

## Production

```bash
npm run build
```

The Vinext/Vite output is Cloudflare Worker-compatible ESM. No Cloudflare variables are required for the current fixed-password setup.

Applications, follow-ups, and company preferences are stored in the existing Google Sheet. Company preferences use a `CompanyDecisions` tab, created automatically by the updated Apps Script. Update the existing Apps Script deployment using [these instructions](google-apps-script/README.md#updating-an-already-deployed-script) before using company preferences. Cloudflare stores the application code and serves the authenticated API; it needs no D1, KV, or R2 storage bindings.

The briefcase favicon adapts Tabler Icons’ MIT-licensed [Briefcase 2](https://tabler.io/icons/icon/briefcase-2) glyph to the portal palette.
