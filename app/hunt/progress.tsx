"use client";

import { useMemo, useState } from "react";
import { breakdown, funnel, median, responseTimes, type Breakdown } from "../../lib/insights";
import { CONVERSATION_STATUSES, isRejected, type Application } from "../../lib/types";
import { appMetaMap, isQualified, QUALIFIED_BATCH, qualifiedBatches, responded, weeklyFunnel } from "../../lib/shortlist";
import { useWorkspace } from "./context";
import { daysSince, pluralize, weekStart, weeklyCounts, streakOf, shortDate, DAY } from "./model";
import { Empty, Flag, Icon, Segmented } from "./ui";

const countryOf = (application: Application) => application.country
  || (/(dublin|cork|galway)/i.test(application.city) ? "Ireland" : /(amsterdam|rotterdam|utrecht|eindhoven)/i.test(application.city) ? "Netherlands" : "Germany");

const DIMENSIONS = [
  { id: "source", label: "Source", key: (application: Application) => application.source },
  { id: "country", label: "Country", key: countryOf },
  { id: "resume", label: "Résumé", key: (application: Application) => application.resumeVersion },
  { id: "language", label: "Language", key: (application: Application) => application.languageRequirement },
  { id: "fit", label: "Fit", key: (application: Application) => application.fitScore === null ? "" : application.fitScore >= 70 ? "Fit 70+" : application.fitScore >= 50 ? "Fit 50–69" : "Fit under 50" },
] as const;
type Dimension = (typeof DIMENSIONS)[number]["id"];

const percent = (value: number) => `${Math.round(value * 100)}%`;
const bestOf = (rows: Breakdown[], metric: "responseRate" | "interviewRate") => rows.filter((row) => row.total >= 3 && row.key !== "Not set").sort((a, b) => b[metric] - a[metric])[0];
const WEEKS = 12;

