"use client";

import { type FormEvent, useEffect, useMemo, useState } from "react";
import { CATALOG_SOURCES, COMPANY_CATALOG, type CatalogCompany, catalogMatch, normalizeCompanyName } from "../../lib/company-catalog";
import type { Application, JobLead } from "../../lib/types";
import { useWorkspace } from "./context";
import { activeFilterCount, EMPTY_FILTERS, filterLeads, groupOf, type LeadFilters, ROLE_TYPES, SENIORITY } from "../../lib/lead-filters";
import { LeadRow } from "./lead-row";
import { ago, formatDateTime, isTerminal, pluralize } from "./model";
import { api } from "./store";
import { Avatar, Empty, Flag, Icon, Kbd, Segmented, useHotkeys } from "./ui";

type Tab = "new" | "saved" | "companies" | "sources";
const COUNTRY_CHOICES = ["Europe", "Germany", "Netherlands", "Ireland", "Austria", "Switzerland", "Belgium", "Luxembourg", "Denmark", "Sweden", "Finland", "France", "Spain", "Portugal", "Poland", "Czechia", "United Kingdom"];
const PROVIDER_LABEL: Record<string, string> = { ashby: "Ashby", greenhouse: "Greenhouse", lever: "Lever", "lever-eu": "Lever EU", personio: "Personio", recruitee: "Recruitee", smartrecruiters: "SmartRecruiters", workable: "Workable", teamtailor: "Teamtailor", workday: "Workday", successfactors: "SAP SuccessFactors", eightfold: "Eightfold", amazon: "Amazon Jobs", arbeitnow: "Arbeitnow" };

const FILTERS_KEY = "hunt-lead-filters";
function useLeadFilters(scope: string) {
  const key = `${FILTERS_KEY}-${scope}`;
  const [filters, setFilters] = useState<LeadFilters>(() => {
    if (typeof window === "undefined") return EMPTY_FILTERS;
    try { const stored = JSON.parse(localStorage.getItem(key) || "null"); return stored && typeof stored === "object" ? { ...EMPTY_FILTERS, ...stored } : EMPTY_FILTERS; } catch { return EMPTY_FILTERS; }
  });
  const update = (patch: Partial<LeadFilters>) => setFilters((current) => { const next = { ...current, ...patch }; localStorage.setItem(key, JSON.stringify(next)); return next; });
  return [filters, update] as const;
}

