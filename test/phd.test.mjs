import assert from "node:assert/strict";
import test from "node:test";
import { analyzePhd, DAAD_PHD_FEED, findDeadline, isPhdPosition, phdSettings, scorePhd, SUGGESTED_PHD_FEEDS } from "../lib/phd.ts";
import { fetchBoard, parseBoard, parseDaadImport, parseFeed } from "../lib/job-sources.ts";
import { runScan } from "../lib/scan-run.ts";

test("PhD detection", () => {
  assert.ok(isPhdPosition("PhD Position in Multilingual Large Language Models"));
  assert.ok(isPhdPosition("Doktorand (m/w/d) Machine Learning"));
  assert.ok(isPhdPosition("Wissenschaftliche/r Mitarbeiter/in NLP", "Die Möglichkeit zur Promotion ist gegeben."));
  assert.ok(!isPhdPosition("Postdoctoral Researcher in NLP"));
  assert.ok(!isPhdPosition("Senior ML Engineer", "PhD preferred"));
});

test("matching to the research profile, funding, language and deadlines", () => {
  const strong = analyzePhd("PhD Position: Calibrated Multilingual LLMs for Low-Resource Languages", "Fully funded (TV-L E13). We study alignment and retrieval. Application deadline: 15 January 2027.");
  const weak = analyzePhd("PhD in Soil Chemistry", "Fully funded. Sehr gute Deutschkenntnisse sind erforderlich.");
  assert.ok(strong.score >= 80, String(strong.score));
  assert.ok(weak.score < 35, String(weak.score));
  assert.deepEqual(strong.topics.slice(0, 3), ["LLMs", "Multilingual", "Alignment & RL"]);
  assert.equal(strong.funded, true);
  assert.equal(strong.deadline, "2027-01-15");
  assert.equal(weak.language, "German required");
  assert.equal(findDeadline("Bewerbungsfrist: 31.01.2027"), "2027-01-31");
  assert.equal(findDeadline("Closing date: March 3, 2027"), "2027-03-03");
});

test("PhD leads: own id prefix, closed positions and other countries dropped", () => {
  const job = (patch) => ({ externalId: "1", company: "TU Munich", title: "PhD Position in NLP and LLMs", location: "Munich", country: "Germany", url: "https://x", postedAt: "", description: "Funded position on machine translation.", ...patch });
  const settings = phdSettings({});
  const now = Date.parse("2026-12-20T00:00:00Z");
  const leads = scorePhd([job({}), job({ externalId: "2", description: "Deadline: 1 December 2026" }), job({ externalId: "3", country: "Italy", location: "Milan" }), job({ externalId: "4", country: "United States", location: "Boston" })], "feed", "https://x/rss", settings, now);
  assert.deepEqual(leads.map((lead) => lead.id), ["phd:feed:https://x/rss:1", "phd:feed:https://x/rss:4"]);
  assert.equal(leads[0].visaSignal, "Funded");
});

test("RSS and Atom feeds", () => {
  const rss = `<?xml version="1.0"?><rss><channel><item><title><![CDATA[PhD Studentship: Trustworthy LLMs]]></title><link>https://jobs.leeds.ac.uk/vacancy/123</link><description>&lt;p&gt;Funded studentship in NLP&lt;/p&gt;</description><pubDate>Fri, 18 Dec 2026 09:00:00 GMT</pubDate><guid>123</guid></item></channel></rss>`;
  const [item] = parseFeed("https://jobs.leeds.ac.uk/RSS/rss.aspx", "University of Leeds", rss);
  assert.deepEqual([item.title, item.country, item.url, item.postedAt.slice(0, 10)], ["PhD Studentship: Trustworthy LLMs", "United Kingdom", "https://jobs.leeds.ac.uk/vacancy/123", "2026-12-18"]);
  assert.match(item.description, /Funded studentship/);
  const atom = `<feed><entry><title type="html">Doctoral researcher in speech AI</title><link rel="alternate" href="https://uni.example.de/jobs/9"/><summary>Helsinki</summary><updated>2026-12-01T00:00:00Z</updated><id>tag:9</id></entry></feed>`;
  const [entry] = parseBoard("feed", "https://uni.example.de/feed", "Uni", atom);
  assert.deepEqual([entry.url, entry.country], ["https://uni.example.de/jobs/9", "Germany"]);
});

