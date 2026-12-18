"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Application } from "../../lib/types";
import ApplicationPane from "./app-pane";
import { useWorkspace } from "./context";
import { ago, isTerminal, lastActivity, PIPELINE_FILTERS, type PipelineFilter, pluralize, STAGES, stageLabel } from "./model";
import { Avatar, Empty, Flag, Icon, Kbd, Segmented, StageChip, useHotkeys } from "./ui";

type Sort = "activity" | "applied" | "fit" | "company";
const SORTS: { id: Sort; label: string }[] = [{ id: "activity", label: "Latest activity" }, { id: "applied", label: "Date applied" }, { id: "fit", label: "Best fit" }, { id: "company", label: "Company A–Z" }];

function sorter(sort: Sort) {
  return (a: Application, b: Application) => {
    if (a.priority !== b.priority && (a.priority === 1 || b.priority === 1)) return a.priority - b.priority; // dream roles first
    if (sort === "fit") return (b.fitScore ?? -1) - (a.fitScore ?? -1);
    if (sort === "company") return a.company.localeCompare(b.company);
    if (sort === "applied") return b.appliedAt.localeCompare(a.appliedAt);
    return lastActivity(b).localeCompare(lastActivity(a));
  };
}

function StageOverview({ applications, onPick }: { applications: Application[]; onPick: (filter: PipelineFilter) => void }) {
  const active = applications.filter((application) => !isTerminal(application.status));
  const total = Math.max(active.length, 1);
  const closed = applications.length - active.length;
  return <div className="stage-overview">
    <div className="stage-bar" role="img" aria-label="Active applications by stage">{STAGES.map((stage) => {
      const count = active.filter((application) => application.status === stage.status).length;
      return count ? <i key={stage.status} data-tone={stage.tone} style={{ flexGrow: count / total }} title={`${stage.short}: ${count}`} /> : null;
    })}</div>
    <p>{STAGES.map((stage) => {
      const count = active.filter((application) => application.status === stage.status).length;
      return <button type="button" key={stage.status} className="stage-count" data-tone={stage.tone} onClick={() => onPick(stage.status === "Applied" ? "waiting" : "talks")} disabled={!count}><i />{stage.short} <b>{count}</b></button>;
    })}<button type="button" className="stage-count" data-tone="ghosted" onClick={() => onPick("closed")}><i />Closed <b>{closed}</b></button></p>
  </div>;
}

