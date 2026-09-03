"use client";

import { CSSProperties, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";

type View = "overview" | "applications" | "map" | "companies" | "followups" | "manage";
type AuthState = "checking" | "locked" | "unlocked";

type FollowUp = {
  id: string;
  applicationId: string;
  occurredAt: string;
  method: string;
  notes: string;
};

type Application = {
  id: string;
  company: string;
  position: string;
  city: string;
  workMode: string;
  jobUrl: string;
  source: string;
  salaryRange: string;
  contactName: string;
  contactEmail: string;
  status: string;
  appliedAt: string;
  lastFollowUpAt: string;
  nextActionAt: string;
  notes: string;
  updatedAt: string;
  followUps: FollowUp[];
};

type ApiResponse = {
  error?: string;
  application?: Application;
  applications?: Application[];
};

const STATUSES = [
  "Applied",
  "Recruiter Screen",
  "Interview",
  "Technical Challenge",
  "Final Round",
  "Offer",
  "Selected",
  "Rejected",
  "Withdrawn",
];

const APPLICATION_SOURCES = [
  "LinkedIn",
  "GermanTechJobs",
  "Arbeitnow",
  "EnglishJobs.de",
  "Berlin Startup Jobs",
  "StepStone Germany",
  "Indeed Germany",
  "XING Jobs",
  "Bundesagentur für Arbeit",
  "Make it in Germany",
  "Company website",
  "Referral",
  "Recruiter",
  "Other",
];

const NAV_ITEMS: { id: View; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "⌁" },
  { id: "applications", label: "Applications", icon: "▤" },
  { id: "map", label: "Germany + neighbours", icon: "⌖" },
  { id: "companies", label: "Companies", icon: "◫" },
  { id: "followups", label: "Follow-ups", icon: "↗" },
  { id: "manage", label: "Manage records", icon: "✎" },
];

const DEMO_APPLICATIONS: Application[] = [
  {
    id: "demo-1", company: "Siemens", position: "AI Engineer", city: "Nuremberg", workMode: "Hybrid",
    jobUrl: "https://jobs.siemens.com", source: "Company website", salaryRange: "€62k–€74k", contactName: "Anna Weber",
    contactEmail: "", status: "Interview", appliedAt: "2026-08-21T09:30:00.000Z", lastFollowUpAt: "2026-08-25T13:00:00.000Z",
    nextActionAt: "2026-09-02T09:00:00.000Z", notes: "Hiring manager interview next week.", updatedAt: "2026-08-25T13:00:00.000Z",
    followUps: [{ id: "fu-1", applicationId: "demo-1", occurredAt: "2026-08-25T13:00:00.000Z", method: "Email", notes: "Shared portfolio." }],
  },
  {
    id: "demo-2", company: "Celonis", position: "NLP Engineer", city: "Munich", workMode: "Hybrid",
    jobUrl: "https://www.celonis.com/careers", source: "LinkedIn", salaryRange: "€68k–€80k", contactName: "",
    contactEmail: "", status: "Applied", appliedAt: "2026-08-17T11:15:00.000Z", lastFollowUpAt: "",
    nextActionAt: "", notes: "Strong multilingual NLP fit.", updatedAt: "2026-08-17T11:15:00.000Z", followUps: [],
  },
  {
    id: "demo-3", company: "Zalando", position: "Machine Learning Engineer", city: "Berlin", workMode: "Remote",
    jobUrl: "https://jobs.zalando.com", source: "Referral", salaryRange: "€70k–€86k", contactName: "Leon Fischer",
    contactEmail: "", status: "Technical Challenge", appliedAt: "2026-08-06T08:00:00.000Z", lastFollowUpAt: "2026-08-10T09:00:00.000Z",
    nextActionAt: "2026-08-30T09:00:00.000Z", notes: "Take-home submitted.", updatedAt: "2026-08-20T14:00:00.000Z",
    followUps: [{ id: "fu-2", applicationId: "demo-3", occurredAt: "2026-08-10T09:00:00.000Z", method: "LinkedIn", notes: "Thanked the referrer." }],
  },
  {
    id: "demo-4", company: "SAP", position: "Data & AI Developer", city: "Walldorf", workMode: "Hybrid",
    jobUrl: "https://jobs.sap.com", source: "Company website", salaryRange: "€64k–€78k", contactName: "",
    contactEmail: "", status: "Applied", appliedAt: "2026-07-28T10:00:00.000Z", lastFollowUpAt: "",
    nextActionAt: "", notes: "Application tailored to data engineering.", updatedAt: "2026-07-28T10:00:00.000Z", followUps: [],
  },
  {
    id: "demo-5", company: "Bosch", position: "Generative AI Engineer", city: "Stuttgart", workMode: "On-site",
    jobUrl: "https://www.bosch.de/karriere", source: "Job board", salaryRange: "", contactName: "Mira Klein",
    contactEmail: "", status: "Recruiter Screen", appliedAt: "2026-07-19T15:20:00.000Z", lastFollowUpAt: "2026-08-01T09:30:00.000Z",
    nextActionAt: "", notes: "Recruiter call completed.", updatedAt: "2026-08-01T09:30:00.000Z",
    followUps: [{ id: "fu-3", applicationId: "demo-5", occurredAt: "2026-08-01T09:30:00.000Z", method: "Call", notes: "Discussed relocation and team." }],
  },
  {
    id: "demo-6", company: "Deutsche Bahn", position: "ML Platform Engineer", city: "Frankfurt", workMode: "Hybrid",
    jobUrl: "https://db.jobs", source: "LinkedIn", salaryRange: "", contactName: "",
    contactEmail: "", status: "Rejected", appliedAt: "2026-07-11T12:00:00.000Z", lastFollowUpAt: "",
    nextActionAt: "", notes: "Keep an eye on future platform roles.", updatedAt: "2026-08-03T12:00:00.000Z", followUps: [],
  },
];

