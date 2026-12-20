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
const started = Date.now();
const report = await runScan(state, (url, init) => fetchText(url, init, 30_000, 60_000_000), radar, (done, total) => {
  if (done === total || done % 10 === 0) console.log(`scanned ${done}/${total}`);
});
await radar({ action: "finishScan", report, trigger: "scheduled" });
console.log(`Done in ${Math.round((Date.now() - started) / 1000)} s: ${report.boardsScanned} boards, ${report.feedsScanned} feeds, ${report.matched} matches, ${report.newLeads} new leads.`);
for (const { source, error } of report.errors) console.log(`  failed: ${source}: ${error}`);