function Leads({ state: wanted }: { state: "new" | "saved" }) {
  const { radar, trackLead } = useWorkspace();
  const [filters, setFilter] = useLeadFilters(wanted);
  const [cursor, setCursor] = useState(0);
  const all = useMemo(() => (radar.state?.leads || []).filter((lead) => lead.state === wanted), [radar.state, wanted]);
  const options = useMemo(() => {
    const distinct = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return { countries: distinct(all.map((lead) => lead.country)), companies: distinct(all.map((lead) => lead.company)), groups: distinct(all.map(groupOf)) };
  }, [all]);
  const leads = useMemo(() => filterLeads(all, filters), [all, filters]);
  const activeFilters = activeFilterCount(filters);
  const active = Math.min(cursor, Math.max(leads.length - 1, 0));
  const current: JobLead | undefined = leads[active];

  useEffect(() => { document.querySelector(".lead.selected")?.scrollIntoView({ block: "nearest" }); }, [active]);
  useHotkeys({
    j: () => setCursor(Math.min(active + 1, leads.length - 1)), k: () => setCursor(Math.max(active - 1, 0)), ArrowDown: () => setCursor(Math.min(active + 1, leads.length - 1)), ArrowUp: () => setCursor(Math.max(active - 1, 0)),
    a: () => { if (current) trackLead(current); },
    s: () => { if (current) void radar.setLead(current, current.state === "saved" ? "new" : "saved", current.state === "saved" ? "Moved back to new" : "Saved for later"); },
    d: () => { if (current) void radar.setLead(current, "dismissed", "Dismissed"); },
    o: () => { if (current) window.open(current.url, "_blank", "noopener"); },
  });

  const last = radar.state?.lastScan;
  return <>
    <div className="toolbar">
      <div className="toolbar-filters">
        <input type="search" className="lead-search" value={filters.query} onChange={(event) => setFilter({ query: event.target.value })} placeholder="Search title, company, skill…" aria-label="Search leads" />
        <Segmented label="Minimum fit" value={String(filters.minFit)} onChange={(value) => setFilter({ minFit: Number(value) })} options={[{ id: "0", label: "Any fit" }, { id: "60", label: "60+" }, { id: "75", label: "75+" }]} />
        <select value={filters.sort} onChange={(event) => setFilter({ sort: event.target.value as LeadFilters["sort"] })} aria-label="Sort"><option value="fit">Best fit first</option><option value="newest">Newest first</option></select>
      </div>
      {wanted === "new" && <div className="scan-box">
        <span className="muted">{radar.scanning ? `Scanning ${radar.scanning}` : last?.at ? `Last scan ${ago(last.at) === "today" ? "today" : `${ago(last.at)} ago`}${last.errors.length ? ` · ${last.errors.length} sources failed` : ""}` : "Not scanned yet"}</span>
        <button type="button" className="btn" onClick={() => void radar.scan()} disabled={Boolean(radar.scanning)}><Icon name="refresh" size={15} className={radar.scanning ? "spin" : ""} />{radar.scanning ? "Scanning…" : "Scan now"}</button>
      </div>}
    </div>
    <div className="filter-bar">
      <select value={filters.group} onChange={(event) => setFilter({ group: event.target.value, company: "" })} aria-label="Company type"><option value="">All company types</option>{options.groups.map((name) => <option key={name}>{name}</option>)}</select>
      <select value={filters.company} onChange={(event) => setFilter({ company: event.target.value })} aria-label="Company"><option value="">All companies</option>{options.companies.filter((name) => !filters.group || all.some((lead) => lead.company === name && groupOf(lead) === filters.group)).map((name) => <option key={name}>{name}</option>)}</select>
      <select value={filters.country} onChange={(event) => setFilter({ country: event.target.value })} aria-label="Country"><option value="">All countries</option>{options.countries.map((name) => <option key={name}>{name}</option>)}</select>
      <select value={filters.role} onChange={(event) => setFilter({ role: event.target.value })} aria-label="Role type"><option value="">All role types</option>{ROLE_TYPES.map((role) => <option key={role.id} value={role.id}>{role.label}</option>)}</select>
      <select value={filters.seniority} onChange={(event) => setFilter({ seniority: event.target.value })} aria-label="Seniority"><option value="">Any seniority</option>{SENIORITY.map((level) => <option key={level.id} value={level.id}>{level.label}</option>)}</select>
      <select value={filters.workMode} onChange={(event) => setFilter({ workMode: event.target.value })} aria-label="Work mode"><option value="">Any work mode</option><option value="remote">Remote</option><option value="hybrid">Hybrid</option><option value="onsite">On-site</option></select>
      <select value={filters.posted} onChange={(event) => setFilter({ posted: event.target.value })} aria-label="Posted"><option value="">Posted any time</option><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select>
      <label className="toggle"><input type="checkbox" checked={filters.hideLanguage} onChange={(event) => setFilter({ hideLanguage: event.target.checked })} />Hide German/Dutch-required</label>
      <label className="toggle"><input type="checkbox" checked={filters.hideNoVisa} onChange={(event) => setFilter({ hideNoVisa: event.target.checked })} />Hide roles with no visa sponsorship</label>
      <span className="muted filter-count">{leads.length === all.length ? pluralize(all.length, "lead") : `${leads.length} of ${all.length} leads`}</span>
      {activeFilters > 0 && <button type="button" className="btn sm" onClick={() => setFilter({ ...EMPTY_FILTERS, sort: filters.sort })}>Clear {pluralize(activeFilters, "filter")}</button>}
    </div>
    {radar.error && <p className="warn-box">{radar.error}</p>}
    {leads.length
      ? <div className="lead-list">{leads.map((lead, index) => <LeadRow key={lead.id} lead={lead} selected={index === active} onSelect={() => setCursor(index)} />)}</div>
      : <Empty icon={wanted === "saved" ? "bookmark" : "discover"} title={!radar.state ? "Loading leads…" : wanted === "saved" ? "Nothing saved" : all.length ? "Nothing matches these filters" : "You're through all the leads"}>
        {!radar.state ? null : wanted === "saved" ? "Bookmark a lead to keep it here until you're ready to apply." : all.length ? "Loosen the filters above." : "Scan again later, or add more company boards under Sources."}
      </Empty>}
    {leads.length > 0 && <p className="shortcuts inline"><Kbd>J</Kbd><Kbd>K</Kbd> move · <Kbd>A</Kbd> applied · <Kbd>S</Kbd> save · <Kbd>D</Kbd> dismiss · <Kbd>O</Kbd> open posting</p>}
  </>;
}

