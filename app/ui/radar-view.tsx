"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import type { JobBoard, JobLead } from "../../lib/types";
import { runRadarScan } from "./radar-scan";
import { api, daysSince, formatDate, formatDateTime, ScoreBadge } from "./shared";

type RadarSettings = { keywords: string[]; excludeTitle: string[]; countries: string[]; remoteEurope: boolean; publicFeeds: boolean; minScore: number };
type ScanReport = { boardsScanned: number; feedsScanned: number; matched: number; newLeads: number; errors: { source: string; error: string }[]; at?: string; trigger?: string };
type RadarState = { leads: JobLead[]; boards: JobBoard[]; settings: RadarSettings; lastScan: ScanReport | null; suggested: number; report?: ScanReport };

const COUNTRY_CHOICES = ["Germany", "Netherlands", "Ireland", "Austria", "Switzerland", "Belgium", "Luxembourg", "Denmark", "Sweden", "Finland", "France", "Spain", "Portugal", "Poland", "Czechia", "United Kingdom"];
const PROVIDER_LABEL: Record<string, string> = { ashby: "Ashby", greenhouse: "Greenhouse", lever: "Lever", "lever-eu": "Lever EU", personio: "Personio", recruitee: "Recruitee", smartrecruiters: "SmartRecruiters", workable: "Workable", teamtailor: "Teamtailor", bundesagentur: "Bundesagentur", arbeitnow: "Arbeitnow" };

