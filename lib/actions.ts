import { CONVERSATION_STATUSES, isTerminal, type Application } from "./types.ts";

/** A suggested next step, computed from dates on the application. */
export type ActionItem = {
  key: string;
  kind: "interview" | "thank-you" | "scheduled" | "follow-up" | "offer" | "deadline";
  application: Application;
  dueAt: string;
  /** Negative = overdue by that many days; 0 = today. */
  dueInDays: number;
  title: string;
  detail: string;
  urgency: 0 | 1 | 2 | 3;
};

const DAY = 86_400_000;
export const STALE_AFTER_DAYS = 30;
/** Three weeks without any reply: one last follow-up, then mark it Ghosted. */
export const GHOST_CHECK_DAYS = 21;
function startOfDay(ms: number) { const date = new Date(ms); date.setHours(0, 0, 0, 0); return date.getTime(); }
function dayDiff(from: number, to: string) { return Math.round((startOfDay(new Date(to).getTime()) - startOfDay(from)) / DAY); }
function valid(value: string) { return Boolean(value) && !Number.isNaN(new Date(value).getTime()); }

/** Days to wait after the last touch before nudging, by pipeline stage. */
export function followUpCadence(application: Application) {
  if (application.status === "Offer") return 2;
  if (CONVERSATION_STATUSES.includes(application.status)) return 5;
  return application.followUps.length ? 14 : 7;
}

export function computeActions(applications: Application[], now = Date.now()): ActionItem[] {
  const items: ActionItem[] = [];
  for (const application of applications) {
    if (isTerminal(application.status)) continue;
    const who = `${application.company} · ${application.position}`;

    for (const interview of application.interviews) {
      if (!valid(interview.scheduledAt)) continue;
      const days = dayDiff(now, interview.scheduledAt);
      if (days >= 0 && days <= 7) {
        items.push({ key: `int-${interview.id}`, kind: "interview", application, dueAt: interview.scheduledAt, dueInDays: days, urgency: days <= 1 ? 3 : 2,
          title: `${interview.stage || "Interview"} ${days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}`,
          detail: `${who}${interview.format ? ` · ${interview.format}` : ""}${interview.withWhom ? ` · with ${interview.withWhom}` : ""}` });
      } else if (days < 0 && days >= -3 && !interview.outcome) {
        const interviewDay = startOfDay(new Date(interview.scheduledAt).getTime());
        const thanked = [application.lastFollowUpAt, ...application.followUps.map((followUp) => followUp.occurredAt)].some((touch) => valid(touch) && new Date(touch).getTime() >= interviewDay);
        items.push({ key: `thx-${interview.id}`, kind: "thank-you", application, dueAt: interview.scheduledAt, dueInDays: days, urgency: thanked ? 1 : 2,
          title: thanked ? "Record the interview outcome" : "Send a thank-you note", detail: `${who} · ${interview.stage || "interview"} ${-days} day${days === -1 ? "" : "s"} ago` });
      }
    }

    if (valid(application.deadlineAt)) {
      const days = dayDiff(now, application.deadlineAt);
      if (days >= -1 && days <= 7) items.push({ key: `dl-${application.id}`, kind: application.status === "Offer" ? "offer" : "deadline", application, dueAt: application.deadlineAt, dueInDays: days, urgency: days <= 2 ? 3 : 2,
        title: days < 0 ? "Deadline passed" : `Deadline ${days === 0 ? "today" : `in ${days} days`}`, detail: who });
    }

    const scheduled = valid(application.nextActionAt) ? dayDiff(now, application.nextActionAt) : null;
    if (scheduled !== null && scheduled <= 1) {
      items.push({ key: `next-${application.id}`, kind: "scheduled", application, dueAt: application.nextActionAt, dueInDays: scheduled, urgency: scheduled < 0 ? 3 : 2,
        title: application.nextAction || "Planned next step", detail: `${who} · ${scheduled < 0 ? `${-scheduled} day${scheduled === -1 ? "" : "s"} overdue` : scheduled === 0 ? "due today" : "due tomorrow"}` });
    }
    // Any planned next step (due or future) replaces the automatic nudge.
    if (scheduled !== null) continue;

    const lastTouch = application.lastFollowUpAt || application.appliedAt;
    if (!valid(lastTouch)) continue;
    const quiet = -dayDiff(now, lastTouch);
    const cadence = followUpCadence(application);
    const upcomingInterview = application.interviews.some((interview) => valid(interview.scheduledAt) && dayDiff(now, interview.scheduledAt) >= 0);
    // An unanswered application past a month belongs in "Gone cold", not in today's queue: a nudge that late rarely helps.
    const stale = application.status === "Applied" && quiet > STALE_AFTER_DAYS;
    if (quiet >= cadence && !upcomingInterview && !stale) {
      const first = !application.followUps.length;
      const sinceApplied = valid(application.appliedAt) ? -dayDiff(now, application.appliedAt) : 0;
      if (application.status === "Applied" && sinceApplied >= GHOST_CHECK_DAYS) {
        items.push({ key: `fu-${application.id}`, kind: "follow-up", application, dueAt: new Date(new Date(application.appliedAt).getTime() + GHOST_CHECK_DAYS * DAY).toISOString(), dueInDays: GHOST_CHECK_DAYS - sinceApplied, urgency: 2,
          title: first ? "3 weeks, no reply: follow up once" : "3 weeks, no reply: mark it Ghosted?", detail: `${who} · ${sinceApplied} days since you applied${first ? " · if it stays silent, mark it Ghosted" : " · you already followed up"}` });
        continue;
      }
      items.push({ key: `fu-${application.id}`, kind: application.status === "Offer" ? "offer" : "follow-up", application, dueAt: new Date(new Date(lastTouch).getTime() + cadence * DAY).toISOString(), dueInDays: cadence - quiet,
        urgency: quiet >= 30 ? 1 : quiet >= cadence * 2 ? 2 : 1,
        title: application.status === "Offer" ? "Respond to the offer" : first ? (application.status === "Applied" ? "Send a first follow-up" : "Check in after your last conversation") : "Send another nudge",
        detail: `${who} · ${quiet} days since ${application.followUps.length ? "your last touch" : "you applied"}` });
    }
  }
  return items.sort((a, b) => b.urgency - a.urgency || a.dueInDays - b.dueInDays || a.application.company.localeCompare(b.application.company));
}
