"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import CompaniesView from "./companies-view";
import FormDetailsView from "./form-details-view";
import ApplicationDetail from "./ui/application-detail";
import ApplicationModal, { type ApplicationDraft } from "./ui/application-modal";
import DataView, { downloadApplicationsCsv } from "./ui/data-view";
import InsightsView from "./ui/insights-view";
import MapView from "./ui/map-view";
import PipelineBoard from "./ui/pipeline-board";
import RadarView from "./ui/radar-view";
import { runRadarScan } from "./ui/radar-scan";
import TodayPanel from "./ui/today-panel";
import { api, coldnessOf, daysSince, followUpAge, formatDate, formatDateTime, Modal, pad, ScoreBadge, StatusOptions, statusKey, statusLabel, todayInputValue, weeklyBuckets } from "./ui/shared";
import { computeActions } from "../lib/actions";
import { catalogMatch, normalizeCompanyName } from "../lib/company-catalog";
import { CONVERSATION_STATUSES, isRejected, isTerminal, type Application, type FollowUp, type JobBoard, type JobLead } from "../lib/types";

type View = "overview" | "applications" | "radar" | "insights" | "map" | "companies" | "followups" | "details" | "data";
type AuthState = "checking" | "locked" | "unlocked";
type SyncState = "loading" | "syncing" | "live" | "cached" | "demo";

const SESSION_CACHE_KEY = "job-tracker-applications-v2";

const NAV_ITEMS: { id: View; label: string; icon: string }[] = [
  { id: "overview", label: "Today", icon: "⌁" },
  { id: "applications", label: "Applications", icon: "▤" },
  { id: "radar", label: "Job radar", icon: "◎" },
  { id: "insights", label: "Insights", icon: "↗" },
  { id: "companies", label: "Companies", icon: "◫" },
  { id: "followups", label: "Gone cold", icon: "❄" },
  { id: "map", label: "Map", icon: "⌖" },
  { id: "details", label: "Form details", icon: "▣" },
  { id: "data", label: "Data", icon: "⛁" },
];

/** Fills fields added after the Sheets era so older cached or preview records render safely. */
function withDefaults(application: Partial<Application> & { id: string }): Application {
  return {
    company: "", position: "", city: "", country: "", workMode: "", jobUrl: "", source: "", salaryRange: "", salaryMin: null, contactName: "", contactEmail: "", contactUrl: "",
    status: "Applied", priority: 2, resumeVersion: "", visaSponsorship: "Unknown", languageRequirement: "Unknown", fitScore: null, appliedAt: "", lastFollowUpAt: "", nextActionAt: "",
    nextAction: "", deadlineAt: "", notes: "", updatedAt: "", followUps: [], interviews: [], statusHistory: [], ...application,
  };
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const DEMO_APPLICATIONS: Application[] = [
  withDefaults({ id: "demo-1", company: "Siemens", position: "AI Engineer", city: "Nuremberg", country: "Germany", workMode: "Hybrid", jobUrl: "https://jobs.siemens.com", source: "Company website", salaryRange: "€62k–€74k", salaryMin: 62000, contactName: "Anna Weber", status: "Interview", fitScore: 78, resumeVersion: "26a", appliedAt: daysAgo(20), lastFollowUpAt: daysAgo(16), notes: "Hiring manager interview next week.", updatedAt: daysAgo(16), interviews: [{ id: "iv-1", applicationId: "demo-1", scheduledAt: daysAgo(-2), stage: "Hiring manager", format: "Video", withWhom: "Anna Weber", notes: "", outcome: "" }], followUps: [{ id: "fu-1", applicationId: "demo-1", occurredAt: daysAgo(16), method: "Email", notes: "Shared portfolio." }], statusHistory: [{ id: "h1", applicationId: "demo-1", fromStatus: "", toStatus: "Applied", changedAt: daysAgo(20) }, { id: "h2", applicationId: "demo-1", fromStatus: "Applied", toStatus: "Interview", changedAt: daysAgo(12) }] }),
  withDefaults({ id: "demo-2", company: "Celonis", position: "NLP Engineer", city: "Munich", country: "Germany", workMode: "Hybrid", source: "LinkedIn", salaryRange: "€68k–€80k", salaryMin: 68000, status: "Applied", priority: 1, fitScore: 71, resumeVersion: "26a", appliedAt: daysAgo(9), notes: "Strong multilingual NLP fit.", updatedAt: daysAgo(9), statusHistory: [{ id: "h3", applicationId: "demo-2", fromStatus: "", toStatus: "Applied", changedAt: daysAgo(9) }] }),
  withDefaults({ id: "demo-3", company: "Adyen", position: "Machine Learning Engineer", city: "Amsterdam", country: "Netherlands", workMode: "Hybrid", source: "Job radar", status: "Technical Challenge", fitScore: 66, resumeVersion: "26c", visaSponsorship: "Sponsorship offered", appliedAt: daysAgo(25), lastFollowUpAt: daysAgo(8), notes: "Take-home submitted.", updatedAt: daysAgo(8), statusHistory: [{ id: "h4", applicationId: "demo-3", fromStatus: "", toStatus: "Applied", changedAt: daysAgo(25) }, { id: "h5", applicationId: "demo-3", fromStatus: "Applied", toStatus: "Technical Challenge", changedAt: daysAgo(15) }] }),
  withDefaults({ id: "demo-4", company: "Stripe", position: "Data Engineer", city: "Dublin", country: "Ireland", workMode: "Hybrid", source: "Company website", status: "Applied", fitScore: 58, resumeVersion: "26c data", appliedAt: daysAgo(38), notes: "Tailored to data engineering.", updatedAt: daysAgo(38), statusHistory: [{ id: "h6", applicationId: "demo-4", fromStatus: "", toStatus: "Applied", changedAt: daysAgo(38) }] }),
  withDefaults({ id: "demo-5", company: "Bosch", position: "Generative AI Engineer", city: "Stuttgart", country: "Germany", workMode: "On-site", source: "LinkedIn", contactName: "Mira Klein", status: "Rejected", languageRequirement: "German required", appliedAt: daysAgo(45), updatedAt: daysAgo(30), statusHistory: [{ id: "h7", applicationId: "demo-5", fromStatus: "", toStatus: "Applied", changedAt: daysAgo(45) }, { id: "h8", applicationId: "demo-5", fromStatus: "Applied", toStatus: "Rejected", changedAt: daysAgo(30) }] }),
];

function readApplicationCache() {
  try {
    const cached = JSON.parse(sessionStorage.getItem(SESSION_CACHE_KEY) || "null") as { applications?: Application[] } | null;
    return Array.isArray(cached?.applications) ? cached.applications.map(withDefaults) : null;
  } catch {
    sessionStorage.removeItem(SESSION_CACHE_KEY);
    return null;
  }
}

function writeApplicationCache(applications: Application[]) {
  try { sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({ applications, savedAt: Date.now() })); } catch { /* quota or private mode */ }
}