const CITY_COORDS: Record<string, { lon: number; lat: number }> = {
  berlin: { lon: 13.405, lat: 52.52 }, hamburg: { lon: 9.9937, lat: 53.5511 }, munich: { lon: 11.582, lat: 48.1351 },
  münchen: { lon: 11.582, lat: 48.1351 }, nuremberg: { lon: 11.0767, lat: 49.4521 }, nürnberg: { lon: 11.0767, lat: 49.4521 },
  frankfurt: { lon: 8.6821, lat: 50.1109 }, cologne: { lon: 6.9603, lat: 50.9375 }, köln: { lon: 6.9603, lat: 50.9375 },
  stuttgart: { lon: 9.1829, lat: 48.7758 }, düsseldorf: { lon: 6.7735, lat: 51.2277 }, dusseldorf: { lon: 6.7735, lat: 51.2277 },
  leipzig: { lon: 12.3731, lat: 51.3397 }, dresden: { lon: 13.7373, lat: 51.0504 }, hannover: { lon: 9.732, lat: 52.3759 },
  bremen: { lon: 8.8017, lat: 53.0793 }, karlsruhe: { lon: 8.4037, lat: 49.0069 }, mannheim: { lon: 8.466, lat: 49.4875 },
  walldorf: { lon: 8.6432, lat: 49.3064 }, bonn: { lon: 7.0982, lat: 50.7374 }, dortmund: { lon: 7.4653, lat: 51.5136 },
  amsterdam: { lon: 4.9041, lat: 52.3676 }, brussels: { lon: 4.3517, lat: 50.8503 }, vienna: { lon: 16.3738, lat: 48.2082 },
  wien: { lon: 16.3738, lat: 48.2082 }, paris: { lon: 2.3522, lat: 48.8566 }, madrid: { lon: -3.7038, lat: 40.4168 },
  barcelona: { lon: 2.1734, lat: 41.3851 }, lisbon: { lon: -9.1393, lat: 38.7223 }, rome: { lon: 12.4964, lat: 41.9028 },
  milan: { lon: 9.19, lat: 45.4642 }, zurich: { lon: 8.5417, lat: 47.3769 }, zürich: { lon: 8.5417, lat: 47.3769 },
  prague: { lon: 14.4378, lat: 50.0755 }, warsaw: { lon: 21.0122, lat: 52.2297 }, copenhagen: { lon: 12.5683, lat: 55.6761 },
  stockholm: { lon: 18.0686, lat: 59.3293 }, helsinki: { lon: 24.9384, lat: 60.1699 }, dublin: { lon: -6.2603, lat: 53.3498 },
  london: { lon: -0.1276, lat: 51.5072 }, budapest: { lon: 19.0402, lat: 47.4979 }, bucharest: { lon: 26.1025, lat: 44.4268 },
  sofia: { lon: 23.3219, lat: 42.6977 }, athens: { lon: 23.7275, lat: 37.9838 }, tallinn: { lon: 24.7536, lat: 59.437 },
  riga: { lon: 24.1052, lat: 56.9496 }, vilnius: { lon: 25.2797, lat: 54.6872 }, ljubljana: { lon: 14.5058, lat: 46.0569 },
  zagreb: { lon: 15.9819, lat: 45.815 }, bratislava: { lon: 17.1077, lat: 48.1486 }, luxembourg: { lon: 6.1319, lat: 49.6116 },
};

const TERMINAL_STATUSES = new Set(["Selected", "Rejected", "Withdrawn"]);
const REGIONAL_CITY_KEYS = new Set([
  "berlin", "hamburg", "munich", "münchen", "nuremberg", "nürnberg", "frankfurt", "cologne", "köln", "stuttgart",
  "düsseldorf", "dusseldorf", "leipzig", "dresden", "hannover", "bremen", "karlsruhe", "mannheim", "walldorf", "bonn", "dortmund",
  "amsterdam", "brussels", "vienna", "wien", "paris", "zurich", "zürich", "prague", "warsaw", "copenhagen", "luxembourg",
]);

type CompanySummary = { name: string; total: number; active: number; latest: string };

function getCompanyStats(applications: Application[]) {
  const grouped = new Map<string, CompanySummary>();
  applications.forEach((application) => {
    const key = application.company.trim().toLowerCase();
    const current = grouped.get(key) || { name: application.company, total: 0, active: 0, latest: application.appliedAt };
    current.total += 1;
    if (!TERMINAL_STATUSES.has(application.status)) current.active += 1;
    if (new Date(application.appliedAt) > new Date(current.latest)) current.latest = application.appliedAt;
    grouped.set(key, current);
  });
  return [...grouped.values()].sort((a, b) => b.active - a.active || b.total - a.total || a.name.localeCompare(b.name));
}

