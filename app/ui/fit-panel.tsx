"use client";

import type { JobAnalysis } from "../../lib/fit";
import { checkSalary, GERMANY_GRADUATE_NOTE } from "../../lib/visa";

const euro = (value: number) => `€${Math.round(value).toLocaleString("en-DE")}`;

export function PermitCheck({ country, city, salaryMin }: { country: string; city: string; salaryMin: number | null }) {
  const result = checkSalary(country, city, salaryMin);
  if (!result.country) return null;
  return <div className="permit-check">
    <p className="eyebrow">Work permit salary check · {result.country}</p>
    {salaryMin === null && <p className="permit-hint">Add a salary (e.g. “€58k–€70k”) to compare it with the thresholds.</p>}
    <ul>
      {result.checks.map(({ threshold, passes, shortfall }) => <li key={threshold.permit} data-ok={salaryMin === null ? "unknown" : passes ? "yes" : "no"}>
        <strong>{salaryMin === null ? "•" : passes ? "✓" : "✕"} {threshold.permit}</strong>
        <span>{threshold.monthly ? `${euro(threshold.monthly)}/month (excl. holiday pay)` : `${euro(threshold.annual)}/year`}{salaryMin !== null && !passes && shortfall ? ` · ${euro(shortfall)} short` : ""}</span>
        <small>{threshold.appliesTo}</small>
      </li>)}
    </ul>
    {result.upcoming.length > 0 && <p className="permit-hint">From {result.upcoming[0].effectiveFrom}: {result.upcoming.map((threshold) => `${threshold.permit} ${threshold.monthly ? `${euro(threshold.monthly)}/mo` : euro(threshold.annual)}${threshold.confirmed ? "" : " (unconfirmed)"}`).join(" · ")}</p>}
    {result.country === "Germany" && <p className="permit-hint">{GERMANY_GRADUATE_NOTE}</p>}
    <a className="permit-source" href={result.checks[0]?.threshold.source} target="_blank" rel="noreferrer">Official thresholds ↗</a>
  </div>;
}

export function FitPanel({ analysis, onApply }: { analysis: JobAnalysis; onApply?: () => void }) {
  return <div className="fit-panel">
    <div className="fit-head">
      <div className="fit-score" data-tone={analysis.score >= 70 ? "high" : analysis.score >= 50 ? "mid" : "low"}><strong>{analysis.score}</strong><small>fit</small></div>
      <div>
        <p className="eyebrow">Profile match</p>
        <p className="fit-summary">{analysis.roleMatch === "strong" ? "Core target role" : analysis.roleMatch === "related" ? "Related role" : "Outside your targets"} · {analysis.track} track · {analysis.seniority}{analysis.workMode ? ` · ${analysis.workMode}` : ""}</p>
        <p className="fit-resume">Send résumé <b>{analysis.recommendedResume}</b>{analysis.descriptionLanguage === "German" ? " — posting is in German" : ""}</p>
      </div>
      {onApply && <button type="button" className="button ghost" onClick={onApply}>Apply to form</button>}
    </div>
    {analysis.flags.length > 0 && <ul className="fit-flags">{analysis.flags.map((flag) => <li key={flag.text} data-tone={flag.tone}>{flag.text}</li>)}</ul>}
    <div className="fit-columns">
      <div><small>You match ({analysis.matched.length})</small><p>{analysis.matched.map((skill) => <span className="chip good" key={skill}>{skill}</span>)}{!analysis.matched.length && <em>No profile skills detected</em>}</p></div>
      <div><small>Gaps to address in CV / cover letter ({analysis.gaps.length})</small><p>{analysis.gaps.map((skill) => <span className="chip gap" key={skill}>{skill}</span>)}{!analysis.gaps.length && <em>No common gaps found</em>}</p></div>
    </div>
  </div>;
}
