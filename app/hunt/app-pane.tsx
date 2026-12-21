"use client";

import { type FormEvent, type ReactNode, useMemo, useState } from "react";
import { followUpCadence } from "../../lib/actions";
import { analyzeJob } from "../../lib/fit";
import { mailtoLink, renderTemplate, TEMPLATES, type TemplateId } from "../../lib/templates";
import type { Application } from "../../lib/types";
import { useWorkspace } from "./context";
import { FitCard, PermitCheck } from "./fit";
import { ShortlistStrip } from "./shortlist";
import { CLOSE_OPTIONS, DAY, dateInput, dateTimeInput, daysFromNow, formatDate, formatDateTime, fromDateInput, isFuture, isTerminal, relative, STAGES, stageIndex, stageLabel, toneOf } from "./model";
import { Avatar, copyText, Flag, Icon, Menu, StageChip } from "./ui";

type Tab = "activity" | "email" | "interviews" | "job" | "details";
const TABS: { id: Tab; label: string }[] = [
  { id: "activity", label: "Activity" }, { id: "email", label: "Write" }, { id: "interviews", label: "Interviews" }, { id: "job", label: "Job & fit" }, { id: "details", label: "Details" },
];
const METHODS = ["Email", "LinkedIn", "Call", "Recruiter replied", "Other"];
const INTERVIEW_STAGES = ["Recruiter screen", "Hiring manager", "Technical interview", "Coding challenge", "System design", "Take-home review", "Final round", "Offer call"];

function Stepper({ application }: { application: Application }) {
  const { setStatus } = useWorkspace();
  const current = stageIndex(application.status);
  const closed = isTerminal(application.status);
  if (closed) {
    const lastActive = [...application.statusHistory].reverse().find((change) => stageIndex(change.toStatus) >= 0)?.toStatus || "Applied";
    const closedAt = [...application.statusHistory].reverse().find((change) => change.toStatus === application.status)?.changedAt || application.updatedAt;
    return <div className="closed-bar" data-tone={toneOf(application.status)}>
      <StageChip status={application.status} /><span>Closed {closedAt ? formatDate(closedAt) : ""}</span>
      <button type="button" className="btn sm" onClick={() => void setStatus(application, lastActive)}><Icon name="undo" size={14} />Reopen as {stageLabel(lastActive)}</button>
    </div>;
  }
  return <div className="stepper-row">
    <ol className="stepper" aria-label="Stage">{STAGES.map((stage, index) => <li key={stage.status} data-state={index < current ? "done" : index === current ? "now" : "next"} data-tone={stage.tone}>
      <button type="button" onClick={() => void setStatus(application, stage.status)} aria-current={index === current ? "step" : undefined} title={`Move to ${stage.short} (${index + 1})`}><i />{stage.short}</button>
    </li>)}</ol>
    <Menu label="Close application" trigger={() => <button type="button" className="btn sm ghost">Close<Icon name="chevronDown" size={14} /></button>}>
      {(close) => <>
        {application.status === "Offer" && <button type="button" role="menuitem" onClick={() => { close(); void setStatus(application, "Selected"); }}><Icon name="star" size={15} />Accepted the offer</button>}
        {CLOSE_OPTIONS.map((option) => <button type="button" role="menuitem" key={option.status} onClick={() => { close(); void setStatus(application, option.status); }}><i className="dot" data-tone={option.tone} />{option.label}</button>)}
      </>}
    </Menu>
  </div>;
}

function NextStep({ application }: { application: Application }) {
  const { hunt } = useWorkspace();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(application.nextAction);
  const [date, setDate] = useState(application.nextActionAt ? dateInput(application.nextActionAt) : daysFromNow(3));
  if (isTerminal(application.status)) return null;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    await hunt.update(application.id, { nextAction: text.trim() || "Follow up", nextActionAt: fromDateInput(date) }, "Next step planned");
    setEditing(false);
  };
  if (editing) return <form className="next-step editing" onSubmit={save}>
    <Icon name="clock" size={16} />
    <input value={text} onChange={(event) => setText(event.target.value)} placeholder="What's the next step?" autoFocus aria-label="Next step" />
    <input type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="Next step date" required />
    <button type="submit" className="btn sm primary">Save</button>
    <button type="button" className="btn sm ghost" onClick={() => setEditing(false)}>Cancel</button>
  </form>;
  const lastTouch = application.lastFollowUpAt || application.appliedAt;
  const autoAt = lastTouch ? new Date(new Date(lastTouch).getTime() + followUpCadence(application) * DAY).toISOString() : "";
  return <div className="next-step">
    <Icon name="clock" size={16} />
    {application.nextActionAt
      ? <p><b>{application.nextAction || "Next step"}</b> · {relative(application.nextActionAt)}</p>
      : <p className="muted">No step planned{!autoAt || isTerminal(application.status) ? "" : isFuture(autoAt) ? ` · you'll be reminded to follow up ${relative(autoAt)}` : ` · quiet since ${formatDate(lastTouch, { day: "numeric", month: "short" })} — worth a nudge, or close it`}</p>}
    <button type="button" className="btn sm ghost" onClick={() => { setText(application.nextAction); setEditing(true); }}>{application.nextActionAt ? "Change" : "Plan a step"}</button>
    {application.nextActionAt && <button type="button" className="icon-btn" aria-label="Clear next step" title="Clear" onClick={() => void hunt.update(application.id, { nextAction: "", nextActionAt: "" }, "Next step cleared", true)}><Icon name="x" size={15} /></button>}
  </div>;
}