function PasswordWall({ onUnlock }: { onUnlock: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      if (!response.ok) { setError("That password did not open the door. Try again."); return; }
      onUnlock();
    } catch { setError("Could not reach the portal. Check your connection."); }
    finally { setBusy(false); }
  }

  return (
    <main className="gate-shell">
      <div className="gate-dashboard" aria-hidden="true">
        <header className="topbar"><Brand /><span className="year-chip">Europe · 2026</span></header>
        <div className="gate-grid">
          <aside><p className="eyebrow">Job command centre</p><h1>Make the next move count.</h1>{NAV_ITEMS.map((item) => <span key={item.id}>{item.icon} {item.label}</span>)}</aside>
          <section><div className="gate-stats"><i>24<small>Total applications</small></i><i>06<small>In conversation</small></i><i>03<small>Need a nudge</small></i></div><div className="gate-table"><h2>Recent applications</h2>{DEMO_APPLICATIONS.slice(0, 4).map((app) => <p key={app.id}><b>{app.company}</b><span>{app.position}</span><em>{app.status}</em></p>)}</div></section>
        </div>
      </div>
      <section className="lock-card" aria-labelledby="lock-title">
        <div className="lock-icon">✦</div>
        <p className="eyebrow">Private workspace</p>
        <h2 id="lock-title">The hunt stays personal.</h2>
        <p>Enter your portal password to see applications, leads, contact history, and the map.</p>
        <form onSubmit={submit}>
          <label htmlFor="portal-password">Portal password</label>
          <div className="password-field">
            <input id="portal-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your secret phrase" autoComplete="current-password" autoFocus required />
            <button type="submit" disabled={busy}>{busy ? "Opening…" : "Unlock"} <span>→</span></button>
          </div>
          <small className={error ? "gate-error" : ""}>{error || "Protected by a private, server-checked session."}</small>
        </form>
      </section>
    </main>
  );
}

function Brand() {
  return <a className="brand" href="#top" aria-label="Sagnik's Job Hunt home"><span className="brand-mark">S</span><span>Sagnik’s Job Hunt</span></a>;
}

function FollowUpModal({ application, onClose, onSave, busy }: { application: Application; onClose: () => void; onSave: (payload: { applicationId: string; occurredAt: string; method: string; notes: string; nextActionAt: string; nextAction: string }) => Promise<void>; busy: boolean }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await onSave({ applicationId: application.id, occurredAt: String(data.get("occurredAt")), method: String(data.get("method")), notes: String(data.get("notes")), nextActionAt: String(data.get("nextActionAt") || ""), nextAction: String(data.get("nextAction") || "") });
  }
  return (
    <Modal labelledBy="followup-title" className="followup-modal" onClose={onClose}>
      <div className="modal-head"><div><p className="eyebrow">Contact history</p><h2 id="followup-title">Log a touch</h2><p>{application.company} · {application.position}</p></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label><span>Date</span><input type="date" name="occurredAt" defaultValue={todayInputValue()} required /></label>
          <label><span>Method</span><select name="method" defaultValue="Email"><option>Email</option><option>LinkedIn</option><option>Call</option><option>Interview thank-you</option><option>Recruiter replied</option><option>Other</option></select></label>
          <label className="wide"><span>What happened?</span><textarea name="notes" rows={3} placeholder="Sent a short note and reiterated interest…" /></label>
          <label><span>Next step (optional)</span><input name="nextAction" placeholder="e.g. Nudge again if no reply" /></label>
          <label><span>Next step date</span><input type="date" name="nextActionAt" /></label>
        </div>
        <div className="modal-actions"><button className="button ghost" type="button" onClick={onClose}>Cancel</button><button className="button primary" type="submit" disabled={busy}>{busy ? "Logging…" : "Log touch"} <span>↗</span></button></div>
      </form>
    </Modal>
  );
}

