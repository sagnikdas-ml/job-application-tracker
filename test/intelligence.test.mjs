import assert from "node:assert/strict";
import test from "node:test";
import { analyzeJob, detectGerman, detectVisa, recommendResume } from "../lib/fit.ts";
import { checkSalary, parseSalaryMin, thresholdsOn } from "../lib/visa.ts";
import { detectBoard, htmlToText, normalizeCountry, parseArbeitnow, parseBoard, parseBundesagentur, parseJobPostingHtml } from "../lib/job-sources.ts";
import { radarSettings, scoreJobs } from "../lib/radar.ts";

const AI_JD = `Applied AI Engineer (m/f/d) — Berlin, hybrid
We build LLM agents with RAG pipelines in Python and PyTorch, deployed on GCP with Docker and Kubernetes.
You have 3+ years of experience with NLP, evaluation and fine-tuning (LoRA). Experience with LangChain is a plus.
Our working language is English; German is a plus. We offer visa sponsorship and relocation support.`;

test("analyzeJob scores a strong AI match and lists gaps", () => {
  const result = analyzeJob({ title: "Applied AI Engineer", text: AI_JD, country: "Germany" });
  assert.equal(result.roleMatch, "strong");
  assert.ok(result.score >= 70, `score ${result.score}`);
  for (const skill of ["Python", "PyTorch", "RAG", "LLMs", "GCP"]) assert.ok(result.matched.includes(skill), skill);
  assert.ok(result.gaps.includes("Kubernetes"));
  assert.ok(result.gaps.includes("LangChain / LlamaIndex"));
  assert.equal(result.language, "English only");
  assert.equal(result.visa, "Sponsorship offered");
  assert.equal(result.workMode, "Hybrid");
  assert.equal(result.yearsRequired, 3);
  assert.equal(result.recommendedResume, "26a");
});

test("German-language and fluent-German postings are flagged", () => {
  const german = "Wir suchen einen Data Engineer (m/w/d). Ihre Aufgaben: Aufbau von Datenpipelines mit Spark und BigQuery. Ihr Profil: sehr gute Deutsch- und Englischkenntnisse, Erfahrung mit Airflow und SQL. Wir bieten eine spannende Aufgabe bei der wir mit Ihnen und für Sie das Team ausbauen und die Zukunft gestalten.";
  const result = analyzeJob({ title: "Data Engineer", text: german, country: "Germany" });
  assert.equal(result.language, "German required");
  assert.equal(result.track, "Data");
  assert.equal(result.recommendedResume, "26b data");
  assert.equal(detectGerman("Fluent German (C1) is required.").level, "C1");
  assert.equal(detectGerman("German at B1 level or higher is nice to have").language, "German a plus");
});

test("visa detection and resume recommendation", () => {
  assert.equal(detectVisa("Unfortunately we are unable to offer visa sponsorship."), "No sponsorship");
  assert.equal(detectVisa("Candidates must have the right to work in the Netherlands."), "No sponsorship");
  assert.equal(detectVisa("We support with the highly skilled migrant (kennismigrant) visa."), "Sponsorship offered");
  const ireland = analyzeJob({ title: "ML Engineer", text: "Python ML. We cannot sponsor visas.", country: "Ireland" });
  assert.ok(ireland.flags.some((flag) => flag.tone === "bad"));
  assert.equal(recommendResume("Ireland", "AI", "English"), "26c");
  assert.equal(recommendResume("Netherlands", "Data", "English"), "26c data");
});

test("salary parsing and permit thresholds by date", () => {
  assert.equal(parseSalaryMin("€62k–€74k"), 62000);
  assert.equal(parseSalaryMin("62.000 - 74.000 EUR"), 62000);
  assert.equal(parseSalaryMin("€5,500 per month"), 66000);
  assert.equal(parseSalaryMin(""), null);
  assert.equal(thresholdsOn("Germany", new Date("2026-12-10")).find((t) => t.permit === "EU Blue Card").annual, 50700);
  assert.equal(thresholdsOn("Germany", new Date("2027-03-01")).find((t) => t.permit === "EU Blue Card").annual, 53100);
  const check = checkSalary("", "Munich", 49000, new Date("2026-12-10"));
  assert.equal(check.country, "Germany");
  assert.equal(check.checks.find((c) => c.threshold.permit === "EU Blue Card").passes, false);
  assert.equal(check.checks.find((c) => c.threshold.permit === "EU Blue Card (reduced)").passes, true);
  assert.ok(check.upcoming.length >= 2);
  const nl = checkSalary("Netherlands", "", 80000, new Date("2026-12-10"));
  assert.equal(nl.checks.find((c) => c.threshold.permit === "Highly skilled migrant (30+)").passes, true);
  assert.equal(checkSalary("", "Atlantis", 1, new Date()).country, null);
});