function Activity({ application }: { application: Application }) {
  const { hunt } = useWorkspace();
  const [method, setMethod] = useState("Email");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(dateInput());
  const timeline = useMemo(() => [
    ...application.statusHistory.map((change) => ({ id: change.id, at: change.changedAt, kind: "status" as const, tone: toneOf(change.toStatus), title: change.fromStatus ? `Moved to ${stageLabel(change.toStatus)}` : `Applied`, note: change.fromStatus ? `from ${stageLabel(change.fromStatus)}` : application.source ? `via ${application.source}` : "" })),
    ...application.followUps.map((followUp) => ({ id: followUp.id, at: followUp.occurredAt, kind: "touch" as const, tone: "touch", title: followUp.method || "Touch", note: followUp.notes })),
    ...application.interviews.map((interview) => ({ id: interview.id, at: interview.scheduledAt, kind: "interview" as const, tone: "interview", title: interview.stage || "Interview", note: [interview.format, interview.withWhom, interview.outcome].filter(Boolean).join(" · ") })),
  ].sort((a, b) => b.at.localeCompare(a.at)), [application]);

  async function log(event: FormEvent) {
    event.preventDefault();
    await hunt.logTouch(application.id, { method, notes: notes.trim(), occurredAt: date === dateInput() ? new Date().toISOString() : fromDateInput(date) });
    setNotes("");
  }

  return <div className="activity">
    <form className="log-form" onSubmit={log}>
      <div className="chips small" role="radiogroup" aria-label="How">{METHODS.map((option) => <button type="button" key={option} role="radio" aria-checked={method === option} className={method === option ? "on" : ""} onClick={() => setMethod(option)}>{option}</button>)}</div>
      <div className="log-row">
        <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="What happened? e.g. Sent a short note to the recruiter" aria-label="Note" />
        <input type="date" value={date} max={dateInput()} onChange={(event) => setDate(event.target.value)} aria-label="When" />
        <button type="submit" className="btn primary sm">Log</button>
      </div>
    </form>
    <ol className="timeline">{timeline.map((entry) => <li key={entry.id} data-tone={entry.tone}>
      <i />
      <div><strong>{entry.title}</strong>{entry.note && <span>{entry.note}</span>}</div>
      <time dateTime={entry.at} title={formatDateTime(entry.at)}>{formatDate(entry.at, { day: "numeric", month: "short" })}</time>
      {entry.kind === "touch" && <button type="button" className="icon-btn tiny" aria-label="Remove" title="Remove" onClick={() => void hunt.deleteTouch(application.id, entry.id)}><Icon name="x" size={13} /></button>}
    </li>)}</ol>
  </div>;
}

function Write({ application, initial }: { application: Application; initial: TemplateId }) {
  const { hunt, notify, senderName } = useWorkspace();
  const [template, setTemplate] = useState<TemplateId>(initial);
  const [draft, setDraft] = useState(() => renderTemplate(initial, application, senderName));
  const choose = (id: TemplateId) => { setTemplate(id); setDraft(renderTemplate(id, application, senderName)); };
  return <div className="write">
    <div className="chips small">{TEMPLATES.map((entry) => <button type="button" key={entry.id} className={template === entry.id ? "on" : ""} onClick={() => choose(entry.id)}>{entry.label}</button>)}</div>
    <label className="field"><span>Subject</span><input value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} /></label>
    <label className="field"><span>Message</span><textarea rows={12} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} /></label>
    <p className="muted small">Replace anything in [brackets] and add one detail only you would know about the team.</p>
    <div className="row-actions">
      <button type="button" className="btn" onClick={async () => notify(await copyText(`${draft.subject}\n\n${draft.body}`) ? "Copied — paste it into your email" : "Copy isn't available here")}><Icon name="copy" size={15} />Copy</button>
      {application.contactEmail && <a className="btn" href={mailtoLink(application.contactEmail, draft.subject, draft.body)}><Icon name="mail" size={15} />Open in mail</a>}
      <button type="button" className="btn primary" onClick={() => void hunt.logTouch(application.id, { method: template === "thank-you" ? "Interview thank-you" : "Email", notes: draft.subject }, "Logged as sent")}><Icon name="check" size={15} />I sent it</button>
    </div>
  </div>;
}

