import assert from "node:assert/strict";
import test from "node:test";
import { computeActions } from "../lib/actions.ts";
import { breakdown, funnel, median, responseTimes } from "../lib/insights.ts";
import { renderTemplate } from "../lib/templates.ts";

const NOW = new Date("2026-12-10T10:00:00").getTime();
const day = (offset) => new Date(NOW + offset * 86_400_000).toISOString();
const app = (over) => ({ id: "a", company: "Acme", position: "AI Engineer", city: "Berlin", country: "Germany", workMode: "", jobUrl: "", source: "LinkedIn", salaryRange: "", salaryMin: null, contactName: "Jane Doe", contactEmail: "", contactUrl: "", status: "Applied", priority: 2, resumeVersion: "26a", visaSponsorship: "Unknown", languageRequirement: "Unknown", fitScore: null, appliedAt: day(-10), lastFollowUpAt: "", nextActionAt: "", nextAction: "", deadlineAt: "", notes: "", updatedAt: day(-10), followUps: [], interviews: [], statusHistory: [{ id: "h", applicationId: "a", fromStatus: "", toStatus: "Applied", changedAt: day(-10) }], ...over });

test("action queue: follow-ups by cadence, interviews, scheduled steps", () => {
  const items = computeActions([
    app({ id: "fresh", appliedAt: day(-3) }),
    app({ id: "due" }),
    app({ id: "interview", status: "Interview", interviews: [{ id: "i1", applicationId: "interview", scheduledAt: day(1), stage: "Technical", format: "Video", withWhom: "", notes: "", outcome: "" }] }),
    app({ id: "past", status: "Interview", lastFollowUpAt: day(-1), interviews: [{ id: "i2", applicationId: "past", scheduledAt: day(-1), stage: "HR", format: "", withWhom: "", notes: "", outcome: "" }] }),
    app({ id: "planned", nextActionAt: day(5), nextAction: "Wait for recruiter" }),
    app({ id: "overdue-plan", nextActionAt: day(-2), nextAction: "Send portfolio" }),
    app({ id: "closed", status: "Rejected", appliedAt: day(-60) }),
    app({ id: "stale", appliedAt: day(-45) }),
    app({ id: "stale-convo", status: "Recruiter Screen", appliedAt: day(-45), lastFollowUpAt: day(-40) }),
  ], NOW);
  const byId = Object.fromEntries(items.map((item) => [item.key, item]));
  assert.ok(byId["fu-due"], "10-day-old application without touch gets a nudge");
  assert.equal(byId["fu-due"].title, "Send a first follow-up");
  assert.ok(!byId["fu-fresh"], "3-day-old application is left alone");
  assert.ok(!byId["fu-stale"], "an unanswered application older than a month moves to Gone cold, not the daily queue");
  assert.ok(byId["fu-stale-convo"], "a quiet live conversation still gets a nudge");
  assert.equal(byId["int-i1"].title, "Technical tomorrow");
  assert.ok(!byId["fu-interview"], "upcoming interview suppresses nudge");
  assert.equal(byId["thx-i2"].title, "Record the interview outcome", "touch logged after interview counts as thanked");
  assert.ok(!byId["fu-planned"] && !byId["next-planned"], "future plan suppresses automatic nudge");
  assert.equal(byId["next-overdue-plan"].urgency, 3);
  assert.ok(!items.some((item) => item.application.id === "closed"));
  assert.equal(items[0].urgency, 3);
});

test("funnel, breakdowns and response times", () => {
  const apps = [
    app({ id: "1", source: "LinkedIn" }),
    app({ id: "2", source: "LinkedIn", status: "Rejected", statusHistory: [{ id: "x", applicationId: "2", fromStatus: "", toStatus: "Applied", changedAt: day(-10) }, { id: "y", applicationId: "2", fromStatus: "Applied", toStatus: "Rejected", changedAt: day(-4) }] }),
    app({ id: "3", source: "Company website", status: "Final Round", statusHistory: [{ id: "x", applicationId: "3", fromStatus: "", toStatus: "Applied", changedAt: day(-10) }, { id: "y", applicationId: "3", fromStatus: "Applied", toStatus: "Interview", changedAt: day(-8) }, { id: "z", applicationId: "3", fromStatus: "Interview", toStatus: "Final Round", changedAt: day(-2) }] }),
  ];
  assert.deepEqual(funnel(apps).map((stage) => stage.count), [3, 2, 1, 1, 0]);
  const sources = breakdown(apps, (a) => a.source);
  assert.equal(sources[0].key, "LinkedIn");
  assert.equal(sources[0].responseRate, 0.5);
  assert.equal(sources[1].interviewRate, 1);
  assert.deepEqual(responseTimes(apps).sort(), [2, 6]);
  assert.equal(median([6, 2]), 4);
  assert.equal(median([]), null);
});

test("templates personalise company, role and contact", () => {
  const { subject, body } = renderTemplate("follow-up", app({}), "Sagnik Das");
  assert.match(subject, /AI Engineer/);
  assert.match(body, /^Hi Jane,/);
  assert.match(body, /Acme/);
});

test("ghosted applications are closed but never count as a reply", async () => {
  const { isTerminal } = await import("../lib/types.ts");
  const ghosted = app({ id: "g", status: "Ghosted", statusHistory: [{ id: "h1", applicationId: "g", fromStatus: "", toStatus: "Applied", changedAt: day(-50) }, { id: "h2", applicationId: "g", fromStatus: "Applied", toStatus: "Ghosted", changedAt: day(-1) }] });
  assert.ok(isTerminal("Ghosted"));
  assert.equal(funnel([ghosted])[1].count, 0, "ghosting is not hearing back");
  assert.deepEqual(responseTimes([ghosted]), []);
  assert.ok(!computeActions([ghosted], NOW).some((item) => item.application.id === "g"), "closed: no nudges");
});
