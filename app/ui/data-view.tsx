"use client";

import { ChangeEvent, useState } from "react";
import { csvToSnapshot } from "../../lib/csv-import";
import type { Application } from "../../lib/types";
import { api, formatDate, formatDateTime, statusLabel } from "./shared";

type ImportReport = { applications: { inserted: number; enriched?: number; skipped: number }; followUps: number; interviews: number; dismissedCompanies: number; discoveredCompanies: number; settings: number; boards: number };

function escapeCsvValue(value: string) {
  const stringValue = value ?? "";
  return /[",\r\n]/.test(stringValue) ? `"${stringValue.replace(/"/g, '""')}"` : stringValue;
}

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadApplicationsCsv(applications: Application[]) {
  const headers = ["Company", "Position", "City", "Country", "Work mode", "Source", "Applied", "Last touch", "Last changed", "Status", "Fit", "Résumé", "Visa", "German", "Salary", "Next step", "Next step date", "Job URL", "Notes"];
  const rows = applications.map((application) => [
    application.company, application.position, application.city, application.country, application.workMode, application.source,
    formatDate(application.appliedAt), application.lastFollowUpAt ? formatDate(application.lastFollowUpAt) : "", formatDateTime(application.updatedAt),
    statusLabel(application.status), application.fitScore === null ? "" : String(application.fitScore), application.resumeVersion, application.visaSponsorship,
    application.languageRequirement, application.salaryRange, application.nextAction, application.nextActionAt ? formatDate(application.nextActionAt) : "", application.jobUrl, application.notes,
  ]);
  const csv = [headers, ...rows].map((row) => row.map(escapeCsvValue).join(",")).join("\r\n");
  download(`applications-${new Date().toISOString().slice(0, 10)}.csv`, new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" }));
}

function describe(report: ImportReport) {
  return `${report.applications.inserted} applications imported${report.applications.enriched ? `, ${report.applications.enriched} existing ones filled in` : ""} (${report.applications.skipped} already present or incomplete), ${report.followUps} touches, ${report.interviews} interviews, ${report.dismissedCompanies} company choices, ${report.discoveredCompanies} researched companies.`;
}

export default function DataView({ applications, onReload, demoMode }: { applications: Application[]; onReload: () => void; demoMode: boolean }) {
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  async function migrate() {
    setBusy("migrate");
    setResult(null);
    try {
      const data = await api<{ report: ImportReport; warnings: string[]; sheetApplications: number }>("/api/migrate", {});
      setResult({ tone: "good", text: `Read ${data.sheetApplications} rows from Google Sheets. ${describe(data.report)}${data.warnings.length ? ` Notes: ${data.warnings.join("; ")}.` : ""}` });
      onReload();
    } catch (error) { setResult({ tone: "bad", text: error instanceof Error ? error.message : "Import failed" }); }
    finally { setBusy(""); }
  }

  async function exportBackup() {
    setBusy("export");
    try {
      const response = await fetch("/api/backup", { cache: "no-store" });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error || "Export failed");
      download(`job-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`, await response.blob());
    } catch (error) { setResult({ tone: "bad", text: error instanceof Error ? error.message : "Export failed" }); }
    finally { setBusy(""); }
  }

  async function restore(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy("restore");
    setResult(null);
    try {
      const snapshot = JSON.parse(await file.text());
      const data = await api<{ report: ImportReport }>("/api/backup", snapshot);
      setResult({ tone: "good", text: `Restored: ${describe(data.report)}` });
      onReload();
    } catch (error) { setResult({ tone: "bad", text: error instanceof Error ? error.message : "That file could not be restored" }); }
    finally { setBusy(""); }
  }

  async function importCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy("csv");
    setResult(null);
    try {
      const { applications: rows, warnings } = csvToSnapshot(await file.text());
      if (!rows.length) throw new Error(warnings[0] || "No applications found in that CSV.");
      const data = await api<{ report: ImportReport }>("/api/backup", { applications: rows });
      setResult({ tone: "good", text: `CSV: ${describe(data.report)}${warnings.length ? ` Notes: ${warnings.slice(0, 5).join("; ")}${warnings.length > 5 ? ` (+${warnings.length - 5} more)` : ""}.` : ""}` });
      onReload();
    } catch (error) { setResult({ tone: "bad", text: error instanceof Error ? error.message : "That CSV could not be imported" }); }
    finally { setBusy(""); }
  }

  return <>
    <section className="page-intro"><div><p className="eyebrow">Your data</p><h1>Storage &amp; backups.</h1><p>Applications, touches, interviews, company choices, radar leads and settings live in Cloudflare D1. Import your history from Google Sheets once, and keep a backup file.</p></div></section>
    {demoMode && <section className="reminder-banner"><span className="reminder-bell">!</span><div><strong>D1 is not connected.</strong><p>You are seeing preview data. Bind a D1 database named DB (see README) and deploy, then come back here to import from Google Sheets.</p></div></section>}
    {result && <p className={result.tone === "good" ? "data-result good" : "quest-error"} role="status">{result.text}</p>}
    <section className="data-grid">
      <article className="panel data-card">
        <p className="eyebrow">Step 1 · one time</p>
        <h2>Import from Google Sheets</h2>
        <p>Copies every application, follow-up, company choice and saved discovery from the existing Apps Script deployment into D1. Safe to run again: records already in D1 are skipped, never duplicated. The Sheet itself is not changed.</p>
        <button className="button primary" type="button" disabled={Boolean(busy) || demoMode} onClick={() => void migrate()}>{busy === "migrate" ? "Importing… (can take a minute)" : "Import from Google Sheets"}</button>
        <small>Form details saved in this browser move to D1 automatically when you open Form details.</small>
      </article>
      <article className="panel data-card">
        <p className="eyebrow">Or · from a CSV</p>
        <h2>Import a CSV export</h2>
        <p>Upload the tracker&apos;s CSV export (Company, Position, City, Applied, Status, JD…). Each JD is analysed for fit, German and visa signals. Re-importing the same file is safe, and a later Sheets import fills in URLs, sources and contacts on the same records.</p>
        <label className={`button primary ${busy || demoMode ? "disabled" : ""}`}>{busy === "csv" ? "Importing…" : "⭱ Import CSV"}<input type="file" accept="text/csv,.csv" hidden disabled={Boolean(busy) || demoMode} onChange={(event) => void importCsv(event)} /></label>
      </article>
      <article className="panel data-card">
        <p className="eyebrow">Backups</p>
        <h2>Export or restore</h2>
        <p>Download everything as one JSON file. Restoring merges by record id, so it is safe on a database that already has data.</p>
        <div className="data-actions">
          <button className="button primary" type="button" disabled={Boolean(busy) || demoMode} onClick={() => void exportBackup()}>{busy === "export" ? "Preparing…" : "⭳ Download backup"}</button>
          <label className={`button ghost ${busy || demoMode ? "disabled" : ""}`}>{busy === "restore" ? "Restoring…" : "⭱ Restore from file"}<input type="file" accept="application/json,.json" hidden disabled={Boolean(busy) || demoMode} onChange={(event) => void restore(event)} /></label>
        </div>
      </article>
      <article className="panel data-card">
        <p className="eyebrow">Spreadsheet</p>
        <h2>CSV export</h2>
        <p>{applications.length} applications with status, fit score, résumé version, visa and language fields — handy for a quick pivot table.</p>
        <button className="button ghost" type="button" disabled={!applications.length} onClick={() => downloadApplicationsCsv(applications)}>⭳ Download CSV</button>
      </article>
    </section>
  </>;
}
