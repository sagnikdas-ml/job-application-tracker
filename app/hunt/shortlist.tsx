"use client";

import { useCallback, useMemo } from "react";
import { appMetaMap, type AppMeta, leadAgeHours, OUTREACH, type Outreach, type Tier, TIER_A_WEEKLY, TIER_NAME, tierOf } from "../../lib/shortlist";
import type { Application, JobLead } from "../../lib/types";
import { useWorkspace } from "./context";
import { weekStart } from "./model";

export const TIER_HELP: Record<Tier, string> = {
  A: "Top pick: worth a tailored CV, a cover note and asking for a referral (aim for 5–8 a week)",
  B: "Good match: send a tailored CV",
  C: "Long shot: apply only if you have spare time",
};
const SHORT: Record<Tier, string> = { A: "Top", B: "Good", C: "Long shot" };

/** Tier overrides (settings.leadTiers) and per-application details (settings.appMeta), both kept in settings. */
export function useShortlist() {
  const { hunt, radar } = useWorkspace();
  const tiers = useMemo(() => {
    const stored = hunt.settings.leadTiers;
    return stored && typeof stored === "object" && !Array.isArray(stored) ? stored as Record<string, string> : {};
  }, [hunt.settings.leadTiers]);
  const meta = useMemo(() => appMetaMap(hunt.settings.appMeta), [hunt.settings.appMeta]);

  const setTier = useCallback((lead: JobLead, tier: Tier) => {
    const live = new Set((radar.state?.leads || []).map((entry) => entry.id));
    const next: Record<string, string> = {};
    for (const [id, value] of Object.entries(tiers)) if (live.has(id)) next[id] = value;
    if (tierOf(lead).suggested === tier) delete next[lead.id];
    else next[lead.id] = tier;
    void hunt.saveSettings({ leadTiers: next });
  }, [hunt, radar.state, tiers]);

  const setMeta = useCallback((id: string, patch: AppMeta) => {
    void hunt.saveSettings({ appMeta: { ...meta, [id]: { ...meta[id], ...patch } } });
  }, [hunt, meta]);

  const tierAThisWeek = useMemo(() => {
    const start = weekStart();
    return hunt.applications.filter((application) => meta[application.id]?.tier === "A" && Date.parse(application.appliedAt) >= start).length;
  }, [hunt.applications, meta]);

  return { tiers, meta, setTier, setMeta, tierAThisWeek };
}

export function TierPicker({ tier, suggested, onPick, size = "sm" }: { tier: Tier; suggested: Tier; onPick: (tier: Tier) => void; size?: "sm" | "md" }) {
  return <span className={`tier-picker ${size}`} role="radiogroup" aria-label="Tier">
    {(["A", "B", "C"] as Tier[]).map((option) => <button key={option} type="button" role="radio" aria-checked={tier === option} data-tier={option} className={`${tier === option ? "on" : ""} ${suggested === option && tier !== option ? "hint" : ""}`}
      title={`${TIER_HELP[option]}${suggested === option ? " · suggested for you" : ""}`} onClick={(event) => { event.stopPropagation(); onPick(option); }}>{option === "A" && <span aria-hidden="true">★ </span>}{SHORT[option]}</button>)}
  </span>;
}

export function TierAMeter() {
  const { tierAThisWeek } = useShortlist();
  const tone = tierAThisWeek >= TIER_A_WEEKLY.max ? "full" : tierAThisWeek >= TIER_A_WEEKLY.min ? "met" : "low";
  return <span className="tier-meter" data-state={tone} title={`${TIER_NAME.A}s you applied to this week. Aim for ${TIER_A_WEEKLY.min}–${TIER_A_WEEKLY.max}, each with a tailored CV, a cover note and a referral attempt.`}>
    <b data-tier="A">★</b>{tierAThisWeek}<span>/{TIER_A_WEEKLY.min}–{TIER_A_WEEKLY.max} top picks this week</span>
  </span>;
}

/** Tier and referral outreach for one application, under the stage stepper. */
export function ShortlistStrip({ application }: { application: Application }) {
  const { meta, setMeta } = useShortlist();
  const entry = meta[application.id] || {};
  const tier = entry.tier;
  const lag = entry.postedAt ? leadAgeHours({ postedAt: entry.postedAt, firstSeenAt: "" }, Date.parse(application.appliedAt)) : null;
  return <div className="shortlist-strip">
    <span className="strip-label">Pick</span>
    <TierPicker tier={tier || ("" as Tier)} suggested={tier || ("" as Tier)} onPick={(next) => setMeta(application.id, { tier: next, qualified: next !== "C" })} />
    <span className="strip-label">Referral</span>
    <span className="chips small" role="radiogroup" aria-label="Referral outreach">
      {OUTREACH.map((option) => <button key={option} type="button" role="radio" aria-checked={entry.outreach === option} className={entry.outreach === option ? "on" : ""}
        onClick={() => setMeta(application.id, { outreach: entry.outreach === option ? "" : option as Outreach })}>{option}</button>)}
    </span>
    {lag !== null && <span className={`strip-lag ${lag <= 48 ? "good" : ""}`} title="Time between the posting going live and your application">{lag <= 48 ? "Applied within 48h of posting" : `Applied ${Math.round(lag / 24)} days after posting`}</span>}
  </div>;
}
