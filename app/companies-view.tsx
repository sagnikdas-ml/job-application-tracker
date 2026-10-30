"use client";

import { CSSProperties, useEffect, useMemo, useState } from "react";
import { CATALOG_SOURCES, COMPANY_CATALOG, CatalogCompany, catalogMatch, normalizeCompanyName } from "../lib/company-catalog";

type Application = { id: string; company: string; position: string; city: string; status: string; appliedAt: string };
type Lane = "discover" | "explored" | "passed";
type CompanyRecord = { company: CatalogCompany; applications: Application[]; lane: Lane };
type Celebration = { name: string; token: number } | null;
type SavedCompany = { company: string; country?: string; companyUrl?: string; careerUrl?: string; relevance?: string; hiringEvidence?: string; fundingEvidence?: string; sources?: string[]; companyContext?: string; outcome?: string; roles?: { title: string; url: string; status: string; reason?: string }[] };

function safeUrl(value?: string) { return value && /^https:\/\//i.test(value) ? value : ""; }
function employerKey(value: string) { return normalizeCompanyName(value).replace(/\b(ireland|netherlands)\b/g, "").replace(/\s+/g, " ").trim(); }

const TERMINAL = new Set(["Selected", "Withdrawn", "Rejected", "Rejected – Interview", "Rejected – Offer"]);
const REGIONS = ["All cities", "Berlin", "Munich", "Cologne", "Heidelberg", "Hamburg", "Stuttgart", "Frankfurt", "Dublin", "Amsterdam", "Other cities"];
const COUNTRIES = ["Germany", "Ireland", "Netherlands", "All countries"];
const TRACKS = ["All AI", "LLM", "Applied AI", "ML platform", "Computer vision"];

function recommendationScore(company: CatalogCompany, applications: Application[]) {
  const roles = applications.map((application) => application.position.toLowerCase()).join(" ");
  const cities = applications.map((application) => application.city.toLowerCase());
  return (company.recommended ? 20 : 0) + (!company.country || company.country === "Germany" ? 5 : 0) + (company.track === "LLM" ? 4 : company.track === "Applied AI" ? 2 : 1)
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
  const [region, setRegion] = useState("All cities");
  const [country, setCountry] = useState("All countries");
  const [track, setTrack] = useState("All AI");
  const [origin, setOrigin] = useState("All sources");
  const [lane, setLane] = useState<Lane>("discover");
  const [savedCompanies, setSavedCompanies] = useState<SavedCompany[]>([]);
  const [savedError, setSavedError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/discovery", { cache: "no-store" }).then(async (response) => {
      const data = await response.json() as { companies?: SavedCompany[]; error?: string };
      if (!response.ok) throw new Error(data.error || "Could not load saved discoveries");
      if (active) setSavedCompanies(data.companies || []);
    }).catch((error) => { if (active) setSavedError(error instanceof Error ? error.message : "Could not load saved discoveries"); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/companies", { cache: "no-store" }).then(async (response) => {
      const data = await response.json() as { dismissed?: string[]; error?: string };
      if (!response.ok) throw new Error(data.error || "Could not load company choices");
      if (active) { setDismissed(data.dismissed || []); setStorageError(""); }
    }).catch((error) => { if (active) setStorageError(error instanceof Error ? error.message : "Could not load company choices"); });
    return () => { active = false; };
  }, []);

  const appliedNames = useMemo(() => new Set(applications.map((application) => normalizeCompanyName(catalogMatch(application.company)?.name || application.company)).filter(Boolean)), [applications]);
  const records = useMemo<CompanyRecord[]>(() => {
    const guide: CatalogCompany[] = COMPANY_CATALOG.map((company) => ({ ...company }));
    const known = new Set(guide.flatMap((company) => [company.name, ...(company.aliases || [])].map(employerKey)));
    for (const saved of savedCompanies) {
      const key = employerKey(saved.company || "");
      if (!key) continue;
      const existing = guide.find((company) => [company.name, ...(company.aliases || [])].some((name) => employerKey(name) === key));
      if (existing) {
        const research = [saved.relevance, saved.hiringEvidence, saved.fundingEvidence, saved.companyContext].filter(Boolean).join(" · ");
        if (research) existing.note = `${existing.note} · Earlier research: ${research}`;
        existing.origin = "saved";
        existing.researchSources = Array.isArray(saved.sources) ? saved.sources.filter((source) => Boolean(safeUrl(source))) : [];
        existing.savedRoles = Array.isArray(saved.roles) ? saved.roles : [];
        continue;
      }
      if (known.has(key)) continue;
      guide.push({ name: saved.company, city: saved.country || "Germany", country: saved.country === "Ireland" ? "Ireland" : saved.country === "Netherlands" ? "Netherlands" : "Germany", track: "Applied AI", website: safeUrl(saved.careerUrl) || safeUrl(saved.companyUrl) || `https://www.google.com/search?q=${encodeURIComponent(saved.company + " careers")}`, source: "Company", note: [saved.relevance, saved.hiringEvidence, saved.fundingEvidence, saved.companyContext].filter(Boolean).join(" · ") || "Previously discovered employer; review the current career page.", evidenceUrl: safeUrl(saved.sources?.[0]), origin: "saved", researchSources: saved.sources?.filter((source) => Boolean(safeUrl(source))) || [], savedRoles: saved.roles || [] });
      known.add(key);
    }
    for (const application of applications) {
      const key = employerKey(application.company);
      if (!key || known.has(key)) continue;
      guide.push({ name: application.company, city: application.city || "Germany", country: /\b(Dublin|Cork|Galway|Limerick)\b/i.test(application.city) ? "Ireland" : /\b(Amsterdam|Rotterdam|Utrecht|Eindhoven|The Hague)\b/i.test(application.city) ? "Netherlands" : "Germany", track: "Applied AI", website: `https://www.google.com/search?q=${encodeURIComponent(application.company + " careers")}`, source: "Company", note: "From your application history. Keep this employer visible even when no current opening is known.", origin: "application" });
      known.add(key);
    }
    return guide.map((company) => {
      const matches = applications.filter((application) => employerKey(application.company) === employerKey(company.name) || catalogMatch(application.company)?.name === company.name);
      const key = normalizeCompanyName(company.name);
      return { company, applications: matches, lane: (matches.length ? "explored" : dismissed.includes(key) ? "passed" : "discover") as Lane };
    }).filter((record) => !record.applications.some((application) => !TERMINAL.has(application.status)));
  }, [applications, dismissed, savedCompanies]);
  const counts = useMemo(() => ({
    discover: records.filter((record) => record.lane === "discover").length,
    explored: records.filter((record) => record.lane === "explored").length,
    passed: records.filter((record) => record.lane === "passed").length,
  }), [records]);
  const filtered = useMemo(() => records.filter((record) => {
    if (record.lane !== lane) return false;
    if (country !== "All countries" && (record.company.country || "Germany") !== country) return false;
    if (track !== "All AI" && record.company.track !== track) return false;
    if (origin === "Found by Codex" && !record.company.foundByCodex) return false;
    if (origin === "Existing guide" && (record.company.foundByCodex || record.company.origin === "application")) return false;
    if (origin === "Saved discoveries" && record.company.origin !== "saved") return false;
    if (origin === "Application history" && !record.applications.length) return false;
    if (region !== "All cities" && (region === "Other cities" ? REGIONS.includes(record.company.city) : record.company.city !== region)) return false;
    const text = `${record.company.name} ${record.company.city} ${record.company.track} ${record.company.note}`.toLowerCase();
    return text.includes(query.toLowerCase().trim());
  }).sort((a, b) => lane === "discover" ? recommendationScore(b.company, applications) - recommendationScore(a.company, applications) || a.company.name.localeCompare(b.company.name) : a.company.name.localeCompare(b.company.name)), [records, lane, track, origin, region, country, query, applications]);
  const catalogApplied = records.filter((record) => record.applications.length).length;
  const codexUnapplied = records.filter((record) => record.company.foundByCodex && !record.applications.length).length;
  const progress = Math.round((catalogApplied / Math.max(records.length, 1)) * 100);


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
      <div><p className="eyebrow">Company quest · Germany first</p><h1>Find your next AI team.</h1><p>Explore relevant companies, track where you applied, and clear the list one decision at a time.</p></div>
      <div className="quest-score"><span>{demoMode ? "Preview companies reached" : "Companies reached"}</span><strong>{appliedNames.size}<small> total</small></strong><div className="quest-progress" role="progressbar" aria-valuenow={catalogApplied} aria-valuemin={0} aria-valuemax={records.length} aria-label="Companies with closed applications"><i style={{ width: `${progress}%` }} /></div><small>{codexUnapplied} Codex finds to explore · {catalogApplied} previously applied</small></div>
    </section>

    {savedError && <p className="quest-error" role="alert">{savedError}</p>}

    <section className="quest-metrics" aria-label="Company progress">
      <button onClick={() => setLane("discover")} className={lane === "discover" ? "selected" : ""}><span>Next to explore</span><strong>{counts.discover}</strong><small>New company leads</small></button>
      <button onClick={() => setLane("explored")} className={lane === "explored" ? "selected" : ""}><span>Already explored</span><strong>{counts.explored}</strong><small>Past applications</small></button>
      <button onClick={() => setLane("passed")} className={lane === "passed" ? "selected" : ""}><span>Not a fit</span><strong>{counts.passed}</strong><small>Hidden leads</small></button>
    </section>

    <section className="quest-workspace">
      <div className="quest-toolbar"><div><p className="eyebrow">{lane === "discover" ? "Suggested companies" : lane === "explored" ? "Your past outreach" : "No relevant roles"}</p><h2>{lane === "discover" ? "Choose your next move" : lane === "explored" ? "Companies you have reached" : "Set aside for now"}</h2></div><div className="quest-toolbar-right"><span>{filtered.length} companies</span><a href={CATALOG_SOURCES["German AI Association"]} target="_blank" rel="noreferrer">Browse full AI directory ↗</a></div></div>
      <div className="quest-filters"><label><span className="sr-only">Search companies</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search company, city, or focus" /></label><label><span className="sr-only">Filter by country</span><select value={country} onChange={(event) => { setCountry(event.target.value); setRegion("All cities"); }}>{COUNTRIES.map((option) => <option key={option}>{option}</option>)}</select></label><label><span className="sr-only">Filter by city</span><select value={region} onChange={(event) => setRegion(event.target.value)}>{REGIONS.map((option) => <option key={option}>{option}</option>)}</select></label><label><span className="sr-only">Filter by focus</span><select value={track} onChange={(event) => setTrack(event.target.value)}>{TRACKS.map((option) => <option key={option}>{option}</option>)}</select></label><label><span className="sr-only">Filter by source</span><select value={origin} onChange={(event) => setOrigin(event.target.value)}>{["All sources", "Found by Codex", "Existing guide", "Saved discoveries", "Application history"].map((option) => <option key={option}>{option}</option>)}</select></label></div>
      {storageError && <p className="quest-error" role="alert">{storageError}</p>}
      {filtered.length ? <div className="quest-grid">{filtered.map(({ company, applications: matches }) => <article className={`quest-card ${lane}`} key={company.name}>
        <div className="quest-card-top"><span className="quest-initial">{company.name.slice(0, 1)}</span><span className="quest-track">{company.track}</span></div>
        <div className="quest-flags">{company.foundByCodex && <span>Found by Codex</span>}{company.origin === "saved" && <span>Earlier discovery</span>}{matches.length > 0 && <span>Applied before</span>}</div>
        <h3>{company.name}</h3><p className="quest-location">⌖ {company.city} · {company.country || "Germany"}</p>{lane === "discover" && <p className="quest-reason">✦ {recommendationReason(company, applications)}</p>}<p className="quest-note">{company.note}</p>
        {company.sponsorshipNote && <p className="quest-sponsorship"><strong>International hiring evidence</strong><br />{company.sponsorshipNote}</p>}
        {company.savedRoles?.length ? <details className="quest-saved-roles"><summary>{company.savedRoles.length} earlier role checks</summary>{company.savedRoles.map((role, index) => <div key={`${role.url}-${index}`}>{safeUrl(role.url) ? <a href={role.url} target="_blank" rel="noreferrer">{role.title} ↗</a> : <strong>{role.title}</strong>}<small>{role.status}{role.reason ? ` · ${role.reason}` : ""}</small></div>)}</details> : null}
        {company.researchSources?.length ? <details className="quest-saved-roles"><summary>{company.researchSources.length} saved sources</summary>{company.researchSources.map((source, index) => <div key={`${source}-${index}`}><a href={source} target="_blank" rel="noreferrer">Source {index + 1} ↗</a></div>)}</details> : null}
        {matches.length > 0 && <div className="quest-applied"><strong>{matches.length} {matches.length === 1 ? "application" : "applications"}</strong><span>All closed · {matches.filter((application) => application.status.startsWith("Rejected")).length} rejected</span></div>}
        <div className="quest-card-actions"><a href={company.website} target="_blank" rel="noreferrer">Explore company ↗</a>{lane === "discover" ? <><button className="quest-apply" onClick={() => onApply(company.name)}>I found a role</button><button className="quest-pass" disabled={saving === normalizeCompanyName(company.name)} onClick={() => setDecision(company, true)}>No relevant roles</button></> : lane === "passed" ? <button className="quest-pass" disabled={saving === normalizeCompanyName(company.name)} onClick={() => setDecision(company, false)}>Move back to suggestions</button> : null}</div>
        <a className="quest-source" href={company.evidenceUrl || (company.source === "Company" ? company.website : CATALOG_SOURCES[company.source])} target="_blank" rel="noreferrer">Discovery source: {company.evidenceUrl ? "Research evidence" : company.source === "Company" ? "Company website" : company.source}</a>
      </article>)}</div> : <div className="quest-empty"><span>✦</span><h3>{lane === "discover" && !query && region === "All cities" && track === "All AI" ? "All leads reviewed" : "No companies match these filters"}</h3><p>{lane === "discover" && !query && region === "All cities" && track === "All AI" ? "You have reached or reviewed every company in this guide." : "Try another city, focus, or search term."}</p></div>}
    </section>

    <p className="quest-method">{demoMode && "Google Sheets is unavailable; the application counts shown here are sample data. "}{COMPANY_CATALOG.filter((company) => !company.country || company.country === "Germany").length} German companies and {COMPANY_CATALOG.filter((company) => company.country === "Ireland" || company.country === "Netherlands").length} Ireland/Netherlands companies are in the guide. These employers fit your AI and data background; sponsorship evidence is shown where verified. Earlier discoveries and companies with closed applications appear here too. Companies with open applications remain in Applications. Check each role&apos;s current eligibility.</p>
  </div>;
}
