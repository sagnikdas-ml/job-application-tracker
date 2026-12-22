"use client";

import { type ClipboardEvent, type FormEvent, useMemo, useRef, useState } from "react";
import { normalizeCompanyName } from "../../lib/company-catalog";
import { analyzeJob } from "../../lib/fit";
import { COUNTRY_OPTIONS, LANGUAGE_OPTIONS, VISA_OPTIONS, type Application } from "../../lib/types";
import { openAtCompany } from "../../lib/shortlist";
import { parseSalaryMin } from "../../lib/visa";
import { CITY_SUGGESTIONS, countryForCity } from "./cities";
import { FitCard, PermitCheck } from "./fit";
import { CLOSE_OPTIONS, dateInput, formatDate, fromDateInput, STAGES } from "./model";
import { Icon, Kbd, Sheet, StageChip, SuggestInput } from "./ui";

export const SOURCES = ["Company website", "LinkedIn", "Job radar", "Referral", "Recruiter", "Arbeitnow", "Foorilla", "EnglishJobs.de", "Indeed", "Other"];
export type Draft = Partial<Omit<Application, "followUps" | "interviews" | "statusHistory">>;

type Fields = {
  company: string; position: string; city: string; country: string; workMode: string; source: string; resumeVersion: string; status: string; appliedAt: string;
  salaryRange: string; deadlineAt: string; jobUrl: string; contactName: string; contactEmail: string; contactUrl: string; priority: number; notes: string;
  visaSponsorship: string; languageRequirement: string; nextAction: string; nextActionAt: string;
};

function initialFields(source: Draft): Fields {
  return {
    company: source.company || "", position: source.position || "", city: source.city || "", country: source.country || "", workMode: source.workMode || "",
    source: source.source || "Company website", resumeVersion: source.resumeVersion || "", status: source.status || "Applied", appliedAt: dateInput(source.appliedAt || Date.now()),
    salaryRange: source.salaryRange || "", deadlineAt: source.deadlineAt ? dateInput(source.deadlineAt) : "", jobUrl: source.jobUrl || "", contactName: source.contactName || "",
    contactEmail: source.contactEmail || "", contactUrl: source.contactUrl || "", priority: source.priority || 2, notes: source.notes || "",
    visaSponsorship: source.visaSponsorship || "Unknown", languageRequirement: source.languageRequirement || "Unknown", nextAction: source.nextAction || "", nextActionAt: source.nextActionAt ? dateInput(source.nextActionAt) : "",
  };
}

const looksLikeUrl = (text: string) => /^https?:\/\/\S+$/i.test(text.trim());

type Props = { application?: Application | null; prefill?: Draft; applications: Application[]; onClose: () => void; onSave: (payload: Record<string, unknown>) => Promise<boolean> };

