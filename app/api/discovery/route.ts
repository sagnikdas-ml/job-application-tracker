import { handle, json } from "../../../lib/api";
import { listDiscoveredCompanies } from "../../../lib/db";

export const dynamic = "force-dynamic";

// Earlier company research, imported once from the Sheet's DiscoveryRuns/DiscoveryResults tabs.
export async function GET(request: Request) {
  return handle(request, "Loading saved discoveries", async (db) => json({ companies: await listDiscoveredCompanies(db) }));
}
