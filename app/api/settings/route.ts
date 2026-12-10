import { handle, json, readJson } from "../../../lib/api";
import { getSettings, setSettings } from "../../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handle(request, "Loading settings", async (db) => json({ settings: await getSettings(db) }));
}

/** Merges the given keys into settings (weekly goal, form details, radar filters, …). */
export async function POST(request: Request) {
  return handle(request, "Saving settings", async (db) => {
    const body = await readJson(request);
    if (!body || typeof body.settings !== "object" || !body.settings) return json({ error: "Invalid settings" }, 400);
    return json({ settings: await setSettings(db, body.settings as Record<string, unknown>) });
  });
}
