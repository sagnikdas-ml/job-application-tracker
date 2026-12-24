// Worker entry: vinext's app handler for HTTP, plus a timer that starts the daily job scan on GitHub Actions.
// GitHub's own schedule often starts hours late or not at all, while Cloudflare's cron fires on the minute.
// The scan itself runs on GitHub (the Worker's CPU limit is too small for it); this only presses "Run workflow".
import app from "vinext/server/app-router-entry";
import { setSettings } from "../lib/db.ts";
import { getDb } from "../lib/env.ts";

const REPO = "sagnikdas-ml/job-application-tracker";
const WORKFLOW = "daily-scan.yml";

/** Hour of the day in Berlin, so the two UTC crons (08:00 and 09:00) act only at 10:00 Berlin, summer or winter. */
export function berlinHour(time: Date) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", hourCycle: "h23" }).format(time));
}

async function startDailyScan(token: string, scheduledTime: number) {
  if (berlinHour(new Date(scheduledTime)) !== 10) return;
  const note = (message: string) => setSettings(getDb(), { scanTimer: { at: new Date().toISOString(), message } }).catch(() => undefined);
  if (!token) { console.log("Daily scan timer: the GITHUB_DISPATCH_TOKEN secret is not set, so GitHub's own schedule is used."); await note("No GitHub token set"); return; }
  const response = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "job-tracker-timer", "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "main" }),
  });
  const message = response.ok ? "Started the daily scan" : `GitHub answered HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`;
  console.log(`Daily scan timer: ${message}`);
  await note(message);
}

export default {
  fetch: (request, env, ctx) => app.fetch(request, env as Parameters<typeof app.fetch>[1], ctx),
  async scheduled(controller: ScheduledController, env: unknown, ctx: ExecutionContext) {
    const token = (env as { GITHUB_DISPATCH_TOKEN?: string }).GITHUB_DISPATCH_TOKEN || "";
    ctx.waitUntil(startDailyScan(token, controller.scheduledTime));
  },
} satisfies ExportedHandler;