export default function Pipeline() {
  const { hunt, route, navigate, openApplication, openEdit, setStatus, openAdd } = useWorkspace();
  const preset = route.sub.startsWith("~") ? route.sub.slice(1) as PipelineFilter : null;
  const [selectedId, tab] = route.sub.startsWith("~") ? ["", ""] : route.sub.split(":");
  const [filter, setFilter] = useState<PipelineFilter>(preset && PIPELINE_FILTERS.some((entry) => entry.id === preset) ? preset : "active");
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [sort, setSort] = useState<Sort>("activity");
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const countries = useMemo(() => [...new Set(hunt.applications.map((application) => application.country).filter(Boolean))].sort(), [hunt.applications]);
  const base = useMemo(() => hunt.applications.filter((application) => {
    if (country && application.country !== country) return false;
    if (!query.trim()) return true;
    const text = `${application.company} ${application.position} ${application.city} ${application.country} ${application.source} ${stageLabel(application.status)} ${application.notes.slice(0, 3000)}`.toLowerCase();
    return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word));
  }), [hunt.applications, query, country]);
  const counts = useMemo(() => Object.fromEntries(PIPELINE_FILTERS.map((entry) => [entry.id, base.filter(entry.test).length])), [base]);
  const list = useMemo(() => base.filter(PIPELINE_FILTERS.find((entry) => entry.id === filter)!.test).sort(sorter(sort)), [base, filter, sort]);
  const selected = hunt.applications.find((application) => application.id === selectedId) || null;
  const index = selected ? list.findIndex((application) => application.id === selected.id) : -1;

  useEffect(() => { listRef.current?.querySelector(".row.on")?.scrollIntoView({ block: "nearest" }); }, [selectedId]);

  const move = (delta: number) => {
    if (!list.length) return;
    const next = list[Math.max(0, Math.min(list.length - 1, (index < 0 ? (delta > 0 ? -1 : list.length) : index) + delta))];
    if (next) openApplication(next.id);
  };
  useHotkeys({
    j: () => move(1), k: () => move(-1), ArrowDown: () => move(1), ArrowUp: () => move(-1),
    Escape: () => navigate("pipeline"), e: () => { if (selected) openEdit(selected); }, f: () => searchRef.current?.focus(),
    ...Object.fromEntries(STAGES.map((stage, position) => [String(position + 1), () => { if (selected) void setStatus(selected, stage.status); }])),
  });

  return <div className={`page pipeline ${selected ? "has-pane" : ""}`}>
    <div className="list-col">
      <header className="list-head">
        <h1>Pipeline <span className="muted">{pluralize(hunt.applications.length, "application")}</span></h1>
        <label className="search"><Icon name="search" size={16} /><input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search company, role, city, or text in the JD" aria-label="Search applications" />{query && <button type="button" className="icon-btn tiny" onClick={() => setQuery("")} aria-label="Clear search"><Icon name="x" size={14} /></button>}</label>
        <Segmented label="Filter" value={filter} onChange={(value) => { setFilter(value); if (selectedId) navigate("pipeline", selectedId); }} options={PIPELINE_FILTERS.map((entry) => ({ id: entry.id, label: entry.label, count: counts[entry.id] }))} />
        <div className="list-tools">
          <select value={country} onChange={(event) => setCountry(event.target.value)} aria-label="Country"><option value="">All countries</option>{countries.map((name) => <option key={name}>{name}</option>)}</select>
          <select value={sort} onChange={(event) => setSort(event.target.value as Sort)} aria-label="Sort">{SORTS.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</select>
        </div>
      </header>
      <ul className="rows" ref={listRef}>
        {list.map((application) => <li key={application.id}>
          <a href={`#/pipeline/${encodeURIComponent(application.id)}`} className={`row ${application.id === selectedId ? "on" : ""}`} data-closed={isTerminal(application.status)}>
            <Avatar name={application.company} size={34} />
            <span className="row-main">
              <span className="row-title">{application.priority === 1 && <Icon name="star" size={13} className="pin" />}<b>{application.company}</b><span className="row-role">{application.position}</span></span>
              <span className="row-meta"><StageChip status={application.status} size="sm" /><span><Flag country={application.country} />{application.city || application.country || "—"}</span>{application.fitScore !== null && <span className="fit-num" data-band={application.fitScore >= 75 ? "high" : application.fitScore >= 55 ? "mid" : "low"}>{application.fitScore} fit</span>}</span>
            </span>
            <span className="row-when" title="Last activity">{ago(lastActivity(application))}</span>
          </a>
        </li>)}
        {!list.length && <li><Empty icon="search" title={query ? "No matches" : "Nothing here"} action={!query && filter === "active" ? <button type="button" className="btn primary" onClick={() => openAdd()}>Add an application</button> : undefined}>{query ? "Try fewer words, or switch the filter to All." : filter === "talks" ? "No conversations yet — they'll show up here as soon as a recruiter replies." : "Change the filter to see more."}</Empty></li>}
      </ul>
    </div>
    <div className="pane-col">
      {selected
        ? <ApplicationPane key={selected.id} application={selected} tab={tab || ""} onClose={() => navigate("pipeline")} />
        : <div className="pane-empty">
          <StageOverview applications={hunt.applications} onPick={(value) => setFilter(value)} />
          <Empty icon="pipeline" title="Pick an application">Everything about it in one place: stage, next step, emails, interviews and the job fit.</Empty>
          <ul className="shortcuts"><li><Kbd>J</Kbd><Kbd>K</Kbd> move</li><li><Kbd>1</Kbd>–<Kbd>6</Kbd> set stage</li><li><Kbd>E</Kbd> edit</li><li><Kbd>F</Kbd> search</li><li><Kbd>N</Kbd> new</li><li><Kbd>⌘K</Kbd> anything</li></ul>
        </div>}
    </div>
  </div>;
}
