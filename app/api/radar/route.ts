import { handle, json, readJson } from "../../../lib/api";
import { deleteBoard, getSettings, listBoards, listLeads, markBoardScanned, setLeadState, setSettings, upsertBoard, upsertLeads } from "../../../lib/db";
import { BOARD_GROUPS, detectBoard, PROVIDERS, SUGGESTED_BOARDS, type Provider } from "../../../lib/job-sources";
import { cleanContact, FUNDING_PROVIDER, fundingSettings, isFundingLeadId, SUGGESTED_FUNDING_FEEDS, type StartupContact } from "../../../lib/funding";
import { DAAD_PHD_FEED, FUNDED_PHD_COUNTRIES, UNIVERSITY_PHD_SOURCES, isPhdLeadId, phdSettings, SUGGESTED_PHD_FEEDS } from "../../../lib/phd";
import { radarSettings, scanRadar } from "../../../lib/radar";

export const dynamic = "force-dynamic";

async function state(db: Parameters<typeof listBoards>[0]) {
  let settings = await getSettings(db);
  // DAAD PhDGermany is added once for everyone; removing it afterwards sticks.
  if (!settings.phdDaadAdded) {
    await upsertBoard(db, { company: DAAD_PHD_FEED.name, provider: "feed", slug: DAAD_PHD_FEED.url });
    settings = await setSettings(db, { phdDaadAdded: true });
  }
  // Dec 2026: PhD search moved to well-funded countries (Germany, Switzerland, US…) with Max Planck, Helmholtz and
  // Nature Careers as sources. Applied once; the old default ("Anywhere in Europe") is replaced, a custom choice is kept.
  if (!settings.phdFundedCountries) {
    for (const feed of SUGGESTED_PHD_FEEDS) await upsertBoard(db, { company: feed.name, provider: "feed", slug: feed.url });
    const current = phdSettings(settings.phd);
    const oldDefault = current.countries.length === 1 && current.countries[0] === "Europe";
    settings = await setSettings(db, { phdFundedCountries: true, ...(oldDefault ? { phd: { ...current, countries: FUNDED_PHD_COUNTRIES } } : {}) });
  }
  // PhDFinder carries many DAAD adverts, which DAAD itself refuses to automated requests (Dec 2026).
  if (!settings.phdFinderAdded) {
    await upsertBoard(db, { company: "PhDFinder (many DAAD adverts)", provider: "feed", slug: "https://phdfinder.com/feed/" });
    settings = await setSettings(db, { phdFinderAdded: true });
  }
  // Top German and Swiss universities (Dec 2026), added once.
  if (!settings.phdUniversitiesAdded) {
    for (const feed of UNIVERSITY_PHD_SOURCES) await upsertBoard(db, { company: feed.name, provider: "feed", slug: feed.url });
    settings = await setSettings(db, { phdUniversitiesAdded: true });
  }
  // The funding news feeds are added once too.
  if (!settings.fundingFeedsAdded) {
    for (const feed of SUGGESTED_FUNDING_FEEDS) await upsertBoard(db, { company: feed.name, provider: FUNDING_PROVIDER, slug: feed.url });
    settings = await setSettings(db, { fundingFeedsAdded: true });
  }
  const allBoards = await listBoards(db);
  const boards = allBoards.filter((board) => board.provider !== "feed" && board.provider !== FUNDING_PROVIDER);
  const have = new Set(allBoards.map((board) => board.id));
  const suggested = BOARD_GROUPS.map((group) => {
    const list = SUGGESTED_BOARDS.filter((board) => board.group === group);
    return { group, total: list.length, missing: list.filter((board) => !have.has(`${board.provider}:${board.slug}`.toLowerCase())).map((board) => board.company) };
  });
  const leads = await listLeads(db);
  const phdFeeds = allBoards.filter((board) => board.provider === "feed");
  const phd = phdSettings(settings.phd);
  return {
    leads: leads.filter((lead) => !isPhdLeadId(lead.id) && !isFundingLeadId(lead.id)), boards, settings: radarSettings(settings.radar), lastScan: settings.radarLastScan || null, phdLastScan: settings.phdLastScan || null, suggested,
    // PhD positions: their own leads (ids "phd:…"), feeds and filters, scanned in the same pass as jobs.
    phdLeads: leads.filter((lead) => isPhdLeadId(lead.id) && (!phd.fundedOnly || lead.state !== "new" || lead.visaSignal === "Funded")), phdFeeds, phd,
    phdSuggested: SUGGESTED_PHD_FEEDS.filter((feed) => !have.has(`feed:${feed.url}`.toLowerCase())).length,
    // Funding radar: German startups that recently raised money, with the job board and emails found for each.
    fundingLeads: leads.filter((lead) => isFundingLeadId(lead.id)), fundingFeeds: allBoards.filter((board) => board.provider === FUNDING_PROVIDER),
    funding: fundingSettings(settings.funding), fundingContacts: (settings.fundingContacts || {}) as Record<string, StartupContact>, fundingLastScan: settings.fundingLastScan || null,
    fundingSuggested: SUGGESTED_FUNDING_FEEDS.filter((feed) => !have.has(`${FUNDING_PROVIDER}:${feed.url}`.toLowerCase())).length,
  };
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

function cleanLead(input: unknown) {
  const lead = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const id = text(lead.id, 300);
  const title = text(lead.title, 300);
  if (!id || !title) return null;
  const url = text(lead.url, 2000);
  return {
    id, title, provider: text(lead.provider, 40), company: text(lead.company, 200), location: text(lead.location, 300), country: text(lead.country, 80),
    url: /^https?:\/\//i.test(url) ? url : "", postedAt: text(lead.postedAt, 40), snippet: text(lead.snippet, 600),
    fitScore: Math.max(0, Math.min(100, Math.round(Number(lead.fitScore) || 0))), visaSignal: text(lead.visaSignal, 60), languageSignal: text(lead.languageSignal, 60),
  };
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
      case "saveBoardScan": {
        // Results of a scan run in the browser (see app/ui/radar-scan.ts): only light writes happen here.
        const leads = (Array.isArray(body.leads) ? body.leads : []).slice(0, 300).map(cleanLead).filter((lead): lead is NonNullable<typeof lead> => lead !== null);
        if (typeof body.boardId === "string" && body.boardId) await markBoardScanned(db, body.boardId, String(body.error || "").slice(0, 300));
        return json({ newLeads: leads.length ? await upsertLeads(db, leads) : 0 });
      }
      case "finishScan": {
        const report = body.report && typeof body.report === "object" ? body.report as Record<string, unknown> : {};
        const count = (key: string) => Math.max(0, Math.round(Number(report[key]) || 0));
        const errors = (Array.isArray(report.errors) ? report.errors : []).slice(0, 60).map((entry) => ({ source: String((entry as Record<string, unknown>)?.source || "").slice(0, 120), error: String((entry as Record<string, unknown>)?.error || "").slice(0, 300) }));
        const saved = { boardsScanned: count("boardsScanned"), feedsScanned: count("feedsScanned"), matched: count("matched"), newLeads: count("newLeads"), errors, at: new Date().toISOString(), trigger: body.trigger === "auto" || body.trigger === "scheduled" ? body.trigger : "manual" };
        // A PhD-only scan (from the PhD page) is logged on its own, so Discover still shows when jobs were last scanned.
        await setSettings(db, { [body.scope === "phd" ? "phdLastScan" : body.scope === "funding" ? "fundingLastScan" : "radarLastScan"]: saved });
        return json({ ...(await state(db)), report: saved });
      }
      case "addBoard": {
        const detected = typeof body.url === "string" ? detectBoard(body.url) : null;
        const provider = (detected?.provider || body.provider) as Provider;
        const slug = String(detected?.slug || body.slug || "").trim();
        if (!PROVIDERS.includes(provider) || !slug) return json({ error: "Paste a careers link from Ashby, Greenhouse, Lever, Personio, Recruitee, SmartRecruiters, Workable, Teamtailor, Workday, SAP SuccessFactors or Eightfold" }, 400);
        await upsertBoard(db, { company: String(body.company || "").trim() || slug, provider, slug });
        return json(await state(db));
      }
      case "addPhdFeed": {
        let url: URL;
        try { url = new URL(String(body.url || "").trim()); } catch { return json({ error: "Paste the feed's full address (RSS or Atom), starting with https://" }, 400); }
        if (!/^https?:$/.test(url.protocol)) return json({ error: "Only http(s) feeds can be added" }, 400);
        const detected = detectBoard(url.toString());
        // A careers link from a supported job board works here too: PhD roles are picked out of it.
        if (detected) await upsertBoard(db, { company: String(body.name || "").trim() || detected.slug, provider: detected.provider, slug: detected.slug });
        else await upsertBoard(db, { company: String(body.name || "").trim() || url.hostname.replace(/^www\./, ""), provider: "feed", slug: url.toString() });
        return json(await state(db));
      }
      case "saveFundingContact": {
        const id = text(body.id, 120);
        const contact = cleanContact(body.contact);
        if (!isFundingLeadId(id) || !contact) return json({ error: "Invalid contact" }, 400);
        const current = ((await getSettings(db)).fundingContacts || {}) as Record<string, StartupContact>;
        // Keep the 400 most recent lookups.
        const next = Object.fromEntries([...Object.entries({ ...current, [id]: contact })].sort((a, b) => b[1].checkedAt.localeCompare(a[1].checkedAt)).slice(0, 400));
        await setSettings(db, { fundingContacts: next });
        return json(await state(db));
      }
      case "addFundingFeed": {
        let url: URL;
        try { url = new URL(String(body.url || "").trim()); } catch { return json({ error: "Paste the feed's full address (RSS or Atom), starting with https://" }, 400); }
        if (!/^https?:$/.test(url.protocol)) return json({ error: "Only http(s) feeds can be added" }, 400);
        await upsertBoard(db, { company: String(body.name || "").trim() || url.hostname.replace(/^www\./, ""), provider: FUNDING_PROVIDER, slug: url.toString() });
        return json(await state(db));
      }
      case "seedFundingFeeds":
        for (const feed of SUGGESTED_FUNDING_FEEDS) await upsertBoard(db, { company: feed.name, provider: FUNDING_PROVIDER, slug: feed.url });
        return json(await state(db));
      case "saveFundingSettings":
        await setSettings(db, { funding: fundingSettings(body.settings) });
        return json(await state(db));
      case "seedPhdFeeds":
        for (const feed of SUGGESTED_PHD_FEEDS) await upsertBoard(db, { company: feed.name, provider: "feed", slug: feed.url });
        return json(await state(db));
      case "savePhdSettings":
        await setSettings(db, { phd: phdSettings(body.settings) });
        return json(await state(db));
      case "seedSuggested":
        for (const board of SUGGESTED_BOARDS) if (!body.group || board.group === body.group) await upsertBoard(db, board);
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
