"use client";

import type { JobAnalysis } from "../../lib/fit";
import { checkSalary, GERMANY_GRADUATE_NOTE } from "../../lib/visa";
import { FitRing, Icon } from "./ui";

const euro = (value: number) => `€${Math.round(value).toLocaleString("en-DE")}`;

export function FitCard({ analysis, onUse }: { analysis: JobAnalysis; onUse?: () => void }) {
  const role = analysis.roleMatch === "strong" ? "Core target role" : analysis.roleMatch === "related" ? "Related role" : "Outside your targets";
  return <section className="fit-card" data-band={analysis.score >= 75 ? "high" : analysis.score >= 55 ? "mid" : "low"}>
    <div className="fit-top">
      <FitRing score={analysis.score} size={52} />
      <div className="fit-text">
        <strong>{role}</strong>
        <span>{[analysis.track, analysis.seniority !== "Unknown" ? analysis.seniority : "", analysis.workMode].filter(Boolean).join(" · ")}</span>
        <span className="fit-resume"><Icon name="file" size={14} />Send résumé <b>{analysis.recommendedResume}</b>{analysis.descriptionLanguage === "German" ? " · posting is in German" : ""}</span>
      </div>
      {onUse && <button type="button" className="btn sm" onClick={onUse}>Use these</button>}
    </div>
    <dl className="fit-parts" aria-label="How the score adds up">
      {([["Skills", analysis.parts.skills, 45], ["Role", analysis.parts.role, 25], ["Experience", analysis.parts.experience, 15], ["Language & visa", analysis.parts.access, 15]] as const).map(([label, value, max]) =>
        <div key={label}><dt>{label}</dt><dd><i style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} data-low={value < max / 2} /></dd><b>{value}/{max}</b></div>)}
    </dl>
    {analysis.flags.length > 0 && <ul className="fit-flags">{analysis.flags.map((flag) => <li key={flag.text} data-tone={flag.tone}><Icon name={flag.tone === "good" ? "check" : flag.tone === "bad" ? "x" : "clock"} size={13} strokeWidth={2.2} />{flag.text}</li>)}</ul>}
    <div className="fit-skills">
      <div><small>You match</small><p>{analysis.matched.length ? analysis.matched.map((skill) => <span className="tag good" key={skill}>{skill}</span>) : <em>No profile skills detected</em>}</p></div>
      <div><small>Gaps to address</small><p>{analysis.gaps.length ? analysis.gaps.map((skill) => <span className="tag gap" key={skill}>{skill}</span>) : <em>No common gaps</em>}</p></div>
    </div>
  </section>;
}

export function PermitCheck({ country, city, salaryMin }: { country: string; city: string; salaryMin: number | null }) {
  const result = checkSalary(country, city, salaryMin);
  if (!result.country) return null;
  return <details className="permit">
    <summary><Icon name="globe" size={15} />Work-permit salary check · {result.country}
      {salaryMin !== null && <span className="permit-verdict" data-ok={result.checks.some((check) => check.passes) ? "yes" : "no"}>{result.checks.some((check) => check.passes) ? "Clears a threshold" : "Below thresholds"}</span>}
    </summary>
    {salaryMin === null && <p className="muted">Add a salary (e.g. “€58k–€70k”) to compare it with the thresholds.</p>}
    <ul>{result.checks.map(({ threshold, passes, shortfall }) => <li key={threshold.permit} data-ok={salaryMin === null ? "unknown" : passes ? "yes" : "no"}>
      <b>{threshold.permit}</b>
      <span>{threshold.monthly ? `${euro(threshold.monthly)}/month` : `${euro(threshold.annual)}/year`}{salaryMin !== null && !passes && shortfall ? ` · ${euro(shortfall)} short` : ""}</span>
      <small>{threshold.appliesTo}</small>
    </li>)}</ul>
    {result.upcoming.length > 0 && <p className="muted">From {result.upcoming[0].effectiveFrom}: {result.upcoming.map((threshold) => `${threshold.permit} ${threshold.monthly ? `${euro(threshold.monthly)}/mo` : euro(threshold.annual)}${threshold.confirmed ? "" : " (unconfirmed)"}`).join(" · ")}</p>}
    {result.country === "Germany" && <p className="muted">{GERMANY_GRADUATE_NOTE}</p>}
    {result.checks[0]?.threshold.source && <a className="link" href={result.checks[0].threshold.source} target="_blank" rel="noreferrer">Official thresholds <Icon name="external" size={13} /></a>}
  </details>;
}
