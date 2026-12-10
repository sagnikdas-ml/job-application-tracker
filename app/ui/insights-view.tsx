"use client";

import { useMemo, useState } from "react";
import { breakdown, funnel, median, responseTimes, type Breakdown } from "../../lib/insights";
import { CONVERSATION_STATUSES, isRejected, type Application } from "../../lib/types";
import { daysSince, pad, percent, weeklyBuckets, weeklyStreak } from "./shared";

const DIMENSIONS: { id: string; label: string; key: (application: Application) => string }[] = [
  { id: "source", label: "Source", key: (application) => application.source },
  { id: "country", label: "Country", key: (application) => application.country || (/(dublin|cork|galway)/i.test(application.city) ? "Ireland" : /(amsterdam|rotterdam|utrecht|eindhoven)/i.test(application.city) ? "Netherlands" : "Germany (assumed)") },
  { id: "resume", label: "Résumé", key: (application) => application.resumeVersion },
  { id: "language", label: "German requirement", key: (application) => application.languageRequirement },
  { id: "mode", label: "Work mode", key: (application) => application.workMode },
  { id: "fit", label: "Fit score", key: (application) => application.fitScore === null ? "" : application.fitScore >= 70 ? "70+" : application.fitScore >= 50 ? "50–69" : "<50" },
];

function bestOf(rows: Breakdown[], metric: "responseRate" | "interviewRate") {
  return rows.filter((row) => row.total >= 3 && row.key !== "Not set").sort((a, b) => b[metric] - a[metric])[0];
}

