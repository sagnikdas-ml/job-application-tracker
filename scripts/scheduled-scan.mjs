// Daily job-radar scan, run by .github/workflows/daily-scan.yml (or by hand: PORTAL_PASSWORD=… node scripts/scheduled-scan.mjs).
// It signs in to the app, reads the enabled boards and filters, fetches and scores every board here, and saves
// the matches through the app's API, exactly like "Scan now" in the browser. The Worker only stores results.
import { fetchText } from "../lib/job-sources.ts";
import { runScan } from "../lib/scan-run.ts";

const base = (process.env.APP_URL || "https://jobtracker.sagnikdas.com").replace(/\/+$/, "");
const password = process.env.PORTAL_PASSWORD;
if (!password) { console.log("::warning::The PORTAL_PASSWORD repository secret is not set, so the daily scan was skipped."); process.exit(0); }

const login = await fetch(`${base}/api/auth`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
if (!login.ok) { console.error(`Login failed: HTTP ${login.status}`); process.exit(1); }
const cookie = (login.headers.getSetCookie?.() || [login.headers.get("set-cookie") || ""]).map((value) => value.split(";")[0]).filter(Boolean).join("; ");

async function radar(body) {
  const response = await fetch(`${base}/api/radar`, body === undefined
    ? { headers: { Cookie: cookie } }
    : { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}

const state = await radar();

// Scheduled runs: scan once a day, on the first trigger after 09:45 Berlin time. A run started by hand always scans.
if (process.env.TRIGGER === "schedule") {
  const berlin = (time) => Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(time).map((part) => [part.type, part.value]));
  const now = berlin(new Date());
  const today = `${now.year}-${now.month}-${now.day}`;
  const last = state.lastScan?.trigger === "scheduled" && state.lastScan.at ? berlin(new Date(state.lastScan.at)) : null;
  if (Number(now.hour) * 60 + Number(now.minute) < 9 * 60 + 45) { console.log(`Berlin time is ${now.hour}:${now.minute}; the daily scan waits for a trigger after 09:45.`); process.exit(0); }
  if (last && `${last.year}-${last.month}-${last.day}` === today) { console.log(`Today's scan already ran at ${last.hour}:${last.minute} Berlin time.`); process.exit(0); }
}
const started = Date.now();
const report = await runScan(state, (url, init) => fetchText(url, init, 30_000, 60_000_000), radar, (done, total) => {
  if (done === total || done % 10 === 0) console.log(`scanned ${done}/${total}`);
});
await radar({ action: "finishScan", report, trigger: "scheduled" });
console.log(`Done in ${Math.round((Date.now() - started) / 1000)} s: ${report.boardsScanned} boards, ${report.feedsScanned} feeds, ${report.matched} matches, ${report.newLeads} new leads.`);
for (const { source, error } of report.errors) console.log(`  failed: ${source}: ${error}`);
