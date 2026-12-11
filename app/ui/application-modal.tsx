"use client";

import { FormEvent, useMemo, useRef, useState } from "react";
import { normalizeCompanyName } from "../../lib/company-catalog";
import { analyzeJob } from "../../lib/fit";
import { COUNTRY_OPTIONS, LANGUAGE_OPTIONS, RESUME_VERSIONS, VISA_OPTIONS, type Application } from "../../lib/types";
import { parseSalaryMin } from "../../lib/visa";
import { CITY_SUGGESTIONS } from "./cities";
import { FitPanel, PermitCheck } from "./fit-panel";
import { dateInputValue, formatDate, Modal, StatusOptions } from "./shared";

export const APPLICATION_SOURCES = ["Company website", "LinkedIn", "Job radar", "Referral", "Recruiter", "Foorila", "EnglishJobs", "Indeed", "Others"];

export type ApplicationDraft = Partial<Omit<Application, "followUps" | "interviews" | "statusHistory">>;

type Props = {
  application?: Application | null;
  prefill?: ApplicationDraft;
  onClose: () => void;
  onSave: (application: Record<string, unknown>) => Promise<void>;
  busy: boolean;
  applications: Application[];
  companyOptions: string[];
  positionOptions: string[];
};

type Live = { company: string; position: string; city: string; country: string; salaryRange: string; notes: string };

