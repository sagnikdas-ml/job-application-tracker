import { callAppsScript, UPSTREAM_WRITE_TIMEOUT_MS } from "./apps-script";

function dismissedCompanies(result: Awaited<ReturnType<typeof callAppsScript>>): string[] {
  if (result.status !== 200 || !Array.isArray(result.data.dismissed) ||
      !result.data.dismissed.every((key) => typeof key === "string")) {
    throw new Error("Company preferences are unavailable in Google Sheets. Update the existing Apps Script deployment.");
  }
  return result.data.dismissed as string[];
}

export async function readCompanyDecisions() {
  return dismissedCompanies(await callAppsScript({ action: "listCompanyDecisions" }, true));
}

export async function setCompanyDecision(companyKey: string, dismissed: boolean) {
  return dismissedCompanies(await callAppsScript(
    { action: "setCompanyDecision", companyKey, dismissed }, false, UPSTREAM_WRITE_TIMEOUT_MS,
  ));
}
