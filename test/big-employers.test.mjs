import assert from "node:assert/strict";
import test from "node:test";
import { detectBoard, normalizeCountry, parseBoard, relativePosted, searchBoard, searchUrl, SUGGESTED_BOARDS, PROVIDERS } from "../lib/job-sources.ts";
import { radarSettings, scoreJobs } from "../lib/radar.ts";

test("big-employer career links are detected", () => {
  assert.deepEqual(detectBoard("https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite"), { provider: "workday", slug: "nvidia.wd5/NVIDIAExternalCareerSite" });
  assert.deepEqual(detectBoard("https://db.wd3.myworkdayjobs.com/DBWebsite/job/Berlin/Data-Engineer_R123"), { provider: "workday", slug: "db.wd3/DBWebsite" });
  assert.deepEqual(detectBoard("https://jobs.bmwgroup.com/job/M%C3%BCnchen-Senior-AI-Platform-Engineer-(fmx)-BY-80809/1277587801/"), { provider: "successfactors", slug: "jobs.bmwgroup.com", jobId: "1277587801" });
  assert.deepEqual(detectBoard("https://jobs.volkswagen-group.com/cariad/job/Ingolstadt-Senior-Data-Engineer-85053/1286724401/"), { provider: "successfactors", slug: "jobs.volkswagen-group.com/cariad", jobId: "1286724401" });
  assert.deepEqual(detectBoard("https://jobs.sap.com/search/?q=data"), { provider: "successfactors", slug: "jobs.sap.com", jobId: undefined });
  assert.deepEqual(detectBoard("https://jobs.siemens.com/careers?domain=siemens.com&query=ai"), { provider: "eightfold", slug: "jobs.siemens.com|siemens.com" });
  assert.equal(detectBoard("https://www.amazon.jobs/en/jobs/123/data-engineer")?.provider, "amazon");
});

test("search requests: Workday is a JSON POST, the rest are GETs", () => {
  const workday = searchUrl("workday", "nvidia.wd5/NVIDIAExternalCareerSite", "machine learning");
  assert.equal(workday.url, "https://nvidia.wd5.myworkdayjobs.com/wday/cxs/nvidia/NVIDIAExternalCareerSite/jobs");
  assert.equal(workday.init.method, "POST");
  assert.equal(JSON.parse(workday.init.body).searchText, "machine learning");
  assert.match(searchUrl("successfactors", "jobs.volkswagen-group.com/Audi", "data").url, /^https:\/\/jobs\.volkswagen-group\.com\/Audi\/search\/\?q=data/);
  assert.match(searchUrl("eightfold", "jobs.infineon.com|infineon.com", "ai").url, /^https:\/\/jobs\.infineon\.com\/api\/apply\/v2\/jobs\?domain=infineon\.com&query=ai/);
  assert.match(searchUrl("amazon", "amazon", "data engineer").url, /normalized_country_code%5B%5D=DEU/);
});

test("country codes at the end of a location", () => {
  assert.equal(normalizeCountry("", "Walldorf, BW, DE"), "Germany");
  assert.equal(normalizeCountry("", "Amsterdam, NH, NLD"), "Netherlands");
  assert.equal(normalizeCountry("", "Dover, DE, US"), "United States");
});

