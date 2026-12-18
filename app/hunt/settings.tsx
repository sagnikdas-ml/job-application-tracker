"use client";

import { type ChangeEvent, useRef, useState } from "react";
import { csvToSnapshot } from "../../lib/csv-import";
import type { Application } from "../../lib/types";
import { useWorkspace } from "./context";
import { formatDate, pluralize, stageLabel } from "./model";
import { api } from "./store";
import { copyText, Icon, Segmented } from "./ui";

type Theme = "system" | "light" | "dark";
type Tab = "answers" | "data" | "preferences";
type Detail = { label: string; value: string };
type ImportReport = { applications: { inserted: number; enriched?: number; skipped: number }; followUps: number; interviews: number; dismissedCompanies: number; discoveredCompanies: number; settings: number; boards: number };

const DEFAULT_DETAILS: Detail[] = [
  { label: "Full name", value: "Sagnik Das" },
  { label: "Email", value: "sagnik@sagnikdas.com" },
  { label: "Phone", value: "+49 157 50329540" },
  { label: "Address", value: "Huldstraße 24, 90461 Nürnberg, Germany" },
  { label: "Website", value: "https://sagnikdas.com" },
  { label: "LinkedIn", value: "https://linkedin.com/in/sagnik-das" },
  { label: "GitHub", value: "https://github.com/sagnikdas-ml" },
  { label: "Availability", value: "Full-time from March 2027" },
  { label: "German", value: "B1; targeting B2 by March 2027" },
  { label: "English", value: "C1 (IELTS 7.5)" },
  { label: "Work authorization (Germany)", value: "Study residence permit; convertible to a work permit / EU Blue Card. Verify the exact wording for each form." },
  { label: "German AI résumé", value: "Sagnik_Das_Resume_26a.pdf / Sagnik_Das_Lebenslauf_26b.pdf" },
  { label: "German data résumé", value: "Sagnik_Das_Resume_26a_data.pdf / Sagnik_Das_Lebenslauf_26b_data.pdf" },
  { label: "International AI CV", value: "Sagnik_Das_CV_26c.pdf" },
  { label: "International data CV", value: "Sagnik_Das_CV_26c_data.pdf" },
];
const validDetails = (input: unknown): input is Detail[] => Array.isArray(input) && input.every((item) => item && typeof item.label === "string" && typeof item.value === "string");

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const csvCell = (value: string) => (/[",\r\n]/.test(value ?? "") ? `"${(value ?? "").replace(/"/g, '""')}"` : value ?? "");

export function downloadCsv(applications: Application[]) {
  const headers = ["Company", "Position", "City", "Country", "Work mode", "Source", "Applied", "Last touch", "Status", "Fit", "Résumé", "Visa", "Language", "Salary", "Next step", "Next step date", "Job URL", "Notes"];
  const rows = applications.map((application) => [
    application.company, application.position, application.city, application.country, application.workMode, application.source,
    formatDate(application.appliedAt), application.lastFollowUpAt ? formatDate(application.lastFollowUpAt) : "", stageLabel(application.status),
    application.fitScore === null ? "" : String(application.fitScore), application.resumeVersion, application.visaSponsorship, application.languageRequirement,
    application.salaryRange, application.nextAction, application.nextActionAt ? formatDate(application.nextActionAt) : "", application.jobUrl, application.notes,
  ]);
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  download(`applications-${new Date().toISOString().slice(0, 10)}.csv`, new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }));
}

const describe = (report: ImportReport) => `${pluralize(report.applications.inserted, "application")} added${report.applications.enriched ? `, ${report.applications.enriched} filled in` : ""}, ${report.applications.skipped} already there · ${pluralize(report.followUps, "touch", "touches")}, ${pluralize(report.interviews, "interview")}.`;

function Answers() {
  const { hunt, notify } = useWorkspace();
  const stored = validDetails(hunt.settings.formDetails) ? hunt.settings.formDetails : null;
  const [draft, setDraft] = useState<Detail[] | null>(null);
  const [state, setState] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const details = draft || stored || DEFAULT_DETAILS;

  function change(next: Detail[]) {
    setDraft(next);
    setState("Saving…");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => { await hunt.saveSettings({ formDetails: next }); setState("Saved"); }, 700);
  }

  return <section className="card answers">
    <div className="card-head"><div><h2>Form answers</h2><p>The things every application form asks. Click a value to copy it. Edits sync to all your devices.</p></div><span className="muted small">{state || (stored ? "Synced" : "Defaults")}</span></div>
    <ul className="answer-list">{details.map((item, index) => <li key={index}>
      <input className="answer-label" aria-label={`Label ${index + 1}`} value={item.label} onChange={(event) => change(details.map((entry, at) => at === index ? { ...entry, label: event.target.value } : entry))} />
      <textarea rows={item.value.length > 70 ? 2 : 1} aria-label={item.label} value={item.value} onChange={(event) => change(details.map((entry, at) => at === index ? { ...entry, value: event.target.value } : entry))} />
      <div className="answer-actions">
        <button type="button" className="btn sm" onClick={async () => notify(await copyText(item.value) ? `${item.label} copied` : "Copy isn't available here")}><Icon name="copy" size={14} />Copy</button>
        <button type="button" className="icon-btn tiny" aria-label={`Remove ${item.label}`} onClick={() => change(details.filter((_, at) => at !== index))}><Icon name="trash" size={14} /></button>
      </div>
    </li>)}</ul>
    <button type="button" className="btn ghost" onClick={() => change([...details, { label: "New answer", value: "" }])}><Icon name="plus" size={15} />Add an answer</button>
  </section>;
}

function Data() {
  const { hunt } = useWorkspace();
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState<{ good: boolean; text: string } | null>(null);
  const disabled = Boolean(busy) || hunt.demo;

  async function run(kind: string, work: () => Promise<string>) {
    setBusy(kind);
    setResult(null);
    try { setResult({ good: true, text: await work() }); hunt.reload(); }
    catch (error) { setResult({ good: false, text: error instanceof Error ? error.message : "That didn't work" }); }
    finally { setBusy(""); }
  }
  const pick = (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ""; return file; };

  function importCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = pick(event);
    if (file) void run("csv", async () => {
      const { applications, warnings } = csvToSnapshot(await file.text());
      if (!applications.length) throw new Error(warnings[0] || "No applications found in that CSV.");
      const data = await api<{ report: ImportReport }>("/api/backup", { applications });
      return `${describe(data.report)}${warnings.length ? ` Notes: ${warnings.slice(0, 3).join("; ")}${warnings.length > 3 ? ` (+${warnings.length - 3} more)` : ""}.` : ""}`;
    });
  }
  function restore(event: ChangeEvent<HTMLInputElement>) {
    const file = pick(event);
    if (file) void run("restore", async () => `Restored. ${describe((await api<{ report: ImportReport }>("/api/backup", JSON.parse(await file.text()))).report)}`);
  }
  async function backup() {
    setBusy("backup");
    try {
      const response = await fetch("/api/backup", { cache: "no-store" });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error || "Export failed");
      download(`hunt-backup-${new Date().toISOString().slice(0, 10)}.json`, await response.blob());
    } catch (error) { setResult({ good: false, text: error instanceof Error ? error.message : "Export failed" }); }
    finally { setBusy(""); }
  }

  return <>
    {hunt.demo && <p className="warn-box">You&apos;re looking at sample data — importing needs the database connection.</p>}
    {result && <p className={result.good ? "result good" : "warn-box"} role="status">{result.text}</p>}
    <div className="data-grid">
      <section className="card data-card">
        <span className="card-icon"><Icon name="upload" size={18} /></span>
        <h2>Import a spreadsheet</h2>
        <p>Upload a CSV export (Company, Position, City, Applied, Status, JD…). Each description is checked for fit, language and visa signals. Importing the same file twice is safe.</p>
        <label className={`btn primary ${disabled ? "disabled" : ""}`}>{busy === "csv" ? "Importing…" : "Choose CSV"}<input type="file" accept="text/csv,.csv" hidden disabled={disabled} onChange={importCsv} /></label>
      </section>
      <section className="card data-card">
        <span className="card-icon"><Icon name="file" size={18} /></span>
        <h2>Pull from Google Sheets</h2>
        <p>Copies applications, follow-ups and company notes from the old Apps Script sheet. Records already here are filled in, never duplicated. The sheet isn&apos;t changed.</p>
        <button type="button" className="btn" disabled={disabled} onClick={() => void run("sheets", async () => { const data = await api<{ report: ImportReport; sheetApplications: number }>("/api/migrate", {}); return `Read ${data.sheetApplications} rows. ${describe(data.report)}`; })}>{busy === "sheets" ? "Importing… (up to a minute)" : "Import from Sheets"}</button>
      </section>
      <section className="card data-card">
        <span className="card-icon"><Icon name="download" size={18} /></span>
        <h2>Backup</h2>
        <p>Everything — applications, touches, interviews, leads, boards and settings — in one JSON file. Restoring merges by id, so it&apos;s safe on top of existing data.</p>
        <div className="row-actions">
          <button type="button" className="btn" disabled={disabled} onClick={() => void backup()}>{busy === "backup" ? "Preparing…" : "Download backup"}</button>
          <label className={`btn ghost ${disabled ? "disabled" : ""}`}>{busy === "restore" ? "Restoring…" : "Restore"}<input type="file" accept="application/json,.json" hidden disabled={disabled} onChange={restore} /></label>
        </div>
      </section>
      <section className="card data-card">
        <span className="card-icon"><Icon name="file" size={18} /></span>
        <h2>Export as CSV</h2>
        <p>{pluralize(hunt.applications.length, "application")} with stage, fit, résumé, visa and language — ready for a pivot table.</p>
        <button type="button" className="btn" disabled={!hunt.applications.length} onClick={() => downloadCsv(hunt.applications)}>Download CSV</button>
      </section>
    </div>
  </>;
}

function Preferences({ theme, setTheme, onLock }: { theme: Theme; setTheme: (theme: Theme) => void; onLock: () => void }) {
  const { hunt } = useWorkspace();
  const goal = typeof hunt.settings.weeklyGoal === "number" ? hunt.settings.weeklyGoal : 10;
  const firstName = typeof hunt.settings.firstName === "string" ? hunt.settings.firstName : "";
  const [name, setName] = useState(firstName);
  return <section className="card prefs">
    <div className="pref"><div><b>Appearance</b><p>Follow your system, or pick one.</p></div><Segmented label="Theme" value={theme} onChange={setTheme} options={[{ id: "system", label: "Auto" }, { id: "light", label: <><Icon name="sun" size={14} />Light</> }, { id: "dark", label: <><Icon name="moon" size={14} />Dark</> }]} /></div>
    <div className="pref"><div><b>Weekly goal</b><p>Applications per week. Shown on Focus and Progress.</p></div><input type="number" min={1} max={60} value={goal} onChange={(event) => void hunt.saveSettings({ weeklyGoal: Math.max(1, Math.min(60, Number(event.target.value) || 1)) })} aria-label="Weekly goal" /></div>
    <div className="pref"><div><b>Your first name</b><p>For the greeting and the signature on drafted emails.</p></div><input value={name} placeholder="Sagnik" onChange={(event) => setName(event.target.value)} onBlur={() => { if (name.trim() !== firstName) void hunt.saveSettings({ firstName: name.trim() }); }} aria-label="First name" /></div>
    <div className="pref"><div><b>Keyboard</b><p><kbd className="kbd">⌘K</kbd> search everything · <kbd className="kbd">N</kbd> new application · <kbd className="kbd">J</kbd>/<kbd className="kbd">K</kbd> move through lists</p></div></div>
    <div className="pref"><div><b>Lock</b><p>Sign out on this device. Sessions also expire after 12 hours.</p></div><button type="button" className="btn" onClick={onLock}><Icon name="lock" size={15} />Lock now</button></div>
  </section>;
}

export default function Settings({ theme, setTheme, onLock }: { theme: Theme; setTheme: (theme: Theme) => void; onLock: () => void }) {
  const { route, navigate } = useWorkspace();
  const tab: Tab = route.sub === "data" || route.sub === "preferences" ? route.sub : "answers";
  return <div className="page settings">
    <header className="page-head"><h1>Settings</h1></header>
    <Segmented label="Settings" value={tab} onChange={(value) => navigate("settings", value === "answers" ? "" : value)} options={[{ id: "answers", label: "Form answers" }, { id: "data", label: "Import & export" }, { id: "preferences", label: "Preferences" }]} />
    <div className="settings-body">
      {tab === "answers" && <Answers />}
      {tab === "data" && <Data />}
      {tab === "preferences" && <Preferences theme={theme} setTheme={setTheme} onLock={onLock} />}
    </div>
  </div>;
}
