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

test("an ad with no title line or location: role from the prose, company from 'Founded in …, X is'", () => {
  const extracted = extractJobDescription(`Who We Are

Founded in 2017, Unit8 is a leading Data &amp; AI services company helping large organisations turn data and AI into measurable business value.
Requirements
About You
As a Data &amp; AI engineer, you build the technical side of client projects.
Who You Are
*    * 2 to 4 years of experience building software, data or AI systems
Why Unit8?
At Unit8, we don't just turn data into value.`);
  assert.equal(extracted.position, "Data & AI Engineer");
  assert.equal(extracted.company, "Unit8");
  assert.equal(extracted.city, undefined);
});

test("LinkedIn-style header, German labels, prose cities, salaries and deadlines", () => {
  const cities = ["Berlin", "Munich", "München", "Amsterdam", "Zurich"];
  const linkedin = extractJobDescription(`Parloa
Senior AI Engineer
Berlin, Germany · Hybrid
About the job
Parloa is a fast-growing startup building voice AI agents.
Salary range €70k–€90k per year.`, { cities });
  assert.deepEqual([linkedin.position, linkedin.company, linkedin.city, linkedin.country, linkedin.workMode, linkedin.salaryRange], ["Senior AI Engineer", "Parloa", "Berlin", "Germany", "Hybrid", "€70k–€90k per year"]);
  const german = extractJobDescription(`Machine Learning Engineer (m/w/d)
Standort: München
Bei Celonis, wir glauben an Daten.
Gehalt: 60.000 € - 75.000 € brutto
Bewerbungsfrist: 31.01.2027
Hybrides Arbeiten möglich.`, { cities });
  assert.deepEqual([german.position, german.company, german.city, german.salaryRange, german.deadlineAt, german.workMode], ["Machine Learning Engineer", "Celonis", "München", "60.000 € - 75.000 € brutto", "2027-01-31", "Hybrid"]);
  const prose = extractJobDescription(`About the role
We're looking for a machine learning engineer to join our team in the heart of Amsterdam. You'll work 3 days a week in the office.
DeepL is one of the world's leading AI companies. Apply by 15 March 2027.
Compensation: 65,000 - 80,000 EUR`, { cities });
  assert.deepEqual([prose.position, prose.company, prose.city, prose.workMode, prose.deadlineAt], ["Machine Learning Engineer", "DeepL", "Amsterdam", "Hybrid", "2027-03-15"]);
  const twoCities = extractJobDescription("We have offices in Berlin and Zurich. As an ML engineer you will build models.", { cities });
  assert.equal(twoCities.city, undefined, "two cities named: don't guess");
});
