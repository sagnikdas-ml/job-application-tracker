import { isAuthorized } from "../../../lib/auth";
import { callAppsScript } from "../../../lib/apps-script";

export const dynamic = "force-dynamic";

// Historical discoveries stay in the existing Sheet. This endpoint only reads them.
export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await isAuthorized(request))) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  try {
    const [listing, history] = await Promise.all([
      callAppsScript({ action: "listDiscoveredCompanies" }, true),
      callAppsScript({ action: "listDiscoveryRuns" }, true),
    ]);
    if (listing.status !== 200) throw new Error(String(listing.data.error || "Could not load saved companies"));
    const companies = new Map<string, Record<string, unknown>>();
    const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    for (const entry of Array.isArray(listing.data.companies) ? listing.data.companies : []) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const name = String(item.company || "").trim();
      if (name) companies.set(key(name), item);
    }
    const runs = history.status === 200 && Array.isArray(history.data.runs) ? history.data.runs : [];
    // Older deployments already expose each run with its candidates and saved role results.
    // Load in small batches so this works without a new Apps Script deployment.
    for (let offset = 0; offset < runs.length; offset += 8) {
      const batch = runs.slice(offset, offset + 8) as { runId?: unknown }[];
      const responses = await Promise.allSettled(batch.map((run) => callAppsScript({ action: "getDiscoveryRun", runId: String(run.runId || "") }, true)));
      for (const response of responses) {
        if (response.status !== "fulfilled" || response.value.status !== 200) continue;
        const data = response.value.data;
        const run = data.run && typeof data.run === "object" ? data.run as Record<string, unknown> : {};
        for (const candidate of Array.isArray(run.candidates) ? run.candidates : []) {
          if (!candidate || typeof candidate !== "object") continue;
          const item = candidate as Record<string, unknown>;
          const name = String(item.company || "").trim();
          if (!name) continue;
          const previous = companies.get(key(name)) || {};
          companies.set(key(name), { ...item, ...previous, company: name, country: item.country || previous.country });
        }
        for (const result of Array.isArray(data.results) ? data.results : []) {
          if (!result || typeof result !== "object") continue;
          const item = result as Record<string, unknown>;
          const name = String(item.company || "").trim();
          if (!name) continue;
          const previous = companies.get(key(name)) || {};
          companies.set(key(name), { ...previous, company: name, careerUrl: previous.careerUrl || item.careerUrl, companyContext: previous.companyContext || item.companyContext, roles: previous.roles || item.roles, sources: previous.sources || item.sources, outcome: previous.outcome || item.outcome });
        }
      }
    }
    return Response.json({ companies: [...companies.values()] }, { headers });
  } catch (error) {
    console.error("Could not load saved discoveries", error);
    return Response.json({ error: "Saved discoveries are temporarily unavailable" }, { status: 503, headers });
  }
}