export default function AddSheet({ application, prefill = {}, applications, onClose, onSave }: Props) {
  const editing = Boolean(application);
  const [fields, setFields] = useState<Fields>(() => initialFields(application || prefill));
  const [magic, setMagic] = useState("");
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState("");
  const [showMore, setShowMore] = useState(editing || Boolean(prefill.contactName || prefill.salaryRange));
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields((current) => ({ ...current, [key]: value }));

  // Suggestions: your own past entries first, then the built-in city and country lists.
  const companyOptions = useMemo(() => [...new Set(applications.map((entry) => entry.company))].sort((a, b) => a.localeCompare(b)), [applications]);
  const roleOptions = useMemo(() => [...new Set(applications.map((entry) => entry.position))].sort((a, b) => a.localeCompare(b)), [applications]);
  const cityOptions = useMemo(() => [...applications.map((entry) => entry.city.trim()), ...CITY_SUGGESTIONS], [applications]);
  const countryOptions = useMemo(() => [...COUNTRY_OPTIONS, ...applications.map((entry) => entry.country.trim())], [applications]);
  // The country the city filled in; typing a country yourself clears it, so a later city change never overwrites your choice.
  const autoCountry = useRef("");
  function setCity(city: string) {
    const country = countryForCity(city, applications);
    const takeCountry = Boolean(country) && (!fields.country.trim() || fields.country === autoCountry.current);
    if (takeCountry) autoCountry.current = country;
    setFields((current) => ({ ...current, city, ...(takeCountry ? { country } : {}) }));
  }

  const analysis = useMemo(() => fields.notes.trim().length >= 160 ? analyzeJob({ title: fields.position, text: fields.notes, country: fields.country || (fields.city ? "" : "Germany") }) : null, [fields.notes, fields.position, fields.country, fields.city]);
  const duplicate = useMemo(() => {
    const company = normalizeCompanyName(fields.company);
    const position = fields.position.trim().toLowerCase();
    if (!company || !position) return null;
    return applications.find((entry) => entry.id !== application?.id && normalizeCompanyName(entry.company) === company && entry.position.trim().toLowerCase() === position) || null;
  }, [applications, application, fields.company, fields.position]);
  // One role per company: warn when another application here is still open.
  const sameCompany = useMemo(() => duplicate ? null : openAtCompany(fields.company, applications, application?.id), [duplicate, fields.company, applications, application]);
  const salaryMin = parseSalaryMin(fields.salaryRange);

  /** Only fills empty fields, so nothing typed by hand is overwritten. */
  function fill(values: Partial<Record<keyof Fields, string | undefined>>) {
    const updates: Partial<Record<keyof Fields, string>> = {};
    for (const [key, raw] of Object.entries(values) as [keyof Fields, string | undefined][]) {
      if (!raw) continue;
      const existing = String(fields[key] ?? "");
      if (existing.trim() && existing !== "Unknown") continue;
      updates[key] = key === "deadlineAt" ? dateInput(raw) : raw;
    }
    // Re-check against the latest state, in case the user typed while a link was being read.
    setFields((current) => {
      const next = { ...current };
      for (const [key, value] of Object.entries(updates) as [keyof Fields, string][]) {
        const existing = String(current[key] ?? "");
        if (!existing.trim() || existing === "Unknown") (next as Record<string, unknown>)[key] = value;
      }
      return next;
    });
    return Object.keys(updates);
  }

  async function readMagic(text = magic) {
    const value = text.trim();
    if (!value) return;
    setReading(true);
    setNote("");
    try {
      const [{ extractJobDescription }, { analyzeJob }] = await Promise.all([import("../../lib/jd-extract"), import("../../lib/fit")]);
      const options = { cities: cityOptions };
      let found: Partial<Record<keyof Fields, string | undefined>>;
      let description = value;
      if (looksLikeUrl(value)) {
        const [{ importJobFromUrl }, { relayFetch }] = await Promise.all([import("../../lib/job-sources"), import("./relay")]);
        const job = await importJobFromUrl(value, relayFetch);
        description = job.description || "";
        const extracted = description ? extractJobDescription(description, options) : {};
        found = { ...extracted, company: job.company || extracted.company, position: job.position || extracted.position, city: job.city || extracted.city, country: job.country || extracted.country, workMode: job.workMode || extracted.workMode, salaryRange: job.salaryRange || extracted.salaryRange, deadlineAt: job.deadlineAt || extracted.deadlineAt, jobUrl: value, notes: description };
        setNote(`Read via ${job.method}.`);
      } else {
        found = { ...extractJobDescription(value, options), notes: value };
        setNote("");
      }
      // Country from the city when the ad doesn't name it; language, visa and work mode from the fit analysis.
      if (found.city && !found.country) found.country = countryForCity(found.city, applications) || undefined;
      if (description.trim().length >= 160) {
        const analysis = analyzeJob({ title: found.position || fields.position, text: description, country: found.country || fields.country });
        found = { languageRequirement: analysis.language === "Unknown" ? undefined : analysis.language, visaSponsorship: analysis.visa === "Unknown" ? undefined : analysis.visa, ...found, workMode: found.workMode || analysis.workMode || undefined };
      }
      const filled = fill(found);
      const labels: Partial<Record<keyof Fields, string>> = { company: "company", position: "role", city: "city", country: "country", workMode: "work mode", salaryRange: "salary", deadlineAt: "deadline", languageRequirement: "language", visaSponsorship: "visa", contactEmail: "contact email" };
      const named = (Object.keys(labels) as (keyof Fields)[]).filter((key) => filled.includes(key)).map((key) => labels[key]);
      const missing = (["company", "position", "city"] as const).filter((key) => !found[key] && !fields[key].trim()).map((key) => labels[key]);
      setNote((current) => `${current ? `${current} ` : ""}${named.length ? `Filled ${named.join(", ")}.` : "Nothing new to fill."}${missing.length ? ` Not in the ad: ${missing.join(", ")}. Please add.` : " Check the fields below."}`);
      setMagic("");
    } catch (error) {
      setNote(`${error instanceof Error ? error.message : "Couldn't read that"}. Paste the job description text instead.`);
    } finally { setReading(false); }
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const text = event.clipboardData.getData("text");
    if (looksLikeUrl(text) || text.trim().length > 200) { event.preventDefault(); setMagic(text); void readMagic(text); }
  }

  function useAnalysis() {
    if (!analysis) return;
    const filled = fill({ languageRequirement: analysis.language === "Unknown" ? "" : analysis.language, visaSponsorship: analysis.visa === "Unknown" ? "" : analysis.visa, workMode: analysis.workMode });
    setNote(filled.length ? "Applied the analysis to empty fields." : "Those fields are already set.");
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!fields.company.trim() || !fields.position.trim()) { setNote("Company and role are required."); return; }
    setSaving(true);
    const payload: Record<string, unknown> = {
      ...fields, salaryMin: parseSalaryMin(fields.salaryRange) ?? "",
      appliedAt: fields.appliedAt && fields.appliedAt !== dateInput(application?.appliedAt || Date.now()) ? fromDateInput(fields.appliedAt) : application ? undefined : new Date().toISOString(),
      deadlineAt: fromDateInput(fields.deadlineAt), nextActionAt: fromDateInput(fields.nextActionAt),
    };
    if (payload.appliedAt === undefined) delete payload.appliedAt;
    if (analysis) payload.fitScore = analysis.score;
    const ok = await onSave(payload);
    setSaving(false);
    if (ok) onClose();
  }

  const chips = (key: "source" | "workMode", options: string[], allowEmpty = false) => <div className="chips" role="radiogroup">
    {options.map((option) => <button type="button" key={option} role="radio" aria-checked={fields[key] === option} className={fields[key] === option ? "on" : ""} onClick={() => set(key, allowEmpty && fields[key] === option ? "" : option)}>{option}</button>)}
  </div>;

  return <Sheet title={editing ? `Edit ${application!.company}` : "Add an application"} subtitle={editing ? `${application!.position} · applied ${formatDate(application!.appliedAt)}` : "Paste a link or a job description — the rest fills itself."} onClose={onClose} width={640}
    footer={<>
      <span className="foot-hint"><Kbd>⌘</Kbd><Kbd>↵</Kbd> to save</span>
      <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      <button type="submit" form="add-form" className="btn primary" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Save application"}</button>
    </>}>
    <form id="add-form" className="add-form" onSubmit={submit} onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key === "Enter") { event.preventDefault(); void submit(); } }}>
      {!editing && <div className={`magic ${reading ? "busy" : ""}`}>
        <Icon name="sparkle" size={18} />
        <textarea value={magic} onChange={(event) => setMagic(event.target.value)} onPaste={onPaste} rows={magic.length > 80 ? 5 : 2} placeholder="Paste a job link (Greenhouse, Ashby, Lever, Personio, company site…) or the full job description" autoFocus aria-label="Job link or description" />
        {magic.trim() && <button type="button" className="btn sm primary" onClick={() => void readMagic()} disabled={reading}>{reading ? "Reading…" : looksLikeUrl(magic) ? "Read link" : "Read text"}</button>}
      </div>}
      {note && <p className="form-note" role="status">{note}</p>}
      {duplicate && <p className="warn-box"><Icon name="bell" size={15} />You already have <b>{duplicate.company} · {duplicate.position}</b> ({duplicate.status}, {formatDate(duplicate.appliedAt)}). Saving adds a second one.</p>}
      {sameCompany && <p className="warn-box"><Icon name="bell" size={15} />You already have an open application at <b>{sameCompany.company}</b>: {sameCompany.position} ({sameCompany.status}). One role per company works best, so pick the closer match.</p>}
      {analysis && <FitCard analysis={analysis} onUse={useAnalysis} />}

      <div className="grid-2">
        <label className="field"><span>Company</span><SuggestInput value={fields.company} onChange={(value) => set("company", value)} options={companyOptions} placeholder="e.g. Adyen" required /></label>
        <label className="field"><span>Role</span><SuggestInput value={fields.position} onChange={(value) => set("position", value)} options={roleOptions} placeholder="e.g. Senior Data Engineer" required /></label>
        <label className="field"><span>City</span><SuggestInput value={fields.city} onChange={setCity} options={cityOptions} placeholder="e.g. Berlin" /></label>
        <label className="field"><span>Country</span><SuggestInput value={fields.country} onChange={(value) => { autoCountry.current = ""; set("country", value); }} options={countryOptions} placeholder="e.g. Germany" /></label>
      </div>
      <div className="field"><span>Work mode</span>{chips("workMode", ["On-site", "Hybrid", "Remote"], true)}</div>
      <div className="field"><span>Found via</span>{chips("source", SOURCES)}</div>

      <div className="grid-2">
        <label className="field"><span>Stage</span><select value={fields.status} onChange={(event) => set("status", event.target.value)}>
          <optgroup label="Pipeline">{STAGES.map((stage) => <option key={stage.status} value={stage.status}>{stage.short}</option>)}</optgroup>
          <optgroup label="Closed">{[{ status: "Selected", label: "Accepted an offer" }, ...CLOSE_OPTIONS].map((option) => <option key={option.status} value={option.status}>{option.label}</option>)}</optgroup>
        </select></label>
        <label className="field"><span>Applied on</span><input type="date" value={fields.appliedAt} max={dateInput()} onChange={(event) => set("appliedAt", event.target.value)} /></label>
        <label className="field wide"><span>Job link</span><input type="url" value={fields.jobUrl} onChange={(event) => set("jobUrl", event.target.value)} placeholder="https://…" /></label>
      </div>

      <button type="button" className={`disclosure ${showMore ? "open" : ""}`} onClick={() => setShowMore((value) => !value)}><Icon name="chevronRight" size={15} />Salary, contact, visa &amp; next step</button>
      {showMore && <div className="grid-2">
        <label className="field"><span>Salary</span><input value={fields.salaryRange} onChange={(event) => set("salaryRange", event.target.value)} placeholder="e.g. €65k–€78k" />{salaryMin !== null && <small>Read as €{salaryMin.toLocaleString("en-DE")}/year minimum</small>}</label>
        <label className="field"><span>Apply by</span><input type="date" value={fields.deadlineAt} onChange={(event) => set("deadlineAt", event.target.value)} /></label>
        <label className="field"><span>Contact</span><input value={fields.contactName} onChange={(event) => set("contactName", event.target.value)} placeholder="Recruiter or hiring manager" /></label>
        <label className="field"><span>Contact email</span><input type="email" value={fields.contactEmail} onChange={(event) => set("contactEmail", event.target.value)} placeholder="name@company.com" /></label>
        <label className="field wide"><span>Contact profile</span><input type="url" value={fields.contactUrl} onChange={(event) => set("contactUrl", event.target.value)} placeholder="https://linkedin.com/in/…" /></label>
        <label className="field"><span>Visa sponsorship</span><select value={fields.visaSponsorship} onChange={(event) => set("visaSponsorship", event.target.value)}>{VISA_OPTIONS.map((option) => <option key={option}>{option}</option>)}</select></label>
        <label className="field"><span>Language</span><select value={fields.languageRequirement} onChange={(event) => set("languageRequirement", event.target.value)}>{LANGUAGE_OPTIONS.map((option) => <option key={option}>{option}</option>)}</select></label>
        <label className="field"><span>Next step</span><input value={fields.nextAction} onChange={(event) => set("nextAction", event.target.value)} placeholder="e.g. Message the hiring manager" /></label>
        <label className="field"><span>Next step on</span><input type="date" value={fields.nextActionAt} onChange={(event) => set("nextActionAt", event.target.value)} /></label>
        <div className="field wide"><PermitCheck country={fields.country} city={fields.city} salaryMin={salaryMin} /></div>
      </div>}

      <label className="field"><span>Job description &amp; notes {analysis ? <em>· scored</em> : <em>· paste the JD to get a fit score</em>}</span><textarea rows={fields.notes ? 8 : 4} value={fields.notes} onChange={(event) => set("notes", event.target.value)} placeholder="The full job description powers the fit score, and gap analysis." /></label>
      <label className="star-toggle"><input type="checkbox" checked={fields.priority === 1} onChange={(event) => set("priority", event.target.checked ? 1 : 2)} /><Icon name="star" size={16} />Dream role — pin it to the top</label>
      {editing && <p className="muted small">Current stage: <StageChip status={application!.status} size="sm" /></p>}

    </form>
  </Sheet>;
}
