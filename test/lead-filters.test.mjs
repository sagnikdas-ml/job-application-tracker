import assert from "node:assert/strict";
import test from "node:test";
import { activeFilterCount, EMPTY_FILTERS, filterLeads, groupOf, seniorityOf, workModeOf } from "../lib/lead-filters.ts";

const now = Date.parse("2026-12-20T12:00:00Z");
const lead = (patch) => ({ id: "x:y:1", provider: "greenhouse", company: "Acme", title: "Engineer", location: "Berlin", country: "Germany", url: "", postedAt: "2026-12-19T12:00:00Z", firstSeenAt: "2026-12-19T12:00:00Z", lastSeenAt: "", snippet: "", fitScore: 70, visaSignal: "", languageSignal: "", state: "new", applicationId: "", ...patch });

test("seniority, work mode and company group", () => {
  assert.equal(seniorityOf("Senior Data Engineer"), "senior");
  assert.equal(seniorityOf("Staff ML Engineer"), "lead");
  assert.equal(seniorityOf("Software Engineer I"), "junior");
  assert.equal(seniorityOf("AI Engineer"), "mid");
  assert.equal(workModeOf({ title: "ML Engineer", location: "Remote, Europe", country: "" }), "remote");
  assert.equal(workModeOf({ title: "ML Engineer", location: "Munich (Hybrid)", country: "Germany" }), "hybrid");
  assert.equal(groupOf({ id: "successfactors:jobs.sap.com:123", provider: "successfactors" }), "German corporates");
  assert.equal(groupOf({ id: "workday:nvidia.wd5/NVIDIAExternalCareerSite:R1", provider: "workday" }), "Global tech");
  assert.equal(groupOf({ id: "arbeitnow:feed:abc", provider: "arbeitnow" }), "Job feeds");
  assert.equal(groupOf({ id: "ashby:somecompany:1", provider: "ashby" }), "Boards you added");
});

test("filters combine and sort", () => {
  const leads = [
    lead({ id: "successfactors:jobs.sap.com:1", company: "SAP", title: "Senior AI Engineer", fitScore: 80 }),
    lead({ id: "successfactors:jobs.sap.com:2", company: "SAP", title: "Data Engineer", fitScore: 90, languageSignal: "German required" }),
    lead({ id: "workday:nvidia.wd5/NVIDIAExternalCareerSite:3", company: "NVIDIA", title: "Senior ML Engineer", country: "Netherlands", fitScore: 85, postedAt: "2026-11-01T00:00:00Z", visaSignal: "No sponsorship" }),
  ];
  const ids = (filters) => filterLeads(leads, { ...EMPTY_FILTERS, ...filters }, now).map((entry) => entry.id.split(":").pop());
  assert.deepEqual(ids({}), ["2", "3", "1"]);
  assert.deepEqual(ids({ group: "German corporates" }), ["2", "1"]);
  assert.deepEqual(ids({ role: "ai" }), ["1"]);
  assert.deepEqual(ids({ seniority: "senior" }), ["3", "1"]);
  assert.deepEqual(ids({ posted: "7" }), ["2", "1"]);
  assert.deepEqual(ids({ hideLanguage: true, hideNoVisa: true }), ["1"]);
  assert.deepEqual(ids({ query: "nvidia" }), ["3"]);
  assert.equal(activeFilterCount({ ...EMPTY_FILTERS, role: "ai", minFit: 60, sort: "newest" }), 2);
});
