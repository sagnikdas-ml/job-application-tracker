"use client";

import { useEffect, useRef, useState } from "react";

const STORAGE_KEY = "job-tracker-form-details-v1";
const DEFAULT_DETAILS = [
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

type Detail = { label: string; value: string };
const valid = (input: unknown): input is Detail[] => Array.isArray(input) && input.every((item) => item && typeof item.label === "string" && typeof item.value === "string");

/** Copyable form answers. Stored in D1 (settings.formDetails) so they follow you across devices; this browser keeps a cache. */
export default function FormDetailsView({ demoMode = false }: { demoMode?: boolean }) {
  const [details, setDetails] = useState<Detail[]>(DEFAULT_DETAILS);
  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState("");
  const [syncState, setSyncState] = useState("Loading…");
  const dirty = useRef(false);

  useEffect(() => {
    let active = true;
    (async () => {
      let local: Detail[] | null = null;
      try { const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); if (valid(saved)) local = saved; } catch { /* ignore */ }
      if (local && active) setDetails(local);
      try {
        const response = await fetch("/api/settings", { cache: "no-store" });
        const data = await response.json() as { settings?: { formDetails?: unknown }; error?: string };
        if (!response.ok) throw new Error(data.error || "Settings unavailable");
        if (!active) return;
        if (valid(data.settings?.formDetails)) { setDetails(data.settings.formDetails); setSyncState("Synced with D1"); }
        else { dirty.current = true; setSyncState(local ? "Moving this browser's details to D1…" : "Saving defaults to D1…"); }
      } catch { if (active) setSyncState(demoMode ? "Preview · stored in this browser only" : "D1 unavailable · stored in this browser"); }
      if (active) setReady(true);
    })();
    return () => { active = false; };
  }, [demoMode]);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(details)); } catch { /* Editing still works for this visit. */ }
    if (!dirty.current || demoMode) return;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: { formDetails: details } }) });
        if (!response.ok) throw new Error();
        dirty.current = false;
        setSyncState("Saved to D1");
      } catch { setSyncState("Not saved to D1 · kept in this browser"); }
    }, 700);
    return () => window.clearTimeout(timer);
  }, [details, ready, demoMode]);

  function edit(index: number, patch: Partial<Detail>) {
    dirty.current = true;
    setDetails((current) => current.map((entry, entryIndex) => entryIndex === index ? { ...entry, ...patch } : entry));
  }

  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setCopied(label); window.setTimeout(() => setCopied(""), 2000); }
    catch { setCopied("Copy unavailable"); }
  }

  return <div className="form-details-view">
    <section className="page-intro"><div><p className="eyebrow">Application form helper</p><h1>Your copyable details.</h1><p>Edit a field once and it syncs to every device. Copy values into application forms as needed.</p></div></section>
    <section className="panel form-details-panel"><div className="form-details-grid">{details.map((item, index) => <label key={index}><input className="detail-label-input" aria-label={`Label for detail ${index + 1}`} value={item.label} onChange={(event) => edit(index, { label: event.target.value })} /><div><textarea rows={item.value.length > 90 ? 3 : 2} value={item.value} onChange={(event) => edit(index, { value: event.target.value })} /><button type="button" onClick={() => void copy(item.value, item.label)}>{copied === item.label ? "Copied" : "Copy"}</button></div></label>)}</div>
      <div className="form-details-actions"><button className="button ghost" type="button" onClick={() => { dirty.current = true; setDetails((current) => [...current, { label: "Custom detail", value: "" }]); }}>＋ Add detail</button><p>{syncState}. Check permit and personal details before submitting a form.</p></div>
    </section>
  </div>;
}
