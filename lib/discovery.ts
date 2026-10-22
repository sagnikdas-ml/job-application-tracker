import { INITIAL_CANDIDATE_PROFILE } from "./candidate-profile";

export type Country = "Germany" | "Ireland";
export type LeadJob = { title: string; company: string; country: Country; location: string; description: string; url: string; source: string; datePosted: string; companyUrl: string; careerUrl?: string; employmentType: string; relevance?: string };
export type CompanyLead = { company: string; country: Country; leads: LeadJob[]; companyUrl: string; careerUrl: string; sources: string[] };
export type MatchRole = { title: string; location: string; url: string; source: string; score: number; reason: string; germanRequirement: string; datePosted: string; status: "matched" | "excluded" };
export type CompanyResult = { runId: string; company: string; country: Country; careerUrl: string; glassdoorUrl: string; companyContext: string; roles: MatchRole[]; sources: string[]; exploredAt: string; outcome: string; warning?: string };
export type DiscoveryRun = { runId: string; status: "running" | "complete" | "failed"; startedAt: string; updatedAt: string; processed: number; total: number; phase: string; estimateSeconds: number; candidates: CompanyLead[]; sourceNotes: string[]; warning?: string; error?: string };

type CandidateProfile = typeof INITIAL_CANDIDATE_PROFILE | Record<string, unknown>;

const SOURCES: { country: Country; name: string; url: (term: string) => string }[] = [
  { country: "Germany", name: "Indeed Germany", url: (term) => `https://de.indeed.com/jobs?q=${encodeURIComponent(term)}&l=Germany` },
  { country: "Germany", name: "Glassdoor Germany", url: (term) => `https://www.glassdoor.com/Job/germany-${term.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-jobs-SRCH_IL.0,7_IN96_KO8,30.htm` },
  { country: "Germany", name: "StepStone", url: (term) => `https://www.stepstone.de/jobs/${encodeURIComponent(term.toLowerCase().replace(/\s+/g, "-"))}/in-deutschland` },
  { country: "Ireland", name: "JobsIreland", url: (term) => `https://jobsireland.ie/en-US/browse-jobs?CareerlevelId=-1&ContractTypeId=&NaceCode=-1&RemoteOrBlendedJobType=-1&VacancyTypeId=0&keyWord=${encodeURIComponent(term)}&location=&page=1&pageSize=100&vacancyId=-1` },
  { country: "Ireland", name: "IrishJobs", url: (term) => `https://www.irishjobs.ie/jobs/${encodeURIComponent(term.toLowerCase().replace(/\s+/g, "-"))}` },
  { country: "Ireland", name: "Jobs.ie", url: (term) => `https://www.jobs.ie/jobs/${encodeURIComponent(term.toLowerCase().replace(/\s+/g, "-"))}` },
  { country: "Ireland", name: "Glassdoor Ireland", url: (term) => `https://www.glassdoor.com/Job/ireland-${term.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-jobs-SRCH_IL.0,7_IN70_KO8,30.htm` },
];

type SourceResult = { jobs: LeadJob[]; label: string };
type SearchResponse = { content?: { type?: string; text?: string }[]; stop_reason?: string; usage?: { server_tool_use?: { web_search_requests?: number } } };

function parseSearchJson(content: SearchResponse["content"]): { jobs?: Record<string, unknown>[] } {
  let lastError: unknown;
  for (const block of content || []) {
    if (block.type !== "text" || !block.text) continue;
    const text = block.text;
    for (let start = text.indexOf("{"); start >= 0; start = text.indexOf("{", start + 1)) {
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let cursor = start; cursor < text.length; cursor += 1) {
        const char = text[cursor];
        if (inString) {
          if (escaped) escaped = false;
          else if (char === "\\") escaped = true;
          else if (char === '"') inString = false;
          continue;
        }
        if (char === '"') inString = true;
        else if (char === "{") depth += 1;
        else if (char === "}") {
          depth -= 1;
          if (depth === 0) {
            try {
              const parsed = JSON.parse(text.slice(start, cursor + 1)) as { jobs?: unknown };
              if (parsed && Array.isArray(parsed.jobs)) return parsed as { jobs?: Record<string, unknown>[] };
            } catch (error) { lastError = error; }
            break;
          }
        }
      }
    }
  }
  if (lastError instanceof Error) throw lastError;
  throw new Error("Claude web search returned no JSON object containing a jobs array");
}

function abortAfter(ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { controller, done: () => clearTimeout(timer) };
}

async function fetchText(url: string, headers: HeadersInit = {}, timeoutMs = 7000) {
  const timeout = abortAfter(timeoutMs);
  try {
    const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; JobTracker/1.0)", ...headers }, signal: timeout.controller.signal, redirect: "follow", cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } finally { timeout.done(); }
}

