import assert from "node:assert/strict";
import test from "node:test";
import { extractJobDescription } from "./jd-extract.ts";

test("extracts labeled fields and leaves unrelated text alone", () => {
  const extracted = extractJobDescription(`Position: AI Activation Specialist
Location: London, UK
Company: AstraZeneca
Work mode: Hybrid
Salary: €65,000–€80,000
Job URL: https://example.com/jobs/123
Apply at careers@example.com`);
  assert.deepEqual(extracted, {
    position: "AI Activation Specialist", company: "AstraZeneca", city: "London",
    workMode: "Hybrid", salaryRange: "€65,000–€80,000",
    contactEmail: "careers@example.com", jobUrl: "https://example.com/jobs/123",
  });
});

test("recognizes job-board title, city and mode in separate header lines", () => {
  const extracted = extractJobDescription(`Senior AI Engineer
Warszawa, Mazowieckie, Poland
Hybrid
ID: 877971
Job Description
We build AI systems. Our team is also able to work remotely on unrelated projects.`);
  assert.equal(extracted.position, "Senior AI Engineer");
  assert.equal(extracted.city, "Warszawa");
  assert.equal(extracted.workMode, "Hybrid");
  assert.equal(extracted.company, undefined);
});

test("preserves a role's specialization after a dash", () => {
  const extracted = extractJobDescription(`AI Research Engineer - Computer Vision
Full-time
Berlin; London; Munich
Who we are
Helsing builds computer vision systems.`);
  assert.equal(extracted.position, "AI Research Engineer - Computer Vision");
  assert.equal(extracted.company, undefined);
});

test("does not invent a company or work mode from generic prose", () => {
  const extracted = extractJobDescription(`About You
At our company, you will work with remote teams. We offer hybrid services to customers.
Your Mission
Build products with a talented team.`);
  assert.equal(extracted.company, undefined);
  assert.equal(extracted.workMode, undefined);
  assert.equal(extracted.position, undefined);
});

test("reads location and work mode from multiline job-board labels", () => {
  const extracted = extractJobDescription(`Applied Research Engineer, Evaluation
Location
Freiburg (Germany)
Employment Type
Full time
Location Type
On-site
Department
Research`);
  assert.equal(extracted.position, "Applied Research Engineer, Evaluation");
  assert.equal(extracted.city, "Freiburg");
  assert.equal(extracted.workMode, "On-site");
});