type SavedCompany = { company: string; country?: string; companyUrl?: string; careerUrl?: string; relevance?: string; hiringEvidence?: string; companyContext?: string };
const safeUrl = (value?: string) => (value && /^https:\/\//i.test(value) ? value : "");
const employerKey = (value: string) => normalizeCompanyName(value).replace(/\b(ireland|netherlands)\b/g, "").replace(/\s+/g, " ").trim();

function Companies() {
  const { hunt, openAdd, notify } = useWorkspace();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [saved, setSaved] = useState<SavedCompany[]>([]);
  const [lane, setLane] = useState<"explore" | "applied" | "passed">("explore");
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");

  useEffect(() => {
    if (hunt.demo) return;
    api<{ dismissed: string[] }>("/api/companies").then((data) => setDismissed(data.dismissed || [])).catch(() => undefined);
    api<{ companies: SavedCompany[] }>("/api/discovery").then((data) => setSaved(data.companies || [])).catch(() => undefined);
  }, [hunt.demo]);

  const records = useMemo(() => {
    const guide: CatalogCompany[] = COMPANY_CATALOG.map((company) => ({ ...company }));
    const known = new Set(guide.flatMap((company) => [company.name, ...(company.aliases || [])].map(employerKey)));
    for (const entry of saved) {
      const key = employerKey(entry.company || "");
      if (!key || known.has(key)) continue;
      guide.push({ name: entry.company, city: entry.country || "Germany", country: entry.country === "Ireland" || entry.country === "Netherlands" ? entry.country : "Germany", track: "Applied AI", website: safeUrl(entry.careerUrl) || safeUrl(entry.companyUrl) || `https://www.google.com/search?q=${encodeURIComponent(`${entry.company} careers`)}`, source: "Company", note: [entry.relevance, entry.hiringEvidence, entry.companyContext].filter(Boolean).join(" · ") || "From your earlier research.", origin: "saved" });
      known.add(key);
    }
    return guide.map((company) => {
      const matches = hunt.applications.filter((application) => employerKey(application.company) === employerKey(company.name) || catalogMatch(application.company)?.name === company.name);
      const key = normalizeCompanyName(company.name);
      return { company, applications: matches, lane: matches.length ? "applied" as const : dismissed.includes(key) ? "passed" as const : "explore" as const };
    });
  }, [hunt.applications, dismissed, saved]);

  const counts = { explore: records.filter((record) => record.lane === "explore").length, applied: records.filter((record) => record.lane === "applied").length, passed: records.filter((record) => record.lane === "passed").length };
  const shown = records.filter((record) => record.lane === lane && (!country || (record.company.country || "Germany") === country)
    && `${record.company.name} ${record.company.city} ${record.company.track} ${record.company.note}`.toLowerCase().includes(query.toLowerCase().trim()))
    .sort((a, b) => Number(Boolean(b.company.recommended)) - Number(Boolean(a.company.recommended)) || a.company.name.localeCompare(b.company.name));

  async function decide(company: CatalogCompany, pass: boolean) {
    const key = normalizeCompanyName(company.name);
    setDismissed((current) => pass ? [...current, key] : current.filter((entry) => entry !== key));
    try {
      const data = await api<{ dismissed: string[] }>("/api/companies", { company: company.name, dismissed: pass });
      setDismissed(data.dismissed || []);
      if (pass) notify(`${company.name} set aside`, () => void decide(company, false));
    } catch (error) { notify(error instanceof Error ? error.message : "Couldn't save that"); }
  }

  return <>
    <div className="toolbar">
      <div className="toolbar-filters">
        <Segmented label="Lane" value={lane} onChange={setLane} options={[{ id: "explore", label: "To explore", count: counts.explore }, { id: "applied", label: "Applied before", count: counts.applied }, { id: "passed", label: "Not a fit", count: counts.passed }]} />
        <select value={country} onChange={(event) => setCountry(event.target.value)} aria-label="Country"><option value="">All countries</option><option>Germany</option><option>Netherlands</option><option>Ireland</option></select>
      </div>
      <label className="search small"><Icon name="search" size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search companies" aria-label="Search companies" /></label>
    </div>
    <div className="company-list">{shown.map(({ company, applications }) => <article className="company" key={company.name}>
      <Avatar name={company.name} size={38} />
      <div className="company-main">
        <h3>{company.name}{company.recommended && <span className="tag good">Top pick</span>}</h3>
        <p className="company-meta"><Flag country={company.country || "Germany"} />{company.city} · {company.track}{applications.length ? ` · ${pluralize(applications.length, "application")}${applications.some((application: Application) => !isTerminal(application.status)) ? " (open)" : ""}` : ""}</p>
        <p className="company-note">{company.note}</p>
        {company.sponsorshipNote && <p className="company-note good"><Icon name="globe" size={13} />{company.sponsorshipNote}</p>}
      </div>
      <div className="company-actions">
        <a className="btn sm" href={company.website} target="_blank" rel="noreferrer">Careers<Icon name="external" size={13} /></a>
        {lane === "explore" && <><button type="button" className="btn sm primary" onClick={() => openAdd({ company: company.name, city: company.city, country: company.country || "Germany" })}>Found a role</button><button type="button" className="icon-btn" title="Not a fit" aria-label="Not a fit" onClick={() => void decide(company, true)}><Icon name="x" size={16} /></button></>}
        {lane === "passed" && <button type="button" className="btn sm ghost" onClick={() => void decide(company, false)}>Restore</button>}
      </div>
    </article>)}</div>
    {!shown.length && <Empty icon="globe" title="No companies here">Try another lane or clear the search.</Empty>}
    <p className="muted small">A shortlist of employers that fit your AI and data background — not live vacancies. Directory: <a className="link" href={CATALOG_SOURCES["German AI Association"]} target="_blank" rel="noreferrer">German AI Association <Icon name="external" size={12} /></a></p>
  </>;
}

function Sources() {
  const { radar } = useWorkspace();
  const state = radar.state;
  const [url, setUrl] = useState("");
  const [company, setCompany] = useState("");

  async function addBoard(event: FormEvent) {
    event.preventDefault();
    const next = await radar.act({ action: "addBoard", url, company }, "Board added — it'll be included in the next scan");
    if (next) { setUrl(""); setCompany(""); }
  }
  async function saveFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const split = (value: FormDataEntryValue | null) => String(value || "").split(",").map((part) => part.trim()).filter(Boolean);
    await radar.act({ action: "saveSettings", settings: { keywords: split(data.get("keywords")), excludeTitle: split(data.get("excludeTitle")), countries: data.getAll("countries").map(String), remoteEurope: data.get("remoteEurope") === "on", publicFeeds: data.get("publicFeeds") === "on", minScore: Number(data.get("minScore")) } }, "Filters saved — they apply from the next scan");
  }
  if (!state) return <Empty icon="settings" title="Loading sources…" />;
  const failing = state.boards.filter((board) => board.lastError).length;
  return <div className="sources">
    <section className="card">
      <div className="card-head"><div><h2>Company job boards <span className="count">{state.boards.length}</span></h2><p>Every enabled board is checked on each scan. Paste a careers link from Ashby, Greenhouse, Lever, Personio, Recruitee, SmartRecruiters, Workable, Teamtailor, Workday, SAP SuccessFactors or Eightfold. Big employers are searched with your keywords.{failing ? ` ${pluralize(failing, "board")} failed last time.` : ""}</p></div>
      </div>
      {state.suggested.some((entry) => entry.missing.length > 0) && <div className="suggested-groups">
        <span>Add a ready-made list:</span>
        {state.suggested.filter((entry) => entry.missing.length > 0).map((entry) => <button key={entry.group} type="button" className="btn sm" title={entry.missing.join(", ")} onClick={() => void radar.act({ action: "seedSuggested", group: entry.group }, `${entry.group} added — they'll be in the next scan`)}>+ {entry.group} <span className="count">{entry.missing.length}</span></button>)}
      </div>}
      <form className="inline-form" onSubmit={addBoard}>
        <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://jobs.ashbyhq.com/company" required aria-label="Careers page link" />
        <input value={company} onChange={(event) => setCompany(event.target.value)} placeholder="Company name (optional)" aria-label="Company name" />
        <button type="submit" className="btn primary">Add board</button>
      </form>
      <ul className="board-list">{[...state.boards].sort((a, b) => Number(Boolean(b.lastError)) - Number(Boolean(a.lastError)) || a.company.localeCompare(b.company)).map((board) => <li key={board.id} data-paused={!board.enabled}>
        <Avatar name={board.company} size={28} />
        <div><b>{board.company}</b><span>{PROVIDER_LABEL[board.provider] || board.provider} · {board.lastScannedAt ? `checked ${formatDateTime(board.lastScannedAt)}` : "not checked yet"}</span>{board.lastError && <span className="error">{board.lastError.slice(0, 90)}</span>}</div>
        <label className="switch" title={board.enabled ? "Pause" : "Resume"}><input type="checkbox" checked={board.enabled} onChange={() => void radar.act({ action: "toggleBoard", id: board.id })} aria-label={`Scan ${board.company}`} /><i /></label>
        <button type="button" className="icon-btn tiny" aria-label={`Remove ${board.company}`} onClick={() => void radar.act({ action: "removeBoard", id: board.id }, `${board.company} removed`)}><Icon name="trash" size={14} /></button>
      </li>)}</ul>
    </section>
    <section className="card">
      <div className="card-head"><div><h2>What counts as a lead</h2><p>Leads outside these countries, or below the fit score, are skipped.</p></div></div>
      <form className="filters-form" onSubmit={saveFilters}>
        <div className="field"><span>Countries</span><div className="check-chips">{COUNTRY_CHOICES.map((name) => <label key={name}><input type="checkbox" name="countries" value={name} defaultChecked={state.settings.countries.includes(name)} /><span>{name === "Europe" ? "Anywhere in Europe" : <><Flag country={name} />{name}</>}</span></label>)}</div></div>
        <div className="grid-2">
          <label className="field"><span>Minimum fit score</span><input type="number" name="minScore" min={0} max={100} defaultValue={state.settings.minScore} /></label>
          <div className="field"><span>Also include</span><label className="toggle"><input type="checkbox" name="remoteEurope" defaultChecked={state.settings.remoteEurope} />Remote roles open to Europe</label><label className="toggle"><input type="checkbox" name="publicFeeds" defaultChecked={state.settings.publicFeeds} />The Arbeitnow job feed</label></div>
        </div>
        <label className="field"><span>Skip titles containing</span><input name="excludeTitle" defaultValue={state.settings.excludeTitle.join(", ")} /></label>
        <label className="field"><span>Search keywords (used to search big employers like SAP, Siemens and Amazon)</span><input name="keywords" defaultValue={state.settings.keywords.join(", ")} /></label>
        <div className="row-actions"><button type="submit" className="btn primary">Save filters</button></div>
      </form>
    </section>
  </div>;
}

