"use client";

import { FRESH_HOURS, leadAgeHours, openAtCompany, tierOf } from "../../lib/shortlist";
import type { JobLead } from "../../lib/types";
import { useWorkspace } from "./context";
import { ago } from "./model";
import { TierPicker, useShortlist } from "./shortlist";
import { Flag, FitRing, Icon } from "./ui";

// Language and visa blockers already appear as hints (from lib/shortlist), so their raw tags are left out.
const LANGUAGE_HINTED = /German required|Dutch required/;

export function LeadRow({ lead, selected = false, compact = false, onSelect }: { lead: JobLead; selected?: boolean; compact?: boolean; onSelect?: () => void }) {
  const { radar, trackLead, hunt } = useWorkspace();
  const { tiers, setTier } = useShortlist();
  const { tier, suggested, hints } = tierOf(lead, tiers);
  const age = leadAgeHours(lead);
  const fresh = age !== null && age <= FRESH_HOURS;
  const open = openAtCompany(lead.company, hunt.applications);
  const location = lead.location.split(";").map((part) => part.trim()).filter(Boolean);
  // snippet = "skill, skill — flag · flag" (either half may be missing; skills only when the separator is present)
  const skills = lead.snippet.includes(" — ") ? lead.snippet.split(" — ")[0].split(", ").filter(Boolean) : [];
  return <article className={`lead ${selected ? "selected" : ""} ${compact ? "compact" : ""}`} onClick={onSelect} data-state={lead.state}>
    <FitRing score={lead.fitScore} size={compact ? 34 : 40} />
    <div className="lead-main">
      <a className="lead-title" href={lead.url} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>{lead.title}<Icon name="external" size={13} /></a>
      <p className="lead-meta">
        <b>{lead.company}</b>
        <span><Flag country={lead.country} />{location[0] || lead.country}{location.length > 1 ? ` +${location.length - 1}` : ""}</span>
        {lead.postedAt && <span className={fresh ? "fresh" : "aged"} title={`Posted ${lead.postedAt.slice(0, 10)}${fresh ? " · within 48 hours: apply today" : " · older than 48 hours"}`}>{fresh ? <><Icon name="zap" size={12} />{Math.max(1, Math.round(age))}h</> : ago(lead.postedAt)}</span>}
      </p>
      {!compact && <p className="lead-tags">
        {hints.map((hint) => hint.tone === "good"
          ? <span className="tag good" key={hint.text}>{hint.text}</span>
          : <span className="tag" data-tone={hint.tone} key={hint.text}>{hint.text}</span>)}
        {open && <span className="tag" data-tone="warn" title={`One role per company: you already have ${open.position} (${open.status}) open here`}>Already applied here</span>}
        {lead.languageSignal && !LANGUAGE_HINTED.test(lead.languageSignal) && <span className="tag good">{lead.languageSignal}</span>}
        {skills.slice(0, 4).map((skill) => <span className="tag soft" key={skill}>{skill}</span>)}
      </p>}
    </div>
    <div className="lead-actions" onClick={(event) => event.stopPropagation()}>
      {!compact && <TierPicker tier={tier} suggested={suggested} onPick={(next) => setTier(lead, next)} />}
      <button type="button" className="btn sm primary" onClick={() => trackLead(lead)} title="I applied — track it (A)">Applied</button>
      {lead.state !== "saved"
        ? <button type="button" className="icon-btn" onClick={() => void radar.setLead(lead, "saved", "Saved for later")} aria-label="Save for later" title="Save for later (S)"><Icon name="bookmark" size={17} /></button>
        : <button type="button" className="icon-btn on" onClick={() => void radar.setLead(lead, "new", "Moved back to new")} aria-label="Unsave" title="Unsave"><Icon name="bookmark" size={17} /></button>}
      <button type="button" className="icon-btn" onClick={() => void radar.setLead(lead, "dismissed", "Dismissed")} aria-label="Not for me" title="Not for me (D)"><Icon name="x" size={17} /></button>
    </div>
  </article>;
}