function plain(value: unknown) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&#x([\da-f]+);/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16))).replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code))).replace(/\s+/g, " ").trim();
}

function asArray(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(asArray);
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    if (object["@type"] === "JobPosting" || (Array.isArray(object["@type"]) && object["@type"].includes("JobPosting"))) return [object];
    if (object["@graph"]) return asArray(object["@graph"]);
    if (object.itemListElement) return asArray(object.itemListElement);
    return Object.values(object).flatMap((entry) => entry && typeof entry === "object" ? asArray(entry) : []);
  }
  return [];
}

function organizationName(value: unknown) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  const object = value as Record<string, unknown>;
  return String(object.name || object.legalName || "");
}

function companyWebsite(value: unknown) {
  if (typeof value === "string" && /^https?:\/\//i.test(value)) return absoluteUrl(value, value);
  if (!value || typeof value !== "object") return "";
  const object = value as Record<string, unknown>;
  const links = Array.isArray(object.sameAs) ? object.sameAs : [object.sameAs];
  return absoluteUrl(String(object.url || links.find((link) => typeof link === "string" && /^https?:\/\//i.test(link)) || ""), "https://invalid.example");
}

function locationText(value: unknown): string {
  if (Array.isArray(value)) return value.map(locationText).filter(Boolean).join(" · ");
  if (!value || typeof value !== "object") return plain(value);
  const object = value as Record<string, unknown>;
  const address = (object.address || object) as Record<string, unknown>;
  return [address.addressLocality, address.addressRegion, address.addressCountry].map(plain).filter(Boolean).join(", ");
}

function extractJobs(html: string, source: string, country: Country, baseUrl: string): LeadJob[] {
  const jobs: LeadJob[] = [];
  const scriptPattern = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(scriptPattern)) {
    try {
      const parsed = JSON.parse(match[1]);
      for (const job of asArray(parsed)) {
        const company = organizationName(job.hiringOrganization);
        const url = String(job.url || job.sameAs || "");
        if (!job.title || !company || !url) continue;
        jobs.push({ title: plain(job.title), company: plain(company), country, location: locationText(job.jobLocation), description: plain(job.description).slice(0, 5000), url: absoluteUrl(url, baseUrl), source, datePosted: String(job.datePosted || ""), companyUrl: companyWebsite(job.hiringOrganization), employmentType: plain(job.employmentType) });
      }
    } catch { /* Search pages often contain non-JSON analytics blocks. */ }
  }
  return jobs;
}

function absoluteUrl(value: string, base: string) {
  try {
    const url = new URL(value, base);
    if (url.protocol !== "https:" || /^(localhost|.*\.local|127\.|10\.|192\.168\.|169\.254\.)/i.test(url.hostname) || /^\[(::1|fc|fd|fe80)/i.test(url.hostname)) return "";
    const private172 = url.hostname.match(/^172\.(\d+)\./);
    if (private172 && Number(private172[1]) >= 16 && Number(private172[1]) <= 31) return "";
    return url.toString();
  } catch { return ""; }
}

async function searchBundesagentur(term: string): Promise<LeadJob[]> {
  const url = new URL("https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v6/jobs");
  url.searchParams.set("was", `${term} Vollzeit`);
  url.searchParams.set("wo", "Deutschland");
  url.searchParams.set("size", "50");
  url.searchParams.set("page", "1");
  url.searchParams.set("angebotsart", "1");
  url.searchParams.set("arbeitszeit", "vz");
  const text = await fetchText(url.toString(), { "X-API-Key": "jobboerse-jobsuche", Accept: "application/json" });
  const data = JSON.parse(text) as { stellenangebote?: Record<string, unknown>[]; jobs?: Record<string, unknown>[]; maxErgebnisse?: number };
  const records = data.stellenangebote || data.jobs || [];
  return records.map((job) => {
    const place = (job.arbeitsort || {}) as Record<string, unknown>;
    return {
      title: plain(job.titel), company: plain(job.arbeitgeber || job.arbeitgeberKurzname), country: "Germany" as const,
      location: [place.ort, place.region].map(plain).filter(Boolean).join(", "),
      description: plain(job.stellenbeschreibung || job.beruf), employmentType: plain(job.arbeitszeit || job.arbeitszeitmodell),
      url: String(job.externeUrl || job.url || (job.refnr || job.referenznummer ? `https://www.arbeitsagentur.de/jobsuche/jobdetail/${encodeURIComponent(String(job.refnr || job.referenznummer))}` : "")),
      source: "Bundesagentur für Arbeit", datePosted: String(job.aktuelleVeroeffentlichungsdatum || ""), companyUrl: ""
    };
  }).filter((job) => job.title && job.company && job.url);
}

async function searchArbeitnow(terms: string[]): Promise<LeadJob[]> {
  const data = JSON.parse(await fetchText("https://www.arbeitnow.com/api/job-board-api", { Accept: "application/json" }, 10000)) as { data?: Record<string, unknown>[] };
  const wanted = terms.map((term) => term.toLowerCase()).filter(Boolean);
  return (data.data || []).flatMap((entry) => {
    const title = plain(entry.title);
    const description = plain(entry.description).slice(0, 5000);
    const location = plain(entry.location);
    const searchable = `${title} ${description} ${Array.isArray(entry.tags) ? entry.tags.join(" ") : ""}`.toLowerCase();
    if (!wanted.some((term) => searchable.includes(term.toLowerCase()))) return [];
    if (location && !/germany|deutschland|berlin|munich|münchen|hamburg|frankfurt|cologne|köln|bonn|stuttgart|düsseldorf|dresden|leipzig|remote/i.test(location)) return [];
    return [{
      title, company: plain(entry.company_name), country: "Germany" as const, location, description,
      url: absoluteUrl(String(entry.url || ""), "https://www.arbeitnow.com"), source: "Arbeitnow",
      datePosted: entry.created_at ? new Date(Number(entry.created_at) * 1000).toISOString() : "", companyUrl: "",
      employmentType: Array.isArray(entry.job_types) ? entry.job_types.map(plain).join(" ") : plain(entry.job_types),
    }].filter((job) => job.title && job.company && job.url);
  });
}

function searchPrompt(profile: CandidateProfile, germanyTerms: string[], irelandTerms: string[]) {
  const p = profile as Record<string, unknown>;
  const countryProfiles = p.countryProfiles as Record<string, unknown> | undefined;
  const germany = countryProfiles?.germany || {};
  const ireland = countryProfiles?.ireland || {};
  return `You are a senior technical recruiter and evidence-first job-market researcher. Find current job openings that can identify employers worth exploring for this candidate. You have live web search; you MUST use it. Do not answer from memory and do not return a search plan.

SEARCH ALLOCATION
- Research Germany first and devote about 80% of search effort and results to Germany. Research Ireland with the remaining 20%.
- Germany role families: ${germanyTerms.join(", ")}.
- Ireland role families: ${irelandTerms.join(", ")}. Ireland is deliberately stricter: include only exceptional, direct fits, not generic data/IT roles.
- Choose the search sites yourself based on the country, role family, and candidate profile. There is NO domain allowlist and no requirement to use any named website. Search broadly across suitable job boards, specialist technical boards, professional networks, Glassdoor, local repositories, and company career pages when that helps verify an opening. Use multiple distinct queries, varying role wording, location, and adjacent titles; do not stop after one query or source returns nothing. Prefer direct, current listing pages over snippets and stale reposts. A company careers page is useful as a destination, but it is not a substitute for a job-board or repository lead.

CANDIDATE EVIDENCE
${JSON.stringify({ experienceSummary: p.experienceSummary, achievements: p.achievements, skills: p.skills, education: p.education, certifications: p.certifications, Germany: germany, Ireland: ireland }).slice(0, 11500)}

RESEARCH RULES
1. Return only listings that you can substantiate from a live search result/page. Capture the actual listing URL, employer name, exact title, country/location, job board, and evidence of relevance. Never fabricate a URL, employer, requirement, or job fact. A search result may identify an employer lead when its direct page is inaccessible; preserve its canonical listing URL and mark unstated facts accordingly.
2. Exclude internships, graduate schemes explicitly designated as internships, working-student/Werkstudent roles, part-time roles, freelance/contract-only gigs, and expired/closed listings. Include an opening as an employer lead when it is explicitly full-time OR is a regular salaried professional employee vacancy with no evidence it is part-time. For the latter, set employmentType to exactly "Not stated". These are leads for career-page exploration only; they cannot be presented as confirmed full-time matches until a career-page listing confirms the type. Do not reject a professional vacancy simply because its board omits an employment-type label.
3. Germany: include roles with German requirements up to B2, roles requiring no German, or roles where the German requirement is unstated. Exclude C1/C2/native/fluent German requirements. Candidate availability is March 2027: report any visible start date, but do not discard a potentially useful employer lead just because the current posting starts sooner. Distinguish seniority requirements rather than assuming them.
4. Ireland: include only strong fits for Applied AI/LLM/NLP/ML/research engineering or unusually close data-engineering work that clearly matches the candidate's production data-platform experience. Apply a high bar; return zero rather than padding with weak matches.
5. Relevance means evidence in the job description/title aligns with the candidate's actual work: applied LLM/QLoRA/RAG/NLP research; Python/PyTorch; data pipelines using Spark, BigQuery, Airflow/Cloud Composer; regulated data governance/lineage; production software/healthcare data; or closely related engineering. Treat a merely keyword-adjacent role as a lower-confidence company lead and say why.
6. Search broadly enough to identify employers, but avoid duplicate reposts. Prefer recent open listings and record posting date if visible. Do not claim an application deadline or current status unless visible.
7. For each employer, provide its official company URL and careers URL only when verified. If unavailable, use an empty string. Preserve the board listing URL separately.
8. Return up to 12 Germany and 3 Ireland listings, with approximately an 80/20 result balance when strong Irish fits exist. The limits are caps, not quotas; search for all good fits before stopping. Do not invent Irish results to satisfy a quota. Keep descriptions to 350 characters and relevance notes to 160 characters. Do not ask the candidate questions.

OUTPUT CONTRACT
Return only the JSON object matching the API's required schema. Include no Markdown fences or prose. Keep descriptions to 350 characters and relevance notes to 160 characters.
Every returned job must be either verified full-time or a regular professional employee vacancy whose type is unstated but has no evidence of being part-time; mark the latter "Not stated". Every item needs a valid direct listing URL and credible source. Never label an unverified item full-time.`;
}

const SEARCH_OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    jobs: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" }, company: { type: "string" }, country: { type: "string", enum: ["Germany", "Ireland"] },
          location: { type: "string" }, description: { type: "string" }, url: { type: "string" }, source: { type: "string" },
          datePosted: { type: "string" }, companyUrl: { type: "string" }, careerUrl: { type: "string" }, employmentType: { type: "string" },
          germanRequirement: { type: "string", enum: ["up to B2", "unspecified", "C1+ required"] }, relevance: { type: "string" }, fit: { type: "string", enum: ["strong", "possible"] },
        },
        required: ["title", "company", "country", "location", "description", "url", "source", "datePosted", "companyUrl", "careerUrl", "employmentType", "germanRequirement", "relevance", "fit"],
        additionalProperties: false,
      },
    },
  },
  required: ["jobs"], additionalProperties: false,
};