test("one scan fills both lists: PhD roles never show up as jobs", async () => {
  const saved = [];
  const feedBody = `<rss><channel><item><title>PhD Position in Multilingual NLP</title><link>https://uni.example.de/1</link><description>Fully funded, LLM research.</description><guid>1</guid></item></channel></rss>`;
  const ghBody = JSON.stringify({ jobs: [
    { id: 1, title: "Senior Machine Learning Engineer", location: { name: "Berlin" }, absolute_url: "https://gh/1", content: "Python PyTorch LLM RAG MLOps machine learning" },
    { id: 2, title: "Industrial PhD Student – Large Language Models", location: { name: "Berlin" }, absolute_url: "https://gh/2", content: "Funded PhD on LLM alignment" },
  ] });
  const fetcher = async (url) => url.includes("uni.example.de") ? feedBody : url.includes("greenhouse") ? ghBody : JSON.stringify({ data: [] });
  const post = async (body) => { if (body.action === "saveBoardScan") saved.push(...body.leads); return { newLeads: body.leads?.length || 0 }; };
  const boards = [{ id: "greenhouse:acme", company: "Acme", provider: "greenhouse", slug: "acme", enabled: true, lastScannedAt: "" }];
  const phdFeeds = [{ id: "feed:x", company: "Uni", provider: "feed", slug: "https://uni.example.de/rss", enabled: true, lastScannedAt: "" }];
  await runScan({ boards, phdFeeds, settings: { minScore: 0 }, phd: {} }, fetcher, post);
  const ids = saved.map((lead) => lead.id).sort();
  assert.deepEqual(ids, ["greenhouse:acme:1", "phd:feed:https://uni.example.de/rss:1", "phd:greenhouse:acme:2"]);

  // The PhD page's Scan button checks only the PhD sources, not the company boards.
  saved.length = 0;
  const fetched = [];
  await runScan({ boards, phdFeeds, settings: { minScore: 0 }, phd: {} }, async (url) => { fetched.push(url); return fetcher(url); }, post, undefined, "phd");
  assert.deepEqual(fetched, ["https://uni.example.de/rss"]);
  assert.deepEqual(saved.map((lead) => lead.id), ["phd:feed:https://uni.example.de/rss:1"]);
});

test("DAAD PhDGermany feed: every item counts, institution and deadline are read, unfunded ones are dropped", () => {
  const body = `<rss version="2.0"><channel><title>PhDGermany Database: New Offers</title>
<item><guid>10246</guid><title>Deep learning for multilingual language models</title><description><![CDATA[<p>3-year project on LLM alignment and retrieval. Remuneration up to pay group 13 according to TV EntgO Bund.</p>]]></description><company>Helmholtz-Zentrum Hereon</company><location>Hamburg</location><link>https://www.daad.de/x/?phd-id=10246</link><pubDate>Wed, 15 Apr 2026 10:00:00 +0200</pubDate><applicationDeadline>23.04.2099</applicationDeadline></item>
<item><guid>10250</guid><title>Research Associate in Natural Language Processing</title><description>Teaching 4 hours per week, NLP and LLM research.</description><company>University of Hamburg</company><location>Hamburg</location><link>https://www.daad.de/x/?phd-id=10250</link><pubDate>Wed, 15 Apr 2026 10:00:00 +0200</pubDate><applicationDeadline>14.05.2099</applicationDeadline></item>
<item><guid>10251</guid><title>Doctoral project on LLM evaluation</title><description>This is a self-funded position on language models.</description><company>Some University</company><location>Berlin</location><link>https://www.daad.de/x/?phd-id=10251</link><pubDate>Wed, 15 Apr 2026 10:00:00 +0200</pubDate></item>
</channel></rss>`;
  const jobs = parseFeed(DAAD_PHD_FEED.url, "DAAD PhDGermany", body);
  assert.equal(jobs[0].company, "Helmholtz-Zentrum Hereon");
  assert.equal(jobs[0].country, "Germany");
  assert.match(jobs[0].description, /Application deadline: 23\.04\.2099/);
  const leads = scorePhd(jobs, "feed", DAAD_PHD_FEED.url, phdSettings({}));
  assert.deepEqual(leads.map((lead) => lead.company), ["Helmholtz-Zentrum Hereon", "University of Hamburg"]);
  assert.ok(leads.every((lead) => lead.visaSignal === "Funded"));
  assert.equal(scorePhd(jobs, "feed", DAAD_PHD_FEED.url, phdSettings({ fundedOnly: false })).length, 3);
  assert.equal(SUGGESTED_PHD_FEEDS[0].url, DAAD_PHD_FEED.url);
});