function Interviews({ application }: { application: Application }) {
  const { hunt } = useWorkspace();
  const [when, setWhen] = useState(() => `${dateTimeInput(Date.now() + DAY).slice(0, 11)}10:00`);
  const [stage, setStage] = useState(INTERVIEW_STAGES[0]);
  const [format, setFormat] = useState("Video");
  const [withWhom, setWithWhom] = useState("");
  const [notes, setNotes] = useState("");
  const sorted = [...application.interviews].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  async function add(event: FormEvent) {
    event.preventDefault();
    const ok = await hunt.saveInterview(application.id, { scheduledAt: new Date(when).toISOString(), stage, format, withWhom, notes }, "Interview added — it'll show in Focus");
    if (ok) { setWithWhom(""); setNotes(""); }
  }
  return <div className="interviews">
    {sorted.length ? <ul className="interview-list">{sorted.map((interview) => {
      const future = isFuture(interview.scheduledAt);
      return <li key={interview.id} data-future={future}>
        <div className="interview-when"><b>{formatDate(interview.scheduledAt, { day: "numeric", month: "short" })}</b><span>{formatDate(interview.scheduledAt, { hour: "2-digit", minute: "2-digit" })}</span></div>
        <div className="interview-what"><strong>{interview.stage || "Interview"}</strong><span>{[interview.format, interview.withWhom].filter(Boolean).join(" · ")}{future ? ` · ${relative(interview.scheduledAt)}` : ""}</span>{interview.notes && <p>{interview.notes}</p>}</div>
        <select value={interview.outcome} aria-label="Outcome" onChange={(event) => void hunt.saveInterview(application.id, { id: interview.id, outcome: event.target.value }, "Outcome saved")}><option value="">{future ? "Upcoming" : "How did it go?"}</option><option>Went well</option><option>Unsure</option><option>Passed</option><option>Rejected</option></select>
        <button type="button" className="icon-btn tiny" aria-label="Remove interview" onClick={() => void hunt.deleteInterview(application.id, interview.id)}><Icon name="x" size={13} /></button>
      </li>;
    })}</ul> : <p className="muted">No interviews yet. Add one and you&apos;ll get a reminder the day before, and a nudge to send a thank-you after.</p>}
    <form className="interview-form" onSubmit={add}>
      <h3>Add an interview</h3>
      <div className="grid-2">
        <label className="field"><span>When</span><input type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} required /></label>
        <label className="field"><span>Stage</span><select value={stage} onChange={(event) => setStage(event.target.value)}>{INTERVIEW_STAGES.map((option) => <option key={option}>{option}</option>)}</select></label>
        <div className="field"><span>Format</span><div className="chips small">{["Video", "Phone", "On-site"].map((option) => <button type="button" key={option} className={format === option ? "on" : ""} onClick={() => setFormat(option)}>{option}</button>)}</div></div>
        <label className="field"><span>With</span><input value={withWhom} onChange={(event) => setWithWhom(event.target.value)} placeholder="Names or roles" /></label>
        <label className="field wide"><span>Prep notes</span><textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Topics to revise, questions to ask…" /></label>
      </div>
      <button type="submit" className="btn primary sm">Add interview</button>
    </form>
  </div>;
}

function JobTab({ application }: { application: Application }) {
  const { hunt } = useWorkspace();
  const [notes, setNotes] = useState(application.notes);
  const analysis = useMemo(() => application.notes.length >= 160 ? analyzeJob({ title: application.position, text: application.notes, country: application.country }) : null, [application]);
  const dirty = notes !== application.notes;
  return <div className="job-tab">
    {analysis ? <FitCard analysis={analysis} /> : <p className="muted">Paste the job description below to get a fit score, gaps and a résumé suggestion.</p>}
    <PermitCheck country={application.country} city={application.city} salaryMin={application.salaryMin} />
    <label className="field"><span>Job description &amp; notes</span><textarea rows={14} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Paste the job description or write notes…" /></label>
    {dirty && <div className="row-actions"><button type="button" className="btn ghost" onClick={() => setNotes(application.notes)}>Discard</button><button type="button" className="btn primary" onClick={() => {
      const fresh = notes.length >= 160 ? analyzeJob({ title: application.position, text: notes, country: application.country }).score : application.fitScore;
      void hunt.update(application.id, { notes, fitScore: fresh ?? "" }, "Notes saved");
    }}>Save notes</button></div>}
  </div>;
}

