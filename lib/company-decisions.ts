import { env } from "cloudflare:workers";

type DecisionRow = { company_key: string; decision: string };

function database(): D1Database {
  const binding = (env as unknown as { DB?: D1Database }).DB;
  if (!binding) throw new Error("Company preferences storage is unavailable");
  return binding;
}

export async function readCompanyDecisions() {
  const result = await database().prepare("SELECT company_key, decision FROM company_decisions WHERE decision = ?")
    .bind("no-relevant-roles").all<DecisionRow>();
  return result.results.map((row) => row.company_key);
}

export async function setCompanyDecision(companyKey: string, dismissed: boolean) {
  if (dismissed) {
    await database().prepare("INSERT INTO company_decisions (company_key, decision, updated_at) VALUES (?, ?, ?) ON CONFLICT(company_key) DO UPDATE SET decision = excluded.decision, updated_at = excluded.updated_at")
      .bind(companyKey, "no-relevant-roles", new Date().toISOString()).run();
  } else {
    await database().prepare("DELETE FROM company_decisions WHERE company_key = ?").bind(companyKey).run();
  }
}
