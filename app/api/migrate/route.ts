import { handle, json } from "../../../lib/api";
import { readSheetSnapshot } from "../../../lib/apps-script";
import { importSnapshot } from "../../../lib/db";

export const dynamic = "force-dynamic";

/** One-time (and safely repeatable) import of everything in the legacy Google Sheet into D1. */
export async function POST(request: Request) {
  return handle(request, "Google Sheets import", async (db) => {
    let sheet;
    try { sheet = await readSheetSnapshot(); }
    catch (error) { return json({ error: error instanceof Error ? error.message : "Could not reach Google Sheets" }, 502); }
    const report = await importSnapshot(db, sheet.snapshot);
    return json({ report, warnings: sheet.warnings, sheetApplications: sheet.snapshot.applications.length });
  });
}