function Details({ application }: { application: Application }) {
  const { openEdit } = useWorkspace();
  const rows: [string, ReactNode][] = [
    ["Applied", formatDate(application.appliedAt)], ["Found via", application.source || "—"], ["Résumé sent", application.resumeVersion || "—"],
    ["Work mode", application.workMode || "—"], ["Salary", application.salaryRange || "—"], ["Apply by", application.deadlineAt ? formatDate(application.deadlineAt) : "—"],
    ["Visa", application.visaSponsorship], ["Language", application.languageRequirement],
    ["Contact", application.contactName || "—"], ["Email", application.contactEmail ? <a className="link" href={`mailto:${application.contactEmail}`}>{application.contactEmail}</a> : "—"],
    ["Profile", application.contactUrl ? <a className="link" href={application.contactUrl} target="_blank" rel="noreferrer">Open <Icon name="external" size={12} /></a> : "—"],
    ["Posting", application.jobUrl ? <a className="link" href={application.jobUrl} target="_blank" rel="noreferrer">Open <Icon name="external" size={12} /></a> : "—"],
  ];
  return <div className="details">
    <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <button type="button" className="btn" onClick={() => openEdit(application)}><Icon name="edit" size={15} />Edit details</button>
  </div>;
}

export default function ApplicationPane({ application, tab: routeTab, onClose }: { application: Application; tab: string; onClose: () => void }) {
  const { hunt, openEdit } = useWorkspace();
  const [tabRaw, template] = routeTab.split(":");
  const [tab, setTab] = useState<Tab>(TABS.some((entry) => entry.id === tabRaw) ? tabRaw as Tab : "activity");
  const location = [application.city, application.country].filter(Boolean).join(", ");
  const upcoming = application.interviews.filter((interview) => isFuture(interview.scheduledAt)).length;

  return <section className="pane" aria-label={`${application.company} details`}>
    <header className="pane-head">
      <button type="button" className="icon-btn back" onClick={onClose} aria-label="Back to list"><Icon name="chevronLeft" /></button>
      <Avatar name={application.company} size={46} />
      <div className="pane-title">
        <h2>{application.company}<button type="button" className={`star ${application.priority === 1 ? "on" : ""}`} aria-label={application.priority === 1 ? "Unpin" : "Mark as dream role"} title="Dream role" onClick={() => void hunt.update(application.id, { priority: application.priority === 1 ? 2 : 1 }, application.priority === 1 ? "Unpinned" : "Pinned as a dream role")}><Icon name="star" size={17} /></button></h2>
        <p>{application.position}</p>
        <p className="pane-meta">{location && <span><Flag country={application.country} />{location}</span>}{application.workMode && <span>{application.workMode}</span>}<span>Applied {formatDate(application.appliedAt, { day: "numeric", month: "short" })} · {relative(application.appliedAt)}</span></p>
      </div>
      <div className="pane-tools">
        {application.jobUrl && <a className="icon-btn" href={application.jobUrl} target="_blank" rel="noreferrer" aria-label="Open job posting" title="Open job posting"><Icon name="external" size={17} /></a>}
        <button type="button" className="icon-btn" onClick={() => openEdit(application)} aria-label="Edit" title="Edit (E)"><Icon name="edit" size={17} /></button>
        <Menu label="More" trigger={() => <button type="button" className="icon-btn" aria-label="More"><Icon name="more" size={17} /></button>}>
          {(close) => <button type="button" role="menuitem" className="danger" onClick={() => { close(); onClose(); void hunt.archive(application.id); }}><Icon name="trash" size={15} />Delete application</button>}
        </Menu>
      </div>
    </header>
    <Stepper application={application} />
    <NextStep key={`${application.id}-${application.nextActionAt}`} application={application} />
    <ShortlistStrip application={application} />
    <nav className="tabs" role="tablist">{TABS.map((entry) => <button key={entry.id} type="button" role="tab" aria-selected={tab === entry.id} className={tab === entry.id ? "on" : ""} onClick={() => setTab(entry.id)}>
      {entry.label}{entry.id === "interviews" && application.interviews.length ? <span className="count">{upcoming || application.interviews.length}</span> : null}
    </button>)}</nav>
    <div className="pane-body">
      {tab === "activity" && <Activity application={application} />}
      {tab === "email" && <Write key={template || "follow-up"} application={application} initial={(TEMPLATES.some((entry) => entry.id === template) ? template : isTerminal(application.status) ? "check-in" : "follow-up") as TemplateId} />}
      {tab === "interviews" && <Interviews application={application} />}
      {tab === "job" && <JobTab key={application.id} application={application} />}
      {tab === "details" && <Details application={application} />}
    </div>
  </section>;
}