test("board detection from careers URLs", () => {
  assert.deepEqual(detectBoard("https://jobs.ashbyhq.com/qontext/2ff1c32d"), { provider: "ashby", slug: "qontext", jobId: "2ff1c32d" });
  assert.deepEqual(detectBoard("https://job-boards.greenhouse.io/anthropic/jobs/123?x=1"), { provider: "greenhouse", slug: "anthropic", jobId: "123" });
  assert.equal(detectBoard("https://jobs.eu.lever.co/acme/abc").provider, "lever-eu");
  assert.deepEqual(detectBoard("https://acme.jobs.personio.de/job/42"), { provider: "personio", slug: "acme", jobId: "42" });
  assert.equal(detectBoard("https://example.com/careers"), null);
});

test("ATS parsers read documented response shapes", () => {
  const ashby = parseBoard("ashby", "acme", "Acme", JSON.stringify({ jobs: [{ id: "a1", title: "AI Engineer", location: "Berlin", secondaryLocations: [{ location: "Remote - EU" }], isRemote: false, publishedAt: "2026-12-01T00:00:00Z", jobUrl: "https://jobs.ashbyhq.com/acme/a1", descriptionPlain: "Python RAG", address: { postalAddress: { addressCountry: "Germany" } }, compensation: { scrapeableCompensationSalarySummary: "€70K – €90K" } }] }));
  assert.equal(ashby[0].country, "Germany");
  assert.equal(ashby[0].location, "Berlin; Remote - EU");
  assert.equal(ashby[0].salary, "€70K – €90K");
  const greenhouse = parseBoard("greenhouse", "acme", "Acme", JSON.stringify({ jobs: [{ id: 7, title: "Data Engineer", location: { name: "Dublin, Ireland" }, absolute_url: "https://x/7", updated_at: "2026-11-01T00:00:00-05:00", content: "&lt;p&gt;Spark &amp;amp; SQL&lt;/p&gt;" }] }));
  assert.equal(greenhouse[0].country, "Ireland");
  assert.equal(greenhouse[0].description, "Spark & SQL");
  const lever = parseBoard("lever", "acme", "Acme", JSON.stringify([{ id: "l1", text: "ML Engineer", hostedUrl: "https://jobs.lever.co/acme/l1", createdAt: 1764547200000, categories: { location: "Amsterdam", allLocations: ["Amsterdam"] }, descriptionPlain: "PyTorch", lists: [{ text: "Requirements", content: "<li>NLP</li>" }], workplaceType: "hybrid" }]));
  assert.equal(lever[0].country, "Netherlands");
  assert.match(lever[0].description, /NLP/);
  const personio = parseBoard("personio", "acme", "Acme", `<workzag-jobs><position><id>9</id><office>Munich</office><name>LLM Engineer</name><jobDescriptions><jobDescription><name>Tasks</name><value><![CDATA[<p>Build RAG</p>]]></value></jobDescription></jobDescriptions><createdAt>2026-11-20T10:00:00+00:00</createdAt></position></workzag-jobs>`);
  assert.equal(personio[0].url, "https://acme.jobs.personio.de/job/9");
  assert.match(personio[0].description, /Build RAG/);
  const smart = parseBoard("smartrecruiters", "Acme", "Acme", JSON.stringify({ content: [{ id: "s1", name: "AI Engineer", releasedDate: "2026-12-01T00:00:00Z", location: { city: "Berlin", country: "de", remote: false } }] }));
  assert.equal(smart[0].country, "Germany");
  const ba = parseBundesagentur(JSON.stringify({ stellenangebote: [{ refnr: "10000-1", titel: "KI-Engineer (m/w/d)", arbeitgeber: "Foo GmbH", arbeitsort: { ort: "Nürnberg", region: "Bayern", land: "Deutschland" }, aktuelleVeroeffentlichungsdatum: "2026-12-01" }] }));
  assert.equal(ba[0].url, "https://www.arbeitsagentur.de/jobsuche/jobdetail/10000-1");
  assert.equal(ba[0].country, "Germany");
  const an = parseArbeitnow(JSON.stringify({ data: [{ slug: "x", company_name: "Bar", title: "Data Engineer", location: "Hamburg", url: "https://a/x", remote: false, tags: ["Python"], created_at: 1764547200, description: "<p>SQL</p>" }] }));
  assert.equal(an[0].postedAt, "2025-12-01T00:00:00.000Z");
});

