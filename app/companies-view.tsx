"use client";

import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CATALOG_SOURCES, COMPANY_CATALOG, CatalogCompany, catalogMatch, normalizeCompanyName } from "../lib/company-catalog";

type Application = { id: string; company: string; position: string; city: string; status: string; appliedAt: string };
type Lane = "discover" | "active" | "explored" | "passed";
type CompanyRecord = { company: CatalogCompany; applications: Application[]; lane: Lane };
type Celebration = { name: string; token: number } | null;
type DiscoveryRole = { title: string; location: string; url: string; source: string; score: number; reason: string; germanRequirement: string; datePosted: string; status: "matched" | "excluded" };
type DiscoveryResult = { runId: string; company: string; country: string; careerUrl: string; glassdoorUrl: string; companyContext: string; roles: DiscoveryRole[]; sources: string[]; exploredAt: string; outcome: string; warning?: string };
type DiscoveryRun = { runId: string; status: "running" | "complete" | "failed"; startedAt: string; updatedAt: string; processed: number; total: number; phase: string; estimateSeconds: number; warning?: string; error?: string; sourceNotes?: string[] };

function estimateLabel(seconds: number) {
  if (!seconds) return "Calculating time";
  if (seconds < 60) return `About ${seconds} sec left`;
  return `About ${Math.ceil(seconds / 60)} min left`;
}

function discoveryEvidence(context: string) {
  const details: { label: string; text: string }[] = [];
  const contextLines: string[] = [];
  const labels = ["Profile fit:", "Hiring signal:", "Funding/growth:"];
  for (const line of context.split(" · ").map((part) => part.trim()).filter(Boolean)) {
    const label = labels.find((candidate) => line.startsWith(candidate));
    if (label) details.push({ label: label.replace(":", ""), text: line.slice(label.length).trim() });
    else contextLines.push(line);
  }
  return { details, companyContext: contextLines.join(" · ") };
}

function sourceLabel(source: string) {
  try { return new URL(source).hostname.replace(/^www\./, ""); }
  catch { return source; }
}

const TERMINAL = new Set(["Selected", "Withdrawn", "Rejected", "Rejected – Interview", "Rejected – Offer"]);
const REGIONS = ["All Germany", "Berlin", "Munich", "Cologne", "Heidelberg", "Hamburg", "Stuttgart", "Frankfurt", "Other cities"];
const TRACKS = ["All AI", "LLM", "Applied AI", "ML platform", "Computer vision"];

function recommendationScore(company: CatalogCompany, applications: Application[]) {
  const roles = applications.map((application) => application.position.toLowerCase()).join(" ");
  const cities = applications.map((application) => application.city.toLowerCase());
  return (company.track === "LLM" ? 4 : company.track === "Applied AI" ? 2 : 1)
    + (company.track === "LLM" && /llm|nlp|generative|language|ai engineer/.test(roles) ? 3 : 0)
    + (cities.includes(company.city.toLowerCase()) ? 2 : 0);
}

function recommendationReason(company: CatalogCompany, applications: Application[]) {
  if (applications.some((application) => application.city.toLowerCase() === company.city.toLowerCase())) return `In your search area: ${company.city}`;
  if (company.track === "LLM" && applications.some((application) => /llm|nlp|generative|language/i.test(application.position))) return "Matches your language AI search";
  return `${company.track} focus`;
}

function CelebrationOverlay({ name, onDone }: { name: string; onDone: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 4400);
    return () => window.clearTimeout(timer);
  }, [onDone]);
  return <div className="company-celebration" role="status" aria-live="polite">
    <div className="firework-bursts" aria-hidden="true"><b /><b /><b /><b /></div>
    <div className="confetti-field" aria-hidden="true">{Array.from({ length: 64 }, (_, index) => <i key={index} style={{ "--piece": index, "--x": `${(index * 37) % 100}%`, "--delay": `${(index % 9) * 0.08}s`, "--hue": `${(index * 53) % 360}` } as CSSProperties} />)}</div>
    <div className="celebration-card"><span>✦ New company unlocked</span><strong>{name}</strong><p>Your first application moved this company out of suggestions.</p><button onClick={onDone}>Continue exploring</button></div>
  </div>;
}

