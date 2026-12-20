"use client";

import { type FormEvent, useState } from "react";
import { useWorkspace } from "./context";
import { Leads } from "./discover";
import { formatDateTime, pluralize } from "./model";
import { Avatar, Empty, Flag, Icon, Segmented } from "./ui";

type Tab = "new" | "saved" | "sources";
const COUNTRY_CHOICES = ["Germany", "Switzerland", "United States", "Netherlands", "Denmark", "Sweden", "Norway", "Austria", "Finland", "Belgium", "Luxembourg", "France", "Ireland", "United Kingdom", "Canada", "Europe"];

function Sources() {
  const { radar } = useWorkspace();
  const state = radar.state;
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  async function addFeed(event: FormEvent) {
    event.preventDefault();
    const next = await radar.act({ action: "addPhdFeed", url, name }, "Feed added — it'll be checked on the next scan");
    if (next) { setUrl(""); setName(""); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const split = (value: FormDataEntryValue | null) => String(value || "").split(",").map((part) => part.trim()).filter(Boolean);
    await radar.act({ action: "savePhdSettings", settings: { enabled: data.get("enabled") === "on", industry: data.get("industry") === "on", fundedOnly: data.get("fundedOnly") === "on", countries: data.getAll("countries").map(String), minScore: Number(data.get("minScore")), searchTerms: split(data.get("searchTerms")) } }, "PhD filters saved — they apply from the next scan");
  }
  if (!state) return <Empty icon="settings" title="Loading sources…" />;
  const feeds = [...state.phdFeeds].sort((a, b) => Number(Boolean(b.lastError)) - Number(Boolean(a.lastError)) || a.company.localeCompare(b.company));
  return <div className="sources">
    <section className="card">
      <div className="card-head"><div><h2>PhD portals & university feeds <span className="count">{feeds.length}</span></h2><p>DAAD, Max Planck, Helmholtz and Nature Careers (worldwide, US and Switzerland included) are set up. Paste any other RSS or Atom feed of openings, such as a university&apos;s vacancies feed. PhD positions are picked out and matched to your research profile. A careers link from a supported job board works too.</p></div>
        {state.phdSuggested > 0 && <button type="button" className="btn sm" onClick={() => void radar.act({ action: "seedPhdFeeds" }, "PhD sources added")}>+ Suggested sources <span className="count">{state.phdSuggested}</span></button>}
      </div>
      <form className="inline-form" onSubmit={addFeed}>
        <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://university.example/jobs/rss" required aria-label="Feed address" />
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name (optional)" aria-label="Feed name" />
        <button type="submit" className="btn primary">Add feed</button>
      </form>
      {feeds.length ? <ul className="board-list">{feeds.map((feed) => <li key={feed.id} data-paused={!feed.enabled}>
        <Avatar name={feed.company} size={28} />
        <div><b>{feed.company}</b><span>Feed · {feed.lastScannedAt ? `checked ${formatDateTime(feed.lastScannedAt)}` : "not checked yet"}</span>{feed.lastError && <span className="error">{feed.lastError.slice(0, 90)}</span>}</div>
        <label className="switch" title={feed.enabled ? "Pause" : "Resume"}><input type="checkbox" checked={feed.enabled} onChange={() => void radar.act({ action: "toggleBoard", id: feed.id })} aria-label={`Scan ${feed.company}`} /><i /></label>
        <button type="button" className="icon-btn tiny" aria-label={`Remove ${feed.company}`} onClick={() => void radar.act({ action: "removeBoard", id: feed.id }, `${feed.company} removed`)}><Icon name="trash" size={14} /></button>
      </li>)}</ul> : <p className="muted">No feeds yet. Industry PhDs from your company boards are still found.</p>}
    </section>
    <section className="card">
      <div className="card-head"><div><h2>What counts as a PhD lead</h2><p>Positions are scored on how well their research topics match your profile: LLMs, NLP, multilingual and low-resource languages, alignment, calibration, retrieval, efficient models. Only funded positions are kept: a pay grade, salary, stipend or studentship, or a paid research post. Self-funded ones are dropped. A German requirement takes points off.</p></div></div>
      <form className="filters-form" onSubmit={save}>
        <div className="field"><span>Countries</span><div className="check-chips">{COUNTRY_CHOICES.map((country) => <label key={country}><input type="checkbox" name="countries" value={country} defaultChecked={state.phd.countries.includes(country)} /><span>{country === "Europe" ? "Anywhere in Europe" : <><Flag country={country} />{country}</>}</span></label>)}</div></div>
        <div className="grid-2">
          <label className="field"><span>Minimum match score</span><input type="number" name="minScore" min={0} max={100} defaultValue={state.phd.minScore} /></label>
          <div className="field"><span>Include</span>
            <label className="toggle"><input type="checkbox" name="enabled" defaultChecked={state.phd.enabled} />Look for PhD positions on every scan</label>
            <label className="toggle"><input type="checkbox" name="fundedOnly" defaultChecked={state.phd.fundedOnly} />Only funded positions (salary, stipend or scholarship)</label>
            <label className="toggle"><input type="checkbox" name="industry" defaultChecked={state.phd.industry} />Industrial PhDs at your company boards ({pluralize(state.boards.filter((board) => board.enabled).length, "board")})</label>
          </div>
        </div>
        <label className="field"><span>Search words for big employers (SAP, BMW, Bosch, Siemens…)</span><input name="searchTerms" defaultValue={state.phd.searchTerms.join(", ")} /></label>
        <div className="row-actions"><button type="submit" className="btn primary">Save</button></div>
      </form>
    </section>
  </div>;
}

export default function Phd() {
  const { radar, route, navigate } = useWorkspace();
  const tab: Tab = (["new", "saved", "sources"] as Tab[]).includes(route.sub as Tab) ? route.sub as Tab : "new";
  const leads = radar.state?.phdLeads || [];
  const minScore = radar.state?.phd.minScore ?? 0;
  return <div className="page discover">
    <header className="page-head row">
      <div><h1>PhD positions</h1><p className="lede">Doctoral positions from {radar.state ? pluralize(radar.state.phdFeeds.filter((feed) => feed.enabled).length, "PhD source") : "PhD sources"} (DAAD, Max Planck, Helmholtz, Nature Careers), in well-funded countries, matched to your research profile.</p></div>
    </header>
    <Segmented label="PhD positions" value={tab} onChange={(value) => navigate("phd", value === "new" ? "" : value)} options={[
      { id: "new", label: "New", count: leads.filter((lead) => lead.state === "new" && lead.fitScore >= minScore).length },
      { id: "saved", label: "Saved", count: leads.filter((lead) => lead.state === "saved").length },
      { id: "sources", label: "Sources & filters" },
    ]} />
    <div className="discover-body">
      {tab === "new" && <Leads key="phd-new" state="new" pool="phd" />}
      {tab === "saved" && <Leads key="phd-saved" state="saved" pool="phd" />}
      {tab === "sources" && <Sources />}
    </div>
  </div>;
}
