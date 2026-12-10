import assert from "node:assert/strict";
import test from "node:test";
import { createTestD1 } from "./d1-shim.mjs";
import { csvToSnapshot, parseCsv, parseExportDate, normalizeStatus } from "../lib/csv-import.ts";
import { importSnapshot, listApplications } from "../lib/db.ts";

const JD = "Senior AI Engineer\nLocation Berlin. We build LLM agents and RAG pipelines in Python and PyTorch on GCP. Fluent German (C1) is required. We cannot offer visa sponsorship. 5+ years of experience with machine learning.";
const CSV = `﻿Company,Position,City,Work mode,Applied,Last touch,Last changed,Status,JD\r
Acme AI,Senior AI Engineer,Berlin,Hybrid,03 Nov 2026,,"08 Nov 2026, 16:15",Rejected – Application,"${JD.replace(/"/g, '""')}"\r
"Foo, Inc",Data Engineer,"Zapopan, Jalisco, Mexico",Remote,15 Sept 2026,19 Sept 2026,"19 Sept 2026, 10:00",Applied,"He said ""hi""\nsecond line"\r
Bar,Unsolicited,Remote,Remote,30 Oct 2026,,"30 Oct 2026, 09:00",Withdrawn,\r
Bar,Unsolicited,Remote,Remote,30 Oct 2026,,"30 Oct 2026, 09:00",Applied,\r
`;

test("CSV parsing handles quotes, commas, newlines and BOM", () => {
  const rows = parseCsv(CSV);
  assert.equal(rows.length, 5);
  assert.equal(rows[2][0], "Foo, Inc");
  assert.equal(rows[2][8], "He said \"hi\"\nsecond line");
});

test("export dates and status labels", () => {
  assert.equal(parseExportDate("03 Sept 2026"), "2026-09-03T12:00:00.000Z");
  assert.equal(parseExportDate("08 Nov 2026, 16:15"), "2026-11-08T15:15:00.000Z");
  assert.equal(parseExportDate("19 Sept 2026, 10:00"), "2026-09-19T08:00:00.000Z");
  assert.equal(normalizeStatus("Rejected – Application"), "Rejected");
  assert.equal(normalizeStatus("Rejected - Interview"), "Rejected – Interview");
  assert.equal(normalizeStatus("Withdrawn"), "Withdrawn");
});

test("CSV → D1: fields, analysis, history, idempotency, and later Sheets enrichment", async () => {
  const { applications, warnings } = csvToSnapshot(CSV);
  assert.deepEqual(warnings, []);
  assert.equal(applications.length, 4);
  const [acme, foo, bar1, bar2] = applications;
  assert.equal(acme.country, "Germany");
  assert.equal(acme.languageRequirement, "German required");
  assert.equal(acme.visaSponsorship, "No sponsorship");
  assert.ok(acme.fitScore > 0);
  assert.equal(foo.city, "Zapopan");
  assert.equal(bar1.city, "Remote");
  assert.notEqual(bar1.id, bar2.id, "duplicate rows get distinct, stable ids");
  assert.equal(csvToSnapshot(CSV).applications[0].id, acme.id, "ids are deterministic");

  const d1 = createTestD1();
  const first = await importSnapshot(d1, { applications });
  assert.equal(first.applications.inserted, 4);
  assert.equal(first.followUps, 1);
  const again = await importSnapshot(d1, csvToSnapshot(CSV));
  assert.deepEqual(again.applications, { inserted: 0, enriched: 0, skipped: 4 });

  // Later: the Google Sheets import sees the same application with a different id and richer fields.
  const sheets = await importSnapshot(d1, { applications: [
    { id: "sheet-123", company: "Foo, Inc", position: "Data Engineer", appliedAt: "2026-09-15T08:30:00.000Z", status: "Rejected", source: "LinkedIn", jobUrl: "https://foo.example/job", contactName: "Jo", followUps: [{ id: "fu-sheet", occurredAt: "2026-09-19T09:00:00.000Z", method: "Email", notes: "Asked for update" }, { id: "fu-sheet-2", occurredAt: "2026-10-01T09:00:00.000Z", method: "LinkedIn", notes: "" }] },
  ] });
  assert.deepEqual(sheets.applications, { inserted: 0, enriched: 1, skipped: 0 });
  const all = await listApplications(d1);
  assert.equal(all.length, 4, "no duplicate created");
  const enriched = all.find((application) => application.company === "Foo, Inc");
  assert.equal(enriched.source, "LinkedIn");
  assert.equal(enriched.jobUrl, "https://foo.example/job");
  assert.equal(enriched.status, "Applied", "existing status is never overwritten");
  assert.deepEqual(enriched.followUps.map((followUp) => followUp.method), ["Email", "LinkedIn"], "placeholder touch upgraded, new touch added");
  assert.equal(enriched.lastFollowUpAt, "2026-10-01T09:00:00.000Z");
  const rejected = all.find((application) => application.company === "Acme AI");
  assert.deepEqual(rejected.statusHistory.map((change) => change.toStatus), ["Applied", "Rejected"]);
});
