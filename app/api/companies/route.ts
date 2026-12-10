import { handle, json, readJson } from "../../../lib/api";
import { normalizeCompanyName } from "../../../lib/company-catalog";
import { listDismissedCompanies, setCompanyDecision } from "../../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handle(request, "Loading company choices", async (db) => json({ dismissed: await listDismissedCompanies(db) }));
}

export async function POST(request: Request) {
  return handle(request, "Saving company choice", async (db) => {
    const body = await readJson(request);
    const key = typeof body?.company === "string" ? normalizeCompanyName(body.company) : "";
    if (!key || key.length > 200 || typeof body?.dismissed !== "boolean") return json({ error: "Invalid company decision" }, 400);
    return json({ dismissed: await setCompanyDecision(db, key, body.dismissed) });
  });
}
