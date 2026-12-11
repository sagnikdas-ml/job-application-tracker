import { getEnvString } from "./env.ts";

// Google Apps Script is now only used by the one-time Sheets → D1 migration.
// The token comes only from the APPS_SCRIPT_TOKEN secret; APPS_SCRIPT_URL may override the deployment URL.
const LEGACY_APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwHpFp28rOzpnAzj1ekaFcXlnK3ueNXnz9mTQZ-sj4OJvIpRQcZ_1N_fVijKSSJOKC8qA/exec";

export type UpstreamResult = { data: Record<string, unknown>; status: number };

export async function callAppsScript(payload: Record<string, unknown>, timeoutMs = 30_000, attempts = 2): Promise<UpstreamResult> {
  const url = getEnvString("APPS_SCRIPT_URL") || LEGACY_APPS_SCRIPT_URL;
  const token = getEnvString("APPS_SCRIPT_TOKEN");
  if (!token) throw new Error("Set the APPS_SCRIPT_TOKEN secret to import from Google Sheets");
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const upstream = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify({ ...payload, token }),
        redirect: "follow",
        cache: "no-store",
        signal: controller.signal,
      });
      const data = JSON.parse(await upstream.text()) as Record<string, unknown>;
      return { data, status: upstream.ok && data.ok !== false ? 200 : 502 };
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError;
}

const companyKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const asRecord = (value: unknown) => (value && typeof value === "object" ? value as Record<string, unknown> : null);

/** Reads everything the legacy Sheet holds, in the shape importSnapshot expects. */
export async function readSheetSnapshot() {
  const [list, decisions, discovered, runs] = await Promise.allSettled([
    callAppsScript({ action: "list" }),
    callAppsScript({ action: "listCompanyDecisions" }),
    callAppsScript({ action: "listDiscoveredCompanies" }),
    callAppsScript({ action: "listDiscoveryRuns" }),
  ]);
  if (list.status !== "fulfilled" || list.value.status !== 200 || !Array.isArray(list.value.data.applications)) {
    const reason = list.status === "fulfilled" ? String(list.value.data.error || "unexpected response") : String(list.reason);
    throw new Error(`Google Sheets did not return applications (${reason})`);
  }
  const warnings: string[] = [];
  let dismissed: string[] = [];
  if (decisions.status === "fulfilled" && Array.isArray(decisions.value.data.dismissed)) dismissed = decisions.value.data.dismissed.filter((key): key is string => typeof key === "string");
  else warnings.push("Company preferences were not available");

  const companies = new Map<string, Record<string, unknown>>();
  if (discovered.status === "fulfilled" && Array.isArray(discovered.value.data.companies)) {
    for (const entry of discovered.value.data.companies) {
      const item = asRecord(entry);
      const name = String(item?.company || "").trim();
      if (item && name) companies.set(companyKey(name), item);
    }
  } else warnings.push("Saved discoveries were not available");

  // Older deployments expose each discovery run with its candidates and role results.
  const runList = runs.status === "fulfilled" && Array.isArray(runs.value.data.runs) ? runs.value.data.runs.slice(0, 40) as { runId?: unknown }[] : [];
  for (let offset = 0; offset < runList.length; offset += 8) {
    const responses = await Promise.allSettled(runList.slice(offset, offset + 8).map((run) => callAppsScript({ action: "getDiscoveryRun", runId: String(run.runId || "") }, 20_000, 1)));
    for (const response of responses) {
      if (response.status !== "fulfilled" || response.value.status !== 200) continue;
      const data = response.value.data;
      const run = asRecord(data.run) || {};
      for (const candidate of Array.isArray(run.candidates) ? run.candidates : []) {
        const item = asRecord(candidate);
        const name = String(item?.company || "").trim();
        if (!item || !name) continue;
        const previous = companies.get(companyKey(name)) || {};
        companies.set(companyKey(name), { ...item, ...previous, company: name, country: item.country || previous.country });
      }
      for (const result of Array.isArray(data.results) ? data.results : []) {
        const item = asRecord(result);
        const name = String(item?.company || "").trim();
        if (!item || !name) continue;
        const previous = companies.get(companyKey(name)) || {};
        companies.set(companyKey(name), { ...previous, company: name, careerUrl: previous.careerUrl || item.careerUrl, companyContext: previous.companyContext || item.companyContext, roles: previous.roles || item.roles, sources: previous.sources || item.sources, outcome: previous.outcome || item.outcome });
      }
    }
  }
  return {
    snapshot: { applications: list.value.data.applications as Record<string, unknown>[], dismissedCompanies: dismissed, discoveredCompanies: [...companies.values()] },
    warnings,
  };
}