async function claudeSearchLeads(profile: CandidateProfile, germanyTerms: string[], irelandTerms: string[]) {
  const key = process.env.CLAUDE_API_KEY || "";
  if (!key) throw new Error("Claude API key is not configured");
  const messages: { role: "user" | "assistant"; content: unknown }[] = [{ role: "user", content: searchPrompt(profile, germanyTerms, irelandTerms) }];
  let response: SearchResponse | null = null;
  let searchesUsed = 0;
  for (let turn = 0; turn < 4; turn += 1) {
    // Bound paid live-search usage per on-demand run (roughly 4 Germany / 1 Ireland).
    const remainingSearches = Math.max(0, 5 - searchesUsed);
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001", max_tokens: 3000, messages,
        ...(remainingSearches > 0 ? { tools: [{ type: "web_search_20250305", name: "web_search", max_uses: remainingSearches }] } : {}),
        output_config: { format: { type: "json_schema", schema: SEARCH_OUTPUT_SCHEMA } },
      }),
      signal: AbortSignal.timeout(120000),
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 280);
      throw new Error(`Claude web search returned HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
    }
    response = await res.json() as SearchResponse;
    searchesUsed += response.usage?.server_tool_use?.web_search_requests || 0;
    if (response.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: response.content || [] });
  }
  const parsed = parseSearchJson(response?.content);
  const jobs: LeadJob[] = [];
  const notes: string[] = [];
  const rejected = { missingListingDetails: 0, excludedEmploymentType: 0, germanLevel: 0, irelandFit: 0 };
  for (const entry of parsed.jobs || []) {
    const country = entry.country === "Ireland" ? "Ireland" : entry.country === "Germany" ? "Germany" : null;
    const rawUrl = String(entry.url || "").trim();
    const url = /^https:\/\//i.test(rawUrl) ? absoluteUrl(rawUrl, rawUrl) : "";
    const company = plain(entry.company);
    const title = plain(entry.title);
    const source = plain(entry.source);
    const employmentType = plain(entry.employmentType);
    const evidence = plain(entry.description);
    const fit = String(entry.fit || "").toLowerCase();
    if (!country || !url || !company || !title || !source || !(/full[ -]?time|vollzeit/i.test(employmentType) || /^not stated$/i.test(employmentType))) { rejected.missingListingDetails += 1; continue; }
    // Boards often put unrelated role types in generic page copy. Only the actual title
    // and structured employment-type field should disqualify an employer lead here.
    if (/\b(intern(ship)?|praktikum|werkstudent|working student|studentische hilfskraft|student assistant|part[- ]?time|teilzeit)\b/i.test(`${title} ${employmentType}`)) { rejected.excludedEmploymentType += 1; continue; }
    if (country === "Germany" && /c1\+ required/i.test(String(entry.germanRequirement || ""))) { rejected.germanLevel += 1; continue; }
    if (country === "Ireland" && fit !== "strong") { rejected.irelandFit += 1; continue; }
    const rawCompanyUrl = String(entry.companyUrl || "").trim();
    const rawCareerUrl = String(entry.careerUrl || "").trim();
    const companyUrl = /^https:\/\//i.test(rawCompanyUrl) ? absoluteUrl(rawCompanyUrl, rawCompanyUrl) : "";
    const careerUrl = /^https:\/\//i.test(rawCareerUrl) ? absoluteUrl(rawCareerUrl, rawCareerUrl) : "";
    jobs.push({
      title, company, country, location: plain(entry.location), description: evidence,
      url, source, datePosted: plain(entry.datePosted), companyUrl, careerUrl,
      employmentType, relevance: plain(entry.relevance),
    });
    if (jobs.length >= 30) break;
  }
  const usedSources = [...new Set(jobs.map((job) => job.source))];
  const candidateCount = (parsed.jobs || []).length;
  const rejectionTotal = Object.values(rejected).reduce((sum, count) => sum + count, 0);
  notes.push(`Claude live web search: ${candidateCount} listing candidates from ${searchesUsed} web searches; accepted ${jobs.length} employer leads${usedSources.length ? ` (${usedSources.join(", ")})` : ""}.${rejectionTotal ? ` Filtered ${rejectionTotal}: ${rejected.missingListingDetails} missing listing details/type, ${rejected.excludedEmploymentType} explicitly non-full-time, ${rejected.germanLevel} requiring C1+ German, ${rejected.irelandFit} below Ireland's strong-fit bar.` : ""}`);
  if (jobs.length === 0 && candidateCount === 0) notes.push("Claude returned no listing candidates. This does not mean there are no suitable jobs; the live search may have missed relevant boards or queries.");
  return { jobs, notes };
}

function searchUrl(source: typeof SOURCES[number], term: string) { return source.url(term); }

async function searchPage(source: typeof SOURCES[number], term: string): Promise<LeadJob[]> {
  const url = searchUrl(source, term);
  const html = await fetchText(url);
  return extractJobs(html, source.name, source.country, url);
}

function roleTerms(profile: CandidateProfile) {
  const terms = (profile as { searchTerms?: unknown }).searchTerms;
  return Array.isArray(terms) ? terms.map(String) : ["AI engineer", "data engineer", "machine learning engineer"];
}

export async function discoverCompanyLeads(profile: CandidateProfile) {
  const terms = roleTerms(profile);
  const germanyTerms = terms.slice(0, 6);
  const irelandTerms = [...new Set(terms.filter((term) => /applied ai|ai engineer|llm|nlp|machine learning|research engineer|data engineer/i.test(term)))].slice(0, 4);
  if (!irelandTerms.length) irelandTerms.push(terms[0] || "AI engineer");
  const raw: LeadJob[] = [];
  const sourceNotes: string[] = [];
  try {
    const liveSearch = await claudeSearchLeads(profile, germanyTerms, irelandTerms);
    raw.push(...liveSearch.jobs);
    sourceNotes.push(...liveSearch.notes);
  } catch (error) {
    const note = error instanceof Error ? error.message.slice(0, 180) : "unknown search error";
    sourceNotes.push(`Claude live web search unavailable: ${note}. Used structured board feeds as fallback.`);
    console.warn("Claude live job search failed", { error: note });
  }
  // The live search is the primary researcher. Scrape the legacy fixed feeds only
  // when Claude itself failed; a successful empty answer should be reported honestly
  // and with diagnostics instead of generating 21 unrelated empty-source notes.
  if (!raw.length && sourceNotes.some((note) => note.startsWith("Claude live web search unavailable:"))) {
    const tasks: Promise<SourceResult>[] = [];
    const labels: string[] = [];
    const addSource = (label: string, task: Promise<LeadJob[]>) => {
      labels.push(label);
      tasks.push(task.then((jobs) => ({ jobs, label })));
    };
    addSource("Arbeitnow Germany", searchArbeitnow(germanyTerms));
    for (const term of germanyTerms) {
      addSource(`Bundesagentur: ${term}`, searchBundesagentur(term));
      for (const source of SOURCES.filter((entry) => entry.country === "Germany")) addSource(`${source.name}: ${term}`, searchPage(source, `${term} full-time`));
    }
    for (const term of irelandTerms) for (const source of SOURCES.filter((entry) => entry.country === "Ireland")) addSource(`${source.name}: ${term}`, searchPage(source, `full-time ${term}`));
    const settled = await Promise.allSettled(tasks);
    settled.forEach((result, index) => {
      const label = labels[index] || "Job board";
      if (result.status === "fulfilled") {
        raw.push(...result.value.jobs);
        if (!result.value.jobs.length) sourceNotes.push(`${result.value.label}: no extractable listings returned.`);
      } else {
        const message = result.reason instanceof Error ? result.reason.message : "request failed";
        sourceNotes.push(`${label} unavailable: ${message.slice(0, 160)}`);
        console.warn("Discovery source failed", { source: label, error: message.slice(0, 160) });
      }
    });
  }
  const grouped = new Map<string, CompanyLead>();
  raw.forEach((job) => {
    const key = `${job.country}:${job.company.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;
    if (!job.company || !job.title) return;
    const current = grouped.get(key) || { company: job.company, country: job.country, leads: [], companyUrl: job.companyUrl, careerUrl: job.careerUrl || careerUrlFromPosting(job.url), sources: [] };
    if (current.leads.length < 6 && !current.leads.some((item) => item.url === job.url)) current.leads.push(job);
    if (!current.companyUrl && job.companyUrl) current.companyUrl = job.companyUrl;
    if (!current.careerUrl) current.careerUrl = job.careerUrl || careerUrlFromPosting(job.url);
    if (!current.sources.includes(job.source)) current.sources.push(job.source);
    grouped.set(key, current);
  });
  const germany = [...grouped.values()].filter((item) => item.country === "Germany").slice(0, 32);
  const ireland = [...grouped.values()].filter((item) => item.country === "Ireland").slice(0, 8);
  return { candidates: [...germany, ...ireland], sourceNotes };
}