test("big-employer parsers", () => {
  const now = Date.parse("2026-12-20T00:00:00Z");
  assert.equal(relativePosted("Posted 3 Days Ago", now), "2026-12-17T00:00:00.000Z");
  assert.equal(relativePosted("Posted Today", now), "2026-12-20T00:00:00.000Z");

  const workday = parseBoard("workday", "db.wd3/DBWebsite", "Deutsche Bank", JSON.stringify({ total: 2, jobPostings: [
    { title: "Senior Data Engineer", externalPath: "/job/Berlin/Senior-Data-Engineer_R1", locationsText: "Berlin", postedOn: "Posted Today", bulletFields: ["R1"] },
    { title: "ML Engineer", externalPath: "/job/Frankfurt/ML-Engineer_R2", locationsText: "2 Locations", postedOn: "Posted 30+ Days Ago", bulletFields: ["R2"] },
  ] }));
  assert.equal(workday.length, 2);
  assert.equal(workday[0].country, "Germany");
  assert.equal(workday[0].url, "https://db.wd3.myworkdayjobs.com/DBWebsite/job/Berlin/Senior-Data-Engineer_R1");
  assert.equal(workday[1].country, "Germany");
  assert.match(workday[1].location, /more/);

  const html = `<table><tr class="data-row"><td><span class="jobTitle hidden-phone"><a href="/job/Walldorf-Senior-AI-Engineer-BW-69190/1234567801/" class="jobTitle-link">Senior AI Engineer</a></span></td>
    <td><span class="jobLocation"> Walldorf, BW, DE, 69190 </span></td><td><span class="jobDate">Dec 18, 2026</span></td></tr>
    <tr class="data-row"><td><a href="/job/Dublin-Data-Scientist/1234567802/" class="jobTitle-link">Data Scientist</a></td><td></td></tr></table>`;
  const sf = parseBoard("successfactors", "jobs.sap.com", "SAP", html);
  assert.equal(sf.length, 2);
  assert.deepEqual([sf[0].title, sf[0].country, sf[0].url], ["Senior AI Engineer", "Germany", "https://jobs.sap.com/job/Walldorf-Senior-AI-Engineer-BW-69190/1234567801/"]);
  assert.equal(sf[1].country, "Ireland");

  const eightfold = parseBoard("eightfold", "jobs.siemens.com|siemens.com", "Siemens", JSON.stringify({ positions: [{ id: 563, name: "AI Engineer", location: "Munich, Bavaria, Germany", locations: ["Munich, Bavaria, Germany"], t_create: 1766000000, canonicalPositionUrl: "https://jobs.siemens.com/careers/job/563" }] }));
  assert.deepEqual([eightfold[0].title, eightfold[0].country, eightfold[0].url], ["AI Engineer", "Germany", "https://jobs.siemens.com/careers/job/563"]);

  const amazon = parseBoard("amazon", "amazon", "Amazon / AWS", JSON.stringify({ jobs: [{ id_icims: "300", title: "Data Engineer, AWS", normalized_location: "Berlin, BE, DEU", country_code: "DEU", job_path: "/en/jobs/300/data-engineer", posted_date: "December 18, 2026", basic_qualifications: "Python, SQL, Spark" }] }));
  assert.deepEqual([amazon[0].country, amazon[0].url], ["Germany", "https://www.amazon.jobs/en/jobs/300/data-engineer"]);
});

test("searchBoard runs one search per keyword, merges hits and fetches Workday details", async () => {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, method: init?.method || "GET" });
    if (init?.method === "POST") return JSON.stringify({ jobPostings: [{ title: "ML Engineer", externalPath: "/job/Munich/ML-Engineer_R9", locationsText: "Munich", bulletFields: ["R9"] }] });
    return JSON.stringify({ jobPostingInfo: { location: "Munich", additionalLocations: ["Amsterdam"], jobDescription: "<p>PyTorch, LLM, Python</p>", country: { descriptor: "Germany" } } });
  };
  const jobs = await searchBoard("workday", "nvidia.wd5/NVIDIAExternalCareerSite", "NVIDIA", fetcher, ["machine learning", "data engineer"]);
  assert.equal(jobs.length, 1);
  assert.equal(calls.filter((call) => call.method === "POST").length, 2);
  assert.equal(jobs[0].location, "Munich; Amsterdam");
  assert.match(jobs[0].description, /PyTorch/);
  await assert.rejects(searchBoard("amazon", "amazon", "Amazon", async () => { throw new Error("HTTP 503"); }, ["ai"]), /503/);
});

test("'Anywhere in Europe' keeps any European country", () => {
  const jobs = [
    { externalId: "1", company: "X", title: "Senior Machine Learning Engineer", location: "Madrid", country: "Spain", url: "https://x", postedAt: "", description: "Python PyTorch LLM RAG MLOps machine learning" },
    { externalId: "2", company: "X", title: "Senior Machine Learning Engineer", location: "Seattle", country: "United States", url: "https://x", postedAt: "", description: "Python PyTorch LLM RAG MLOps machine learning" },
  ];
  const kept = scoreJobs(jobs, "workday", "x", radarSettings({ countries: ["Europe"], minScore: 0 }));
  assert.deepEqual(kept.map((lead) => lead.country), ["Spain"]);
});

