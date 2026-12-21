import assert from "node:assert/strict";
import test from "node:test";
import { EMPTY_FILTERS, filterLeads } from "../lib/lead-filters.ts";
import { hintsFor, isQualified, leadAgeHours, openAtCompany, qualifiedBatches, tierOf, weeklyFunnel } from "../lib/shortlist.ts";
import { computeActions } from "../lib/actions.ts";

const lead = (patch) => ({ id: "x:y:1", provider: "greenhouse", company: "Acme", title: "ML Engineer", location: "Berlin", country: "Germany", url: "", postedAt: "2026-12-20T00:00:00Z", firstSeenAt: "2026-12-20T00:00:00Z", lastSeenAt: "", snippet: "Python, PyTorch — English working language", fitScore: 80, visaSignal: "", languageSignal: "English only", state: "new", applicationId: "", ...patch });
const app = (patch) => ({ id: "a1", company: "Acme GmbH", position: "ML Engineer", status: "Applied", appliedAt: "2026-12-01T09:00:00Z", fitScore: 70, statusHistory: [], interviews: [], followUps: [], lastFollowUpAt: "", nextActionAt: "", nextAction: "", deadlineAt: "", ...patch });

const texts = (patch) => hintsFor(lead(patch)).map((hint) => `${hint.tone}:${hint.text}`);

test("hints follow the CV: 6 years of data work, German B1, German permit", () => {
  assert.deepEqual(texts({}), []);
  assert.deepEqual(texts({ snippet: "Python — 5+ years requested (you have 6+)" }), ["good:5+ yrs asked: you have 6"]);
  assert.deepEqual(texts({ snippet: "Python — Asks for 10+ years" }), ["warn:Asks 10+ yrs (you have 6)"]);
  assert.deepEqual(texts({ title: "Senior Data Engineer" }), ["good:Senior data role: fits your 6 yrs"]);
  assert.deepEqual(texts({ title: "Senior ML Engineer" }), ["warn:Senior AI title: lead with your data years"]);
  assert.deepEqual(texts({ title: "Head of AI" }), ["warn:Leadership title: a stretch"]);
  assert.deepEqual(texts({ languageSignal: "German required", snippet: "x — Fluent German expected (you: B1)" }), ["bad:Fluent German (you: B1)"]);
  assert.deepEqual(texts({ languageSignal: "German required", snippet: "x — German B1 requested (you: B1, B2 in progress)" }), ["good:German B1: you have it"]);
  assert.deepEqual(texts({ languageSignal: "Dutch required" }), ["bad:Needs Dutch"]);
  assert.deepEqual(texts({ visaSignal: "No sponsorship" }), [], "Germany: the existing permit route applies");
  assert.deepEqual(texts({ visaSignal: "No sponsorship", country: "Netherlands" }), ["bad:No visa sponsorship"]);
});

test("suggested picks never hide a lead; your own pick wins", () => {
  assert.equal(tierOf(lead({ fitScore: 80 })).tier, "A");
  assert.equal(tierOf(lead({ fitScore: 65 })).tier, "B");
  assert.equal(tierOf(lead({ fitScore: 50 })).tier, "C");
  assert.equal(tierOf(lead({ fitScore: 90, title: "Senior Data Engineer" })).tier, "A", "senior data roles stay top picks");
  assert.equal(tierOf(lead({ fitScore: 90, languageSignal: "Dutch required" })).tier, "B", "a blocker moves it down one step");
  const picked = tierOf(lead({ fitScore: 65 }), { "x:y:1": "A" });
  assert.deepEqual([picked.tier, picked.suggested, picked.manual], ["A", "B", true]);
  const leads = [lead({ id: "1" }), lead({ id: "2", title: "Senior ML Engineer", languageSignal: "Dutch required" }), lead({ id: "3", fitScore: 62 })];
  const ids = (filters, tiers) => filterLeads(leads, { ...EMPTY_FILTERS, ...filters }, Date.parse("2026-12-21T00:00:00Z"), tiers).map((entry) => entry.id);
  assert.deepEqual(ids({}), ["1", "2", "3"], "no filter by default: everything shows");
  assert.deepEqual(ids({ tier: "A" }), ["1"]);
  assert.deepEqual(ids({ tier: "A" }, { 3: "A" }), ["1", "3"]);
});

test("freshness and one role per company", () => {
  assert.equal(leadAgeHours(lead({}), Date.parse("2026-12-21T12:00:00Z")), 36);
  assert.equal(leadAgeHours(lead({ postedAt: "" }), Date.parse("2026-12-20T06:00:00Z")), 6);
  const apps = [app({}), app({ id: "a2", company: "Other", status: "Rejected" })];
  assert.equal(openAtCompany("ACME", apps)?.id, "a1");
  assert.equal(openAtCompany("Other", apps), null, "closed applications don't count");
  assert.equal(openAtCompany("Acme", apps, "a1"), null);
});

test("qualified batches, weekly funnel and the 3-week follow-up", () => {
  const apps = Array.from({ length: 35 }, (_, index) => app({ id: `q${index}`, appliedAt: new Date(Date.UTC(2026, 10, 1 + index)).toISOString(), status: index % 5 === 0 ? "Recruiter Screen" : "Applied" }));
  apps.push(app({ id: "low", fitScore: 40 }));
  assert.equal(isQualified(apps.at(-1)), false);
  assert.equal(isQualified(apps.at(-1), { tier: "B" }), true);
  const batches = qualifiedBatches(apps, {});
  assert.deepEqual(batches.map((batch) => [batch.total, batch.responded, batch.complete]), [[30, 6, true], [5, 1, false]]);
  const monday = (time) => { const date = new Date(time); date.setUTCHours(0, 0, 0, 0); return date.getTime() - ((date.getUTCDay() + 6) % 7) * 86_400_000; };
  const weeks = weeklyFunnel(apps, 2, monday, Date.parse("2026-12-06T12:00:00Z"));
  assert.equal(weeks.at(-1).applied, 7, "30 Nov to 5 Dec, plus the low-fit one");
  assert.equal(weeks.at(-1).screen, 1);
  const now = Date.parse("2026-12-23T10:00:00Z");
  const [item] = computeActions([app({ appliedAt: "2026-12-01T09:00:00Z" })], now);
  assert.equal(item.title, "3 weeks, no reply: follow up once");
});