export default function InsightsView({ applications, weeklyGoal, onSetGoal }: { applications: Application[]; weeklyGoal: number; onSetGoal: (goal: number) => void }) {
  const [dimension, setDimension] = useState("source");
  const buckets = useMemo(() => weeklyBuckets(applications, 10), [applications]);
  const streak = weeklyStreak(buckets);
  const [thisWeek, lastWeek] = buckets;
  const maxBucket = Math.max(...buckets, weeklyGoal, 1);
  const stages = useMemo(() => funnel(applications), [applications]);
  const times = useMemo(() => responseTimes(applications), [applications]);
  const medianDays = median(times);
  const rows = useMemo(() => breakdown(applications, DIMENSIONS.find((entry) => entry.id === dimension)!.key), [applications, dimension]);
  const sourceRows = useMemo(() => breakdown(applications, (application) => application.source), [applications]);
  const countryRows = useMemo(() => breakdown(applications, DIMENSIONS[1].key), [applications]);
  const advancedThisWeek = applications.filter((application) => [...CONVERSATION_STATUSES, "Offer", "Selected"].includes(application.status) && daysSince(application.updatedAt) <= 6).length;
  const rejectedThisWeek = applications.filter((application) => isRejected(application.status) && daysSince(application.updatedAt) <= 6).length;
  const responseRate = stages[0].count ? stages[1].count / stages[0].count : 0;
  const goalProgress = Math.min(1, thisWeek / Math.max(weeklyGoal, 1));

  const tips: string[] = [];
  const bestSource = bestOf(sourceRows, "interviewRate");
  if (bestSource && bestSource.interviewRate > 0) tips.push(`${bestSource.key} converts best: ${percent(bestSource.interviewRate)} of ${bestSource.total} applications reached an interview. Put more volume there.`);
  const weakSource = sourceRows.filter((row) => row.total >= 5 && row.responseRate === 0)[0];
  if (weakSource) tips.push(`${weakSource.key}: ${weakSource.total} applications and no response yet. Consider pairing those with a direct message to a recruiter or employee.`);
  const conversations = applications.filter((application) => CONVERSATION_STATUSES.includes(application.status) || ["Offer", "Selected"].includes(application.status)).length;
  const bestCountry = bestOf(countryRows, "interviewRate");
  if (bestCountry && bestCountry.interviewRate > 0) tips.push(`${bestCountry.key} turns applications into conversations most often (${percent(bestCountry.interviewRate)} of ${bestCountry.total}).`);
  const germanRequired = applications.filter((application) => application.languageRequirement === "German required");
  if (conversations > 0 && germanRequired.length >= 3 && germanRequired.every((application) => !CONVERSATION_STATUSES.includes(application.status))) tips.push(`None of your ${germanRequired.length} “German required” applications has reached a conversation, while other roles have. English-first teams are the better use of time until B2.`);
  const screenedOut = applications.filter((application) => application.status === "Rejected").length;
  if (conversations === 0 && applications.length >= 20) tips.push(`${applications.length} applications, no conversation yet${screenedOut ? ` — ${screenedOut} were rejected at the CV stage` : ""}. Volume isn't the bottleneck: aim for fewer, higher-fit roles (fit ≥ 60), match the résumé version the fit panel suggests, and add a referral or a recruiter message to each one.`);
  if (medianDays !== null) tips.push(`Companies typically answer in ~${medianDays} days. Silence past ${Math.max(14, medianDays * 2)} days usually means a follow-up is worthwhile.`);
  if (thisWeek < weeklyGoal) tips.push(`${weeklyGoal - thisWeek} more application${weeklyGoal - thisWeek === 1 ? "" : "s"} to hit this week's goal. The Job radar has fresh, pre-scored leads.`);

  return <>
    <section className="page-intro"><div><p className="eyebrow">Learn what works</p><h1>Insights.</h1><p>Your funnel, conversion by channel and country, response times and weekly pace — so the next hour goes where it pays off.</p></div></section>
    <section className="stats-grid">
      <article className="stat-card"><div><span className="stat-icon green">◎</span><small>This week vs goal</small></div><strong>{pad(thisWeek)}<small className="goal-of"> / {weeklyGoal}</small></strong><div className="goal-track" aria-label={`${percent(goalProgress)} of weekly goal`}><i style={{ width: percent(goalProgress) }} /></div><p className={thisWeek > lastWeek ? "trend-up" : thisWeek < lastWeek ? "trend-down" : ""}>{thisWeek - lastWeek >= 0 ? "+" : ""}{thisWeek - lastWeek} vs last week</p></article>
      <article className="stat-card streak-card"><div><span className="stat-icon amber">🔥</span><small>Week streak</small></div><strong>{pad(streak)}</strong><p>{streak ? `${streak} week${streak === 1 ? "" : "s"} in a row with an application` : "Apply this week to start a streak"}</p></article>
      <article className="stat-card"><div><span className="stat-icon violet">⌁</span><small>Response rate</small></div><strong>{percent(responseRate)}</strong><p>{medianDays === null ? "No responses recorded yet" : `Median ${medianDays} days to first response`}</p></article>
      <article className="stat-card attention"><div><span className="stat-icon amber">↕</span><small>This week</small></div><strong>{pad(advancedThisWeek)}<small className="goal-of"> ↑</small> {pad(rejectedThisWeek)}<small className="goal-of"> ↓</small></strong><p>Moved forward · rejections</p></article>
    </section>

    {tips.length > 0 && <section className="panel insight-tips"><p className="eyebrow">What the data says</p><ul>{tips.map((tip) => <li key={tip}>{tip}</li>)}</ul></section>}

    <section className="insights-grid">
      <article className="panel">
        <div className="panel-head"><div><p className="eyebrow">Funnel</p><h2>From application to offer</h2></div></div>
        <div className="funnel">{stages.map((stage, index) => <div className="funnel-row" key={stage.label}>
          <span>{stage.label}</span>
          <div className="bar-track"><i style={{ width: `${(stage.count / Math.max(stages[0].count, 1)) * 100}%` }} /></div>
          <b>{stage.count}</b>
          <small>{index ? percent(stage.count / Math.max(stages[index - 1].count, 1)) : ""}</small>
        </div>)}</div>
      </article>
      <article className="panel">
        <div className="panel-head"><div><p className="eyebrow">Pace</p><h2>Applications per week</h2></div><label className="goal-input"><span>Weekly goal</span><input type="number" min={1} max={60} value={weeklyGoal} onChange={(event) => onSetGoal(Math.max(1, Math.min(60, Number(event.target.value) || 1)))} /></label></div>
        <div className="week-bars">{buckets.map((count, index) => <div className="week-bar-row" key={index}>
          <span className="week-bar-label">{index === 0 ? "This week" : index === 1 ? "Last week" : `${index} weeks ago`}</span>
          <div className="bar-track goal-marked" style={{ ["--goal" as string]: `${(weeklyGoal / maxBucket) * 100}%` }}><i style={{ width: `${(count / maxBucket) * 100}%` }} data-met={count >= weeklyGoal} /></div>
          <span className="week-bar-count">{count}</span>
        </div>)}</div>
      </article>
    </section>

    <section className="panel">
      <div className="panel-head"><div><p className="eyebrow">Conversion</p><h2>What gets responses?</h2></div>
        <div className="segmented" role="tablist">{DIMENSIONS.map((entry) => <button key={entry.id} type="button" role="tab" aria-selected={dimension === entry.id} className={dimension === entry.id ? "active" : ""} onClick={() => setDimension(entry.id)}>{entry.label}</button>)}</div>
      </div>
      <div className="table-scroll"><table className="applications-table breakdown-table">
        <thead><tr><th>{DIMENSIONS.find((entry) => entry.id === dimension)!.label}</th><th>Applications</th><th>Heard back</th><th>Interviews</th><th>Rejected</th><th>Response rate</th><th>Interview rate</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.key}><td><strong>{row.key}</strong></td><td>{row.total}</td><td>{row.responded}</td><td>{row.interviews}</td><td>{row.rejected}</td><td><div className="rate-cell"><div className="bar-track"><i style={{ width: percent(row.responseRate) }} /></div>{percent(row.responseRate)}</div></td><td><div className="rate-cell"><div className="bar-track"><i style={{ width: percent(row.interviewRate) }} /></div>{percent(row.interviewRate)}</div></td></tr>)}</tbody>
      </table></div>
      <p className="panel-footnote">“Heard back” counts any status change from Applied, including rejections. Fill in source, country and résumé version on new applications to make these comparisons sharper.</p>
    </section>
  </>;
}
