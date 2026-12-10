// Worker entry: vinext's app handler for HTTP, plus a daily cron that refreshes the job radar.
import app from "vinext/server/app-router-entry";
import { setSettings } from "../lib/db.ts";
import { getDb } from "../lib/env.ts";
import { scanRadar } from "../lib/radar.ts";

async function dailyRadarScan() {
  const db = getDb();
  const report = await scanRadar(db);
  await setSettings(db, { radarLastScan: { ...report, at: new Date().toISOString(), trigger: "cron" } });
  console.log("Daily radar scan", JSON.stringify(report));
}

export default {
  fetch: (request, env, ctx) => app.fetch(request, env as Parameters<typeof app.fetch>[1], ctx),
  async scheduled(_controller: ScheduledController, _env: unknown, ctx: ExecutionContext) {
    ctx.waitUntil(dailyRadarScan());
  },
} satisfies ExportedHandler;