function careerUrlFromPosting(value: string) {
  try {
    const url = new URL(value);
    if (/jobs\.(lever\.co|ashbyhq\.com)|boards\.greenhouse\.io|job-boards\.greenhouse\.io|jobs\.smartrecruiters\.com/i.test(url.hostname)) return `${url.origin}${url.pathname.split("/").slice(0, 2).join("/")}`;
  } catch { /* not a URL */ }
  return "";
}

function careerLinks(html: string, baseUrl: string) {
  const links: string[] = [];
  const anchor = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(anchor)) {
    const label = plain(match[2]);
    const href = absoluteUrl(match[1], baseUrl);
    if (href && /(career|job|work with us|open position|vacanc|recruit|greenhouse|lever|ashby|smartrecruiters|workday)/i.test(`${label} ${href}`)) links.push(href);
  }
  return [...new Set(links)].slice(0, 12);
}

export async function exploreCareers(candidate: CompanyLead) {
  let pageUrl = candidate.careerUrl || candidate.leads.map((lead) => careerUrlFromPosting(lead.url)).find(Boolean) || "";
  let companyHtml = "";
  if (candidate.companyUrl) {
    try {
      const html = await fetchText(candidate.companyUrl, {}, 6000);
      companyHtml = html;
      const links = careerLinks(html, candidate.companyUrl);
      const ats = links.find((link) => /greenhouse|lever\.co|ashbyhq|smartrecruiters|myworkdayjobs/i.test(link));
      const career = ats || links.find((link) => /career|job|vacanc|work-with-us/i.test(link));
      if (career) pageUrl = career;
      else if (!pageUrl) pageUrl = candidate.companyUrl;
    } catch { /* keep the job-board/ATS link as a useful fallback */ }
  }
  const links = companyHtml ? careerLinks(companyHtml, candidate.companyUrl) : [];
  const jobResults: LeadJob[] = [...candidate.leads];
  for (const link of links) {
    const atsJobs = await fetchAtsJobs(link, candidate.country).catch(() => []);
    jobResults.push(...atsJobs);
  }
  if (pageUrl && jobResults.length <= candidate.leads.length) {
    try {
      const html = await fetchText(pageUrl, {}, 6000);
      jobResults.push(...extractJobs(html, "Company careers site", candidate.country, pageUrl));
      for (const atsUrl of careerLinks(html, pageUrl)) jobResults.push(...await fetchAtsJobs(atsUrl, candidate.country).catch(() => []));
    } catch { /* Source links are still presented even if a portal blocks fetches. */ }
  }
  const glassdoorUrl = `https://www.glassdoor.com/Search/results.htm?keyword=${encodeURIComponent(candidate.company)}`;
  const companyContext = await glassdoorContext(glassdoorUrl).catch(() => "");
  return { careerUrl: pageUrl || candidate.companyUrl || "", glassdoorUrl, companyContext, jobs: uniqueJobs(jobResults) };
}

