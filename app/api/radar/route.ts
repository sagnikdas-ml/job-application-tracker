import { handle, json, readJson } from "../../../lib/api";
import { deleteBoard, getSettings, listBoards, listLeads, setLeadState, setSettings, upsertBoard } from "../../../lib/db";
import { detectBoard, PROVIDERS, SUGGESTED_BOARDS, type Provider } from "../../../lib/job-sources";
import { radarSettings, scanRadar } from "../../../lib/radar";

export const dynamic = "force-dynamic";

async function state(db: Parameters<typeof listBoards>[0]) {
  const settings = await getSettings(db);
  return { leads: await listLeads(db), boards: await listBoards(db), settings: radarSettings(settings.radar), lastScan: settings.radarLastScan || null, suggested: SUGGESTED_BOARDS.length };
}

export async function GET(request: Request) {
  return handle(request, "Loading job radar", async (db) => json(await state(db)));
}

export async function POST(request: Request) {
  return handle(request, "Job radar", async (db) => {
    const body = await readJson(request);
    if (!body) return json({ error: "Invalid request" }, 400);
    switch (body.action) {
      case "scan": {
        const report = await scanRadar(db);
        await setSettings(db, { radarLastScan: { ...report, at: new Date().toISOString() } });
        return json({ ...(await state(db)), report });
      }
      case "addBoard": {
        const detected = typeof body.url === "string" ? detectBoard(body.url) : null;
        const provider = (detected?.provider || body.provider) as Provider;
        const slug = String(detected?.slug || body.slug || "").trim();
        if (!PROVIDERS.includes(provider) || !slug) return json({ error: "Paste a careers link from Ashby, Greenhouse, Lever, Personio, Recruitee, SmartRecruiters, Workable or Teamtailor" }, 400);
        await upsertBoard(db, { company: String(body.company || "").trim() || slug, provider, slug });
        return json(await state(db));
      }
      case "seedSuggested":
        for (const board of SUGGESTED_BOARDS) await upsertBoard(db, board);
        return json(await state(db));
      case "toggleBoard": {
        const board = (await listBoards(db)).find((entry) => entry.id === body.id);
        if (board) await upsertBoard(db, { ...board, enabled: !board.enabled });
        return json(await state(db));
      }
      case "removeBoard":
        await deleteBoard(db, String(body.id || ""));
        return json(await state(db));
      case "setLead": {
        const leadState = String(body.state || "");
        if (!["new", "saved", "dismissed", "applied"].includes(leadState)) return json({ error: "Invalid lead state" }, 400);
        await setLeadState(db, String(body.id || ""), leadState as "new", String(body.applicationId || ""));
        return json(await state(db));
      }
      case "saveSettings":
        await setSettings(db, { radar: radarSettings(body.settings) });
        return json(await state(db));
      default:
        return json({ error: "Unsupported action" }, 400);
    }
  });
}
