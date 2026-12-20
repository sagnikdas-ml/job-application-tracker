import assert from "node:assert/strict";
import test from "node:test";
import { companyFromHeadline, findEmails, fundingDetails, lookupStartup, parseAmount, parseFundingFeed, parseRound } from "../lib/funding.ts";
import { runScan } from "../lib/scan-run.ts";

const NOW = Date.parse("2026-12-20T12:00:00Z");

test("amounts, rounds and company names from headlines", () => {
  assert.deepEqual(parseAmount("raises €12 million"), { label: "€12M", eur: 12_000_000 });
  assert.equal(parseAmount("secures $5M seed")?.label, "€4.6M");
  assert.equal(parseAmount("sammelt 1,5 Millionen Euro ein")?.label, "€1.5M");
  assert.equal(parseAmount("bekommt 2 Mio. Euro")?.label, "€2M");
  assert.equal(parseAmount("hires 12 people"), null);
  assert.equal(parseRound("closes Series A round"), "Series A");
  assert.equal(parseRound("Seed-Runde"), "Seed");
  assert.equal(parseRound("pre-seed funding"), "Pre-seed");
  assert.equal(companyFromHeadline("Berlin-based AI startup Parloa raises €110 million Series C"), "Parloa");
  assert.equal(companyFromHeadline("YC-backed LATO raises €4.28 million to automate due diligence"), "LATO");
  assert.equal(companyFromHeadline("Munich's Langdock secures €3M"), "Langdock");
  assert.equal(companyFromHeadline("#Exklusiv - Kertos sammelt 14 Millionen ein"), "Kertos");
  assert.equal(companyFromHeadline("Investoren pumpen 5 Millionen in Tacto"), "Tacto");
  assert.equal(companyFromHeadline("Black Forest Labs raises $300M - TechCrunch"), "Black Forest Labs");
});

const feed = `<rss><channel>
<item><title>Berlin-based AI startup Foobar raises €12 million Series A to build LLM agents</title><link>https://www.eu-startups.com/2026/12/foobar</link><pubDate>Thu, 17 Dec 2026 08:00:00 +0000</pubDate>
<content:encoded><![CDATA[<p><a href="https://www.linkedin.com/company/foobar">LinkedIn</a> <a href="https://foobar.ai/">Foobar</a>, a Berlin startup, raised a Series A.</p>]]></content:encoded></item>
<item><title>Paris-based Baz raises €20 million</title><link>https://www.eu-startups.com/2026/12/baz</link><pubDate>Thu, 17 Dec 2026 08:00:00 +0000</pubDate><description>French startup.</description></item>
<item><title>#Wochenrückblick - Foo +++ Bar +++ 5 Millionen</title><link>https://x/1</link><pubDate>Thu, 17 Dec 2026 08:00:00 +0000</pubDate></item>
<item><title>Logistics firm Qux secures €8M seed</title><link>https://x/2</link><pubDate>Tue, 01 Jan 2025 08:00:00 +0000</pubDate></item>
<item><title>Foobar raises €12 million (repeat)</title><link>https://x/3</link><pubDate>Mon, 14 Dec 2026 08:00:00 +0000</pubDate></item>
</channel></rss>`;

test("German rounds are read from a Germany feed; foreign, old and digest items are skipped", () => {
  const rounds = parseFundingFeed("https://www.eu-startups.com/category/germany-startups/feed/", "EU-Startups · Germany", feed, undefined, NOW);
  assert.deepEqual(rounds.map((round) => round.company), ["Foobar"]);
  const [round] = rounds;
  assert.equal(round.id, "fund:foobar");
  assert.equal(round.location, "Berlin");
  assert.equal(round.url, "https://www.eu-startups.com/2026/12/foobar");
  const details = fundingDetails(round.snippet);
  assert.deepEqual([details.amount, details.round, details.website, details.ai], ["€12M", "Series A", "https://foobar.ai", true]);
});