test("JSON-LD JobPosting extraction", () => {
  const html = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization"},{"@type":"JobPosting","title":"NLP Engineer","description":"&lt;p&gt;Work on LLMs&lt;/p&gt;","hiringOrganization":{"@type":"Organization","name":"Acme AI"},"jobLocation":[{"@type":"Place","address":{"addressLocality":"Amsterdam","addressCountry":"NL"}}],"baseSalary":{"currency":"EUR","value":{"minValue":65000,"maxValue":80000,"unitText":"YEAR"}},"validThrough":"2027-01-31"}]}</script></head></html>`;
  const job = parseJobPostingHtml(html, "https://acme.ai/jobs/1");
  assert.equal(job.position, "NLP Engineer");
  assert.equal(job.company, "Acme AI");
  assert.equal(job.city, "Amsterdam");
  assert.equal(job.country, "Netherlands");
  assert.equal(job.salaryRange, "€65k–€80k");
  assert.equal(job.description, "Work on LLMs");
  assert.equal(job.deadlineAt, "2027-01-31T00:00:00.000Z");
  assert.equal(htmlToText("<p>a</p><script>x</script><li>b &amp; c</li>"), "a\nb & c");
  assert.equal(normalizeCountry("", "Remote, Europe"), "Remote (EU)");
});

test("radar filtering keeps relevant European roles only", () => {
  const settings = radarSettings({});
  const jobs = [
    { externalId: "1", company: "A", title: "Machine Learning Engineer", location: "Berlin", country: "Germany", url: "u1", postedAt: "", description: AI_JD },
    { externalId: "2", company: "A", title: "Machine Learning Engineer", location: "San Francisco", country: "United States", url: "u2", postedAt: "", description: AI_JD },
    { externalId: "3", company: "A", title: "Working Student AI", location: "Berlin", country: "Germany", url: "u3", postedAt: "", description: AI_JD },
    { externalId: "4", company: "A", title: "Account Executive", location: "Berlin", country: "Germany", url: "u4", postedAt: "", description: "Sales quota" },
    { externalId: "5", company: "A", title: "LLM Engineer", location: "Remote - Europe", country: "Remote (EU)", url: "u5", postedAt: "", description: AI_JD, remote: true },
  ];
  const kept = scoreJobs(jobs, "ashby", "a", settings).map((lead) => lead.id);
  assert.deepEqual(kept, ["ashby:a:1", "ashby:a:5"]);
  assert.equal(radarSettings({ minScore: 500, countries: ["Ireland"] }).minScore, 100);
});

test("fit: non-engineering titles and Dutch postings are demoted", async () => {
  const { analyzeJob } = await import("../lib/fit.ts");
  const jd = "We build LLM agents and RAG pipelines with Python, PyTorch and GCP. You will work with machine learning engineers on our AI platform.";
  assert.equal(analyzeJob({ title: "Senior AI Product Manager", text: jd }).roleMatch, "weak");
  assert.equal(analyzeJob({ title: "AI Sales Specialist - DACH", text: jd }).roleMatch, "weak");
  assert.equal(analyzeJob({ title: "Senior AI Engineer", text: jd }).roleMatch, "strong");
  assert.equal(analyzeJob({ title: "Data Engineering Manager", text: jd }).roleMatch, "related");
  const dutch = "Wat ga je doen? Als data engineer bij de AFM werk je aan het ontwikkelen van data pipelines voor het toezicht. Je bent een teamspeler met ervaring in Python en SQL. Wat bieden wij: een uitdagende functie bij een organisatie die er toe doet. Wie ben jij? Je hebt een afgeronde opleiding en kennis van cloud. Ook ben je nieuwsgierig en werk je graag samen met onze collega's van het data team voor een betere financiële markt.";
  const nl = analyzeJob({ title: "Data Engineer financiële dienstverlening", text: dutch, country: "Netherlands" });
  assert.equal(nl.language, "Dutch required");
  assert.ok(nl.flags.some((flag) => /Dutch/.test(flag.text)));
  assert.equal(analyzeJob({ title: "ML Engineer", text: `${jd} Fluent Dutch is required.` }).language, "Dutch required");
  assert.notEqual(analyzeJob({ title: "ML Engineer", text: `${jd} Dutch is a plus. Our working language is English.` }).language, "Dutch required");
});