test("DAAD PhDGermany feed: every item counts, institution and deadline are read, unfunded ones are dropped", () => {
  const body = `<rss version="2.0"><channel><title>PhDGermany Database: New Offers</title>
<item><guid>10246</guid><title>Deep learning for multilingual language models</title><description><![CDATA[<p>3-year project on LLM alignment and retrieval. Remuneration up to pay group 13 according to TV EntgO Bund.</p>]]></description><company>Helmholtz-Zentrum Hereon</company><location>Hamburg</location><link>https://www.daad.de/x/?phd-id=10246</link><pubDate>Wed, 15 Apr 2026 10:00:00 +0200</pubDate><applicationDeadline>23.04.2099</applicationDeadline></item>
<item><guid>10250</guid><title>Research Associate in Natural Language Processing</title><description>Teaching 4 hours per week, NLP and LLM research.</description><company>University of Hamburg</company><location>Hamburg</location><link>https://www.daad.de/x/?phd-id=10250</link><pubDate>Wed, 15 Apr 2026 10:00:00 +0200</pubDate><applicationDeadline>14.05.2099</applicationDeadline></item>
<item><guid>10251</guid><title>Doctoral project on LLM evaluation</title><description>This is a self-funded position on language models.</description><company>Some University</company><location>Berlin</location><link>https://www.daad.de/x/?phd-id=10251</link><pubDate>Wed, 15 Apr 2026 10:00:00 +0200</pubDate></item>
</channel></rss>`;
  const jobs = parseFeed(DAAD_PHD_FEED.url, "DAAD PhDGermany", body);
  assert.equal(jobs[0].company, "Helmholtz-Zentrum Hereon");
  assert.equal(jobs[0].country, "Germany");
  assert.match(jobs[0].description, /Application deadline: 23\.04\.2099/);
  const leads = scorePhd(jobs, "feed", DAAD_PHD_FEED.url, phdSettings({}));
  assert.deepEqual(leads.map((lead) => lead.company), ["Helmholtz-Zentrum Hereon", "University of Hamburg"]);
  assert.ok(leads.every((lead) => lead.visaSignal === "Funded"));
  assert.equal(scorePhd(jobs, "feed", DAAD_PHD_FEED.url, phdSettings({ fundedOnly: false })).length, 3);
  assert.equal(SUGGESTED_PHD_FEEDS[0].url, DAAD_PHD_FEED.url);
});

test("Helmholtz XML export: PhD studentships are found with institution, country and deadline", () => {
  const body = `<jobs><job><requisitionNumber>15196486</requisitionNumber><title>Machine Learning for Multilingual Clinical Text</title><employerName>Helmholtz Munich</employerName>
<applicationUrl>https://jobs.helmholtz-muenchen.de/jobposting/abc?ref=helmholtz</applicationUrl><description><![CDATA[<p>LLM and NLP research. Salary according to TV-L E13.</p>]]></description>
<createdOn>2026-11-05</createdOn><expiresOn>2099-01-10</expiresOn><jobType>PhD Studentship</jobType><addresses><address><city>Munich</city><country>Germany</country></address></addresses></job>
<job><requisitionNumber>2</requisitionNumber><title>Postdoc in Metabolism</title><applicationUrl>https://x/2</applicationUrl><jobType>Postdoctoral</jobType><createdOn>2026-11-05</createdOn></job></jobs>`;
  const jobs = parseFeed("https://helmholtz.de/en/xml-export-nature", "Helmholtz Association", body);
  assert.equal(jobs.length, 2);
  assert.deepEqual([jobs[0].company, jobs[0].country, jobs[0].location, jobs[0].postedAt.slice(0, 10)], ["Helmholtz Munich", "Germany", "Munich, Germany", "2026-11-05"]);
  const leads = scorePhd(jobs, "feed", "https://helmholtz.de/en/xml-export-nature", phdSettings({}));
  assert.equal(leads.length, 1);
  assert.match(leads[0].title, /\(PhD\)$/);
  assert.match(leads[0].snippet, /Deadline 2099-01-10/);
});

