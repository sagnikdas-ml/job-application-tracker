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
  const ids = filterLeads(leads, EMPTY_FILTERS, Date.parse("2026-12-21T00:00:00Z")).map((entry) => entry.id);
  assert.deepEqual(ids, ["1", "2", "3"], "suggestions never filter: everything shows");
  assert.equal("tier" in EMPTY_FILTERS || "gate" in EMPTY_FILTERS, false);
  assert.deepEqual(hintsFor(lead({ snippet: "Python — Missing: Kubernetes, AWS · Short posting — the score is rough" })).map((hint) => hint.text), ["Missing: Kubernetes, AWS", "Short posting: rough score"]);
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

test("fit score weighs CV strengths, must-have gaps, years against 6, language and visa", async () => {
  const { analyzeJob, detectYears } = await import("../lib/fit.ts");
  const de = "You will build batch data pipelines with Spark, Airflow and BigQuery on GCP. 5+ years of experience in data engineering. SQL, Python, data modelling. Must have: dbt, Snowflake. Kafka is a plus. English is our working language. ";
  const senior = analyzeJob({ title: "Senior Data Engineer", text: de.repeat(2), country: "Germany" });
  assert.ok(senior.score >= 80, `senior data engineer ${senior.score}`);
  assert.deepEqual(senior.flags.find((flag) => flag.text.startsWith("Missing")).text, "Missing: dbt, Snowflake", "Kafka is only a nice-to-have");
  const stretch = analyzeJob({ title: "Senior Machine Learning Engineer", text: "8+ years of experience building ML systems at scale in production. Kubernetes, AWS, MLflow, TensorFlow required. Python. ".repeat(3), country: "Netherlands" });
  assert.ok(stretch.score < senior.score - 20, `stretch ${stretch.score}`);
  const thin = analyzeJob({ title: "Data Scientist", text: "Python, SQL", country: "Germany" });
  assert.ok(thin.parts.skills <= 18 && thin.flags.some((flag) => /Short posting/.test(flag.text)));
  const fluent = analyzeJob({ title: "Data Engineer", text: `${de.repeat(2)} Sehr gute Deutschkenntnisse (C1) erforderlich.`, country: "Germany" });
  assert.ok(fluent.score <= senior.score - 20, `fluent German ${fluent.score}`);
  const sum = senior.parts.skills + senior.parts.role + senior.parts.experience + senior.parts.access;
  assert.equal(senior.score, Math.min(100, sum));
  assert.equal(detectYears("at least five years of experience"), 5);
  assert.equal(detectYears("Berufserfahrung von 3 Jahren"), 3);
  assert.equal(detectYears("3-5 years of relevant experience"), 3);
  assert.equal(detectYears("We were founded 20 years ago"), null);
});
