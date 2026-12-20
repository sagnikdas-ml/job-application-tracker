"use client";

import { type FormEvent, useMemo, useState } from "react";
import { fundingDetails, lookupStartup, type StartupContact } from "../../lib/funding";
import type { JobLead } from "../../lib/types";
import { useWorkspace } from "./context";
import { ago, formatDateTime, pluralize } from "./model";
import { relayFetch } from "./relay";
import { Avatar, Empty, Icon, Segmented } from "./ui";

type Tab = "new" | "saved" | "sources";
type Period = "30" | "90" | "all";
type Sort = "newest" | "amount" | "fit";

const BOARD_NAMES: Record<string, string> = { personio: "Personio", ashby: "Ashby", greenhouse: "Greenhouse", lever: "Lever", "lever-eu": "Lever", recruitee: "Recruitee", workable: "Workable", smartrecruiters: "SmartRecruiters", teamtailor: "Teamtailor" };

function boardLink(board: NonNullable<StartupContact["board"]>) {
  switch (board.provider) {
    case "personio": return `https://${board.slug}.jobs.personio.de/`;
    case "ashby": return `https://jobs.ashbyhq.com/${board.slug}`;
    case "greenhouse": return `https://job-boards.greenhouse.io/${board.slug}`;
    case "lever": return `https://jobs.lever.co/${board.slug}`;
    case "lever-eu": return `https://jobs.eu.lever.co/${board.slug}`;
    case "recruitee": return `https://${board.slug}.recruitee.com/`;
    case "workable": return `https://apply.workable.com/${board.slug}/`;
    case "smartrecruiters": return `https://jobs.smartrecruiters.com/${board.slug}`;
    case "teamtailor": return `https://${board.slug}.teamtailor.com/jobs`;
    default: return "";
  }
}

function StartupRow({ lead, contact }: { lead: JobLead; contact?: StartupContact }) {
  const { radar } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const details = fundingDetails(lead.snippet);
  const tracked = contact?.board && radar.state?.boards.some((board) => board.provider === contact.board?.provider && board.slug.toLowerCase() === contact.board?.slug.toLowerCase());
  async function lookUp() {
    setBusy(true);
    try { await radar.act({ action: "saveFundingContact", id: lead.id, contact: await lookupStartup(lead.company, details.website || contact?.website || "", relayFetch) }); }
    finally { setBusy(false); }
  }
  const website = contact?.website || details.website;
  return <article className="lead startup" data-state={lead.state}>
    <Avatar name={lead.company} size={40} />
    <div className="lead-main">
      <p className="startup-head">
        <b>{lead.company}</b>
        {details.amount && <span className="amount">{details.amount}</span>}
        {details.round && <span className="tag">{details.round}</span>}
        {details.ai && <span className="tag good" title="AI, ML or data company">AI / data</span>}
      </p>
      <a className="lead-title small" href={lead.url} target="_blank" rel="noreferrer">{lead.title}<Icon name="external" size={12} /></a>
      <p className="lead-meta">
        {lead.location && <span>{lead.location}</span>}
        {lead.postedAt && <span title={`Announced ${lead.postedAt.slice(0, 10)}`}>{ago(lead.postedAt)} ago</span>}
        {details.source && <span>{details.source}</span>}
      </p>
      <p className="startup-contact">
        {website && <a className="chip" href={website} target="_blank" rel="noreferrer"><Icon name="globe" size={13} />{website.replace(/^https?:\/\/(?:www\.)?/, "")}</a>}
        {contact?.board && <a className="chip good" href={boardLink(contact.board)} target="_blank" rel="noreferrer"><Icon name="briefcase" size={13} />{contact.board.jobs ? pluralize(contact.board.jobs, "open job") : "Job board"} · {BOARD_NAMES[contact.board.provider] || contact.board.provider}</a>}
        {contact?.board && !tracked && <button type="button" className="chip action" onClick={() => void radar.act({ action: "addBoard", provider: contact.board?.provider, slug: contact.board?.slug, company: lead.company }, `${lead.company} added to your job boards`)} title="Scan this company's jobs with your job search"><Icon name="plus" size={13} />Add to job search</button>}
        {!contact?.board && contact?.careersUrl && <a className="chip" href={contact.careersUrl} target="_blank" rel="noreferrer"><Icon name="briefcase" size={13} />Careers page</a>}
        {contact?.emails.map((email) => <a key={email} className="chip" href={`mailto:${email}`}><Icon name="mail" size={13} />{email}</a>)}
        {contact && !website && !contact.board && !contact.emails.length && <span className="muted">No website, job board or email found</span>}
        <button type="button" className="chip action" onClick={() => void lookUp()} disabled={busy} title={contact ? `Checked ${formatDateTime(contact.checkedAt)}` : "Find the job board, careers page and emails"}>
          <Icon name={contact ? "refresh" : "search"} size={13} className={busy ? "spin" : ""} />{busy ? "Looking…" : contact ? "Check again" : "Find jobs & email"}
        </button>
      </p>
    </div>
    <div className="lead-actions">
      {lead.state !== "saved"
        ? <button type="button" className="icon-btn" onClick={() => void radar.setLead(lead, "saved", "Saved")} aria-label="Save" title="Save"><Icon name="bookmark" size={17} /></button>
        : <button type="button" className="icon-btn on" onClick={() => void radar.setLead(lead, "new", "Moved back")} aria-label="Unsave" title="Unsave"><Icon name="bookmark" size={17} /></button>}
      <button type="button" className="icon-btn" onClick={() => void radar.setLead(lead, "dismissed", "Hidden")} aria-label="Hide" title="Not interesting"><Icon name="x" size={17} /></button>
    </div>
  </article>;
}