export default function ApplicationModal({ application, prefill = {}, onClose, onSave, busy, applications, companyOptions, positionOptions }: Props) {
  const editing = Boolean(application);
  const initial: ApplicationDraft = application || prefill;
  const formRef = useRef<HTMLFormElement>(null);
  const [message, setMessage] = useState("");
  const [importUrl, setImportUrl] = useState("");
  const [importing, setImporting] = useState(false);
  const [live, setLive] = useState<Live>({ company: initial.company || "", position: initial.position || "", city: initial.city || "", country: initial.country || "", salaryRange: initial.salaryRange || "", notes: initial.notes || "" });

  function readLive() {
    const form = formRef.current;
    if (!form) return;
    const value = (name: string) => (form.elements.namedItem(name) as HTMLInputElement | null)?.value || "";
    setLive({ company: value("company"), position: value("position"), city: value("city"), country: value("country"), salaryRange: value("salaryRange"), notes: value("notes") });
  }

  const analysis = useMemo(() => live.notes.trim().length >= 160 ? analyzeJob({ title: live.position, text: live.notes, country: live.country || (live.city ? "" : "Germany") }) : null, [live.notes, live.position, live.country, live.city]);
  const duplicate = useMemo(() => {
    const company = normalizeCompanyName(live.company);
    const position = live.position.trim().toLowerCase();
    if (!company || !position) return null;
    return applications.find((entry) => entry.id !== application?.id && normalizeCompanyName(entry.company) === company && entry.position.trim().toLowerCase() === position) || null;
  }, [applications, application, live.company, live.position]);
  const salaryMin = parseSalaryMin(live.salaryRange);

  /** Fills only empty fields (or "Unknown" selects), so nothing typed by hand is overwritten. */
  function fill(values: Record<string, string | undefined>) {
    const form = formRef.current;
    if (!form) return [];
    const filled: string[] = [];
    for (const [key, value] of Object.entries(values)) {
      if (!value) continue;
      const field = form.elements.namedItem(key) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
      if (!field || (field.value.trim() && field.value !== "Unknown")) continue;
      field.value = key === "deadlineAt" ? dateInputValue(value) : value;
      filled.push(key);
    }
    readLive();
    return filled;
  }

  async function extractFromNotes() {
    const notes = (formRef.current?.elements.namedItem("notes") as HTMLTextAreaElement | null)?.value || "";
    if (!notes.trim()) { setMessage("Paste a job description first."); return; }
    const { extractJobDescription } = await import("../../lib/jd-extract");
    const filled = fill(extractJobDescription(notes));
    setMessage(filled.length ? `Filled ${filled.join(", ")}. Review before saving.` : "No new fields found — the form already has those values or the JD has no labelled fields.");
  }

  async function importFromLink() {
    if (!importUrl.trim()) { setMessage("Paste a job posting link first."); return; }
    setImporting(true);
    setMessage("Reading the job posting…");
    try {
      // Parsed in the browser; the Worker only relays the page (keeps it within the Workers Free CPU limit).
      const [{ importJobFromUrl }, { relayFetch }] = await Promise.all([import("../../lib/job-sources"), import("./relay")]);
      let job: Record<string, string>;
      try { job = await importJobFromUrl(importUrl.trim(), relayFetch) as unknown as Record<string, string>; }
      catch (cause) { throw new Error(`Could not import that link (${cause instanceof Error ? cause.message : "unreadable page"}). Paste the job description instead.`); }
      const filled = fill({ company: job.company, position: job.position, city: job.city, country: job.country, workMode: job.workMode, salaryRange: job.salaryRange, jobUrl: job.jobUrl, deadlineAt: job.deadlineAt, notes: job.description });
      if (job.description) {
        const { extractJobDescription } = await import("../../lib/jd-extract");
        filled.push(...fill(extractJobDescription(job.description)));
      }
      setMessage(filled.length ? `Imported via ${job.method}: ${[...new Set(filled)].join(", ")}. Review before saving.` : `Read the page via ${job.method}, but found nothing new to fill.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not import that link");
    } finally { setImporting(false); }
  }

  function applyAnalysis() {
    if (!analysis) return;
    const filled = fill({ resumeVersion: analysis.recommendedResume, languageRequirement: analysis.language === "Unknown" ? "" : analysis.language, visaSponsorship: analysis.visa === "Unknown" ? "" : analysis.visa === "Sponsorship offered" ? "Sponsorship offered" : "No sponsorship", workMode: analysis.workMode });
    setMessage(filled.length ? `Applied ${filled.join(", ")} from the analysis.` : "Those fields are already set.");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, unknown>;
    data.salaryMin = parseSalaryMin(String(data.salaryRange || "")) ?? "";
    if (analysis) data.fitScore = analysis.score;
    await onSave(data);
  }

  const select = (name: string, options: string[], value?: string) => <select name={name} defaultValue={value || options[0]}>{options.map((option) => <option key={option}>{option}</option>)}</select>;

  return (
    <Modal labelledBy="application-modal-title" className="application-modal" onClose={onClose}>
      <div className="modal-head"><div><p className="eyebrow">{editing ? "Record maintenance" : "A fresh possibility"}</p><h2 id="application-modal-title">{editing ? "Edit application" : "Add an application"}</h2>{editing && <p>{application!.company} · applied {formatDate(application!.appliedAt)}</p>}</div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
      {!editing && <div className="import-link-row">
        <label className="sr-only" htmlFor="import-url">Job posting link</label>
        <input id="import-url" type="url" value={importUrl} onChange={(event) => setImportUrl(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void importFromLink(); } }} placeholder="Paste a job link (Ashby, Greenhouse, Lever, Personio, LinkedIn, company site…)" />
        <button className="button primary" type="button" onClick={() => void importFromLink()} disabled={importing}>{importing ? "Reading…" : "Import"}</button>
      </div>}
      <form ref={formRef} onSubmit={submit} onInput={readLive}>
        {duplicate && <p className="duplicate-warning" role="alert">You already have <b>{duplicate.company} · {duplicate.position}</b> ({duplicate.status}, applied {formatDate(duplicate.appliedAt)}). Saving creates a second record.</p>}
        <div className="form-grid">
          <label><span>Company name *</span><input name="company" list="company-suggestions" defaultValue={initial.company || ""} placeholder="e.g. Siemens" required autoFocus /></label>
          <label><span>Position name *</span><input name="position" list="role-suggestions" defaultValue={initial.position || ""} placeholder="e.g. AI Engineer" required /></label>
          <label><span>City *</span><input name="city" list="city-suggestions" defaultValue={initial.city || ""} placeholder="e.g. Nuremberg" required /></label>
          <label><span>Country</span><input name="country" list="country-suggestions" defaultValue={initial.country || ""} placeholder="e.g. Germany" /></label>
          <label><span>Work mode</span><select name="workMode" defaultValue={initial.workMode || ""}><option value="">Select work mode</option><option>Hybrid</option><option>On-site</option><option>Remote</option></select></label>
          <label><span>Status</span><select name="status" defaultValue={initial.status || "Applied"}><StatusOptions /></select></label>
          <fieldset className="source-selector wide"><legend>Application source</legend><div className="source-options">{APPLICATION_SOURCES.map((source) => {
            const custom = Boolean(initial.source && !APPLICATION_SOURCES.includes(initial.source));
            return <label key={source}><input type="radio" name="source" value={source === "Others" && custom ? initial.source : source} defaultChecked={source === (initial.source || "Company website") || (source === "Others" && custom)} /><span>{source}</span></label>;
          })}</div></fieldset>
          {editing && <label><span>Application date *</span><input name="appliedAt" type="date" defaultValue={dateInputValue(application!.appliedAt)} required /></label>}
          <label><span>Priority</span><select name="priority" defaultValue={String(initial.priority || 2)}><option value="1">★ High — dream role</option><option value="2">Normal</option><option value="3">Low — backup</option></select></label>
          <label><span>Résumé sent</span><select name="resumeVersion" defaultValue={initial.resumeVersion || ""}><option value="">Not recorded</option>{RESUME_VERSIONS.map((version) => <option key={version}>{version}</option>)}</select></label>
          <label><span>Visa sponsorship</span>{select("visaSponsorship", VISA_OPTIONS, initial.visaSponsorship)}</label>
          <label><span>German requirement</span>{select("languageRequirement", LANGUAGE_OPTIONS, initial.languageRequirement)}</label>
          <label className="wide"><span>Job posting URL</span><input name="jobUrl" type="url" defaultValue={initial.jobUrl || ""} placeholder="https://…" /></label>
          <label><span>Salary range</span><input name="salaryRange" defaultValue={initial.salaryRange || ""} placeholder="e.g. €65k–€78k" />{salaryMin !== null && <small className="field-hint">Read as €{salaryMin.toLocaleString("en-DE")}/year minimum</small>}</label>
          <label><span>Application / offer deadline</span><input name="deadlineAt" type="date" defaultValue={dateInputValue(initial.deadlineAt || "")} /></label>
          <label><span>Contact name</span><input name="contactName" defaultValue={initial.contactName || ""} placeholder="Recruiter or hiring manager" /></label>
          <label><span>Contact email</span><input name="contactEmail" type="email" defaultValue={initial.contactEmail || ""} placeholder="name@company.com" /></label>
          <label className="wide"><span>Contact LinkedIn / profile</span><input name="contactUrl" type="url" defaultValue={initial.contactUrl || ""} placeholder="https://linkedin.com/in/…" /></label>
          <label><span>Next step</span><input name="nextAction" defaultValue={initial.nextAction || ""} placeholder="e.g. Message the hiring manager" /></label>
          <label><span>Next step date</span><input name="nextActionAt" type="date" defaultValue={dateInputValue(initial.nextActionAt || "")} /></label>
          <label className="wide"><span>Job description / notes</span><textarea name="notes" rows={6} defaultValue={initial.notes || ""} placeholder="Paste the full JD here — it powers extraction, the fit score and gap analysis." /></label>
        </div>
        <div className="jd-extract-row"><button className="button ghost" type="button" onClick={() => void extractFromNotes()}>Extract fields from JD</button><span role="status">{message || "Local rules only; nothing is sent to an AI service. Review fields before saving."}</span></div>
        {analysis && <FitPanel analysis={analysis} onApply={applyAnalysis} />}
        <PermitCheck country={live.country} city={live.city} salaryMin={salaryMin} />
        <datalist id="company-suggestions">{companyOptions.map((name) => <option key={name} value={name} />)}</datalist>
        <datalist id="role-suggestions">{positionOptions.map((name) => <option key={name} value={name} />)}</datalist>
        <datalist id="city-suggestions">{CITY_SUGGESTIONS.map((name) => <option key={name} value={name} />)}</datalist>
        <datalist id="country-suggestions">{COUNTRY_OPTIONS.map((name) => <option key={name} value={name} />)}</datalist>
        {!editing && <div className="auto-date"><span>✦</span><div><strong>Application date is automatic</strong><small>{formatDate(new Date().toISOString())} · you can correct it later</small></div></div>}
        <div className="modal-actions"><button className="button ghost" type="button" onClick={onClose}>Cancel</button><button className="button primary" type="submit" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Save application"} <span>→</span></button></div>
      </form>
    </Modal>
  );
}
