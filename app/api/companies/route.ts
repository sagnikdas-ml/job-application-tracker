import { isAuthorized } from "../../../lib/auth";
import { COMPANY_CATALOG, normalizeCompanyName } from "../../../lib/company-catalog";
import { readCompanyDecisions, setCompanyDecision } from "../../../lib/company-decisions";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  if (!(await isAuthorized(request))) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  try {
    return Response.json({ dismissed: await readCompanyDecisions() }, { headers });
  } catch (error) {
    console.error("Could not read company decisions", error);
    return Response.json({ error: "Company preferences are unavailable. Try again shortly." }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  if (!(await isAuthorized(request))) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  let body: { company?: unknown; dismissed?: unknown };
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request" }, { status: 400, headers }); }
  const key = typeof body.company === "string" ? normalizeCompanyName(body.company) : "";
  const company = COMPANY_CATALOG.find((entry) => normalizeCompanyName(entry.name) === key);
  if (!company || typeof body.dismissed !== "boolean") return Response.json({ error: "Invalid company decision" }, { status: 400, headers });
  try {
    await setCompanyDecision(key, body.dismissed);
    return Response.json({ dismissed: await readCompanyDecisions() }, { headers });
  } catch (error) {
    console.error("Could not save company decision", error);
    return Response.json({ error: "Could not save your choice. Try again." }, { status: 503, headers });
  }
}
