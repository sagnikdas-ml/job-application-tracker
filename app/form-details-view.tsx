"use client";

import { useEffect, useState } from "react";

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

export default function FormDetailsView() {
  const [details, setDetails] = useState(DEFAULT_DETAILS);
  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") as typeof DEFAULT_DETAILS | null;
        if (Array.isArray(saved)) setDetails(saved.filter((item) => item && typeof item.label === "string" && typeof item.value === "string"));
      } catch { /* Use the résumé-derived defaults if browser storage is unavailable. */ }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(details)); } catch { /* Editing still works for this visit. */ }
  }, [details, ready]);

  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setCopied(label); window.setTimeout(() => setCopied(""), 2000); }
    catch { setCopied("Copy unavailable"); }
  }

  return <div className="form-details-view">
    <section className="page-intro"><div><p className="eyebrow">Application form helper</p><h1>Your copyable details.</h1><p>Edit a field once and it stays in this browser. Copy values into application forms as needed.</p></div></section>
    <section className="panel form-details-panel"><div className="form-details-grid">{details.map((item, index) => <label key={index}><input className="detail-label-input" aria-label={`Label for detail ${index + 1}`} value={item.label} onChange={(event) => setDetails((current) => current.map((entry, entryIndex) => entryIndex === index ? { ...entry, label: event.target.value } : entry))} /><div><textarea rows={item.value.length > 90 ? 3 : 2} value={item.value} onChange={(event) => setDetails((current) => current.map((entry, entryIndex) => entryIndex === index ? { ...entry, value: event.target.value } : entry))} /><button type="button" onClick={() => void copy(item.value, item.label)}>{copied === item.label ? "Copied" : "Copy"}</button></div></label>)}</div>
      <div className="form-details-actions"><button className="button ghost" type="button" onClick={() => setDetails((current) => [...current, { label: "Custom detail", value: "" }])}>＋ Add detail</button><p>Stored on this device. Check permit and personal details before submitting a form.</p></div>
    </section>
  </div>;
}