test("DAAD: when the RSS feed fails, offers are read from the PhDGermany search page", async () => {
  const page = `<ul><li class="result"><a href="/en/studying-in-germany/phd-studies-research/phd-germany/detail/thws-10546/?phd-id=10546"><h3>PhD Position in Generative Models and Inverse Problems</h3></a><p>Salary TV-L E13. Deadline: 15.01.2099</p></li>
<li><a href="https://www.daad.de/en/studying-in-germany/phd-studies-research/phd-germany/detail/university-of-hamburg-10547/?phd-id=10547">Research Associate in Multilingual NLP</a></li>
<li><a href="/en/studying-in-germany/phd-studies-research/phd-germany/detail/thws-10546/?phd-id=10546">More</a></li></ul>`;
  const fetcher = async (url) => { if (url.includes("api.daad.de")) throw new Error("HTTP 503"); return page; };
  const jobs = await fetchBoard("feed", DAAD_PHD_FEED.url, "DAAD PhDGermany", fetcher);
  assert.deepEqual(jobs.map((job) => [job.externalId, job.company, job.title]), [["10546", "Thws", "PhD Position in Generative Models and Inverse Problems"], ["10547", "University of Hamburg", "Research Associate in Multilingual NLP"]]);
  assert.equal(jobs[0].url, "https://www.daad.de/en/studying-in-germany/phd-studies-research/phd-germany/detail/thws-10546/?phd-id=10546");
  const leads = scorePhd(jobs, "feed", DAAD_PHD_FEED.url, phdSettings({}));
  assert.equal(leads.length, 2);
  await assert.rejects(fetchBoard("feed", DAAD_PHD_FEED.url, "DAAD", async () => { throw new Error("HTTP 503"); }), /DAAD feed: HTTP 503; search page: HTTP 503/);
});

test("DAAD bookmarklet import: an offer page and a results page", () => {
  const detailUrl = "https://www.daad.de/en/studying-in-germany/phd-studies-research/phd-germany/detail/technical-university-of-munich-10600/?phd-id=10600";
  const detail = `<html><head><title>PhDGermany: x</title></head><body><main><h1>PhD Position in Multilingual Large Language Models</h1><dl><dt>Location</dt><dd>Munich</dd></dl><p>Salary TV-L E13. NLP, LLM alignment. Application deadline: 31.01.2099</p>
<a href="/en/studying-in-germany/phd-studies-research/phd-germany/detail/university-of-bonn-10601/?phd-id=10601">Doctoral Researcher in Speech Recognition</a></main></body></html>`;
  const jobs = parseDaadImport(detailUrl, detail);
  assert.deepEqual(jobs.map((job) => [job.externalId, job.company, job.title]), [["10600", "Technical University of Munich", "PhD Position in Multilingual Large Language Models"], ["10601", "University of Bonn", "Doctoral Researcher in Speech Recognition"]]);
  assert.equal(jobs[0].location, "Munich");
  const leads = scorePhd(jobs, "feed", DAAD_PHD_FEED.url, phdSettings({}));
  assert.ok(leads.some((lead) => lead.id === `phd:feed:${DAAD_PHD_FEED.url}:10600` && /Deadline 2099-01-31/.test(lead.snippet)));
});

test("university job-listing pages: doctoral links are read, and German/Swiss PhD posts count as salaried", () => {
  const html = `<html><body><nav><a href="/en/">Home</a><a href="/en/phd-program">PhD program overview</a></nav>
<ul><li><a href="/en/jobs/123">Doctoral Position in Multilingual NLP and Large Language Models</a><span>Department of Computer Science</span></li>
<li><a href="https://inf.ethz.ch/jobs/456">PhD position: Trustworthy machine learning and LLM evaluation</a></li>
<li><a href="/en/jobs/789">Administrative Assistant, Finance Office</a></li></ul></body></html>`;
  const jobs = parseFeed("https://inf.ethz.ch/department/open-positions.html", "ETH Zurich · Computer Science", html);
  assert.deepEqual(jobs.map((job) => job.url), ["https://inf.ethz.ch/en/jobs/123", "https://inf.ethz.ch/jobs/456"]);
  assert.equal(jobs[0].country, "Switzerland");
  const leads = scorePhd(jobs, "feed", "https://inf.ethz.ch/department/open-positions.html", phdSettings({}));
  assert.equal(leads.length, 2);
  assert.ok(leads.every((lead) => lead.visaSignal === "Funded"));
});