function Rounds({ wanted }: { wanted: "new" | "saved" }) {
  const { radar } = useWorkspace();
  const [query, setQuery] = useState("");
  const [period, setPeriod] = useState<Period>("90");
  const [sort, setSort] = useState<Sort>("newest");
  const [aiOnly, setAiOnly] = useState(Boolean(radar.state?.funding.aiOnly));
  const [hiringOnly, setHiringOnly] = useState(false);
  const [now] = useState(() => Date.now());
  const contacts = useMemo(() => radar.state?.fundingContacts || {}, [radar.state]);
  const leads = useMemo(() => {
    const since = period === "all" ? 0 : now - Number(period) * 86_400_000;
    const needle = query.trim().toLowerCase();
    return (radar.state?.fundingLeads || []).filter((lead) => {
      if (lead.state !== wanted) return false;
      const details = fundingDetails(lead.snippet);
      if (aiOnly && !details.ai) return false;
      if (hiringOnly && !contacts[lead.id]?.board?.jobs) return false;
      if (since && lead.postedAt && Date.parse(lead.postedAt) < since) return false;
      return !needle || `${lead.company} ${lead.title} ${lead.location} ${details.round}`.toLowerCase().includes(needle);
    }).sort((a, b) => sort === "amount" ? fundingDetails(b.snippet).amountEur - fundingDetails(a.snippet).amountEur : sort === "fit" ? b.fitScore - a.fitScore : b.postedAt.localeCompare(a.postedAt));
  }, [radar.state, wanted, query, period, sort, aiOnly, hiringOnly, contacts, now]);
  const own = radar.state?.fundingLastScan;
  const full = radar.state?.lastScan;
  const last = own?.at && (!full?.at || own.at > full.at) ? own : full;
  return <>
    <div className="toolbar">
      <div className="toolbar-filters">
        <label className="lead-search"><Icon name="search" size={15} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search startups, cities, rounds" aria-label="Search startups" /></label>
        <Segmented label="Announced" value={period} onChange={setPeriod} options={[{ id: "30", label: "30 days" }, { id: "90", label: "90 days" }, { id: "all", label: "All" }]} />
        <Segmented label="Sort" value={sort} onChange={setSort} options={[{ id: "newest", label: <span className="seg-icon" title="Newest first"><Icon name="clock" size={14} />New</span> }, { id: "amount", label: <span className="seg-icon" title="Biggest rounds first"><Icon name="zap" size={14} />€</span> }, { id: "fit", label: <span className="seg-icon" title="Best match first (AI, size, freshness)"><Icon name="star" size={14} />Fit</span> }]} />
        <button type="button" className={`icon-toggle ${aiOnly ? "on" : ""}`} aria-pressed={aiOnly} title={aiOnly ? "Showing AI and data startups only" : "Show only AI and data startups"} onClick={() => setAiOnly(!aiOnly)}><Icon name="sparkle" size={15} /></button>
        <button type="button" className={`icon-toggle ${hiringOnly ? "on" : ""}`} aria-pressed={hiringOnly} title={hiringOnly ? "Showing startups with open jobs found" : "Show only startups with open jobs found"} onClick={() => setHiringOnly(!hiringOnly)}><Icon name="briefcase" size={15} /></button>
      </div>
      {wanted === "new" && <div className="scan-box">
        <span className="muted">{radar.scanning ? `Scanning ${radar.scanning}` : last?.at ? `Last scan ${ago(last.at) === "today" ? "today" : `${ago(last.at)} ago`}${last.trigger === "scheduled" ? " (daily 10:00 scan)" : ""}` : "Not scanned yet"}</span>
        <button type="button" className="btn" onClick={() => void radar.scan("manual", "funding")} disabled={Boolean(radar.scanning)} title="Checks the funding news feeds and looks up the newest startups"><Icon name="refresh" size={15} className={radar.scanning ? "spin" : ""} />{radar.scanning ? "Scanning…" : "Scan now"}</button>
      </div>}
    </div>
    <p className="filter-count muted">{pluralize(leads.length, "startup")}</p>
    {leads.length ? <div className="lead-list">{leads.map((lead) => <StartupRow key={lead.id} lead={lead} contact={contacts[lead.id]} />)}</div>
      : <Empty icon="rocket" title={wanted === "saved" ? "Nothing saved yet" : "No funded startups here yet"}>{wanted === "saved" ? "Bookmark a startup to keep it here." : "Press Scan now, or widen the period and filters."}</Empty>}
  </>;
}