function StatusSelect({ application, onChange }: { application: Application; onChange: (id: string, status: string) => void }) {
  return <select className="status-select" data-status={statusKey(application.status)} value={application.status} onChange={(event) => onChange(application.id, event.target.value)} aria-label={`Status for ${application.company}`}><StatusOptions /></select>;
}

function ApplicationsTable({ applications, onStatus, onFollowUp, onView, onEdit, onDelete, showUpdatedAt = false }: { applications: Application[]; onStatus: (id: string, status: string) => void; onFollowUp: (application: Application) => void; onView: (application: Application) => void; onEdit?: (application: Application) => void; onDelete?: (application: Application) => void; showUpdatedAt?: boolean }) {
  return (
    <div className="table-scroll">
      <table className="applications-table">
        <thead><tr><th>Company / role</th><th>Location</th><th>Applied</th><th>Last touch</th><th>Coldness</th>{showUpdatedAt && <th>Last changed</th>}<th>Status</th><th>Actions</th></tr></thead>
        <tbody>{applications.map((application) => {
          const age = followUpAge(application);
          const overdue = age >= 30 && !isTerminal(application.status);
          const changedDays = daysSince(application.updatedAt);
          const coldness = coldnessOf(application);
          return <tr key={application.id}>
            <td><button type="button" className="company-cell company-cell-button" onClick={() => onView(application)} aria-label={`View details for ${application.company} · ${application.position}`}><span className="company-avatar">{application.company.slice(0, 1).toUpperCase()}</span><div><strong>{application.priority === 1 && <b className="priority-star" aria-label="Priority">★ </b>}{application.company}</strong><span>{application.position}</span></div><ScoreBadge score={application.fitScore} size="small" /></button></td>
            <td><strong className="location-name">{application.city}</strong><span className="cell-subtext">{[application.country, application.workMode].filter(Boolean).join(" · ") || "—"}</span></td>
            <td><strong>{formatDate(application.appliedAt)}</strong><span className="cell-subtext">{daysSince(application.appliedAt)} days ago</span></td>
            <td><strong className={overdue ? "overdue-text" : ""}>{application.lastFollowUpAt ? formatDate(application.lastFollowUpAt) : "Not yet"}</strong><span className="cell-subtext">{application.nextActionAt ? `Next: ${formatDate(application.nextActionAt)}` : overdue ? `${age} days · overdue` : `${age} days ago`}</span></td>
            <td><span className="coldness-chip" data-level={coldness.level}>{coldness.label}</span>{!isTerminal(application.status) && <span className="cell-subtext">{coldness.days}d since last touch</span>}</td>
            {showUpdatedAt && <td><strong>{formatDateTime(application.updatedAt)}</strong><span className="cell-subtext">{changedDays === 0 ? "Today" : `${changedDays} day${changedDays === 1 ? "" : "s"} ago`}</span></td>}
            <td><StatusSelect application={application} onChange={onStatus} /></td>
            <td><div className="application-actions">
              {!isTerminal(application.status) && <button className="nudge-button" type="button" onClick={() => onFollowUp(application)}>↗ <span>Log touch</span></button>}
              {onEdit && <button className="edit-record" type="button" onClick={() => onEdit(application)} aria-label={`Edit ${application.company} · ${application.position}`}>✎ <span>Edit</span></button>}
              {onDelete && <button className="delete-record" type="button" onClick={() => onDelete(application)} aria-label={`Delete ${application.company} · ${application.position}`}>⌫ <span>Delete</span></button>}
            </div></td>
          </tr>;
        })}</tbody>
      </table>
      {!applications.length && <div className="empty-state"><span>⌕</span><h3>No applications found</h3><p>Try a different search or add the next opportunity.</p></div>}
    </div>
  );
}

