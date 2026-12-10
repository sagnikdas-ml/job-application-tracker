import { handle, json, readJson } from "../../../lib/api";
import { exportSnapshot, importSnapshot, type Snapshot } from "../../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handle(request, "Exporting backup", async (db) => {
    const snapshot = await exportSnapshot(db);
    return json(snapshot, 200, { "Content-Disposition": `attachment; filename="job-tracker-backup-${new Date().toISOString().slice(0, 10)}.json"` });
  });
}

/** Restores a backup by merging: records whose id already exists are left untouched. */
export async function POST(request: Request) {
  return handle(request, "Restoring backup", async (db) => {
    const body = await readJson(request);
    if (!body || !Array.isArray(body.applications)) return json({ error: "That file is not a job tracker backup" }, 400);
    return json({ report: await importSnapshot(db, body as Snapshot) });
  });
}
