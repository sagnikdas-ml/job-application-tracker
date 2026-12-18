"use client";

import type { JobLead } from "../../lib/types";
import { useWorkspace } from "./context";
import { ago } from "./model";
import { Flag, FitRing, Icon } from "./ui";

const BAD_SIGNAL = /German required|Dutch required|No sponsorship/;

export function LeadRow({ lead, selected = false, compact = false, onSelect }: { lead: JobLead; selected?: boolean; compact?: boolean; onSelect?: () => void }) {
  const { radar, trackLead } = useWorkspace();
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
        {lead.postedAt && <span title={`Posted ${lead.postedAt.slice(0, 10)}`}>{ago(lead.postedAt)}</span>}
      </p>
      {!compact && <p className="lead-tags">
        {lead.languageSignal && <span className="tag" data-tone={BAD_SIGNAL.test(lead.languageSignal) ? "bad" : "good"}>{lead.languageSignal}</span>}
        {lead.visaSignal && <span className="tag" data-tone={BAD_SIGNAL.test(lead.visaSignal) ? "bad" : "good"}>{lead.visaSignal}</span>}
        {skills.slice(0, 4).map((skill) => <span className="tag soft" key={skill}>{skill}</span>)}
      </p>}
    </div>
    <div className="lead-actions" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="btn sm primary" onClick={() => trackLead(lead)} title="I applied — track it (A)">Applied</button>
      {lead.state !== "saved"
        ? <button type="button" className="icon-btn" onClick={() => void radar.setLead(lead, "saved", "Saved for later")} aria-label="Save for later" title="Save for later (S)"><Icon name="bookmark" size={17} /></button>
        : <button type="button" className="icon-btn on" onClick={() => void radar.setLead(lead, "new", "Moved back to new")} aria-label="Unsave" title="Unsave"><Icon name="bookmark" size={17} /></button>}
      <button type="button" className="icon-btn" onClick={() => void radar.setLead(lead, "dismissed", "Dismissed")} aria-label="Not for me" title="Not for me (D)"><Icon name="x" size={17} /></button>
    </div>
  </article>;
}