function Sources() {
  const { radar } = useWorkspace();
  const state = radar.state;
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  async function addFeed(event: FormEvent) {
    event.preventDefault();
    const next = await radar.act({ action: "addFundingFeed", url, name }, "Feed added — it'll be checked on the next scan");
    if (next) { setUrl(""); setName(""); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await radar.act({ action: "saveFundingSettings", settings: { enabled: data.get("enabled") === "on", aiOnly: data.get("aiOnly") === "on", months: Number(data.get("months")) } }, "Funding filters saved");
  }
  if (!state) return <Empty icon="settings" title="Loading sources…" />;
  const feeds = [...state.fundingFeeds].sort((a, b) => Number(Boolean(b.lastError)) - Number(Boolean(a.lastError)) || a.company.localeCompare(b.company));
  return <div className="sources">
    <section className="card">
      <div className="card-head"><div><h2>Funding news feeds <span className="count">{feeds.length}</span></h2><p>Startup news that reports funding rounds. Each scan reads the headlines, keeps rounds raised by German startups, and notes who, how much, which round and when. It then looks up each new startup&apos;s job board, careers page and public emails (from its website and Impressum).</p></div>
        {state.fundingSuggested > 0 && <button type="button" className="btn sm" onClick={() => void radar.act({ action: "seedFundingFeeds" }, "Feeds added")}>+ News feeds <span className="count">{state.fundingSuggested}</span></button>}
      </div>
      <form className="inline-form" onSubmit={addFeed}>
        <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://news.example/funding/feed" required aria-label="Feed address" />
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name (optional)" aria-label="Feed name" />
        <button type="submit" className="btn primary">Add feed</button>
      </form>
      {feeds.length ? <ul className="board-list">{feeds.map((feed) => <li key={feed.id} data-paused={!feed.enabled}>
        <Avatar name={feed.company} size={28} />
        <div><b>{feed.company}</b><span>News feed · {feed.lastScannedAt ? `checked ${formatDateTime(feed.lastScannedAt)}` : "not checked yet"}</span>{feed.lastError && <span className="error">{feed.lastError.slice(0, 90)}</span>}</div>
        <label className="switch" title={feed.enabled ? "Pause" : "Resume"}><input type="checkbox" checked={feed.enabled} onChange={() => void radar.act({ action: "toggleBoard", id: feed.id })} aria-label={`Scan ${feed.company}`} /><i /></label>
        <button type="button" className="icon-btn tiny" aria-label={`Remove ${feed.company}`} onClick={() => void radar.act({ action: "removeBoard", id: feed.id }, `${feed.company} removed`)}><Icon name="trash" size={14} /></button>
      </li>)}</ul> : <p className="muted">No feeds yet.</p>}
    </section>
    <section className="card">
      <div className="card-head"><div><h2>What counts</h2><p>Rounds of €50K or more raised by startups based in Germany. AI and data startups, bigger rounds and fresh news rank first.</p></div></div>
      <form className="filters-form" onSubmit={save}>
        <div className="grid-2">
          <label className="field"><span>Keep rounds from the last (months)</span><input type="number" name="months" min={1} max={24} defaultValue={state.funding.months} /></label>
          <div className="field"><span>Include</span>
            <label className="toggle"><input type="checkbox" name="enabled" defaultChecked={state.funding.enabled} />Check funding news in the daily 10:00 scan</label>
            <label className="toggle"><input type="checkbox" name="aiOnly" defaultChecked={state.funding.aiOnly} />Only AI, ML and data startups</label>
          </div>
        </div>
        <div className="row-actions"><button type="submit" className="btn primary">Save</button></div>
      </form>
    </section>
  </div>;
}

export default function Funding() {
  const { radar, route, navigate } = useWorkspace();
  const tab: Tab = (["new", "saved", "sources"] as Tab[]).includes(route.sub as Tab) ? route.sub as Tab : "new";
  const leads = radar.state?.fundingLeads || [];
  return <div className="page discover">
    <header className="page-head row">
      <div><h1>Funded startups</h1><p className="lede">German startups that recently raised money, so they have budget to hire. Found in {radar.state ? pluralize(radar.state.fundingFeeds.filter((feed) => feed.enabled).length, "news feed") : "news feeds"}, with their job boards and public contact emails.</p></div>
    </header>
    <Segmented label="Funded startups" value={tab} onChange={(value) => navigate("funding", value === "new" ? "" : value)} options={[
      { id: "new", label: "New", count: leads.filter((lead) => lead.state === "new").length },
      { id: "saved", label: "Saved", count: leads.filter((lead) => lead.state === "saved").length },
      { id: "sources", label: "Sources" },
    ]} />
    <div className="discover-body">
      {tab === "new" && <Rounds key="new" wanted="new" />}
      {tab === "saved" && <Rounds key="saved" wanted="saved" />}
      {tab === "sources" && <Sources />}
    </div>
  </div>;
}
