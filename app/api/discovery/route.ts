import { isAuthorized } from "../../../lib/auth";
import { callAppsScript } from "../../../lib/apps-script";
import { CompanyResult, DiscoveryRun, discoverCompanyLeads, INITIAL_CANDIDATE_PROFILE, processCompany } from "../../../lib/discovery";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };
type ApiResponse = { ok?: boolean; run?: DiscoveryRun | null; runs?: Partial<DiscoveryRun>[]; results?: CompanyResult[]; profile?: Record<string, unknown> | null; companies?: { company?: unknown }[]; error?: string };

async function sheets(payload: Record<string, unknown>) {
  const response = await callAppsScript(payload, false, 25_000);
  if (response.status !== 200) throw new Error(String(response.data.error || "Google Sheets could not save discovery data"));
  return response.data as ApiResponse;
}

export async function GET(request: Request) {
  if (!(await isAuthorized(request))) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  try {
    const runId = new URL(request.url).searchParams.get("runId") || "";
    const [data, history] = await Promise.all([
      sheets({ action: "getDiscoveryRun", runId }),
      sheets({ action: "listDiscoveryRuns" }),
    ]);
    return Response.json({ run: data.run || null, results: data.results || [], runs: history.runs || [] }, { headers });
  } catch (error) {
    console.error("Could not load discovery data", error);
    return Response.json({ error: error instanceof Error ? error.message : "Could not load discovery data" }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  if (!(await isAuthorized(request))) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  let body: { action?: unknown; runId?: unknown };
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request" }, { status: 400, headers }); }

  try {
    if (body.action === "start") {
      let profile = (await sheets({ action: "getCandidateProfile" })).profile;
      if (!profile) profile = (await sheets({ action: "saveCandidateProfile", profile: INITIAL_CANDIDATE_PROFILE })).profile || INITIAL_CANDIDATE_PROFILE as unknown as Record<string, unknown>;
      const history = await sheets({ action: "listDiscoveredCompanies" });
      const previouslyDiscovered = Array.isArray(history.companies)
        ? history.companies.map((entry) => String(entry.company || "")).filter(Boolean)
        : [];
      const { candidates, sourceNotes } = await discoverCompanyLeads(profile as typeof INITIAL_CANDIDATE_PROFILE, previouslyDiscovered);
      const now = new Date().toISOString();
      const run: DiscoveryRun = {
        runId: crypto.randomUUID(), status: candidates.length ? "running" : "complete", startedAt: now, updatedAt: now,
        processed: 0, total: candidates.length, phase: candidates.length ? "Employer search complete; preparing careers checks" : "No companies returned by employer search",
        estimateSeconds: candidates.length * 18, candidates, sourceNotes,
      };
      await sheets({ action: "saveDiscoveryRun", run });
      const data = await sheets({ action: "getDiscoveryRun", runId: run.runId });
      return Response.json({ run: data.run || run, results: data.results || [] }, { headers });
    }

    if (body.action === "advance" && typeof body.runId === "string") {
      const current = await sheets({ action: "getDiscoveryRun", runId: body.runId });
      const run = current.run;
      if (!run) return Response.json({ error: "Discovery run not found" }, { status: 404, headers });
      if (run.status !== "running") return Response.json({ run, results: current.results || [] }, { headers });
      const candidate = run.candidates[run.processed];
      if (!candidate) {
        run.status = "complete"; run.phase = "Discovery complete"; run.updatedAt = new Date().toISOString(); run.estimateSeconds = 0;
        await sheets({ action: "saveDiscoveryRun", run });
        const data = await sheets({ action: "getDiscoveryRun", runId: run.runId });
        return Response.json({ run: data.run || run, results: data.results || [] }, { headers });
      }

      const started = Date.now();
      run.phase = `Exploring ${candidate.company}'s careers portal`;
      run.updatedAt = new Date().toISOString();
      await sheets({ action: "saveDiscoveryRun", run });
      let profile = (await sheets({ action: "getCandidateProfile" })).profile;
      if (!profile) profile = INITIAL_CANDIDATE_PROFILE as unknown as Record<string, unknown>;
      let result: CompanyResult;
      try {
        result = await processCompany(run.runId, candidate, profile as typeof INITIAL_CANDIDATE_PROFILE);
      } catch (error) {
        result = { runId: run.runId, company: candidate.company, country: candidate.country, careerUrl: candidate.careerUrl || candidate.companyUrl || "", glassdoorUrl: `https://www.glassdoor.com/Search/results.htm?keyword=${encodeURIComponent(candidate.company)}`, companyContext: "Could not complete career-site exploration during this run.", roles: [], sources: candidate.sources, exploredAt: new Date().toISOString(), outcome: "Exploration failed", warning: error instanceof Error ? error.message : "Unknown exploration error" };
      }
      await sheets({ action: "saveDiscoveryResult", result });
      const results = [...(current.results || []), result];
      run.processed += 1;
      run.updatedAt = new Date().toISOString();
      const elapsedPerCompany = (Date.now() - started) / 1000;
      const previousAverage = run.processed > 1 ? (run.estimateSeconds / Math.max(1, run.total - (run.processed - 1))) : elapsedPerCompany;
      const average = run.processed === 1 ? elapsedPerCompany : (previousAverage * (run.processed - 1) + elapsedPerCompany) / run.processed;
      run.estimateSeconds = Math.ceil(Math.max(0, run.total - run.processed) * Math.max(4, average));
      if (run.processed >= run.total) { run.status = "complete"; run.phase = "Discovery complete"; run.estimateSeconds = 0; }
      else run.phase = `Explored ${candidate.company}; ${run.total - run.processed} companies remaining`;
      if (result.warning && !run.warning) run.warning = result.warning;
      await sheets({ action: "saveDiscoveryRun", run });
      return Response.json({ run, results }, { headers });
    }

    return Response.json({ error: "Unsupported discovery action" }, { status: 400, headers });
  } catch (error) {
    console.error("Discovery request failed", error);
    return Response.json({ error: error instanceof Error ? error.message : "Discovery request failed" }, { status: 503, headers });
  }
}