export default function RadarView({ onTrack, onToast, demoMode }: { onTrack: (lead: JobLead) => void; onToast: (message: string) => void; demoMode: boolean }) {
  const [state, setState] = useState<RadarState | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"new" | "saved" | "boards" | "settings">("new");
  const [busy, setBusy] = useState("");
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("All countries");
  const [minScore, setMinScore] = useState(0);
  const [progress, setProgress] = useState("");

  const load = useCallback(async () => {
    try { setState(await api<RadarState>("/api/radar")); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load the job radar"); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);

  async function act(body: Record<string, unknown>, label: string, success?: (next: RadarState) => string) {
    setBusy(label);
    try {
      const next = await api<RadarState>("/api/radar", body);
      setState(next);
      if (success) onToast(success(next));
    } catch (cause) { onToast(cause instanceof Error ? cause.message : "Job radar request failed"); }
    finally { setBusy(""); }
  }

  async function scanNow() {
    if (!state) return;
    setBusy("scan");
    setProgress("Starting…");
    try {
      const report = await runRadarScan(state, (done, total) => setProgress(`${done} / ${total} sources`));
      const next = await api<RadarState>("/api/radar", { action: "finishScan", report });
      setState(next);
      onToast(`Scan done · ${report.newLeads} new leads${report.errors.length ? ` · ${report.errors.length} sources failed` : ""}`);
    } catch (cause) { onToast(cause instanceof Error ? cause.message : "Scan failed"); }
    finally { setBusy(""); setProgress(""); }
  }

  const leads = useMemo(() => (state?.leads || []).filter((lead) => lead.state === (tab === "saved" ? "saved" : "new"))
    .filter((lead) => country === "All countries" || lead.country === country)
    .filter((lead) => lead.fitScore >= minScore)
    .filter((lead) => `${lead.title} ${lead.company} ${lead.location}`.toLowerCase().includes(query.toLowerCase().trim())), [state, tab, country, minScore, query]);
  const counts = { new: state?.leads.filter((lead) => lead.state === "new").length || 0, saved: state?.leads.filter((lead) => lead.state === "saved").length || 0 };
  const scan = state?.report || state?.lastScan;

  async function addBoard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    await act({ action: "addBoard", url: data.url, company: data.company }, "board", () => "Board added · it will be included in the next scan");
    form.reset();
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const split = (value: FormDataEntryValue | null) => String(value || "").split(/[,\n]/).map((item) => item.trim()).filter(Boolean);
    await act({ action: "saveSettings", settings: { keywords: split(data.get("keywords")), excludeTitle: split(data.get("excludeTitle")), countries: data.getAll("countries").map(String), remoteEurope: data.get("remoteEurope") === "on", publicFeeds: data.get("publicFeeds") === "on", minScore: Number(data.get("minScore")) } }, "settings", () => "Radar filters saved · run a scan to apply them");
  }

  return <div className="radar-view">
    <section className="page-intro"><div><p className="eyebrow">Fresh openings, pre-scored</p><h1>Job radar.</h1><p>Scans company job boards and the Arbeitnow feed for AI and data roles in your countries, scores each one against your CV, and flags German and visa requirements. It also scans automatically when you open the app and the last scan is over 20 hours old.</p></div>
      <button className="button primary add-top" type="button" disabled={Boolean(busy) || demoMode} onClick={() => void scanNow()}>{busy === "scan" ? `Scanning… ${progress}` : "⟳ Scan now"}</button>
    </section>
    {error && <p className="quest-error" role="alert">{error}</p>}
    {scan && <section className="scan-summary"><span>Last scan {scan.at ? `${formatDateTime(scan.at)}${scan.trigger === "cron" ? " (daily)" : scan.trigger === "auto" ? " (automatic)" : ""}` : "just now"}</span><span>{scan.boardsScanned} boards · {scan.feedsScanned} feeds</span><span>{scan.matched} matching · <b>{scan.newLeads} new</b></span>{scan.errors.length > 0 && <details><summary>{scan.errors.length} sources failed</summary><ul>{scan.errors.map((entry) => <li key={entry.source}><b>{entry.source}</b>: {entry.error}</li>)}</ul></details>}</section>}
    {state && !state.boards.length && <section className="alert-nudge"><span>✦</span><p>No company boards yet. Add {state.suggested} suggested European AI/data employers, or paste any careers page link in Boards.</p><button className="text-button" disabled={Boolean(busy)} onClick={() => void act({ action: "seedSuggested" }, "seed", () => "Suggested boards added")}>Add suggested boards <span>→</span></button></section>}

    <div className="detail-tabs radar-tabs" role="tablist">
      {([["new", `New leads (${counts.new})`], ["saved", `Saved (${counts.saved})`], ["boards", `Boards (${state?.boards.length || 0})`], ["settings", "Filters"]] as const).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>{label}</button>)}
    </div>

    {(tab === "new" || tab === "saved") && <section className="panel">
      <div className="filters radar-filters">
        <label className="search-field"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title, company or city…" /></label>
        <select value={country} onChange={(event) => setCountry(event.target.value)}><option>All countries</option>{[...new Set(state?.leads.map((lead) => lead.country).filter(Boolean))].sort().map((name) => <option key={name}>{name}</option>)}</select>
        <label className="score-filter"><span>Min fit {minScore}</span><input type="range" min={0} max={90} step={5} value={minScore} onChange={(event) => setMinScore(Number(event.target.value))} /></label>
        <span>{leads.length} leads</span>
      </div>
      {!state && !error && <p className="muted-line">Loading leads…</p>}
      <ul className="lead-list">{leads.map((lead) => <li key={lead.id} className="lead-card">
        <ScoreBadge score={lead.fitScore} />
        <div className="lead-main">
          <a href={lead.url} target="_blank" rel="noreferrer" className="lead-title">{lead.title} ↗</a>
          <p className="lead-meta"><b>{lead.company}</b> · {lead.location || lead.country || "Location not stated"} · {PROVIDER_LABEL[lead.provider] || lead.provider}{lead.postedAt ? ` · posted ${daysSince(lead.postedAt) === 0 ? "today" : `${daysSince(lead.postedAt)}d ago`}` : ` · found ${formatDate(lead.firstSeenAt)}`}</p>
          <div className="lead-chips">{lead.languageSignal && <span className="chip" data-tone={/required$/.test(lead.languageSignal) && lead.languageSignal !== "English only" ? "bad" : "good"}>{lead.languageSignal}</span>}{lead.visaSignal && <span className="chip" data-tone={lead.visaSignal === "No sponsorship" ? "bad" : "good"}>{lead.visaSignal}</span>}</div>
          {lead.snippet && <small className="lead-snippet">{lead.snippet}</small>}
        </div>
        <div className="lead-actions">
          <button type="button" className="button primary" onClick={() => onTrack(lead)}>I applied</button>
          {lead.state === "new" ? <button type="button" className="button ghost" disabled={Boolean(busy)} onClick={() => void act({ action: "setLead", id: lead.id, state: "saved" }, lead.id)}>Save</button> : <button type="button" className="button ghost" disabled={Boolean(busy)} onClick={() => void act({ action: "setLead", id: lead.id, state: "new" }, lead.id)}>Unsave</button>}
          <button type="button" className="text-button" disabled={Boolean(busy)} onClick={() => void act({ action: "setLead", id: lead.id, state: "dismissed" }, lead.id)}>Not for me</button>
        </div>
      </li>)}</ul>
      {state && !leads.length && <div className="empty-state"><span>⌖</span><h3>{tab === "saved" ? "No saved leads" : "No new leads"}</h3><p>{tab === "saved" ? "Save promising leads to apply later." : "Run a scan, add company boards, or relax the filters."}</p></div>}
    </section>}

    {tab === "boards" && <section className="panel">
      <form className="board-form" onSubmit={addBoard}>
        <input name="url" type="url" required placeholder="Careers page link, e.g. https://jobs.ashbyhq.com/company" />
        <input name="company" placeholder="Company name (optional)" />
        <button className="button primary" type="submit" disabled={Boolean(busy)}>Add board</button>
        <button className="button ghost" type="button" disabled={Boolean(busy)} onClick={() => void act({ action: "seedSuggested" }, "seed", () => "Suggested boards added")}>＋ Suggested ({state?.suggested || 0})</button>
      </form>
      <p className="muted-line">Supported: Ashby, Greenhouse, Lever, Personio, Recruitee, SmartRecruiters, Workable and Teamtailor careers pages. Every enabled board is checked on each scan; the radar also scans automatically when you open the app and the last scan is over 20 hours old.</p>
      <div className="table-scroll"><table className="applications-table board-table"><thead><tr><th>Company</th><th>Source</th><th>Last scan</th><th>Status</th><th></th></tr></thead><tbody>
        {state?.boards.map((board) => <tr key={board.id}><td><strong>{board.company}</strong></td><td>{PROVIDER_LABEL[board.provider] || board.provider} · {board.slug}</td><td>{board.lastScannedAt ? formatDateTime(board.lastScannedAt) : "Not yet"}</td><td>{board.lastError ? <span className="board-error" title={board.lastError}>⚠ {board.lastError.slice(0, 60)}</span> : board.enabled ? "Active" : "Paused"}</td><td><div className="application-actions"><button type="button" className="edit-record" disabled={Boolean(busy)} onClick={() => void act({ action: "toggleBoard", id: board.id }, board.id)}>{board.enabled ? "Pause" : "Resume"}</button><button type="button" className="delete-record" disabled={Boolean(busy)} onClick={() => void act({ action: "removeBoard", id: board.id }, board.id)}>Remove</button></div></td></tr>)}
      </tbody></table></div>
    </section>}

    {tab === "settings" && state && <section className="panel">
      <form className="radar-settings" onSubmit={saveSettings}>
        <label><span>Search keywords for the public feeds (comma-separated)</span><textarea name="keywords" rows={2} defaultValue={state.settings.keywords.join(", ")} /></label>
        <label><span>Skip titles containing</span><textarea name="excludeTitle" rows={2} defaultValue={state.settings.excludeTitle.join(", ")} /></label>
        <fieldset><legend>Countries</legend><div className="country-checks">{COUNTRY_CHOICES.map((name) => <label key={name}><input type="checkbox" name="countries" value={name} defaultChecked={state.settings.countries.includes(name)} /> {name}</label>)}</div></fieldset>
        <label className="inline-check"><input type="checkbox" name="remoteEurope" defaultChecked={state.settings.remoteEurope} /> Include remote roles open to Europe</label>
        <label className="inline-check"><input type="checkbox" name="publicFeeds" defaultChecked={state.settings.publicFeeds} /> Also search the Arbeitnow job feed</label>
        <label><span>Minimum fit score to keep a lead</span><input type="number" name="minScore" min={0} max={100} defaultValue={state.settings.minScore} /></label>
        <div className="modal-actions"><button className="button primary" type="submit" disabled={Boolean(busy)}>Save filters</button></div>
      </form>
    </section>}
  </div>;
}