test("general feeds need a German clue", () => {
  const body = `<rss><channel>
<item><title>Hamburg's Lumen raises €6M seed for AI analytics</title><link>https://n/1</link><pubDate>Fri, 18 Dec 2026 08:00:00 +0000</pubDate></item>
<item><title>Nordic startup Vind raises €6M</title><link>https://n/2</link><pubDate>Fri, 18 Dec 2026 08:00:00 +0000</pubDate></item>
<item><title>Tacto sammelt 50 Millionen Euro ein - Handelsblatt</title><link>https://n/3</link><pubDate>Fri, 18 Dec 2026 08:00:00 +0000</pubDate><description>Das Münchner Startup Tacto erhält eine Series B.</description></item>
</channel></rss>`;
  const rounds = parseFundingFeed("https://news.google.com/rss/search?q=x&hl=en-US&gl=US", "Google News", body, undefined, NOW);
  assert.deepEqual(rounds.map((round) => [round.company, round.location]).sort(), [["Lumen", "Hamburg"], ["Tacto", "Munich"]]);
});

test("emails are ranked for job seekers and junk is dropped", () => {
  const html = `<a href="mailto:privacy@foobar.ai">x</a> hello@foobar.ai jobs [at] foobar.ai logo@2x.png <a href="mailto:anna@foobar.ai">`;
  assert.deepEqual(findEmails(html, "foobar.ai"), ["jobs@foobar.ai", "hello@foobar.ai", "anna@foobar.ai"]);
});

test("lookup finds the website, job board, careers page and Impressum emails", async () => {
  const pages = {
    "https://foobar.ai": `<a href="/careers">Careers</a><a href="/impressum">Impressum</a>`,
    "https://foobar.ai/careers": `<a href="https://jobs.ashbyhq.com/foobar">Open roles</a>`,
    "https://foobar.ai/impressum": `Foobar GmbH, Berlin. E-Mail: hello@foobar.ai`,
    "https://api.ashbyhq.com/posting-api/job-board/foobar?includeCompensation=true": JSON.stringify({ jobs: [{ id: "1", title: "ML Engineer", location: "Berlin", jobUrl: "https://jobs.ashbyhq.com/foobar/1", descriptionPlain: "x" }, { id: "2", title: "Data Engineer", location: "Berlin", jobUrl: "https://jobs.ashbyhq.com/foobar/2", descriptionPlain: "x" }] }),
  };
  const fetcher = async (url) => { if (url in pages) return pages[url]; throw new Error("HTTP 404"); };
  const contact = await lookupStartup("Foobar", "https://foobar.ai", fetcher);
  assert.equal(contact.website, "https://foobar.ai");
  assert.equal(contact.careersUrl, "https://foobar.ai/careers");
  assert.deepEqual(contact.emails, ["hello@foobar.ai"]);
  assert.deepEqual(contact.board, { provider: "ashby", slug: "foobar", jobs: 2 });
});

test("the Funding page's scan reads only the news feeds, saves rounds and looks the new startups up", async () => {
  const calls = [];
  const posts = [];
  const fetcher = async (url) => { calls.push(url); if (url.includes("eu-startups")) return feed; throw new Error("HTTP 404"); };
  const post = async (body) => { posts.push(body); return { newLeads: body.leads?.length || 0 }; };
  const radar = {
    boards: [{ id: "greenhouse:acme", company: "Acme", provider: "greenhouse", slug: "acme", enabled: true, lastScannedAt: "" }],
    settings: {}, fundingFeeds: [{ id: "fundfeed:x", company: "EU-Startups · Germany", provider: "fundfeed", slug: "https://www.eu-startups.com/category/germany-startups/feed/", enabled: true, lastScannedAt: "" }],
    funding: { months: 120 }, fundingContacts: {},
  };
  const report = await runScan(radar, fetcher, post, undefined, "funding");
  assert.ok(!calls.some((url) => url.includes("greenhouse.io/v1/boards/acme")), "company boards are not scanned");
  const saved = posts.filter((body) => body.action === "saveBoardScan").flatMap((body) => body.leads);
  assert.ok(saved.some((lead) => lead.id === "fund:foobar"));
  assert.ok(posts.some((body) => body.action === "saveFundingContact" && body.id === "fund:foobar"));
  assert.equal(report.feedsScanned, 1);
});