export default function Progress() {
  const { hunt, navigate } = useWorkspace();
  const applications = hunt.applications;
  const goal = typeof hunt.settings.weeklyGoal === "number" ? hunt.settings.weeklyGoal : 10;
  const [dimension, setDimension] = useState<Dimension>("source");

  const weeks = useMemo(() => weeklyCounts(applications, WEEKS), [applications]);
  const stages = useMemo(() => funnel(applications), [applications]);
  const medianDays = median(useMemo(() => responseTimes(applications), [applications]));
  const rows = useMemo(() => breakdown(applications, DIMENSIONS.find((entry) => entry.id === dimension)!.key), [applications, dimension]);
  const sources = useMemo(() => breakdown(applications, (application) => application.source), [applications]);
  const countries = useMemo(() => breakdown(applications, countryOf), [applications]);
  const meta = useMemo(() => appMetaMap(hunt.settings.appMeta), [hunt.settings.appMeta]);
  const batches = useMemo(() => qualifiedBatches(applications, meta), [applications, meta]);
  const weekly = useMemo(() => weeklyFunnel(applications, 8, weekStart).reverse(), [applications]);
  const outreach = useMemo(() => {
    const qualified = applications.filter((application) => isQualified(application, meta[application.id]));
    const reached = qualified.filter((application) => ["Sent", "Replied", "Referred"].includes(meta[application.id]?.outreach || ""));
    const rate = (list: Application[]) => list.length ? list.filter(responded).length / list.length : null;
    return { qualified: qualified.length, reached: reached.length, withRate: rate(reached), withoutRate: rate(qualified.filter((application) => !reached.includes(application))) };
  }, [applications, meta]);

  if (!applications.length) return <div className="page"><header className="page-head"><h1>Progress</h1></header><Empty icon="progress" title="Nothing to measure yet" action={<button type="button" className="btn primary" onClick={() => navigate("settings", "data")}>Import your history</button>}>Add a few applications, or import your spreadsheet, and this page shows what&apos;s working.</Empty></div>;

  const thisWeek = weeks[WEEKS - 1];
  const streak = streakOf(weeks);
  const max = Math.max(...weeks, goal, 1);
  const replyRate = stages[0].count ? stages[1].count / stages[0].count : 0;
  const forward = applications.filter((application) => [...CONVERSATION_STATUSES, "Offer", "Selected"].includes(application.status) && daysSince(application.updatedAt) <= 6).length;
  const rejected = applications.filter((application) => isRejected(application.status) && daysSince(application.updatedAt) <= 6).length;
  const conversations = applications.filter((application) => [...CONVERSATION_STATUSES, "Offer", "Selected"].includes(application.status)).length;
  const start = weekStart();

  const tips: { icon: "zap" | "flame" | "clock" | "globe" | "sparkle"; text: string }[] = [];
  const bestSource = bestOf(sources, "interviewRate");
  if (bestSource && bestSource.interviewRate > 0) tips.push({ icon: "zap", text: `${bestSource.key} converts best: ${percent(bestSource.interviewRate)} of ${bestSource.total} applications reached an interview. Put more volume there.` });
  const silentSource = sources.find((row) => row.total >= 5 && row.responseRate === 0);
  if (silentSource) tips.push({ icon: "sparkle", text: `${silentSource.key}: ${silentSource.total} applications and no reply yet. Pair those with a direct message to a recruiter or an engineer on the team.` });
  const bestCountry = bestOf(countries, "interviewRate");
  if (bestCountry && bestCountry.interviewRate > 0) tips.push({ icon: "globe", text: `${bestCountry.key} turns applications into conversations most often (${percent(bestCountry.interviewRate)} of ${bestCountry.total}).` });
  const german = applications.filter((application) => application.languageRequirement === "German required");
  if (conversations > 0 && german.length >= 3 && german.every((application) => !CONVERSATION_STATUSES.includes(application.status))) tips.push({ icon: "globe", text: `None of your ${german.length} “German required” applications reached a conversation, while others did. English-first teams are the better bet for now.` });
  if (conversations === 0 && applications.length >= 20) tips.push({ icon: "flame", text: `${applications.length} applications and no conversation yet. Volume isn't the bottleneck: go for fewer, higher-fit roles (fit 60+), use the résumé the fit check suggests, and add a referral or recruiter note to each.` });
  if (medianDays !== null) tips.push({ icon: "clock", text: `Companies usually reply within ~${medianDays} days. Past ${Math.max(14, medianDays * 2)} days of silence, a short nudge is worth it.` });

  return <div className="page progress">
    <header className="page-head"><p className="eyebrow">{pluralize(applications.length, "application")} tracked</p><h1>Progress</h1><p className="lede">What&apos;s working, so the next hour goes where it pays off.</p></header>

    <section className="vitals">
      <article className="vital"><small>This week</small><strong>{thisWeek}<span>/{goal}</span></strong><div className="meter"><i style={{ width: `${Math.min(100, (thisWeek / Math.max(goal, 1)) * 100)}%` }} /></div><p className="vital-note">{thisWeek >= goal ? "Goal reached" : `${goal - thisWeek} to go`}</p></article>
      <article className="vital"><small>Streak</small><strong>{streak}<span> {streak === 1 ? "week" : "weeks"}</span></strong><p className="vital-note">{streak ? "in a row with an application" : "Apply this week to start one"}</p></article>
      <article className="vital"><small>Reply rate</small><strong>{percent(replyRate)}</strong><p className="vital-note">{medianDays === null ? "No replies recorded yet" : `median ${medianDays} days to hear back`}</p></article>
      <article className="vital"><small>Last 7 days</small><strong>{forward}<span> ↑</span> {rejected}<span> ↓</span></strong><p className="vital-note">moved forward · rejections</p></article>
    </section>

    {tips.length > 0 && <section className="card tips"><div className="card-head tight"><h2><span className="card-icon"><Icon name="sparkle" size={16} /></span>What the data says</h2></div><ul>{tips.map((tip) => <li key={tip.text}><Icon name={tip.icon} size={16} /><span>{tip.text}</span></li>)}</ul></section>}

    <div className="progress-grid">
      <section className="card">
        <div className="card-head"><h2>Pace</h2>
          <label className="goal-field">Weekly goal<input type="number" min={1} max={60} value={goal} onChange={(event) => void hunt.saveSettings({ weeklyGoal: Math.max(1, Math.min(60, Number(event.target.value) || 1)) })} /></label>
        </div>
        <div className="week-chart" style={{ ["--goal-ratio" as string]: goal / max }}>
          <i className="goal-line" title={`Goal: ${goal}`} />
          {weeks.map((count, index) => {
            const when = start - (WEEKS - 1 - index) * 7 * DAY;
            return <div key={index} className="week-col" title={`Week of ${shortDate(new Date(when).toISOString())}: ${count}`}>
              <b>{count || ""}</b><i style={{ height: `calc((100% - 18px) * ${count / max})` }} data-met={count >= goal} data-now={index === WEEKS - 1} />
              <span>{index === WEEKS - 1 ? "now" : index % 2 === 1 ? shortDate(new Date(when).toISOString()) : ""}</span>
            </div>;
          })}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>Funnel</h2></div>
        <ol className="funnel">{stages.map((stage, index) => <li key={stage.label}>
          <span>{stage.label}</span>
          <div className="bar"><i style={{ width: `${(stage.count / Math.max(stages[0].count, 1)) * 100}%` }} /></div>
          <b>{stage.count}</b>
          <small>{index ? percent(stage.count / Math.max(stages[index - 1].count, 1)) : ""}</small>
        </li>)}</ol>
        <p className="muted small">“Heard back” is any reply, rejections included. Ghosted applications never count as a reply.</p>
      </section>
    </div>

    <div className="progress-grid">
      <section className="card">
        <div className="card-head"><h2>Weekly funnel</h2></div>
        <div className="compare weekly">
          <div className="compare-row head"><span>Week of</span><span>Applied</span><span>Replied</span><span>Screen</span><span>Interview</span></div>
          {weekly.map((week) => <div className="compare-row" key={week.start}>
            <span className="compare-key">{week.start === start ? "This week" : shortDate(new Date(week.start).toISOString())}</span>
            <span>{week.applied}</span><span>{week.responded}</span><span>{week.screen}</span><span>{week.interview}</span>
          </div>)}
        </div>
        <p className="muted small">Each row follows the applications sent that week, so recent weeks fill in as replies arrive.</p>
      </section>

      <section className="card">
        <div className="card-head"><h2>Reply rate per {QUALIFIED_BATCH} qualified</h2></div>
        {batches.length
          ? <ol className="funnel batches">{batches.map((batch, index) => <li key={batch.from}>
            <span>#{index + 1} · {shortDate(batch.from)}–{shortDate(batch.to)}</span>
            <div className="bar"><i style={{ width: percent(batch.rate) }} /></div>
            <b>{percent(batch.rate)}</b>
            <small>{batch.responded}/{batch.total}{batch.complete ? "" : " so far"}</small>
          </li>)}</ol>
          : <p className="muted">No qualified applications yet.</p>}
        <p className="muted small">Counts top picks and good matches (or fit 60+ for applications added before picks existed). Under ~5% after a full batch of {QUALIFIED_BATCH}: change the CV or the targeting before sending more.{outreach.reached > 0 && outreach.withRate !== null && outreach.withoutRate !== null ? ` With a referral or outreach message: ${percent(outreach.withRate)} replied (${outreach.reached}); without: ${percent(outreach.withoutRate)}.` : ""}</p>
      </section>
    </div>

    <section className="card">
      <div className="card-head"><h2>What gets replies?</h2><Segmented label="Compare by" value={dimension} onChange={setDimension} options={DIMENSIONS.map((entry) => ({ id: entry.id, label: entry.label }))} /></div>
      <div className="compare">
        <div className="compare-row head"><span>{DIMENSIONS.find((entry) => entry.id === dimension)!.label}</span><span>Sent</span><span>Reply rate</span><span>Interview rate</span></div>
        {rows.map((row) => <div className="compare-row" key={row.key}>
          <span className="compare-key">{dimension === "country" && <Flag country={row.key} />}{row.key}</span>
          <span>{row.total}</span>
          <span className="rate"><i style={{ width: percent(row.responseRate) }} /><b>{percent(row.responseRate)}</b></span>
          <span className="rate strong"><i style={{ width: percent(row.interviewRate) }} /><b>{percent(row.interviewRate)}</b></span>
        </div>)}
      </div>
      <p className="muted small">Rows with fewer than three applications are noisy — read them as hints, not proof.</p>
    </section>
  </div>;
}