function Overview({ applications, allApplications, overdue, weeklyGoal, onStatus, onFollowUp, onView, onAdd, onNavigate, showAlertNudge, onEnableAlerts }: { applications: Application[]; allApplications: Application[]; overdue: Application[]; weeklyGoal: number; onStatus: (id: string, status: string) => void; onFollowUp: (application: Application) => void; onView: (application: Application) => void; onAdd: () => void; onNavigate: (view: View) => void; showAlertNudge: boolean; onEnableAlerts: () => void }) {
  const active = allApplications.filter((application) => !isTerminal(application.status)).length;
  const conversations = allApplications.filter((application) => CONVERSATION_STATUSES.includes(application.status) || application.status === "Offer").length;
  const [thisWeek] = weeklyBuckets(allApplications, 1);
  const actions = useMemo(() => computeActions(allApplications), [allApplications]);
  return <>
    <section className="page-intro"><div><p className="eyebrow">Job command centre</p><h1>Make the next move count.</h1><p>{actions.length ? `${actions.length} action${actions.length === 1 ? "" : "s"} waiting` : "Nothing urgent"} · {thisWeek} of {weeklyGoal} applications this week.</p></div><button className="button primary add-top" onClick={onAdd}>＋ New application <kbd>N</kbd></button></section>
    {showAlertNudge && <section className="alert-nudge"><span>♩</span><p>Turn on browser alerts for interviews, due follow-ups and cold applications.</p><button className="text-button" onClick={onEnableAlerts}>Enable alerts <span>→</span></button></section>}
    <section className="stats-grid">
      <article className="stat-card"><div><span className="stat-icon">▤</span><small>Still in motion</small></div><strong className="motion-count"><span>{pad(active)}</span><i>/</i><small>{pad(allApplications.length)}</small></strong><p>Active / all applications to date</p></article>
      <article className="stat-card"><div><span className="stat-icon violet">⌁</span><small>In conversation</small></div><strong>{pad(conversations)}</strong><p>Recruiter screen to offer</p></article>
      <button type="button" className="stat-card momentum-trigger" onClick={() => onNavigate("insights")}><div><span className="stat-icon green">◎</span><small>Weekly goal</small></div><strong>{pad(thisWeek)}<small className="goal-of"> / {weeklyGoal}</small></strong><div className="goal-track"><i style={{ width: `${Math.min(100, (thisWeek / Math.max(weeklyGoal, 1)) * 100)}%` }} /></div><p>Open insights <span>→</span></p></button>
      <button type="button" className="stat-card attention momentum-trigger" onClick={() => onNavigate("followups")}><div><span className="stat-icon amber">❄</span><small>Gone cold</small></div><strong>{pad(overdue.length)}</strong><p>30+ days since last touch <span>→</span></p></button>
    </section>
    <TodayPanel applications={allApplications} onView={onView} onFollowUp={onFollowUp} />
    <section className="panel table-panel">
      <div className="panel-head"><div><p className="eyebrow">The pipeline</p><h2>Recent applications</h2></div><button className="text-button" onClick={() => onNavigate("applications")}>See all →</button></div>
      <ApplicationsTable applications={applications.slice(0, 6)} onStatus={onStatus} onFollowUp={onFollowUp} onView={onView} />
    </section>
  </>;
}

function FollowUpsView({ applications, onFollowUp, onView, onEnableAlerts }: { applications: Application[]; onFollowUp: (application: Application) => void; onView: (application: Application) => void; onEnableAlerts: () => void }) {
  const candidates = applications.filter((application) => !isTerminal(application.status) && followUpAge(application) >= 30).sort((a, b) => followUpAge(b) - followUpAge(a));
  return <>
    <section className="page-intro"><div><p className="eyebrow">Gone cold</p><h1>Applications waiting for a response.</h1><p>Coldness begins after 30 days without a recorded touch. Log a final nudge, or close the ones that have clearly ghosted so your pipeline stays honest.</p></div><button className="button secondary" onClick={onEnableAlerts}>♩ Enable browser alerts</button></section>
    <section className="followup-grid">{candidates.map((application) => {
      const coldness = coldnessOf(application);
      return <article className="followup-card is-overdue" data-level={coldness.level} key={application.id}><div className="followup-top"><span className="company-avatar large">{application.company.slice(0, 1)}</span><span className="coldness-chip" data-level={coldness.level}>{coldness.label}</span></div><h3>{application.company}</h3><p>{application.position}</p><div className="followup-meta"><span><small>Last touch</small><strong>{application.lastFollowUpAt ? formatDate(application.lastFollowUpAt) : "No touch recorded"}</strong></span><span><small>Days without contact</small><strong>{coldness.days} days</strong></span><span><small>Status</small><strong>{statusLabel(application.status)}</strong></span></div><div className="followup-card-actions"><button onClick={() => onFollowUp(application)}>Log touch <span>↗</span></button><button className="text-button" onClick={() => onView(application)}>Draft message</button></div></article>;
    })}</section>
    {!candidates.length && <section className="panel empty-page"><span>✓</span><h2>No applications have gone cold.</h2><p>Active applications appear here after 30 days without a recorded touch.</p></section>}
  </>;
}

function DeleteRecordModal({ application, onClose, onDelete, busy }: { application: Application; onClose: () => void; onDelete: () => Promise<void>; busy: boolean }) {
  return <Modal labelledBy="delete-record-title" className="delete-modal" onClose={onClose} role="alertdialog">
    <div className="delete-symbol">⌫</div>
    <p className="eyebrow">Remove from portal</p>
    <h2 id="delete-record-title">Delete {application.company}?</h2>
    <p id="delete-record-description">The {application.position} application will disappear from every view. It stays archived in D1 and in backups, so it can be recovered.</p>
    <div className="delete-summary"><span className="company-avatar large">{application.company.slice(0, 1).toUpperCase()}</span><div><strong>{application.company}</strong><span>{application.city} · applied {formatDate(application.appliedAt)}</span></div></div>
    <div className="modal-actions"><button className="button ghost" type="button" onClick={onClose}>Keep record</button><button className="button danger" type="button" onClick={onDelete} disabled={busy}>{busy ? "Deleting…" : "Delete record"}</button></div>
  </Modal>;
}