export default function CompaniesView({ applications, onApply, celebration, onCelebrationDone, demoMode }: { applications: Application[]; onApply: (company: string) => void; celebration: Celebration; onCelebrationDone: () => void; demoMode: boolean }) {
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [storageError, setStorageError] = useState("");
  const [saving, setSaving] = useState("");
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("All Germany");
  const [track, setTrack] = useState("All AI");
  const [lane, setLane] = useState<Lane>("discover");
  const [discoveryRun, setDiscoveryRun] = useState<DiscoveryRun | null>(null);
  const [discoveryRuns, setDiscoveryRuns] = useState<DiscoveryRun[]>([]);
  const [discoveryResults, setDiscoveryResults] = useState<DiscoveryResult[]>([]);
  const [discoveryLoading, setDiscoveryLoading] = useState(false);
  const discoveryLoadingRef = useRef(false);
  const selectedRunIdRef = useRef("");
  const [discoveryError, setDiscoveryError] = useState("");
  const runDriver = useRef(false);

  const driveDiscovery = useCallback(async (runId: string) => {
    if (runDriver.current) return;
    runDriver.current = true;
    try {
      while (true) {
        const response = await fetch("/api/discovery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "advance", runId }) });
        const data = await response.json() as { run?: DiscoveryRun; results?: DiscoveryResult[]; runs?: DiscoveryRun[]; error?: string };
        if (!response.ok) throw new Error(data.error || "Could not continue job discovery");
        if (data.run && selectedRunIdRef.current === runId) {
          setDiscoveryRun(data.run);
          setDiscoveryRuns((old) => [data.run!, ...old.filter((run) => run.runId !== data.run!.runId)]);
        }
        if (data.results && selectedRunIdRef.current === runId) setDiscoveryResults(data.results);
        if (!data.run || data.run.status !== "running") break;
        await new Promise((resolve) => window.setTimeout(resolve, 250));
      }
    } catch (error) {
      setDiscoveryError(error instanceof Error ? error.message : "Could not continue job discovery");
    } finally { runDriver.current = false; }
  }, []);

  useEffect(() => {
    let active = true;
    async function refreshDiscovery() {
      try {
        const runId = selectedRunIdRef.current;
        const response = await fetch(`/api/discovery${runId ? `?runId=${encodeURIComponent(runId)}` : ""}`, { cache: "no-store" });
        const data = await response.json() as { run?: DiscoveryRun | null; results?: DiscoveryResult[]; runs?: DiscoveryRun[] };
        if (!response.ok) return;
        if (active && !discoveryLoadingRef.current) {
          setDiscoveryRun(data.run || null);
          setDiscoveryResults(data.results || []);
          setDiscoveryRuns(data.runs || []);
          selectedRunIdRef.current = data.run?.runId || "";
          if (data.run?.status === "running") void driveDiscovery(data.run.runId);
        }
      } catch { /* Discovery storage may not yet be enabled in Apps Script. */ }
    }
    void refreshDiscovery();
    const timer = window.setInterval(() => { void refreshDiscovery(); }, 3500);
    return () => { active = false; window.clearInterval(timer); };
  }, [driveDiscovery]);

  async function selectDiscoveryRun(runId: string) {
    selectedRunIdRef.current = runId;
    setDiscoveryError("");
    try {
      const response = await fetch(`/api/discovery?runId=${encodeURIComponent(runId)}`, { cache: "no-store" });
      const data = await response.json() as { run?: DiscoveryRun | null; results?: DiscoveryResult[]; error?: string };
      if (!response.ok) throw new Error(data.error || "Could not load this search");
      setDiscoveryRun(data.run || null);
      setDiscoveryResults(data.results || []);
      if (data.run?.status === "running") void driveDiscovery(data.run.runId);
    } catch (error) {
      setDiscoveryError(error instanceof Error ? error.message : "Could not load this search");
    }
  }

  async function startDiscovery() {
    discoveryLoadingRef.current = true;
    setDiscoveryLoading(true);
    setDiscoveryError("");
    selectedRunIdRef.current = "";
    setDiscoveryRun({ runId: "starting", status: "running", startedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), processed: 0, total: 0, phase: "Claude is finding likely-fit employers in Germany and Ireland", estimateSeconds: 75 });
    setDiscoveryResults([]);
    try {
      const response = await fetch("/api/discovery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }) });
      const data = await response.json() as { run?: DiscoveryRun; results?: DiscoveryResult[]; runs?: DiscoveryRun[]; error?: string };
      if (!response.ok || !data.run) throw new Error(data.error || "Could not start job discovery");
      setDiscoveryRun(data.run);
      setDiscoveryResults(data.results || []);
      selectedRunIdRef.current = data.run.runId;
      setDiscoveryRuns((old) => [data.run!, ...(data.runs || old).filter((run) => run.runId !== data.run!.runId)]);
      if (data.run.status === "running") void driveDiscovery(data.run.runId);
    } catch (error) {
      setDiscoveryError(error instanceof Error ? error.message : "Could not start job discovery");
      selectedRunIdRef.current = "";
      setDiscoveryRun(null);
    } finally { discoveryLoadingRef.current = false; setDiscoveryLoading(false); }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/companies", { cache: "no-store" }).then(async (response) => {
      const data = await response.json() as { dismissed?: string[]; error?: string };
      if (!response.ok) throw new Error(data.error || "Could not load company choices");
      if (active) { setDismissed(data.dismissed || []); setStorageError(""); }
    }).catch((error) => { if (active) setStorageError(error instanceof Error ? error.message : "Could not load company choices"); });
    return () => { active = false; };
  }, []);

  const appliedNames = useMemo(() => new Set(applications.map((application) => catalogMatch(application.company)?.name || normalizeCompanyName(application.company)).filter(Boolean)), [applications]);
  const records = useMemo<CompanyRecord[]>(() => COMPANY_CATALOG.map((company) => {
    const matches = applications.filter((application) => catalogMatch(application.company)?.name === company.name);
    const key = normalizeCompanyName(company.name);
    return { company, applications: matches, lane: matches.some((application) => !TERMINAL.has(application.status)) ? "active" : matches.length ? "explored" : dismissed.includes(key) ? "passed" : "discover" };
  }), [applications, dismissed]);
  const counts = useMemo(() => ({
    discover: records.filter((record) => record.lane === "discover").length,
    active: records.filter((record) => record.lane === "active").length,
    explored: records.filter((record) => record.lane === "explored").length,
    passed: records.filter((record) => record.lane === "passed").length,
  }), [records]);
  const filtered = useMemo(() => records.filter((record) => {
    if (record.lane !== lane) return false;
    if (track !== "All AI" && record.company.track !== track) return false;
    if (region !== "All Germany" && (region === "Other cities" ? REGIONS.includes(record.company.city) : record.company.city !== region)) return false;
    const text = `${record.company.name} ${record.company.city} ${record.company.track} ${record.company.note}`.toLowerCase();
    return text.includes(query.toLowerCase().trim());
  }).sort((a, b) => lane === "discover" ? recommendationScore(b.company, applications) - recommendationScore(a.company, applications) || a.company.name.localeCompare(b.company.name) : a.company.name.localeCompare(b.company.name)), [records, lane, track, region, query, applications]);
  const catalogApplied = records.filter((record) => record.applications.length).length;
  const progress = Math.round((catalogApplied / COMPANY_CATALOG.length) * 100);
  const uncataloged = [...new Set(applications.filter((application) => !catalogMatch(application.company)).map((application) => application.company.trim()).filter(Boolean))];

  async function setDecision(company: CatalogCompany, shouldDismiss: boolean) {
    const key = normalizeCompanyName(company.name);
    setSaving(key);
    try {
      const response = await fetch("/api/companies", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ company: company.name, dismissed: shouldDismiss }) });
      const data = await response.json() as { dismissed?: string[]; error?: string };
      if (!response.ok) throw new Error(data.error || "Could not save choice");
      setDismissed(data.dismissed || []);
      setStorageError("");
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : "Could not save choice");
    } finally { setSaving(""); }
  }

  return <div className="company-quest">
    {celebration && <CelebrationOverlay key={celebration.token} name={celebration.name} onDone={onCelebrationDone} />}
    <section className="quest-head">
      <div><p className="eyebrow">Company quest · Germany</p><h1>Find your next AI team.</h1><p>Explore relevant companies, track where you applied, and clear the list one decision at a time.</p></div>
      <div className="quest-score"><span>{demoMode ? "Preview companies reached" : "Companies reached"}</span><strong>{appliedNames.size}<small> total</small></strong><div className="quest-progress" role="progressbar" aria-valuenow={catalogApplied} aria-valuemin={0} aria-valuemax={COMPANY_CATALOG.length} aria-label="Catalog companies applied to"><i style={{ width: `${progress}%` }} /></div><small>{catalogApplied} of {COMPANY_CATALOG.length} guide companies · {uncataloged.length} others</small></div>
    </section>

    <section className="discovery-panel" aria-label="On-demand job discovery">
      <div className="discovery-heading"><div><p className="eyebrow">On-demand search · Germany + Ireland</p><h2>Find employers likely to hire your profile</h2><p>Search for strong-fit companies, including funded startups and scaleups, then check their career pages for full-time roles.</p></div><button className="discovery-start" onClick={startDiscovery} disabled={discoveryLoading || discoveryRun?.status === "running"}>{discoveryLoading ? "Starting search…" : discoveryRun?.status === "running" ? "Search in progress" : "Find employers ↗"}</button></div>
      <div className="discovery-source-line"><span>80% Germany · 20% Ireland (very strong fits)</span><span>Funded startups, scaleups & established companies</span><span>Career-page roles: full-time only · Germany: up to B2 German</span></div>
      {discoveryRuns.length > 1 && <label className="discovery-history"><span>Search history</span><select value={discoveryRun?.runId || ""} onChange={(event) => void selectDiscoveryRun(event.target.value)}><option value="" disabled>Select a saved search</option>{discoveryRuns.map((run) => <option key={run.runId} value={run.runId}>{new Date(run.startedAt).toLocaleString()} · {run.total} companies · {run.status}</option>)}</select></label>}
      {discoveryError && <p className="quest-error" role="alert">{discoveryError}</p>}
      {discoveryRun && <div className="discovery-progress-wrap">
        <div className="discovery-progress-copy"><strong>{discoveryRun.phase}</strong><span>{discoveryRun.status === "running" ? estimateLabel(discoveryRun.estimateSeconds) : discoveryRun.status === "complete" ? "Run complete" : "Run stopped"}</span></div>
        <div className="discovery-progress" role="progressbar" aria-valuenow={discoveryRun.processed} aria-valuemin={0} aria-valuemax={Math.max(discoveryRun.total, 1)} aria-label="Job discovery progress"><i style={{ width: `${discoveryRun.total ? Math.round(discoveryRun.processed / discoveryRun.total * 100) : discoveryRun.status === "running" ? 8 : 100}%` }} /></div>
        <small>{discoveryRun.processed} of {discoveryRun.total} companies explored</small>
        {discoveryRun.warning && <small className="discovery-warning">{discoveryRun.warning}</small>}
        {discoveryRun.sourceNotes?.length ? <details className="discovery-excluded"><summary>{discoveryRun.sourceNotes.length} search notes</summary>{discoveryRun.sourceNotes.map((note) => <div key={note}><span>{note}</span></div>)}</details> : null}
        {discoveryRun.error && <small className="discovery-warning">{discoveryRun.error}</small>}
      </div>}
      {discoveryResults.length > 0 && <div className="discovery-results"><div className="discovery-results-heading"><div><p className="eyebrow">Explored companies</p><h3>{discoveryResults.length} companies from this run</h3></div><span>{discoveryResults.reduce((total, result) => total + result.roles.filter((role) => role.status === "matched").length, 0)} probable roles</span></div>
        {discoveryResults.map((result) => {
          const matchedRoles = result.roles.filter((role) => role.status === "matched");
          const excludedRoles = result.roles.filter((role) => role.status === "excluded");
          const evidence = discoveryEvidence(result.companyContext);
          return <article className="discovery-result" key={`${result.runId}-${result.country}-${result.company}`}>
          <div className="discovery-result-main"><div><span className="discovery-country">{result.country}</span><span className={`discovery-status ${matchedRoles.length ? "has-roles" : "no-roles"}`}>{matchedRoles.length ? `${matchedRoles.length} full-time match${matchedRoles.length === 1 ? "" : "es"}` : "No full-time match found"}</span><h4>{result.company}</h4></div><div className="discovery-links">{result.careerUrl && <a href={result.careerUrl} target="_blank" rel="noreferrer">Careers ↗</a>}<a href={result.glassdoorUrl} target="_blank" rel="noreferrer">Glassdoor ↗</a></div></div>
          {evidence.details.length > 0 && <div className="discovery-evidence">{evidence.details.map((item) => <div key={item.label}><strong>{item.label}</strong><p>{item.text}</p></div>)}</div>}
          {evidence.companyContext && <details className="discovery-company-context"><summary>Company context</summary><p>{evidence.companyContext}</p></details>}
          {matchedRoles.length > 0 ? <div className="discovery-role-list">{matchedRoles.map((role) => <div className="discovery-role" key={`${role.url}-${role.title}`}><div><a href={role.url} target="_blank" rel="noreferrer">{role.title} ↗</a><span>{[role.location, role.source, role.germanRequirement !== "unspecified" ? `German ${role.germanRequirement}` : ""].filter(Boolean).join(" · ")}</span><p>{role.reason}</p></div><strong>{role.score}%</strong></div>)}</div> : <p className="discovery-no-role">No confirmed full-time role on the accessible career page. This employer is saved for future discovery.</p>}
          {excludedRoles.length > 0 && <details className="discovery-excluded"><summary>{excludedRoles.length} excluded or low-fit listing{excludedRoles.length === 1 ? "" : "s"} saved</summary>{excludedRoles.map((role) => <div key={`${role.url}-${role.title}`}><a href={role.url} target="_blank" rel="noreferrer">{role.title} ↗</a><span>{role.reason}</span></div>)}</details>}
          {result.warning && <small className="discovery-warning">{result.warning}</small>}
          {result.sources.length > 0 && <details className="discovery-company-context"><summary>Research sources ({result.sources.length})</summary><div className="discovery-source-links">{result.sources.map((source, index) => <a key={`${source}-${index}`} href={/^https:\/\//i.test(source) ? source : undefined} target="_blank" rel="noreferrer">{/^https:\/\//i.test(source) ? sourceLabel(source) : source} ↗</a>)}</div></details>}
        </article>;
        })}
      </div>}
    </section>

    <section className="quest-metrics" aria-label="Company progress">
      <button onClick={() => setLane("discover")} className={lane === "discover" ? "selected" : ""}><span>Next to explore</span><strong>{counts.discover}</strong><small>New company leads</small></button>
      <button onClick={() => setLane("active")} className={lane === "active" ? "selected" : ""}><span>In motion</span><strong>{counts.active}</strong><small>Active applications</small></button>
      <button onClick={() => setLane("explored")} className={lane === "explored" ? "selected" : ""}><span>Already explored</span><strong>{counts.explored}</strong><small>Past applications</small></button>
      <button onClick={() => setLane("passed")} className={lane === "passed" ? "selected" : ""}><span>Not a fit</span><strong>{counts.passed}</strong><small>Hidden leads</small></button>
    </section>

    <section className="quest-workspace">
      <div className="quest-toolbar"><div><p className="eyebrow">{lane === "discover" ? "Suggested companies" : lane === "active" ? "Applications in progress" : lane === "explored" ? "Your past outreach" : "No relevant roles"}</p><h2>{lane === "discover" ? "Choose your next move" : lane === "active" ? "Keep these conversations moving" : lane === "explored" ? "Companies you have reached" : "Set aside for now"}</h2></div><div className="quest-toolbar-right"><span>{filtered.length} companies</span><a href={CATALOG_SOURCES["German AI Association"]} target="_blank" rel="noreferrer">Browse full AI directory ↗</a></div></div>
      <div className="quest-filters"><label><span className="sr-only">Search companies</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search company, city, or focus" /></label><label><span className="sr-only">Filter by city</span><select value={region} onChange={(event) => setRegion(event.target.value)}>{REGIONS.map((option) => <option key={option}>{option}</option>)}</select></label><label><span className="sr-only">Filter by focus</span><select value={track} onChange={(event) => setTrack(event.target.value)}>{TRACKS.map((option) => <option key={option}>{option}</option>)}</select></label></div>
      {storageError && <p className="quest-error" role="alert">{storageError}</p>}
      {filtered.length ? <div className="quest-grid">{filtered.map(({ company, applications: matches }) => <article className={`quest-card ${lane}`} key={company.name}>
        <div className="quest-card-top"><span className="quest-initial">{company.name.slice(0, 1)}</span><span className="quest-track">{company.track}</span></div>
        <h3>{company.name}</h3><p className="quest-location">⌖ {company.city}</p>{lane === "discover" && <p className="quest-reason">✦ {recommendationReason(company, applications)}</p>}<p className="quest-note">{company.note}</p>
        {matches.length > 0 && <div className="quest-applied"><strong>{matches.length} {matches.length === 1 ? "application" : "applications"}</strong><span>{matches.filter((application) => !TERMINAL.has(application.status)).length} active</span></div>}
        <div className="quest-card-actions"><a href={company.website} target="_blank" rel="noreferrer">Explore company ↗</a>{lane === "discover" ? <><button className="quest-apply" onClick={() => onApply(company.name)}>I found a role</button><button className="quest-pass" disabled={saving === normalizeCompanyName(company.name)} onClick={() => setDecision(company, true)}>No relevant roles</button></> : lane === "passed" ? <button className="quest-pass" disabled={saving === normalizeCompanyName(company.name)} onClick={() => setDecision(company, false)}>Move back to suggestions</button> : null}</div>
        <a className="quest-source" href={company.source === "Company" ? company.website : CATALOG_SOURCES[company.source]} target="_blank" rel="noreferrer">Discovery source: {company.source === "Company" ? "Company website" : company.source}</a>
      </article>)}</div> : <div className="quest-empty"><span>✦</span><h3>{lane === "discover" && !query && region === "All Germany" && track === "All AI" ? "All leads reviewed" : "No companies match these filters"}</h3><p>{lane === "discover" && !query && region === "All Germany" && track === "All AI" ? "You have reached or reviewed every company in this guide." : "Try another city, focus, or search term."}</p></div>}
    </section>

    {uncataloged.length > 0 && <section className="quest-outside"><div><p className="eyebrow">Beyond this guide</p><h2>{uncataloged.length} more {uncataloged.length === 1 ? "company" : "companies"} in your applications</h2></div><p>{uncataloged.join(" · ")}</p></section>}
    <p className="quest-method">{demoMode && "Google Sheets is unavailable; the application counts shown here are sample data. "}The company guide remains curated; on-demand discovery searches job boards, Glassdoor, and accessible employer career portals. Some sites limit automated access, so results include source links for review.</p>
  </div>;
}
