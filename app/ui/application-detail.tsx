"use client";

import { FormEvent, useMemo, useState } from "react";
import { analyzeJob } from "../../lib/fit";
import { mailtoLink, renderTemplate, TEMPLATES, type TemplateId } from "../../lib/templates";
import type { Application } from "../../lib/types";
import { FitPanel, PermitCheck } from "./fit-panel";
import { api, coldnessOf, copyText, dateTimeInputValue, formatDate, formatDateTime, Modal, ScoreBadge, statusKey, statusLabel } from "./shared";

type Props = {
  application: Application;
  onClose: () => void;
  onEdit: () => void;
  onFollowUp: () => void;
  onUpdated: (application: Application) => void;
  onToast: (message: string) => void;
  demoMode: boolean;
  senderName: string;
};

const PRIORITY = ["", "★ High", "Normal", "Low"];

export default function ApplicationDetail({ application, onClose, onEdit, onFollowUp, onUpdated, onToast, demoMode, senderName }: Props) {
  const [tab, setTab] = useState<"overview" | "interviews" | "outreach" | "timeline">("overview");
  const [template, setTemplate] = useState<TemplateId>("follow-up");
  const [draft, setDraft] = useState(() => renderTemplate("follow-up", application, senderName));
  const [busy, setBusy] = useState(false);
  const [tomorrowAtTen] = useState(() => dateTimeInputValue(new Date(Date.now() + 86_400_000).toISOString()).slice(0, 11) + "10:00");
  const analysis = useMemo(() => application.notes.length >= 160 ? analyzeJob({ title: application.position, text: application.notes, country: application.country }) : null, [application]);
  const coldness = coldnessOf(application);

  const timeline = useMemo(() => [
    ...application.statusHistory.map((change) => ({ id: change.id, at: change.changedAt, icon: "◆", text: change.fromStatus ? `${statusLabel(change.fromStatus)} → ${statusLabel(change.toStatus)}` : `Created as ${statusLabel(change.toStatus)}`, followUpId: "" })),
    ...application.followUps.map((followUp) => ({ id: followUp.id, at: followUp.occurredAt, icon: "↗", text: `${followUp.method || "Touch"}${followUp.notes ? ` — ${followUp.notes}` : ""}`, followUpId: followUp.id })),
    ...application.interviews.map((interview) => ({ id: interview.id, at: interview.scheduledAt, icon: "☏", text: `${interview.stage || "Interview"}${interview.format ? ` (${interview.format})` : ""}${interview.outcome ? ` · ${interview.outcome}` : ""}`, followUpId: "" })),
  ].sort((a, b) => b.at.localeCompare(a.at)), [application]);

  async function mutate(body: Record<string, unknown>, success: string) {
    if (demoMode) { onToast("Preview mode · connect D1 to save interviews"); return; }
    setBusy(true);
    try {
      const { application: updated } = await api<{ application: Application }>("/api/jobs", body);
      onUpdated(updated);
      onToast(success);
    } catch (error) { onToast(error instanceof Error ? error.message : "Could not save"); }
    finally { setBusy(false); }
  }

  async function addInterview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    await mutate({ action: "saveInterview", interview: { ...data, applicationId: application.id, scheduledAt: new Date(String(data.scheduledAt)).toISOString() } }, "Interview scheduled");
    form.reset();
  }

  function chooseTemplate(id: TemplateId) {
    setTemplate(id);
    setDraft(renderTemplate(id, application, senderName));
  }

  return (
    <Modal labelledBy="detail-title" className="detail-modal wide-modal" onClose={onClose}>
      <div className="modal-head">
        <div>
          <p className="eyebrow">Application detail</p>
          <h2 id="detail-title">{application.company}</h2>
          <p>{application.position} · {application.city}{application.country ? `, ${application.country}` : ""}</p>
        </div>
        <button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button>
      </div>
      <div className="detail-badges"><span className="status-pill" data-status={statusKey(application.status)}>{statusLabel(application.status)}</span><ScoreBadge score={application.fitScore} />{application.priority === 1 && <span className="chip star">★ Priority</span>}<span className="coldness-chip" data-level={coldness.level}>{coldness.label}</span></div>
      <div className="detail-tabs" role="tablist">{(["overview", "interviews", "outreach", "timeline"] as const).map((id) => <button key={id} role="tab" type="button" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>{id === "interviews" ? `Interviews (${application.interviews.length})` : id === "timeline" ? `Timeline (${timeline.length})` : id[0].toUpperCase() + id.slice(1)}</button>)}</div>

      {tab === "overview" && <>
        <dl className="detail-grid">
          <div><dt>Work mode</dt><dd>{application.workMode || "—"}</dd></div>
          <div><dt>Source</dt><dd>{application.source || "—"}</dd></div>
          <div><dt>Salary range</dt><dd>{application.salaryRange || "—"}</dd></div>
          <div><dt>Applied</dt><dd>{formatDate(application.appliedAt)}</dd></div>
          <div><dt>Last touch</dt><dd>{application.lastFollowUpAt ? formatDate(application.lastFollowUpAt) : "Not yet"}</dd></div>
          <div><dt>Next step</dt><dd>{application.nextAction || (application.nextActionAt ? "Planned" : "—")}{application.nextActionAt ? ` · ${formatDate(application.nextActionAt)}` : ""}</dd></div>
          <div><dt>Résumé sent</dt><dd>{application.resumeVersion || "—"}</dd></div>
          <div><dt>Visa / German</dt><dd>{application.visaSponsorship} · {application.languageRequirement}</dd></div>
          <div><dt>Priority</dt><dd>{PRIORITY[application.priority] || "Normal"}</dd></div>
          <div><dt>Deadline</dt><dd>{formatDate(application.deadlineAt)}</dd></div>
          <div className="wide"><dt>Contact</dt><dd>{application.contactName || "—"}{application.contactEmail ? ` · ${application.contactEmail}` : ""}{application.contactUrl && <> · <a href={application.contactUrl} target="_blank" rel="noreferrer">profile ↗</a></>}</dd></div>
        </dl>
        {analysis && <FitPanel analysis={analysis} />}
        <PermitCheck country={application.country} city={application.city} salaryMin={application.salaryMin} />
        <div className="detail-notes"><p className="eyebrow">Job description &amp; notes</p><div>{application.notes || "No notes recorded yet."}</div></div>
      </>}

      {tab === "interviews" && <div className="interview-tab">
        {application.interviews.length ? <ul className="interview-list">{application.interviews.map((interview) => <li key={interview.id}>
          <div><strong>{interview.stage || "Interview"}</strong><span>{formatDateTime(interview.scheduledAt)}{interview.format ? ` · ${interview.format}` : ""}{interview.withWhom ? ` · ${interview.withWhom}` : ""}</span>{interview.notes && <small>{interview.notes}</small>}</div>
          <select aria-label="Interview outcome" value={interview.outcome} disabled={busy} onChange={(event) => void mutate({ action: "saveInterview", interview: { id: interview.id, applicationId: application.id, outcome: event.target.value } }, "Outcome saved")}><option value="">Outcome pending</option><option>Went well</option><option>Unsure</option><option>Passed</option><option>Rejected</option></select>
          <button type="button" className="text-button danger-text" disabled={busy} onClick={() => void mutate({ action: "deleteInterview", interviewId: interview.id }, "Interview removed")}>Remove</button>
        </li>)}</ul> : <p className="muted-line">No interviews scheduled yet. Interviews appear in Today&apos;s actions with a countdown and a thank-you reminder afterwards.</p>}
        <form className="interview-form" onSubmit={addInterview}>
          <p className="eyebrow">Schedule an interview</p>
          <div className="form-grid">
            <label><span>Date &amp; time *</span><input type="datetime-local" name="scheduledAt" required defaultValue={tomorrowAtTen} /></label>
            <label><span>Stage</span><select name="stage" defaultValue="Recruiter screen"><option>Recruiter screen</option><option>Hiring manager</option><option>Technical interview</option><option>Coding challenge</option><option>System design</option><option>Case study / take-home review</option><option>Final round</option><option>Offer call</option></select></label>
            <label><span>Format</span><select name="format" defaultValue="Video"><option>Video</option><option>Phone</option><option>On-site</option></select></label>
            <label><span>With</span><input name="withWhom" placeholder="Names / roles" /></label>
            <label className="wide"><span>Prep notes</span><textarea name="notes" rows={3} placeholder="Topics to revise, questions to ask, links…" /></label>
          </div>
          <div className="modal-actions"><button className="button primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Add interview"}</button></div>
        </form>
      </div>}

      {tab === "outreach" && <div className="outreach-tab">
        <div className="template-picker">{TEMPLATES.map((entry) => <button type="button" key={entry.id} className={template === entry.id ? "active" : ""} onClick={() => chooseTemplate(entry.id)}>{entry.label}</button>)}</div>
        <label><span>Subject</span><input value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} /></label>
        <label><span>Message</span><textarea rows={11} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} /></label>
        <div className="modal-actions">
          <button type="button" className="button ghost" onClick={async () => onToast(await copyText(`${draft.subject}\n\n${draft.body}`) ? "Message copied" : "Copy is unavailable here")}>Copy</button>
          {application.contactEmail && <a className="button ghost" href={mailtoLink(application.contactEmail, draft.subject, draft.body)}>Open in email ↗</a>}
          <button type="button" className="button primary" onClick={onFollowUp}>Log this touch ↗</button>
        </div>
        <p className="muted-line">Drafts are starting points — replace anything in [brackets] and add one specific detail about the team.</p>
      </div>}

      {tab === "timeline" && <ol className="timeline">{timeline.map((entry) => <li key={entry.id}><span className="timeline-icon">{entry.icon}</span><div><strong>{entry.text}</strong><small>{formatDateTime(entry.at)}</small></div>{entry.followUpId && <button type="button" className="text-button danger-text" disabled={busy} onClick={() => void mutate({ action: "deleteFollowUp", followUpId: entry.followUpId }, "Touch removed")}>Remove</button>}</li>)}{!timeline.length && <li className="muted-line">Nothing recorded yet.</li>}</ol>}

      <div className="modal-actions">
        {application.jobUrl && <a className="button primary" href={application.jobUrl} target="_blank" rel="noopener noreferrer">View job posting <span>↗</span></a>}
        <button className="button ghost" type="button" onClick={onFollowUp}>↗ Log touch</button>
        <button className="button ghost" type="button" onClick={onEdit}>✎ Edit record</button>
      </div>
    </Modal>
  );
}