test("suggested boards are valid and grouped", () => {
  for (const board of SUGGESTED_BOARDS) assert.ok(PROVIDERS.includes(board.provider) && board.slug && board.group, board.company);
  for (const name of ["SAP", "BMW Group", "Audi", "Siemens", "Microsoft", "Amazon / AWS", "NVIDIA"]) assert.ok(SUGGESTED_BOARDS.some((board) => board.company === name), name);
  assert.equal(new Set(SUGGESTED_BOARDS.map((board) => `${board.provider}:${board.slug}`.toLowerCase())).size, SUGGESTED_BOARDS.length);
});

test("Eightfold falls back to the PCSX search API when v2 is refused", async () => {
  const urls = [];
  const fetcher = async (url) => {
    urls.push(url);
    if (url.includes("/api/apply/v2/")) throw new Error("HTTP 403");
    return JSON.stringify({ status: 200, data: { positions: [{ id: 1970, name: "Applied Scientist", locations: ["Dublin, Ireland"], postedTs: 1766000000, positionUrl: "/careers/job/1970" }] } });
  };
  const jobs = await searchBoard("eightfold", "apply.careers.microsoft.com|microsoft.com", "Microsoft", fetcher, ["ai", "data"]);
  assert.deepEqual([jobs[0].country, jobs[0].url], ["Ireland", "https://apply.careers.microsoft.com/careers/job/1970"]);
  assert.equal(urls.filter((url) => url.includes("/api/pcsx/search")).length, 2);
});

test("a Greenhouse body cut off mid-stream falls back to the compact listing", async () => {
  const { fetchBoard } = await import("../lib/job-sources.ts");
  const fetcher = async (url) => url.includes("content=true") ? '{"jobs":[{"id":1,"title":"Da' : JSON.stringify({ jobs: [{ id: 1, title: "Data Engineer", location: { name: "Berlin" }, absolute_url: "https://x" }] });
  const jobs = await fetchBoard("greenhouse", "stripe", "Stripe", fetcher);
  assert.equal(jobs[0].country, "Germany");
});

test("cut-off bodies are retried, then large Ashby boards fall back to the compact job list", async () => {
  const { fetchBoard } = await import("../lib/job-sources.ts");
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push(init?.method || "GET");
    if (url.includes("api.ashbyhq.com")) return '{"jobs":[{"id":"1","title":"Da';
    assert.match(JSON.parse(init.body).variables.organizationHostedJobsPageName, /getyourguide/);
    return JSON.stringify({ data: { jobBoard: { jobPostings: [{ id: "a1", title: "Senior Data Scientist", locationName: "Berlin", secondaryLocations: [{ locationName: "Zurich" }] }] } } });
  };
  const jobs = await fetchBoard("ashby", "getyourguide", "GetYourGuide", fetcher);
  assert.deepEqual(calls, ["GET", "GET", "POST"]);
  assert.deepEqual([jobs[0].country, jobs[0].location, jobs[0].url], ["Germany", "Berlin; Zurich", "https://jobs.ashbyhq.com/getyourguide/a1"]);
});

test("Siemens boards use the moved Eightfold host", () => {
  assert.match(searchUrl("eightfold", "jobs.siemens.com|siemens.com", "ai").url, /^https:\/\/siemens\.eightfold\.ai\/api\/apply\/v2\/jobs\?domain=siemens\.com/);
});

test("Eightfold: rate limits are retried after a pause, and the working search API is reused", async () => {
  const urls = [];
  let limited = 1;
  const fetcher = async (url) => {
    urls.push(url);
    if (url.includes("/api/apply/v2/") && url.includes("sort_by")) throw new Error("HTTP 404");
    if (url.includes("/api/pcsx/")) { if (limited-- > 0) throw new Error("HTTP 429"); return JSON.stringify({ data: { positions: [{ id: 1, name: "ML Engineer", locations: ["Munich, Germany"] }] } }); }
    throw new Error("HTTP 404");
  };
  const pauses = [];
  const jobs = await searchBoard("eightfold", "x.eightfold.ai|x.com", "X", fetcher, ["ai", "data", "ml"], async (ms) => { pauses.push(ms); });
  assert.equal(jobs.length, 1);
  assert.equal(urls.filter((url) => url.includes("sort_by=relevance") && url.includes("/v2/")).length, 1);
  assert.ok(pauses.includes(2000));
});