function daysSince(value: string) {
  if (!value) return 999;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return 999;
  return Math.max(0, Math.floor((Date.now() - time) / 86_400_000));
}

function formatDate(value: string, fallback = "—") {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat("en-DE", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function dateInputValue(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function statusKey(status: string) {
  return status.toLowerCase().replace(/\s+/g, "-");
}

function followUpAge(application: Application) {
  return daysSince(application.lastFollowUpAt || application.appliedAt);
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
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        setError("That password did not open the door. Try again.");
        return;
      }
      onUnlock();
    } catch {
      setError("Could not reach the portal. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="gate-shell">
      <div className="gate-dashboard" aria-hidden="true">
        <header className="topbar"><Brand /><span className="year-chip">Germany · 2026</span></header>
        <div className="gate-grid">
          <aside><p className="eyebrow">Job command centre</p><h1>Make the next move count.</h1>{NAV_ITEMS.map((item) => <span key={item.id}>{item.icon} {item.label}</span>)}</aside>
          <section><div className="gate-stats"><i>24<small>Total applications</small></i><i>06<small>In conversation</small></i><i>03<small>Need a nudge</small></i></div><div className="gate-table"><h2>Recent applications</h2>{DEMO_APPLICATIONS.slice(0, 4).map((app) => <p key={app.id}><b>{app.company}</b><span>{app.position}</span><em>{app.status}</em></p>)}</div></section>
        </div>
      </div>
      <section className="lock-card" aria-labelledby="lock-title">
        <div className="lock-icon">✦</div>
        <p className="eyebrow">Private workspace</p>
        <h2 id="lock-title">The hunt stays personal.</h2>
        <p>Enter your portal password to see applications, follow-ups, and the map.</p>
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

function ApplicationModal({ application, onClose, onSave, busy }: { application?: Application | null; onClose: () => void; onSave: (application: Partial<Application>) => Promise<void>; busy: boolean }) {
  const editing = Boolean(application);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await onSave(Object.fromEntries(data.entries()) as Partial<Application>);
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal application-modal" role="dialog" aria-modal="true" aria-labelledby="new-application-title">
        <div className="modal-head"><div><p className="eyebrow">{editing ? "Record maintenance" : "A fresh possibility"}</p><h2 id="new-application-title">{editing ? "Edit application" : "Add an application"}</h2>{editing && <p>{application!.company} · applied {formatDate(application!.appliedAt)}</p>}</div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
        <form onSubmit={submit}>
          <div className="form-grid">
            <label><span>Company name *</span><input name="company" defaultValue={application?.company || ""} placeholder="e.g. Siemens" required autoFocus /></label>
            <label><span>Position name *</span><input name="position" defaultValue={application?.position || ""} placeholder="e.g. AI Engineer" required /></label>
            <label><span>City *</span><input name="city" defaultValue={application?.city || ""} placeholder="e.g. Nuremberg" required /></label>
            <label><span>Work mode</span><select name="workMode" defaultValue={application?.workMode || "Hybrid"}><option>Hybrid</option><option>On-site</option><option>Remote</option></select></label>
            <label><span>Status</span><select name="status" defaultValue={application?.status || "Applied"}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label>
            <label><span>Application source</span><select name="source" defaultValue={application?.source || "LinkedIn"}>{application?.source && !APPLICATION_SOURCES.includes(application.source) && <option>{application.source}</option>}{APPLICATION_SOURCES.map((source) => <option key={source}>{source}</option>)}</select></label>
            {editing && <label><span>Application date *</span><input name="appliedAt" type="date" defaultValue={dateInputValue(application!.appliedAt)} required /></label>}
            <label className="wide"><span>Job posting URL</span><input name="jobUrl" type="url" defaultValue={application?.jobUrl || ""} placeholder="https://…" /></label>
            <label><span>Salary range</span><input name="salaryRange" defaultValue={application?.salaryRange || ""} placeholder="e.g. €65k–€78k" /></label>
            <label><span>Contact name</span><input name="contactName" defaultValue={application?.contactName || ""} placeholder="Recruiter or hiring manager" /></label>
            <label className="wide"><span>Contact email</span><input name="contactEmail" type="email" defaultValue={application?.contactEmail || ""} placeholder="name@company.com" /></label>
            <label className="wide"><span>Notes</span><textarea name="notes" rows={3} defaultValue={application?.notes || ""} placeholder="Why this role, referral context, preparation notes…" /></label>
          </div>
          <div className="auto-date"><span>✦</span><div><strong>{editing ? "Application date can be corrected" : "Application date is automatic"}</strong><small>{editing ? `Currently ${formatDate(application!.appliedAt)} · change the date field above if needed` : `${formatDate(new Date().toISOString())} · you can trace it back any time`}</small></div></div>
          <div className="modal-actions"><button className="button ghost" type="button" onClick={onClose}>Cancel</button><button className="button primary" type="submit" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Save application"} <span>→</span></button></div>
        </form>
      </section>
    </div>
  );
}

function FollowUpModal({ application, onClose, onSave, busy }: { application: Application; onClose: () => void; onSave: (payload: { applicationId: string; occurredAt: string; method: string; notes: string }) => Promise<void>; busy: boolean }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await onSave({ applicationId: application.id, occurredAt: String(data.get("occurredAt")), method: String(data.get("method")), notes: String(data.get("notes")) });
  }
  const now = new Date();
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal followup-modal" role="dialog" aria-modal="true" aria-labelledby="followup-title">
        <div className="modal-head"><div><p className="eyebrow">Keep the thread warm</p><h2 id="followup-title">Log a follow-up</h2><p>{application.company} · {application.position}</p></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
        <form onSubmit={submit}>
          <div className="form-grid">
            <label><span>Date</span><input type="date" name="occurredAt" defaultValue={localDate} required /></label>
            <label><span>Method</span><select name="method" defaultValue="Email"><option>Email</option><option>LinkedIn</option><option>Call</option><option>Interview thank-you</option><option>Other</option></select></label>
            <label className="wide"><span>What happened?</span><textarea name="notes" rows={4} placeholder="Sent a short note and reiterated interest…" /></label>
          </div>
          <div className="modal-actions"><button className="button ghost" type="button" onClick={onClose}>Cancel</button><button className="button primary" type="submit" disabled={busy}>{busy ? "Logging…" : "Log follow-up"} <span>↗</span></button></div>
        </form>
      </section>
    </div>
  );
}

function StatusSelect({ application, onChange }: { application: Application; onChange: (id: string, status: string) => void }) {
  return <select className="status-select" data-status={statusKey(application.status)} value={application.status} onChange={(event) => onChange(application.id, event.target.value)} aria-label={`Status for ${application.company}`}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select>;
}

function ApplicationsTable({ applications, onStatus, onFollowUp }: { applications: Application[]; onStatus: (id: string, status: string) => void; onFollowUp: (application: Application) => void }) {
  return (
    <div className="table-scroll">
      <table className="applications-table">
        <thead><tr><th>Company / role</th><th>Location</th><th>Applied</th><th>Last touch</th><th>Status</th><th><span className="sr-only">Action</span></th></tr></thead>
        <tbody>{applications.map((application) => {
          const age = followUpAge(application);
          const overdue = age >= 14 && !TERMINAL_STATUSES.has(application.status);
          return <tr key={application.id}>
            <td><div className="company-cell"><span className="company-avatar">{application.company.slice(0, 1).toUpperCase()}</span><div><strong>{application.company}</strong><span>{application.position}</span></div></div></td>
            <td><strong className="location-name">{application.city}</strong><span className="cell-subtext">{application.workMode || "—"}</span></td>
            <td><strong>{formatDate(application.appliedAt)}</strong><span className="cell-subtext">{daysSince(application.appliedAt)} days ago</span></td>
            <td><strong className={overdue ? "overdue-text" : ""}>{application.lastFollowUpAt ? formatDate(application.lastFollowUpAt) : "Not yet"}</strong><span className="cell-subtext">{overdue ? `${age} days · overdue` : `${age} days ago`}</span></td>
            <td><StatusSelect application={application} onChange={onStatus} /></td>
            <td><button className="nudge-button" onClick={() => onFollowUp(application)}>↗ <span>Follow up</span></button></td>
          </tr>;
        })}</tbody>
      </table>
      {!applications.length && <div className="empty-state"><span>⌕</span><h3>No applications found</h3><p>Try a different search or add the next opportunity.</p></div>}
    </div>
  );
}

function CompanyCloudCard({ applications }: { applications: Application[] }) {
  const companies = useMemo(() => getCompanyStats(applications).slice(0, 7), [applications]);
  return <article className="stat-card company-cloud-card">
    <div><span className="stat-icon green">◫</span><small>Companies in orbit</small></div>
    <div className="mini-company-cloud" aria-label={`${companies.length} companies in the application mix`}>
      {companies.length ? companies.map((company, index) => <span key={company.name} style={{ "--cloud-index": index, "--cloud-weight": Math.min(company.active, 4) } as CSSProperties}>{company.name}</span>) : <p>No companies yet</p>}
    </div>
  </article>;
}

function Overview({ applications, overdue, onStatus, onFollowUp, onAdd, onViewFollowups }: { applications: Application[]; overdue: Application[]; onStatus: (id: string, status: string) => void; onFollowUp: (application: Application) => void; onAdd: () => void; onViewFollowups: () => void }) {
  const active = applications.filter((application) => !TERMINAL_STATUSES.has(application.status)).length;
  const conversations = applications.filter((application) => ["Recruiter Screen", "Interview", "Technical Challenge", "Final Round"].includes(application.status)).length;
  return <>
    <section className="page-intro"><div><p className="eyebrow">Job command centre</p><h1>Make the next move count.</h1><p>One calm place for every application, conversation, and well-timed nudge.</p></div><button className="button primary add-top" onClick={onAdd}>＋ New application</button></section>
    <section className="stats-grid">
      <article className="stat-card"><div><span className="stat-icon">▤</span><small>Still in motion</small></div><strong className="motion-count"><span>{String(active).padStart(2, "0")}</span><i>/</i><small>{String(applications.length).padStart(2, "0")}</small></strong><p>Active / total applications <span>↗</span></p></article>
      <article className="stat-card"><div><span className="stat-icon violet">⌁</span><small>In conversation</small></div><strong>{String(conversations).padStart(2, "0")}</strong><p>Recruiter to final round</p></article>
      <article className="stat-card attention"><div><span className="stat-icon amber">↗</span><small>Need a nudge</small></div><strong>{String(overdue.length).padStart(2, "0")}</strong><p>Quiet for 14+ days</p></article>
      <CompanyCloudCard applications={applications} />
    </section>
    {overdue.length > 0 && <section className="reminder-banner"><span className="reminder-bell">♩</span><div><strong>{overdue.length} {overdue.length === 1 ? "application has" : "applications have"} gone quiet.</strong><p>A thoughtful follow-up can move a conversation back to the top of the inbox.</p></div><button onClick={onViewFollowups}>Review follow-ups <span>→</span></button></section>}
    <section className="panel table-panel">
      <div className="panel-head"><div><p className="eyebrow">The pipeline</p><h2>Recent applications</h2></div><button className="text-button" onClick={onAdd}>＋ Add another</button></div>
      <ApplicationsTable applications={applications.slice(0, 6)} onStatus={onStatus} onFollowUp={onFollowUp} />
    </section>
  </>;
}

function MapView({ applications }: { applications: Application[] }) {
  const locations = useMemo(() => {
    const grouped = new Map<string, { city: string; count: number; coords?: { lon: number; lat: number } }>();
    applications.filter((application) => application.status !== "Rejected").forEach((application) => {
      const key = application.city.trim().toLowerCase();
      const current = grouped.get(key);
      grouped.set(key, { city: application.city, count: (current?.count || 0) + 1, coords: CITY_COORDS[key] });
    });
    return [...grouped.values()].sort((a, b) => b.count - a.count);
  }, [applications]);
  const mapped = locations.filter((location) => location.coords && REGIONAL_CITY_KEYS.has(location.city.trim().toLowerCase()));
  const max = Math.max(...locations.map((location) => location.count), 1);
  return <>
    <section className="page-intro"><div><p className="eyebrow">Application geography</p><h1>Germany, closer to home.</h1><p>Germany and its neighbouring countries, with every pin showing non-rejected applications in that city.</p></div></section>
    <section className="map-layout">
      <article className="panel map-panel">
        <div className="map-stage regional-map-stage">
          <Image className="regional-map" src="https://upload.wikimedia.org/wikipedia/commons/7/7b/Germany_map_with_bordering_Countries.png" alt="Germany and its bordering countries" width={1319} height={1300} unoptimized />
          {mapped.map((location) => {
            const coords = location.coords!;
            const left = 8 + ((coords.lon - (-5)) / (24 - (-5))) * 84;
            const top = 8 + (1 - (coords.lat - 42.5) / (58.5 - 42.5)) * 84;
            return <button className="map-marker" style={{ left: `${left}%`, top: `${top}%`, width: `${34 + Math.min(location.count, 5) * 6}px`, height: `${34 + Math.min(location.count, 5) * 6}px` }} key={location.city} aria-label={`${location.city}: ${location.count} applications`}><b>{location.count}</b><span>{location.city}</span></button>;
          })}
        </div>
        <a className="map-credit" href="https://commons.wikimedia.org/wiki/File:Germany_map_with_bordering_Countries.png" target="_blank" rel="noreferrer">Germany and bordering countries · Wikimedia Commons</a>
      </article>
      <aside className="panel location-list"><div className="panel-head"><div><p className="eyebrow">City breakdown</p><h2>{locations.length} places</h2></div></div>{locations.map((location, index) => <div className="location-row" key={location.city}><span className="rank">{String(index + 1).padStart(2, "0")}</span><div><strong>{location.city}</strong><span>{location.count} {location.count === 1 ? "application" : "applications"}</span></div><i><b style={{ width: `${(location.count / max) * 100}%` }} /></i></div>)}</aside>
    </section>
  </>;
}

function CompaniesView({ applications }: { applications: Application[] }) {
  const companies = useMemo(() => getCompanyStats(applications), [applications]);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const selected = companies.find((company) => company.name === selectedName) || null;
  const maxActive = Math.max(...companies.map((company) => company.active), 1);
  return <>
    <section className="page-intro"><div><p className="eyebrow">Company signals</p><h1>Who has your attention?</h1><p>See where you are concentrating your search and where the conversations remain active.</p></div></section>
    <section className="panel companies-panel word-cloud-panel">
      <div className="panel-head"><div><p className="eyebrow">Active application cloud</p><h2>{companies.length} companies in the mix</h2></div><span className="cloud-hint">Select a company for the full count</span></div>
      {companies.length ? <div className="company-word-cloud" aria-label="Companies sized by their number of open applications">
        {companies.map((company, index) => {
          const scale = company.active / maxActive;
          const fontSize = 18 + scale * 42;
          return <button
            key={company.name}
            className={selectedName === company.name ? "selected" : ""}
            style={{ fontSize: `${fontSize}px`, "--word-delay": `${(index % 8) * -0.42}s` } as CSSProperties}
            onClick={() => setSelectedName(company.name)}
            aria-pressed={selectedName === company.name}
            aria-label={`${company.name}, ${company.active} open applications`}
          >{company.name}</button>;
        })}
      </div> : <div className="empty-state"><span>◫</span><h3>No companies yet</h3><p>Add an application to start the cloud.</p></div>}
      {selected && <aside className="company-cloud-detail" aria-live="polite">
        <div><span className="company-avatar large">{selected.name.slice(0, 1).toUpperCase()}</span><div><small>Selected company</small><strong>{selected.name}</strong></div></div>
        <dl><div><dt>Open applications</dt><dd>{selected.active}</dd></div><div><dt>Total applications</dt><dd>{selected.total}</dd></div></dl>
        <p>Total includes rejected, withdrawn, and selected applications.</p>
        <button className="icon-button" onClick={() => setSelectedName(null)} aria-label="Close company details">×</button>
      </aside>}
    </section>
  </>;
}

function FollowUpsView({ applications, onFollowUp, onEnableAlerts }: { applications: Application[]; onFollowUp: (application: Application) => void; onEnableAlerts: () => void }) {
  const candidates = applications.filter((application) => !TERMINAL_STATUSES.has(application.status)).sort((a, b) => followUpAge(b) - followUpAge(a));
  return <>
    <section className="page-intro"><div><p className="eyebrow">Keep the thread warm</p><h1>A nudge at the right time.</h1><p>Applications become due after 14 quiet days, measured from the last follow-up—or the application date if you have not followed up yet.</p></div><button className="button secondary" onClick={onEnableAlerts}>♩ Enable browser alerts</button></section>
    <section className="followup-grid">{candidates.map((application) => {
      const age = followUpAge(application); const overdue = age >= 14;
      return <article className={`followup-card ${overdue ? "is-overdue" : ""}`} key={application.id}><div className="followup-top"><span className="company-avatar large">{application.company.slice(0, 1)}</span><span className={`due-chip ${overdue ? "overdue" : "calm"}`}>{overdue ? `${age - 13}d overdue` : `Due in ${14 - age}d`}</span></div><h3>{application.company}</h3><p>{application.position}</p><div className="followup-meta"><span><small>Last touch</small><strong>{application.lastFollowUpAt ? formatDate(application.lastFollowUpAt) : "Never followed up"}</strong></span><span><small>Status</small><strong>{application.status}</strong></span></div><button onClick={() => onFollowUp(application)}>Log follow-up <span>↗</span></button></article>;
    })}</section>
    {!candidates.length && <section className="panel empty-page"><span>✓</span><h2>Inbox zero, job-hunt edition.</h2><p>No active applications need a follow-up.</p></section>}
  </>;
}

function ManageRecordsView({ applications, onEdit, onDelete }: { applications: Application[]; onEdit: (application: Application) => void; onDelete: (application: Application) => void }) {
  const [manageQuery, setManageQuery] = useState("");
  const records = applications.filter((application) => `${application.company} ${application.position} ${application.city} ${application.status}`.toLowerCase().includes(manageQuery.toLowerCase()));

  return <>
    <section className="page-intro"><div><p className="eyebrow">Record maintenance</p><h1>Change it. Clean it up.</h1><p>Edit every stored detail or remove a record from the portal. Deleted records are archived in Google Sheets so an accidental click remains recoverable.</p></div></section>
    <section className="panel manage-panel">
      <div className="manage-toolbar"><label className="search-field"><span>⌕</span><input value={manageQuery} onChange={(event) => setManageQuery(event.target.value)} placeholder="Find a record to manage…" /></label><span>{records.length} {records.length === 1 ? "record" : "records"}</span></div>
      <div className="record-list">{records.map((application) => <article className="record-row" key={application.id}>
        <div className="record-identity"><span className="company-avatar large">{application.company.slice(0, 1).toUpperCase()}</span><div><strong>{application.company}</strong><span>{application.position}</span></div></div>
        <div className="record-detail"><small>Location</small><strong>{application.city}</strong><span>{application.workMode || "—"}</span></div>
        <div className="record-detail"><small>Applied</small><strong>{formatDate(application.appliedAt)}</strong><span>Updated {formatDate(application.updatedAt)}</span></div>
        <div className="record-detail"><small>Status</small><strong>{application.status}</strong><span>{application.followUps.length} follow-up{application.followUps.length === 1 ? "" : "s"}</span></div>
        <div className="record-actions"><button className="edit-record" onClick={() => onEdit(application)}>✎ <span>Edit</span></button><button className="delete-record" onClick={() => onDelete(application)}>⌫ <span>Delete</span></button></div>
      </article>)}</div>
      {!records.length && <div className="empty-state"><span>⌕</span><h3>No matching records</h3><p>Try a company, position, city, or status.</p></div>}
    </section>
  </>;
}

function DeleteRecordModal({ application, onClose, onDelete, busy }: { application: Application; onClose: () => void; onDelete: () => Promise<void>; busy: boolean }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="modal delete-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-record-title" aria-describedby="delete-record-description">
      <div className="delete-symbol">⌫</div>
      <p className="eyebrow">Remove from portal</p>
      <h2 id="delete-record-title">Delete {application.company}?</h2>
      <p id="delete-record-description">The {application.position} application will disappear from every portal view. Its Sheet row will be marked archived for recovery.</p>
      <div className="delete-summary"><span className="company-avatar large">{application.company.slice(0, 1).toUpperCase()}</span><div><strong>{application.company}</strong><span>{application.city} · applied {formatDate(application.appliedAt)}</span></div></div>
      <div className="modal-actions"><button className="button ghost" type="button" onClick={onClose}>Keep record</button><button className="button danger" type="button" onClick={onDelete} disabled={busy}>{busy ? "Deleting…" : "Delete record"}</button></div>
    </section>
  </div>;
}

function Portal({ onLogout }: { onLogout: () => void }) {
  const [view, setView] = useState<View>("overview");
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [demoMode, setDemoMode] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [applicationModal, setApplicationModal] = useState(false);
  const [editingApplication, setEditingApplication] = useState<Application | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Application | null>(null);
  const [followUpTarget, setFollowUpTarget] = useState<Application | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const response = await fetch("/api/jobs", { cache: "no-store" });
        const data = await response.json() as ApiResponse;
        if (!response.ok) throw new Error(data.error || "Storage unavailable");
        if (alive) setApplications(data.applications || []);
      } catch {
        if (alive) { setApplications(DEMO_APPLICATIONS); setDemoMode(true); }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const overdue = useMemo(() => applications.filter((application) => !TERMINAL_STATUSES.has(application.status) && followUpAge(application) >= 14).sort((a, b) => followUpAge(b) - followUpAge(a)), [applications]);
  const filtered = useMemo(() => applications.filter((application) => {
    const matchesQuery = `${application.company} ${application.position} ${application.city}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (statusFilter === "All statuses" || application.status === statusFilter);
  }).sort((a, b) => new Date(b.appliedAt).getTime() - new Date(a.appliedAt).getTime()), [applications, query, statusFilter]);

  useEffect(() => {
    if (!loading && overdue.length && "Notification" in window && Notification.permission === "granted") {
      const key = `notified-${new Date().toISOString().slice(0, 10)}`;
      if (!sessionStorage.getItem(key)) {
        new Notification("Job applications need a nudge", { body: `${overdue.length} ${overdue.length === 1 ? "application has" : "applications have"} been quiet for at least two weeks.` });
        sessionStorage.setItem(key, "1");
      }
    }
  }, [loading, overdue.length]);

  function openCreateApplication() {
    setEditingApplication(null);
    setApplicationModal(true);
  }

  function openEditApplication(application: Application) {
    setEditingApplication(application);
    setApplicationModal(true);
  }

  function closeApplicationModal() {
    setApplicationModal(false);
    setEditingApplication(null);
  }

  async function saveApplication(payload: Partial<Application>) {
    setBusy(true);
    try {
      const changes = { ...payload };
      if (typeof changes.appliedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(changes.appliedAt)) {
        changes.appliedAt = new Date(`${changes.appliedAt}T12:00:00`).toISOString();
      }
      if (editingApplication && demoMode) {
        const updated: Application = { ...editingApplication, ...changes, id: editingApplication.id, followUps: editingApplication.followUps, updatedAt: new Date().toISOString() } as Application;
        setApplications((current) => current.map((application) => application.id === editingApplication.id ? updated : application));
      } else if (editingApplication) {
        const response = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update", id: editingApplication.id, changes }) });
        const data = await response.json() as ApiResponse;
        if (!response.ok) throw new Error(data.error || "Could not update record");
        if (!data.application) throw new Error("Storage returned no application");
        setApplications((current) => current.map((application) => application.id === editingApplication.id ? data.application! : application));
      } else if (demoMode) {
        const now = new Date().toISOString();
        const application: Application = { id: `demo-${Date.now()}`, company: String(payload.company || ""), position: String(payload.position || ""), city: String(payload.city || ""), workMode: String(payload.workMode || ""), jobUrl: String(payload.jobUrl || ""), source: String(payload.source || ""), salaryRange: String(payload.salaryRange || ""), contactName: String(payload.contactName || ""), contactEmail: String(payload.contactEmail || ""), status: String(payload.status || "Applied"), appliedAt: now, lastFollowUpAt: "", nextActionAt: "", notes: String(payload.notes || ""), updatedAt: now, followUps: [] };
        setApplications((current) => [application, ...current]);
      } else {
        const response = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", application: payload }) });
        const data = await response.json() as ApiResponse;
        if (!response.ok) throw new Error(data.error || "Could not save");
        if (!data.application) throw new Error("Storage returned no application");
        setApplications((current) => [data.application!, ...current]);
      }
      const wasEditing = Boolean(editingApplication);
      closeApplicationModal();
      showToast(wasEditing ? (demoMode ? "Record updated in this preview" : "Record updated in Google Sheets") : (demoMode ? "Added to this preview · connect Sheets for durable saving" : "Application saved to Google Sheets"));
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not save the application"); }
    finally { setBusy(false); }
  }

  async function updateStatus(id: string, status: string) {
    const previous = applications;
    setApplications((current) => current.map((application) => application.id === id ? { ...application, status, updatedAt: new Date().toISOString() } : application));
    if (demoMode) { showToast(`Moved to ${status} · preview only`); return; }
    try {
      const response = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update", id, changes: { status } }) });
      const data = await response.json() as ApiResponse;
      if (!response.ok) throw new Error(data.error || "Could not update status");
      if (!data.application) throw new Error("Storage returned no application");
      setApplications((current) => current.map((application) => application.id === id ? data.application! : application));
      showToast(`Status updated to ${status}`);
    } catch (error) { setApplications(previous); showToast(error instanceof Error ? error.message : "Could not update status"); }
  }

  async function saveFollowUp(payload: { applicationId: string; occurredAt: string; method: string; notes: string }) {
    setBusy(true);
    try {
      const occurredAt = new Date(`${payload.occurredAt}T12:00:00`).toISOString();
      if (demoMode) {
        const followUp: FollowUp = { id: `fu-${Date.now()}`, applicationId: payload.applicationId, occurredAt, method: payload.method, notes: payload.notes };
        setApplications((current) => current.map((application) => application.id === payload.applicationId ? { ...application, lastFollowUpAt: occurredAt, updatedAt: occurredAt, followUps: [...application.followUps, followUp] } : application));
      } else {
        const response = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "followUp", ...payload, occurredAt }) });
        const data = await response.json() as ApiResponse;
        if (!response.ok) throw new Error(data.error || "Could not log follow-up");
        if (!data.application) throw new Error("Storage returned no application");
        setApplications((current) => current.map((application) => application.id === payload.applicationId ? data.application! : application));
      }
      setFollowUpTarget(null);
      showToast(demoMode ? "Follow-up logged in this preview" : "Follow-up logged in Google Sheets");
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not log follow-up"); }
    finally { setBusy(false); }
  }

  async function deleteApplication() {
    if (!deleteTarget) return;
    setBusy(true);
    const target = deleteTarget;
    try {
      if (!demoMode) {
        const response = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "archive", id: target.id }) });
        const data = await response.json() as ApiResponse;
        if (!response.ok) throw new Error(data.error || "Could not delete record");
      }
      setApplications((current) => current.filter((application) => application.id !== target.id));
      setDeleteTarget(null);
      showToast(demoMode ? "Record removed from this preview" : "Record deleted from portal · archived in Google Sheets");
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not delete record"); }
    finally { setBusy(false); }
  }

  async function enableAlerts() {
    if (!("Notification" in window)) { showToast("Browser alerts are not supported here"); return; }
    const permission = await Notification.requestPermission();
    showToast(permission === "granted" ? "Browser alerts enabled" : "Alerts remain off");
  }

  async function logout() {
    await fetch("/api/auth", { method: "DELETE" });
    onLogout();
  }

  return <div className="portal" id="top">
    <aside className="sidebar"><Brand /><div className="sidebar-copy"><p className="eyebrow">Job command centre</p><h2>Make the next move count.</h2></div><nav aria-label="Portal navigation">{NAV_ITEMS.map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}><span>{item.icon}</span>{item.label}{item.id === "followups" && overdue.length > 0 && <b>{overdue.length}</b>}</button>)}</nav><div className="sidebar-bottom"><div className="sheet-status"><i className={demoMode ? "demo" : "live"} /><div><strong>{demoMode ? "Preview data" : "Google Sheets live"}</strong><span>{demoMode ? "Connect the script to sync" : "Changes save automatically"}</span></div></div><button className="logout-button" onClick={logout}>↙ Lock portal</button></div></aside>
    <main className="main-content">
      <header className="mobile-header"><Brand /><button onClick={openCreateApplication}>＋</button></header>
      <div className="content-wrap">
        {loading ? <section className="loading-page"><span>✦</span><p>Pulling the pipeline together…</p></section> : <>
          {view === "overview" && <Overview applications={filtered} overdue={overdue} onStatus={updateStatus} onFollowUp={setFollowUpTarget} onAdd={openCreateApplication} onViewFollowups={() => setView("followups")} />}
          {view === "applications" && <><section className="page-intro"><div><p className="eyebrow">The full pipeline</p><h1>Every application, one table.</h1><p>Search, filter, update a status, or log a follow-up without losing your flow.</p></div><button className="button primary add-top" onClick={openCreateApplication}>＋ New application</button></section><section className="panel table-panel all-applications"><div className="filters"><label className="search-field"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search company, role, or city…" /></label><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option>All statuses</option>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select><span>{filtered.length} results</span></div><ApplicationsTable applications={filtered} onStatus={updateStatus} onFollowUp={setFollowUpTarget} /></section></>}
          {view === "map" && <MapView applications={applications} />}
          {view === "companies" && <CompaniesView applications={applications} />}
          {view === "followups" && <FollowUpsView applications={applications} onFollowUp={setFollowUpTarget} onEnableAlerts={enableAlerts} />}
          {view === "manage" && <ManageRecordsView applications={applications} onEdit={openEditApplication} onDelete={setDeleteTarget} />}
        </>}
      </div>
    </main>
    <nav className="mobile-nav" aria-label="Mobile portal navigation">{NAV_ITEMS.map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}><span>{item.icon}</span><small>{item.label.split(" ")[0]}</small>{item.id === "followups" && overdue.length > 0 && <b>{overdue.length}</b>}</button>)}</nav>
    {applicationModal && <ApplicationModal application={editingApplication} onClose={closeApplicationModal} onSave={saveApplication} busy={busy} />}
    {followUpTarget && <FollowUpModal application={followUpTarget} onClose={() => setFollowUpTarget(null)} onSave={saveFollowUp} busy={busy} />}
    {deleteTarget && <DeleteRecordModal application={deleteTarget} onClose={() => setDeleteTarget(null)} onDelete={deleteApplication} busy={busy} />}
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