export default function Discover() {
  const { radar, route, navigate } = useWorkspace();
  const tab: Tab = (["new", "saved", "companies", "sources"] as Tab[]).includes(route.sub as Tab) ? route.sub as Tab : "new";
  const leads = radar.state?.leads || [];
  const minScore = radar.state?.settings.minScore ?? 0;
  return <div className="page discover">
    <header className="page-head row">
      <div><h1>Discover</h1><p className="lede">Roles from {radar.state ? pluralize(radar.state.boards.filter((board) => board.enabled).length, "company board") : "your company boards"} and the Arbeitnow feed, scored against your profile.</p></div>
    </header>
    <Segmented label="Discover" value={tab} onChange={(value) => navigate("discover", value === "new" ? "" : value)} options={[
      { id: "new", label: "New leads", count: leads.filter((lead) => lead.state === "new" && lead.fitScore >= minScore).length },
      { id: "saved", label: "Saved", count: leads.filter((lead) => lead.state === "saved").length },
      { id: "companies", label: "Companies" },
      { id: "sources", label: "Sources & filters" },
    ]} />
    <div className="discover-body">
      {tab === "new" && <Leads key="new" state="new" />}
      {tab === "saved" && <Leads key="saved" state="saved" />}
      {tab === "companies" && <Companies />}
      {tab === "sources" && <Sources />}
    </div>
  </div>;
}