function LoadingProgress({ progress, label }: { progress: number; label: string }) {
  return <section className="loading-page" aria-live="polite" aria-busy="true">
    <div className="loading-orbit"><span>✦</span></div>
    <strong>{progress}%</strong>
    <p>{label}</p>
    <div className="loading-track" aria-label={`${progress}% loaded`}><i style={{ width: `${progress}%` }} /></div>
  </section>;
}

type ModalState = { mode: "create"; prefill: ApplicationDraft; lead?: JobLead } | { mode: "edit"; application: Application } | null;

function Portal({ onLogout }: { onLogout: () => void }) {
  const [view, setView] = useState<View>("overview");
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState(10);
  const [loadingLabel, setLoadingLabel] = useState("Opening workspace");
  const [syncState, setSyncState] = useState<SyncState>("loading");
  const [demoMode, setDemoMode] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("Active");
  const [countryFilter, setCountryFilter] = useState("All countries");
  const [layout, setLayout] = useState<"table" | "board">("table");
  const [modal, setModal] = useState<ModalState>(null);
  const [companyCelebration, setCompanyCelebration] = useState<{ name: string; token: number } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Application | null>(null);
  const [followUpTarget, setFollowUpTarget] = useState<Application | null>(null);
  const [detailId, setDetailId] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const dataRevision = useRef(0);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | "unsupported">(() => (typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"));

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3600);
  }, []);

  const weeklyGoal = typeof settings.weeklyGoal === "number" ? settings.weeklyGoal : 10;
  const formDetails = Array.isArray(settings.formDetails) ? settings.formDetails as { label: string; value: string }[] : [];
  const senderName = formDetails.find((detail) => /full name/i.test(detail.label))?.value || "Sagnik Das";
  const detailTarget = applications.find((application) => application.id === detailId) || null;
  const companyOptions = useMemo(() => [...new Set(applications.map((application) => application.company).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [applications]);
  const positionOptions = useMemo(() => [...new Set(applications.map((application) => application.position).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [applications]);

  useEffect(() => {
    let alive = true;
    const requestedRevision = dataRevision.current;
    (async () => {
      setLoadingProgress(25);
      setLoadingLabel("Checking saved data");
      const cached = reloadToken ? null : readApplicationCache();
      if (cached && alive) {
        setApplications(cached);
        setLoadingProgress(100);
        setLoading(false);
        setSyncState("syncing");
      } else {
        setLoadingProgress(45);
        setLoadingLabel("Connecting to Cloudflare D1");
      }
      try {
        const [data, settingsData] = await Promise.all([
          api<{ applications?: Application[] }>("/api/jobs"),
          api<{ settings?: Record<string, unknown> }>("/api/settings").catch(() => ({ settings: {} })),
        ]);
        if (alive && dataRevision.current === requestedRevision) {
          const nextApplications = (data.applications || []).map(withDefaults);
          setApplications(nextApplications);
          setSettings(settingsData.settings || {});
          writeApplicationCache(nextApplications);
          setDemoMode(false);
          setSyncState("live");
          setLoadingProgress(100);
        }
      } catch {
        if (alive && dataRevision.current === requestedRevision && cached) {
          setSyncState("cached");
          showToast("D1 did not respond · showing your last synced data");
        } else if (alive && dataRevision.current === requestedRevision) {
          setApplications(DEMO_APPLICATIONS);
          setDemoMode(true);
          setSyncState("demo");
          setLoadingProgress(100);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [showToast, reloadToken]);

  useEffect(() => {
    if (!loading && (syncState === "live" || syncState === "cached")) writeApplicationCache(applications);
  }, [applications, loading, syncState]);

  const overdue = useMemo(() => applications.filter((application) => !isTerminal(application.status) && followUpAge(application) >= 30).sort((a, b) => followUpAge(b) - followUpAge(a)), [applications]);
  const sortedApplications = useMemo(() => [...applications].sort((a, b) => new Date(b.appliedAt).getTime() - new Date(a.appliedAt).getTime() || a.id.localeCompare(b.id)), [applications]);
  const overviewApplications = useMemo(() => sortedApplications.filter((application) => !isRejected(application.status)), [sortedApplications]);
  const countries = useMemo(() => [...new Set(applications.map((application) => application.country).filter(Boolean))].sort(), [applications]);
  const filtered = useMemo(() => sortedApplications.filter((application) => {
    const text = `${application.company} ${application.position} ${application.city} ${application.country} ${application.notes.slice(0, 2000)}`.toLowerCase();
    const matchesStatus = statusFilter === "All statuses" || (statusFilter === "Active" ? !isTerminal(application.status) : statusFilter === "Priority" ? application.priority === 1 && !isTerminal(application.status) : application.status === statusFilter);
    return text.includes(query.toLowerCase().trim()) && matchesStatus && (countryFilter === "All countries" || application.country === countryFilter);
  }), [sortedApplications, query, statusFilter, countryFilter]);

  // The daily background scan needs more CPU than the Workers Free plan allows, so the browser runs it instead
  // whenever the app is opened and the last scan is over 20 hours old.
  const autoScanStarted = useRef(false);
  useEffect(() => {
    if (syncState !== "live" || autoScanStarted.current) return;
    const last = (settings.radarLastScan as { at?: string } | undefined)?.at;
    if (last && Date.now() - new Date(last).getTime() < 20 * 3_600_000) return;
    autoScanStarted.current = true;
    (async () => {
      try {
        const radar = await api<{ boards: JobBoard[]; settings: unknown }>("/api/radar");
        if (!radar.boards.some((board) => board.enabled)) return;
        const report = await runRadarScan(radar);
        await api("/api/radar", { action: "finishScan", report, trigger: "auto" });
        if (report.newLeads) showToast(`Job radar found ${report.newLeads} new lead${report.newLeads === 1 ? "" : "s"}`);
      } catch { /* the radar view shows errors when opened */ }
    })();
  }, [syncState, settings, showToast]);

  // Browser alerts once a day: interviews, due actions and cold applications.
  useEffect(() => {
    if (loading || !("Notification" in window) || Notification.permission !== "granted") return;
    const key = `notified-${new Date().toISOString().slice(0, 10)}`;
    if (sessionStorage.getItem(key)) return;
    const actions = computeActions(applications);
    const urgent = actions.filter((action) => action.urgency >= 2);
    if (!urgent.length && !overdue.length) return;
    new Notification("Job hunt: today's actions", { body: [urgent[0] ? `${urgent[0].title} — ${urgent[0].application.company}` : "", urgent.length > 1 ? `+${urgent.length - 1} more due` : "", overdue.length ? `${overdue.length} gone cold` : ""].filter(Boolean).join(" · ") });
    sessionStorage.setItem(key, "1");
  }, [loading, applications, overdue.length]);

  // "N" opens a new application from anywhere outside a text field.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.key.toLowerCase() !== "n" || event.metaKey || event.ctrlKey || event.altKey || modal || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return;
      event.preventDefault();
      setModal({ mode: "create", prefill: {} });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);

  function replaceApplication(updated: Application) {
    setApplications((current) => current.map((application) => application.id === updated.id ? withDefaults(updated) : application));
  }

  async function saveSettings(values: Record<string, unknown>) {
    setSettings((current) => ({ ...current, ...values }));
    if (demoMode) return;
    try { await api("/api/settings", { settings: values }); } catch (error) { showToast(error instanceof Error ? error.message : "Could not save settings"); }
  }

  async function saveApplication(payload: Record<string, unknown>) {
    if (!modal) return;
    setBusy(true);
    try {
      const editing = modal.mode === "edit" ? modal.application : null;
      const companyName = String(payload.company || "").trim();
      const newCompanyKey = catalogMatch(companyName)?.name || normalizeCompanyName(companyName);
      const firstAtCompany = !editing && companyName && !applications.some((application) => (catalogMatch(application.company)?.name || normalizeCompanyName(application.company)) === newCompanyKey);
      const changes = { ...payload };
      if (editing && changes.appliedAt === new Date(editing.appliedAt).toISOString().slice(0, 10)) delete changes.appliedAt;
      let saved: Application;
      if (demoMode) {
        const now = new Date().toISOString();
        const base = editing || withDefaults({ id: `demo-${Date.now()}`, appliedAt: now, statusHistory: [] });
        saved = withDefaults({ ...base, ...changes, salaryMin: changes.salaryMin === "" ? null : Number(changes.salaryMin) || null, fitScore: typeof changes.fitScore === "number" ? changes.fitScore : base.fitScore, priority: Number(changes.priority || base.priority), id: base.id, followUps: base.followUps, interviews: base.interviews, statusHistory: base.statusHistory, updatedAt: now } as Application);
      } else if (editing) {
        saved = (await api<{ application: Application }>("/api/jobs", { action: "update", id: editing.id, changes })).application;
      } else {
        saved = (await api<{ application: Application }>("/api/jobs", { action: "create", application: payload })).application;
      }
      saved = withDefaults(saved);
      setApplications((current) => editing ? current.map((application) => application.id === saved.id ? saved : application) : [saved, ...current]);
      const lead = modal.mode === "create" ? modal.lead : undefined;
      if (lead && !demoMode) {
        await api("/api/radar", { action: "setLead", id: lead.id, state: "applied", applicationId: saved.id }).catch(() => undefined);
      }
      setModal(null);
      if (firstAtCompany && !lead) {
        setCompanyCelebration({ name: companyName, token: Date.now() });
        setView("companies");
      }
      showToast(editing ? (demoMode ? "Record updated in this preview" : "Record updated") : (demoMode ? "Added to this preview · connect D1 for durable saving" : "Application saved"));
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not save the application"); }
    finally { setBusy(false); }
  }

  async function updateStatus(id: string, status: string) {
    const previous = applications;
    setApplications((current) => current.map((application) => application.id === id ? { ...application, status, updatedAt: new Date().toISOString() } : application));
    if (demoMode) { showToast(`Moved to ${statusLabel(status)} · preview only`); return; }
    try {
      replaceApplication((await api<{ application: Application }>("/api/jobs", { action: "update", id, changes: { status } })).application);
      showToast(`Status updated to ${statusLabel(status)}`);
    } catch (error) { setApplications(previous); showToast(error instanceof Error ? error.message : "Could not update status"); }
  }

  async function saveFollowUp(payload: { applicationId: string; occurredAt: string; method: string; notes: string; nextActionAt: string; nextAction: string }) {
    setBusy(true);
    try {
      const occurredAt = new Date(`${payload.occurredAt}T12:00:00`).toISOString();
      if (demoMode) {
        const followUp: FollowUp = { id: `fu-${Date.now()}`, applicationId: payload.applicationId, occurredAt, method: payload.method, notes: payload.notes };
        setApplications((current) => current.map((application) => application.id === payload.applicationId ? { ...application, lastFollowUpAt: occurredAt, updatedAt: occurredAt, nextAction: payload.nextAction, nextActionAt: payload.nextActionAt, followUps: [...application.followUps, followUp] } : application));
      } else {
        let { application } = await api<{ application: Application }>("/api/jobs", { action: "followUp", ...payload, occurredAt });
        // Logging a touch completes the planned step; the optional new one replaces it.
        application = (await api<{ application: Application }>("/api/jobs", { action: "update", id: payload.applicationId, changes: { nextActionAt: payload.nextActionAt, nextAction: payload.nextAction } })).application;
        replaceApplication(application);
      }
      setFollowUpTarget(null);
      showToast(demoMode ? "Touch logged in this preview" : "Touch logged");
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not log touch"); }
    finally { setBusy(false); }
  }

  async function deleteApplication() {
    if (!deleteTarget) return;
    setBusy(true);
    const target = deleteTarget;
    try {
      if (!demoMode) await api("/api/jobs", { action: "archive", id: target.id });
      dataRevision.current += 1;
      setApplications((current) => current.filter((application) => application.id !== target.id));
      setDeleteTarget(null);
      showToast(demoMode ? "Record removed from this preview" : "Record deleted · kept as archived in D1");
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not delete record"); }
    finally { setBusy(false); }
  }

  async function enableAlerts() {
    if (!("Notification" in window)) { showToast("Browser alerts are not supported here"); return; }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    showToast(permission === "granted" ? "Browser alerts enabled" : "Alerts remain off");
  }

  async function logout() {
    await fetch("/api/auth", { method: "DELETE" });
    sessionStorage.removeItem(SESSION_CACHE_KEY);
    onLogout();
  }

  function trackLead(lead: JobLead) {
    const city = lead.location.split(/[;,]/)[0].trim();
    setModal({ mode: "create", lead, prefill: { company: lead.company, position: lead.title, city, country: lead.country, jobUrl: lead.url, source: "Job radar", fitScore: lead.fitScore, languageRequirement: lead.languageSignal || "Unknown", visaSponsorship: lead.visaSignal || "Unknown" } });
  }

  const actionsDue = useMemo(() => computeActions(applications).filter((action) => action.urgency >= 2).length, [applications]);
  const badge = (id: View) => id === "followups" ? overdue.length : id === "overview" ? actionsDue : 0;
  const syncLabel = syncState === "live" ? ["Cloudflare D1 connected", "Latest data loaded"] : syncState === "cached" ? ["D1 pull failed", "Showing last synced data"] : syncState === "demo" ? ["D1 not connected", "Showing preview data"] : ["Loading from D1", "Pulling applications…"];

  return <div className="portal" id="top">
    <aside className="sidebar"><Brand /><div className="sidebar-copy"><p className="eyebrow">Job command centre</p><h2>Make the next move count.</h2></div><nav aria-label="Portal navigation">{NAV_ITEMS.map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}><span>{item.icon}</span>{item.label}{badge(item.id) > 0 && <b>{badge(item.id)}</b>}</button>)}</nav><div className="sidebar-bottom"><div className="sheet-status" role="status" aria-live="polite"><div className="traffic-light" aria-hidden="true"><i className={`red ${syncState === "cached" || syncState === "demo" ? "on" : ""}`} /><i className={`yellow ${syncState === "loading" || syncState === "syncing" ? "on" : ""}`} /><i className={`green ${syncState === "live" ? "on" : ""}`} /></div><div><strong>{syncLabel[0]}</strong><span>{syncLabel[1]}</span></div></div><button className="logout-button" onClick={logout}>↙ Lock portal</button></div></aside>
    <main className="main-content">
      <header className="mobile-header"><Brand /><button onClick={() => setModal({ mode: "create", prefill: {} })} aria-label="New application">＋</button></header>
      <div className="content-wrap">
        {demoMode && view !== "data" && <section className="demo-banner"><span>Preview data</span> D1 is not reachable, so nothing you change is saved. <button className="text-button" onClick={() => setView("data")}>Fix it →</button></section>}
        {loading ? <LoadingProgress progress={loadingProgress} label={loadingLabel} /> : <>
          {view === "overview" && <Overview applications={overviewApplications} allApplications={applications} overdue={overdue} weeklyGoal={weeklyGoal} onStatus={updateStatus} onFollowUp={setFollowUpTarget} onView={(application) => setDetailId(application.id)} onAdd={() => setModal({ mode: "create", prefill: {} })} onNavigate={setView} showAlertNudge={notificationPermission === "default"} onEnableAlerts={enableAlerts} />}
          {view === "applications" && <><section className="page-intro"><div><p className="eyebrow">The full pipeline</p><h1>Every application, one place.</h1><p>Search, filter, drag between stages, edit, or log a touch. Press <kbd>N</kbd> anywhere to add one.</p></div><button className="button primary add-top" onClick={() => setModal({ mode: "create", prefill: {} })}>＋ New application</button></section>
            <section className="panel table-panel all-applications">
              <div className="filters">
                <label className="search-field"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search company, role, city or JD text…" /></label>
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Status filter"><option>Active</option><option>Priority</option><option>All statuses</option><StatusOptions /></select>
                {countries.length > 0 && <select value={countryFilter} onChange={(event) => setCountryFilter(event.target.value)} aria-label="Country filter"><option>All countries</option>{countries.map((country) => <option key={country}>{country}</option>)}</select>}
                <div className="segmented" role="tablist" aria-label="Layout"><button type="button" role="tab" aria-selected={layout === "table"} className={layout === "table" ? "active" : ""} onClick={() => setLayout("table")}>▤ Table</button><button type="button" role="tab" aria-selected={layout === "board"} className={layout === "board" ? "active" : ""} onClick={() => setLayout("board")}>▥ Board</button></div>
                <span>{filtered.length} results</span>
                <button className="button ghost download-csv" type="button" onClick={() => downloadApplicationsCsv(filtered)} disabled={!filtered.length}>⭳ CSV</button>
              </div>
              {layout === "table" ? <ApplicationsTable applications={filtered} onStatus={updateStatus} onFollowUp={setFollowUpTarget} onView={(application) => setDetailId(application.id)} onEdit={(application) => setModal({ mode: "edit", application })} onDelete={setDeleteTarget} showUpdatedAt /> : <PipelineBoard applications={statusFilter === "Active" ? sortedApplications.filter((application) => (countryFilter === "All countries" || application.country === countryFilter) && `${application.company} ${application.position} ${application.city}`.toLowerCase().includes(query.toLowerCase().trim())) : filtered} onStatus={updateStatus} onView={(application) => setDetailId(application.id)} />}
            </section></>}
          {view === "radar" && <RadarView onTrack={trackLead} onToast={showToast} demoMode={demoMode} />}
          {view === "insights" && <InsightsView applications={applications} weeklyGoal={weeklyGoal} onSetGoal={(goal) => void saveSettings({ weeklyGoal: goal })} />}
          {view === "map" && <MapView applications={applications} />}
          {view === "companies" && <CompaniesView applications={applications} onApply={(company) => setModal({ mode: "create", prefill: { company } })} celebration={companyCelebration} onCelebrationDone={() => setCompanyCelebration(null)} demoMode={demoMode} />}
          {view === "details" && <FormDetailsView demoMode={demoMode} />}
          {view === "followups" && <FollowUpsView applications={applications} onFollowUp={setFollowUpTarget} onView={(application) => setDetailId(application.id)} onEnableAlerts={enableAlerts} />}
          {view === "data" && <DataView applications={applications} demoMode={demoMode} onReload={() => { dataRevision.current += 1; setReloadToken(Date.now()); }} />}
        </>}
      </div>
    </main>
    <nav className="mobile-nav" aria-label="Mobile portal navigation">{NAV_ITEMS.filter((item) => ["overview", "applications", "radar", "insights", "followups"].includes(item.id)).map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}><span>{item.icon}</span><small>{item.label.split(" ")[0]}</small>{badge(item.id) > 0 && <b>{badge(item.id)}</b>}</button>)}<button className={["map", "companies", "details", "data"].includes(view) ? "active" : ""} onClick={() => setView(view === "companies" ? "details" : view === "details" ? "data" : view === "data" ? "map" : "companies")}><span>⋯</span><small>More</small></button></nav>
    {modal && <ApplicationModal application={modal.mode === "edit" ? modal.application : null} prefill={modal.mode === "create" ? modal.prefill : undefined} onClose={() => setModal(null)} onSave={saveApplication} busy={busy} applications={applications} companyOptions={companyOptions} positionOptions={positionOptions} />}
    {followUpTarget && <FollowUpModal application={followUpTarget} onClose={() => setFollowUpTarget(null)} onSave={saveFollowUp} busy={busy} />}
    {deleteTarget && <DeleteRecordModal application={deleteTarget} onClose={() => setDeleteTarget(null)} onDelete={deleteApplication} busy={busy} />}
    {detailTarget && !modal && !followUpTarget && <ApplicationDetail key={detailTarget.id} application={detailTarget} onClose={() => setDetailId("")} onEdit={() => { setDetailId(""); setModal({ mode: "edit", application: detailTarget }); }} onFollowUp={() => setFollowUpTarget(detailTarget)} onUpdated={replaceApplication} onToast={showToast} demoMode={demoMode} senderName={senderName} />}
    {toast && <div className="toast" role="status"><span>✦</span>{toast}</div>}
  </div>;
}

export default function Home() {
  const [auth, setAuth] = useState<AuthState>("checking");
  useEffect(() => { fetch("/api/auth", { cache: "no-store" }).then((response) => setAuth(response.ok ? "unlocked" : "locked")).catch(() => setAuth("locked")); }, []);
  if (auth === "checking") return <main className="auth-check"><span>✦</span><p>Checking the lock…</p></main>;
  if (auth === "locked") return <PasswordWall onUnlock={() => setAuth("unlocked")} />;
  return <Portal onLogout={() => setAuth("locked")} />;
}
