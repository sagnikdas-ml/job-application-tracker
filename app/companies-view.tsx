"use client";

import { CSSProperties, useEffect, useMemo, useState } from "react";
import { CATALOG_SOURCES, COMPANY_CATALOG, CatalogCompany, catalogMatch, normalizeCompanyName } from "../lib/company-catalog";

type Application = { id: string; company: string; position: string; city: string; status: string; appliedAt: string };
type Lane = "discover" | "active" | "explored" | "passed";
type CompanyRecord = { company: CatalogCompany; applications: Application[]; lane: Lane };
type Celebration = { name: string; token: number } | null;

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
    <p className="quest-method">{demoMode && "Google Sheets is unavailable; the application counts shown here are sample data. "}A discovery guide based on the <a href={CATALOG_SOURCES["German AI Association"]} target="_blank" rel="noreferrer">German AI Association</a>, <a href={CATALOG_SOURCES["German Startup Association"]} target="_blank" rel="noreferrer">German Startup Association</a>, and company sites. The guide does not verify live vacancies or include every German employer. Check the company site for current roles.</p>
  </div>;
}