async function glassdoorContext(url: string) {
  const html = await fetchText(url, {}, 4000);
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const description = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i)?.[1];
  return [plain(title), plain(description)].filter(Boolean).join(" — ").slice(0, 500);
}

function uniqueJobs(jobs: LeadJob[]) {
  const seen = new Set<string>();
  return jobs.filter((job) => {
    const key = job.url || `${job.company}-${job.title}-${job.location}`;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0, 100);
}

async function fetchAtsJobs(urlValue: string, country: Country): Promise<LeadJob[]> {
  let url: URL;
  try { url = new URL(urlValue); } catch { return []; }
  const host = url.hostname.toLowerCase();
  let endpoint = "";
  let source = "Company careers site";
  if (/boards\.greenhouse\.io|job-boards\.greenhouse\.io/.test(host)) {
    const slug = url.pathname.split("/").filter(Boolean)[0];
    if (slug) { endpoint = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`; source = "Greenhouse careers"; }
  } else if (/jobs\.lever\.co/.test(host)) {
    const slug = url.pathname.split("/").filter(Boolean)[0];
    if (slug) { endpoint = `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`; source = "Lever careers"; }
  } else if (/jobs\.ashbyhq\.com/.test(host)) {
    const slug = url.pathname.split("/").filter(Boolean)[0];
    if (slug) { endpoint = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`; source = "Ashby careers"; }
  } else if (/jobs\.smartrecruiters\.com/.test(host)) {
    const slug = url.pathname.split("/").filter(Boolean)[0];
    if (slug) { endpoint = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=100`; source = "SmartRecruiters careers"; }
  }
  if (!endpoint) {
    try { return extractJobs(await fetchText(urlValue, {}, 6000), source, country, urlValue); } catch { return []; }
  }
  try {
    const data = JSON.parse(await fetchText(endpoint, { Accept: "application/json" }, 6000)) as Record<string, unknown> | Record<string, unknown>[];
    const entries = Array.isArray(data) ? data : (data.jobs || data.results || data.content || []) as Record<string, unknown>[];
    return entries.map((job) => {
      const company = organizationName(job.hiringOrganization) || organizationName(job.company) || url.pathname.split("/").filter(Boolean)[0] || "";
      const categories = (job.categories || {}) as Record<string, unknown>;
      const jobAd = typeof job.jobAd === "string" ? job.jobAd : JSON.stringify(job.jobAd || "");
      const postingUrl = job.ref ? `${url.origin}/${url.pathname.split("/").filter(Boolean)[0]}/${job.ref}` : "";
      return { title: plain(job.title || job.text || job.name), company: plain(company), country, location: locationText(job.location || categories.location), description: plain(job.content || job.descriptionPlain || job.description || jobAd).slice(0, 5000), url: absoluteUrl(String(job.absolute_url || job.hostedUrl || job.applyUrl || job.url || postingUrl), endpoint), source, datePosted: String(job.updated_at || job.publishedAt || job.createdAt || job.releasedDate || ""), companyUrl: "", employmentType: plain(job.employmentType || job.commitment || categories.commitment || categories.employmentType) };
    }).filter((job) => job.title && job.url);
  } catch { return []; }
}

function germanLevel(description: string) {
  const clauses = description.toLowerCase().split(/[.;\n]/).filter((clause) => /german|deutsch|deutschkenntnisse|sprache/.test(clause));
  if (!clauses.length) return "unspecified";
  if (clauses.some((clause) => /\b(c1|c2|native|muttersprach|verhandlungssicher|fließend|fliessend)\b/.test(clause))) return "C1+ required";
  if (clauses.some((clause) => /\b(b2|b1|a2|a1)\b/.test(clause))) return "up to B2";
  return "unspecified";
}

function roleExclusion(job: LeadJob, country: Country) {
  const text = `${job.title} ${job.employmentType} ${job.description}`.toLowerCase();
  if (/\b(intern(ship)?|praktikum|working student|werkstudent|studentische hilfskraft|student assistant|working-student)\b/.test(text)) return "Internship or working-student role; full-time roles only.";
  if (/\b(part[- ]time|teilzeit|parttime)\b/.test(text)) return "Part-time role; full-time roles only.";
  if (country === "Germany" && germanLevel(job.description) === "C1+ required") return "Requires C1+ German; maximum target is B2.";
  const typeText = `${job.employmentType} ${job.description}`.toLowerCase().replace(/_/g, "-");
  if (!/\b(full[- ]?time|vollzeit)\b/.test(typeText)) return "Full-time requirement is not stated on the accessible listing.";
  return "";
}

function hardEligible(job: LeadJob, country: Country) {
  return !roleExclusion(job, country);
}

function matchScore(job: LeadJob, profile: CandidateProfile) {
  const description = `${job.title} ${job.description}`.toLowerCase();
  const skills = (profile as { skills?: unknown }).skills;
  const keywords = Array.isArray(skills) ? skills.map(String) : [];
  const matches = keywords.filter((skill) => skill.length > 2 && description.includes(skill.toLowerCase()));
  const titleBoost = /ai|machine learning|llm|nlp|data engineer|research engineer/i.test(job.title) ? 25 : 0;
  const score = Math.min(100, titleBoost + Math.round(matches.length / Math.max(1, Math.min(8, keywords.length)) * 75));
  return { score, matches: matches.slice(0, 8) };
}

async function claudeMatch(profile: CandidateProfile, jobs: LeadJob[], country: Country) {
  const key = process.env.CLAUDE_API_KEY || "";
  const eligible = jobs.filter((job) => hardEligible(job, country));
  if (!key) return { matches: eligible.map((job) => ({ job, ...matchScore(job, profile), reason: "Rules-based match; add a rotated Claude key to enable AI assessment." })), warning: "Claude key is not set; used rules-based matching." };
  const roleInput = eligible.slice(0, 80).map((job, index) => ({ id: index, title: job.title, company: job.company, location: job.location, description: job.description.slice(0, 2600), url: job.url, datePosted: job.datePosted }));
  if (!roleInput.length) return { matches: [], warning: "No roles found on accessible career pages." };
  const prompt = `Assess likely job fit for this candidate. Return only JSON: {"matches":[{"id":number,"score":0-100,"reason":"brief evidence-based sentence","germanRequirement":"B2 or lower|unspecified|C1+ required"}]}. Do not invent qualifications. Only assess jobs explicitly marked full-time; internships, working-student jobs, and part-time roles are excluded. Strong Ireland threshold is 82/100. Germany may include roles with German unspecified or up to B2; C1/C2/native German is excluded. Candidate profile: ${JSON.stringify(profile).slice(0, 14000)}. Roles: ${JSON.stringify(roleInput).slice(0, 95000)}`;
  const request = async (model: string) => {
    const response = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify({ model, max_tokens: 2500, messages: [{ role: "user", content: prompt }] }), signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Claude API returned ${response.status}`);
    const data = await response.json() as { content?: { type?: string; text?: string }[] };
    return data.content?.filter((item) => item.type === "text").map((item) => item.text || "").join("\n") || "";
  };
  let raw = "";
  try { raw = await request("claude-haiku-4-5-20251001"); }
  catch (error) {
    return { matches: eligible.map((job) => ({ job, ...matchScore(job, profile), reason: "Claude was unavailable; rules-based match used." })), warning: error instanceof Error ? `${error.message}; used rules-based matching.` : "Claude was unavailable; used rules-based matching." };
  }
  let parsed: { matches?: { id: number; score: number; reason: string; germanRequirement?: string }[] } | null = null;
  try { parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { parsed = null; }
  if (!parsed || !Array.isArray(parsed.matches)) {
    try { raw = await request("claude-sonnet-4-6"); }
    catch { return { matches: eligible.map((job) => ({ job, ...matchScore(job, profile), reason: "Claude returned invalid output; rules-based match used." })), warning: "Claude output was invalid; used rules-based matching." }; }
    try { parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { parsed = null; }
  }
  if (!parsed || !Array.isArray(parsed.matches)) return { matches: eligible.map((job) => ({ job, ...matchScore(job, profile), reason: "AI response was invalid; rules-based match used." })), warning: "Claude returned invalid structured output; used rules-based matching." };
  return { matches: parsed.matches.filter((item) => roleInput[item.id] && hardEligible(eligible[item.id], country)).map((item) => ({ job: eligible[item.id], score: Math.max(0, Math.min(100, Number(item.score) || 0)), matches: [], reason: plain(item.reason), germanRequirement: item.germanRequirement || germanLevel(eligible[item.id].description) })), warning: "" };
}

export async function processCompany(runId: string, candidate: CompanyLead, profile: CandidateProfile): Promise<CompanyResult & { warning?: string }> {
  const explored = await exploreCareers(candidate);
  const assessment = await claudeMatch(profile, explored.jobs, candidate.country);
  const threshold = candidate.country === "Ireland" ? 82 : 45;
  const assessed = new Map(assessment.matches.map((item) => [item.job.url, item]));
  const roles: MatchRole[] = explored.jobs.map((job) => {
    const exclusion = roleExclusion(job, candidate.country);
    const item = assessed.get(job.url);
    const score = item?.score || 0;
    const matched = !exclusion && Boolean(item) && score >= threshold;
    return { title: job.title, location: job.location, url: job.url, source: job.source, score, reason: exclusion || (matched ? item?.reason || "Profile fit" : item?.reason || "Not enough evidence of fit."), germanRequirement: germanLevel(job.description), datePosted: job.datePosted, status: matched ? "matched" : "excluded" };
  });
  const filtered = roles.filter((role) => role.status === "matched");
  const companyContext = explored.companyContext || `Company lead found via ${candidate.sources.join(", ")}. Glassdoor profile and reviews: open the linked Glassdoor search.`;
  return { runId, company: candidate.company, country: candidate.country, careerUrl: explored.careerUrl, glassdoorUrl: explored.glassdoorUrl, companyContext, roles, sources: candidate.sources, exploredAt: new Date().toISOString(), outcome: filtered.length ? `${filtered.length} probable full-time role${filtered.length === 1 ? "" : "s"}` : "Explored; no strong full-time matches found", warning: assessment.warning };
}

export { INITIAL_CANDIDATE_PROFILE };
