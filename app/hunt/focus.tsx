"use client";

import { useMemo, useState } from "react";
import type { ActionItem } from "../../lib/actions";
import { STALE_AFTER_DAYS } from "../../lib/actions";
import { funnel, median, responseTimes } from "../../lib/insights";
import type { Application } from "../../lib/types";
import { useWorkspace } from "./context";
import { useShortlist } from "./shortlist";
import { tierOf } from "../../lib/shortlist";
import { LeadRow } from "./lead-row";
import { DAY, daysFromNow, formatDate, fromDateInput, isConversation, isFuture, isTerminal, pluralize, quietDays, shortDate, streakOf, weekStart, weeklyCounts } from "./model";
import { Avatar, Empty, Icon, type IconName, Menu } from "./ui";

const KIND: Record<ActionItem["kind"], { icon: IconName; tone: string }> = {
  interview: { icon: "calendar", tone: "interview" },
  "thank-you": { icon: "mail", tone: "screen" },
  scheduled: { icon: "clock", tone: "final" },
  "follow-up": { icon: "mail", tone: "applied" },
  offer: { icon: "star", tone: "offer" },
  deadline: { icon: "clock", tone: "rejected" },
};

function greeting() {
  const hour = new Date().getHours();
  return hour < 5 ? "Working late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

function dueLabel(item: ActionItem) {
  if (item.dueInDays < 0) return { text: `${-item.dueInDays}d overdue`, tone: "late" };
  if (item.dueInDays === 0) return { text: "today", tone: "now" };
  if (item.dueInDays === 1) return { text: "tomorrow", tone: "soon" };
  return { text: `in ${item.dueInDays}d`, tone: "later" };
}

function Task({ item }: { item: ActionItem }) {
  const { hunt, openApplication } = useWorkspace();
  const { application } = item;
  const meta = KIND[item.kind];
  const due = dueLabel(item);
  const snooze = (days: number) => hunt.update(application.id, { nextActionAt: fromDateInput(daysFromNow(days)), nextAction: item.kind === "scheduled" ? application.nextAction || "Follow up" : "Follow up" }, `Snoozed until ${shortDate(fromDateInput(daysFromNow(days)))}`, true);
  const primary = item.kind === "interview" ? { label: "Prep", tab: "interviews" }
    : item.kind === "thank-you" ? { label: item.title.startsWith("Send") ? "Write it" : "Record", tab: item.title.startsWith("Send") ? "email:thank-you" : "interviews" }
      : item.kind === "follow-up" ? { label: "Draft", tab: "email:follow-up" }
        : { label: "Open", tab: "" };
  const canComplete = item.kind === "follow-up" || item.kind === "scheduled" || (item.kind === "thank-you" && item.title.startsWith("Send"));

  return <li className="task" data-tone={meta.tone}>
    <button type="button" className="task-body" onClick={() => openApplication(application.id)}>
      <span className="task-icon"><Icon name={meta.icon} size={17} /></span>
      <span className="task-text"><strong>{item.title}</strong><span>{application.company} · {application.position}</span></span>
      <span className={`due ${due.tone}`}>{due.text}</span>
    </button>
    <div className="task-actions">
      <button type="button" className="btn sm" onClick={() => openApplication(application.id, primary.tab)}>{primary.label}</button>
      {canComplete && <button type="button" className="icon-btn" title="Done — log it" aria-label="Done, log it" onClick={() => void hunt.logTouch(application.id, { method: item.kind === "thank-you" ? "Interview thank-you" : "Email", notes: item.kind === "scheduled" ? application.nextAction : "" }, `Logged for ${application.company}`)}><Icon name="check" size={17} /></button>}
      {item.kind !== "interview" && <Menu label="Snooze" trigger={() => <button type="button" className="icon-btn" title="Snooze" aria-label="Snooze"><Icon name="snooze" size={16} /></button>}>
        {(close) => <>{[[2, "2 days"], [7, "1 week"], [14, "2 weeks"]].map(([days, label]) => <button key={label} type="button" role="menuitem" onClick={() => { close(); void snooze(Number(days)); }}>{label}<span>{shortDate(fromDateInput(daysFromNow(Number(days))))}</span></button>)}</>}
      </Menu>}
    </div>
  </li>;
}

function GoneQuiet({ quiet }: { quiet: Application[] }) {
  const { hunt, openApplication } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const chosen = quiet.filter((application) => !excluded.has(application.id));
  const toggle = (id: string) => setExcluded((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  return <section className="card quiet">
    <div className="card-head">
      <span className="card-icon ghost"><Icon name="ghost" size={18} /></span>
      <div><h2>Gone quiet</h2><p>{pluralize(quiet.length, "application")} without a reply for over {STALE_AFTER_DAYS} days. After a month of silence most are a no — close them so your pipeline shows what&apos;s really alive. You can reopen any of them.</p></div>
    </div>
    <div className="quiet-actions">
      <button type="button" className="btn" onClick={() => setOpen((value) => !value)}>{open ? "Hide list" : "Review list"}<Icon name={open ? "chevronDown" : "chevronRight"} size={15} /></button>
      <button type="button" className="btn dark" disabled={!chosen.length} onClick={() => void hunt.bulkStatus(chosen.map((application) => application.id), "Ghosted", `Closed ${pluralize(chosen.length, "application")} as ghosted`)}>Close {open && excluded.size ? chosen.length : "all"} as ghosted</button>
    </div>
    {open && <ul className="quiet-list">{quiet.map((application) => <li key={application.id}>
      <label><input type="checkbox" checked={!excluded.has(application.id)} onChange={() => toggle(application.id)} aria-label={`Include ${application.company}`} /></label>
      <button type="button" className="quiet-item" onClick={() => openApplication(application.id)}><Avatar name={application.company} size={26} /><span><b>{application.company}</b> {application.position}</span></button>
      <span className="muted">{quietDays(application)}d quiet</span>
      <button type="button" className="btn sm ghost" onClick={() => openApplication(application.id, "email:check-in")}>Nudge</button>
    </li>)}</ul>}
  </section>;
}

function Rhythm({ applications, goal }: { applications: Application[]; goal: number }) {
  const weeksShown = 18;
  const streak = streakOf(useMemo(() => weeklyCounts(applications, 26), [applications]));
  const { cells, first, max } = useMemo(() => {
    const start = weekStart() - (weeksShown - 1) * 7 * DAY; // a Monday
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const todayIndex = Math.round((today.getTime() - start) / DAY);
    const counts = Array.from({ length: weeksShown * 7 }, (_, index) => (index > todayIndex ? -1 : 0));
    for (const application of applications) {
      const day = new Date(application.appliedAt); day.setHours(0, 0, 0, 0);
      const index = Math.round((day.getTime() - start) / DAY);
      if (index >= 0 && index <= todayIndex) counts[index] += 1;
    }
    return { cells: counts, first: start, max: Math.max(1, ...counts) };
  }, [applications]);
  return <section className="card rhythm">
    <div className="card-head tight"><div><h2>Your rhythm</h2><p>{streak ? `${pluralize(streak, "week")} in a row with an application` : "Apply this week to start a streak"} · goal {goal}/week</p></div></div>
    <div className="heat" role="img" aria-label={`Applications per day since ${formatDate(new Date(first).toISOString())}`}>{cells.map((count, index) => <i key={index} data-level={count < 0 ? "pad" : count === 0 ? 0 : Math.min(4, Math.ceil((count / max) * 4))} title={count > 0 ? `${pluralize(count, "application")} on ${formatDate(new Date(first + index * DAY).toISOString())}` : undefined} />)}</div>
    <div className="heat-legend"><span>{shortDate(new Date(first).toISOString())}</span><span>less <i data-level="0" /><i data-level="1" /><i data-level="2" /><i data-level="3" /><i data-level="4" /> more</span><span>today</span></div>
  </section>;
}

export default function Focus({ actions }: { actions: ActionItem[] }) {
  const { hunt, radar, navigate, openAdd } = useWorkspace();
  const { applications } = hunt;
  const goal = typeof hunt.settings.weeklyGoal === "number" ? hunt.settings.weeklyGoal : 10;
  const [thisWeek] = weeklyCounts(applications, 1);
  const talks = applications.filter((application) => isConversation(application.status));
  const waiting = applications.filter((application) => application.status === "Applied");
  const stages = funnel(applications);
  const replyRate = stages[0].count ? stages[1].count / stages[0].count : 0;
  const medianReply = median(responseTimes(applications));
  const quiet = useMemo(() => applications.filter((application) => application.status === "Applied" && !isTerminal(application.status) && quietDays(application) > STALE_AFTER_DAYS && !isFuture(application.nextActionAt)).sort((a, b) => quietDays(b) - quietDays(a)), [applications]);
  const minScore = radar.state?.settings.minScore ?? 0;
  const { tiers } = useShortlist();
  // Shortlist first: leads that pass the gates, by tier and then fit.
  const fresh = useMemo(() => (radar.state?.leads || []).filter((lead) => lead.state === "new" && lead.fitScore >= minScore).map((lead) => ({ lead, rank: tierOf(lead, tiers) }))
    .filter((entry) => entry.rank.gate.pass).sort((a, b) => a.rank.tier.localeCompare(b.rank.tier) || b.lead.fitScore - a.lead.fitScore).map((entry) => entry.lead), [radar.state, minScore, tiers]);
  const strong = fresh.filter((lead) => tierOf(lead, tiers).tier === "A").length;
  const urgent = actions.filter((item) => item.dueInDays <= 0).length;

  const summary = actions.length
    ? `${urgent ? `${pluralize(urgent, "thing")} need${urgent === 1 ? "s" : ""} you today` : `${pluralize(actions.length, "thing")} coming up`}${strong ? `, and ${strong} Tier A ${strong === 1 ? "lead is" : "leads are"} waiting.` : "."}`
    : strong ? `Nothing urgent. ${strong} Tier A ${strong === 1 ? "lead is" : "leads are"} waiting — a good moment to apply.` : "Nothing urgent. A good moment to apply somewhere new.";

  return <div className="page focus">
    <header className="page-head">
      <div>
        <p className="eyebrow">{new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}</p>
        <h1>{greeting()}, {hunt.settings.firstName as string || "Sagnik"}.</h1>
        <p className="lede">{summary}</p>
      </div>
    </header>

    <section className="vitals">
      <button type="button" className="vital" onClick={() => navigate("progress")}>
        <span>This week</span><strong>{thisWeek}<small>/{goal}</small></strong>
        <span className="meter"><i style={{ width: `${Math.min(100, (thisWeek / Math.max(goal, 1)) * 100)}%` }} /></span>
      </button>
      <button type="button" className="vital" onClick={() => navigate("pipeline", "~talks")}><span>In talks</span><strong>{talks.length}</strong><span className="vital-note">{talks.length ? talks.slice(0, 2).map((application) => application.company).join(", ") : "screens to offers"}</span></button>
      <button type="button" className="vital" onClick={() => navigate("pipeline", "~waiting")}><span>Waiting to hear</span><strong>{waiting.length - quiet.length}</strong><span className="vital-note">{quiet.length ? `+${quiet.length} gone quiet` : "under 30 days"}</span></button>
      <button type="button" className="vital" onClick={() => navigate("progress")}><span>Reply rate</span><strong>{Math.round(replyRate * 100)}<small>%</small></strong><span className="vital-note">{medianReply !== null ? `usually ~${medianReply} days` : "no replies yet"}</span></button>
    </section>

    <div className="focus-grid">
      <div className="col">
        <section className="card">
          <div className="card-head"><div><h2>Needs you{actions.length ? <span className="count">{actions.length}</span> : null}</h2><p>Follow-ups on a sensible rhythm, interviews, deadlines and the steps you planned.</p></div></div>
          {actions.length
            ? <ul className="tasks">{actions.map((item) => <Task key={item.key} item={item} />)}</ul>
            : <Empty icon="check" title="You're clear" action={<button type="button" className="btn primary" onClick={() => openAdd()}><Icon name="plus" size={16} />Add an application</button>}>No follow-ups, interviews or deadlines need you right now.</Empty>}
        </section>
        {quiet.length > 0 && <GoneQuiet quiet={quiet} />}
      </div>

      <div className="col">
        <section className="card">
          <div className="card-head"><div><h2>Fresh leads{fresh.length ? <span className="count">{fresh.length}</span> : null}</h2><p>{radar.state?.lastScan?.at ? `Scanned ${new Date(radar.state.lastScan.at).toDateString() === new Date().toDateString() ? "today" : formatDate(radar.state.lastScan.at)} · gates passed, tier A first` : "From your job boards, scored against your profile"}</p></div>
            <button type="button" className="icon-btn" onClick={() => void radar.scan()} disabled={Boolean(radar.scanning)} title="Scan now" aria-label="Scan now"><Icon name="refresh" size={17} className={radar.scanning ? "spin" : ""} /></button>
          </div>
          {fresh.length
            ? <div className="lead-stack">{fresh.slice(0, 5).map((lead) => <LeadRow key={lead.id} lead={lead} compact />)}</div>
            : <Empty icon="discover" title={radar.state ? "No new leads" : "Loading leads…"}>{radar.state ? "Scan your job boards, or add more companies in Discover." : null}</Empty>}
          {fresh.length > 5 && <button type="button" className="card-link" onClick={() => navigate("discover")}>See all {fresh.length} in Discover<Icon name="arrowRight" size={15} /></button>}
        </section>
        <Rhythm applications={applications} goal={goal} />
      </div>
    </div>
  </div>;
}
