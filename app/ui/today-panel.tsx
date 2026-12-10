"use client";

import { useMemo } from "react";
import { computeActions, type ActionItem } from "../../lib/actions";
import type { Application } from "../../lib/types";

const ICONS: Record<ActionItem["kind"], string> = { interview: "☏", "thank-you": "✉", scheduled: "◷", "follow-up": "↗", offer: "★", deadline: "⏳" };

/** Today's prioritised to-do list across all active applications. */
export default function TodayPanel({ applications, onView, onFollowUp, limit = 8 }: { applications: Application[]; onView: (application: Application) => void; onFollowUp: (application: Application) => void; limit?: number }) {
  const actions = useMemo(() => computeActions(applications), [applications]);
  const shown = actions.slice(0, limit);
  return <section className="panel today-panel">
    <div className="panel-head"><div><p className="eyebrow">Today&apos;s actions</p><h2>{actions.length ? `${actions.length} thing${actions.length === 1 ? "" : "s"} to move forward` : "You're on top of everything"}</h2></div></div>
    {shown.length ? <ul className="action-list">{shown.map((item) => <li key={item.key} data-urgency={item.urgency} data-kind={item.kind}>
      <span className="action-icon" aria-hidden="true">{ICONS[item.kind]}</span>
      <button type="button" className="action-main" onClick={() => onView(item.application)}><strong>{item.title}</strong><small>{item.detail}</small></button>
      {(item.kind === "follow-up" || item.kind === "thank-you") && <button type="button" className="nudge-button" onClick={() => onFollowUp(item.application)}>↗ <span>Log touch</span></button>}
      {item.kind !== "follow-up" && item.kind !== "thank-you" && <button type="button" className="text-button" onClick={() => onView(item.application)}>Open →</button>}
    </li>)}</ul> : <p className="muted-line">No follow-ups, interviews or planned steps are due. A good moment to scan the Job radar and send a new application.</p>}
    {actions.length > shown.length && <p className="muted-line">+{actions.length - shown.length} more, lower urgency.</p>}
    <p className="panel-footnote">Nudges follow a cadence: 7 days after applying, 14 after a follow-up, 5 after a conversation, 2 for an offer. Setting a next-step date on an application replaces the automatic nudge.</p>
  </section>;
}
