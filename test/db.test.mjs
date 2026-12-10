import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createTestD1 } from "./d1-shim.mjs";
import * as db from "../lib/db.ts";
import { SCHEMA_STATEMENTS } from "../lib/schema.ts";

test("drizzle migration matches lib/schema.ts", () => {
  const sql = readFileSync(new URL("../drizzle/0000_init.sql", import.meta.url), "utf8");
  const statements = sql.split("--> statement-breakpoint").map((part) => part.trim().replace(/;$/, ""));
  assert.deepEqual(statements, SCHEMA_STATEMENTS);
});

test("create, update with status history, follow-ups, interviews, archive", async () => {
  const d1 = createTestD1();
  const created = await db.createApplication(d1, { company: " Celonis ", position: "NLP Engineer", city: "Munich", salaryMin: "€62,000", priority: "1", fitScore: "140", bogus: "x" });
  assert.equal(created.company, "Celonis");
  assert.equal(created.salaryMin, 62000);
  assert.equal(created.priority, 1);
  assert.equal(created.fitScore, 100);
  assert.equal(created.statusHistory.length, 1);

  const moved = await db.updateApplication(d1, created.id, { status: "Interview", nextActionAt: "2027-01-05", nextAction: "Prep system design" });
  assert.equal(moved.status, "Interview");
  assert.equal(moved.nextActionAt, "2027-01-05T12:00:00.000Z");
  assert.deepEqual(moved.statusHistory.map((change) => change.toStatus), ["Applied", "Interview"]);
  const unchanged = await db.updateApplication(d1, created.id, { status: "Interview" });
  assert.equal(unchanged.statusHistory.length, 2, "same status does not add history");

  const touched = await db.addFollowUp(d1, { applicationId: created.id, occurredAt: "2026-12-01", method: "Email", notes: "hi" });
  assert.equal(touched.followUps.length, 1);
  assert.equal(touched.lastFollowUpAt, "2026-12-01T12:00:00.000Z");
  const older = await db.addFollowUp(d1, { applicationId: created.id, occurredAt: "2026-11-01", method: "Call" });
  assert.equal(older.lastFollowUpAt, "2026-12-01T12:00:00.000Z", "older touch does not move last touch backwards");
  const afterDelete = await db.deleteFollowUp(d1, touched.followUps[0].id);
  assert.equal(afterDelete.lastFollowUpAt, "2026-11-01T12:00:00.000Z");

  const withInterview = await db.saveInterview(d1, { applicationId: created.id, scheduledAt: "2026-12-20T10:00:00Z", stage: "Technical", format: "Video" });
  assert.equal(withInterview.interviews.length, 1);
  const edited = await db.saveInterview(d1, { applicationId: created.id, id: withInterview.interviews[0].id, outcome: "Passed" });
  assert.equal(edited.interviews[0].outcome, "Passed");
  await assert.rejects(db.saveInterview(d1, { applicationId: created.id, stage: "x" }), db.ValidationError);

  await db.updateApplication(d1, created.id, { archived: true });
  assert.equal((await db.listApplications(d1)).length, 0);
  await assert.rejects(db.createApplication(d1, { company: "", position: "x" }), db.ValidationError);
});

test("snapshot import is idempotent and round-trips through export", async () => {
  const d1 = createTestD1();
  const sheetRows = [
    { id: "sheet-1", company: "SAP", position: "Data Engineer", city: "Walldorf", status: "Rejected", appliedAt: "2026-07-28T10:00:00.000Z", updatedAt: "2026-08-10T10:00:00.000Z", lastFollowUpAt: "2026-08-01T09:00:00.000Z", followUps: [{ id: "fu-1", occurredAt: "2026-08-01T09:00:00.000Z", method: "Email", notes: "Ping" }] },
    { id: "sheet-2", company: "Bosch", position: "GenAI Engineer", city: "Stuttgart", status: "Applied", appliedAt: "2026-07-19T15:20:00.000Z" },
    { id: "bad", company: "", position: "" },
  ];
  const first = await db.importSnapshot(d1, { applications: sheetRows, dismissedCompanies: ["zalando"], discoveredCompanies: [{ company: "Aleph Alpha", relevance: "LLM" }], settings: { weeklyGoal: 12 } });
  assert.deepEqual(first.applications, { inserted: 2, enriched: 0, skipped: 1 });
  assert.equal(first.followUps, 1);
  const second = await db.importSnapshot(d1, { applications: sheetRows });
  assert.deepEqual(second.applications, { inserted: 0, enriched: 0, skipped: 3 });

  const apps = await db.listApplications(d1);
  const sap = apps.find((application) => application.id === "sheet-1");
  assert.deepEqual(sap.statusHistory.map((change) => change.toStatus), ["Applied", "Rejected"]);
  assert.equal(sap.followUps.length, 1);
  assert.deepEqual(await db.listDismissedCompanies(d1), ["zalando"]);
  assert.equal((await db.listDiscoveredCompanies(d1))[0].relevance, "LLM");
  assert.equal((await db.getSettings(d1)).weeklyGoal, 12);

  const exported = await db.exportSnapshot(d1);
  const fresh = createTestD1();
  const restored = await db.importSnapshot(fresh, exported);
  assert.equal(restored.applications.inserted, 2);
  assert.equal((await db.listApplications(fresh)).find((application) => application.id === "sheet-1").statusHistory.length, 2);
});

test("lead upserts keep triage state and count only new leads", async () => {
  const d1 = createTestD1();
  const lead = { id: "ashby:x:1", provider: "ashby", company: "X", title: "AI Engineer", location: "Berlin", country: "Germany", url: "https://x", postedAt: "", snippet: "", fitScore: 70, visaSignal: "", languageSignal: "" };
  assert.equal(await db.upsertLeads(d1, [lead]), 1);
  await db.setLeadState(d1, lead.id, "dismissed");
  assert.equal(await db.upsertLeads(d1, [{ ...lead, fitScore: 80 }]), 0);
  assert.equal((await db.listLeads(d1)).length, 0);
  const dismissed = await db.listLeads(d1, ["dismissed"]);
  assert.equal(dismissed[0].fitScore, 80);
});
