import { INITIAL_CANDIDATE_PROFILE } from "./candidate-profile";

export type Country = "Germany" | "Ireland";
export type LeadJob = { title: string; company: string; country: Country; location: string; description: string; url: string; source: string; datePosted: string; companyUrl: string; careerUrl?: string; employmentType: string; relevance?: string };
export type CompanyLead = { company: string; country: Country; leads: LeadJob[]; companyUrl: string; careerUrl: string; sources: string[]; relevance?: string; hiringEvidence?: string; fundingEvidence?: string };
export type MatchRole = { title: string; location: string; url: string; source: string; score: number; reason: string; germanRequirement: string; datePosted: string; status: "matched" | "excluded" };
export type CompanyResult = { runId: string; company: string; country: Country; careerUrl: string; glassdoorUrl: string; companyContext: string; roles: MatchRole[]; sources: string[]; exploredAt: string; outcome: string; warning?: string };
export type DiscoveryRun = { runId: string; status: "running" | "complete" | "failed"; startedAt: string; updatedAt: string; processed: number; total: number; phase: string; estimateSeconds: number; candidates: CompanyLead[]; sourceNotes: string[]; warning?: string; error?: string };

type CandidateProfile = typeof INITIAL_CANDIDATE_PROFILE | Record<string, unknown>;

type SearchResponse = { content?: { type?: string; text?: string }[]; stop_reason?: string; usage?: { server_tool_use?: { web_search_requests?: number } } };

function parseSearchJson(content: SearchResponse["content"]): { companies?: Record<string, unknown>[]; jobs?: Record<string, unknown>[] } {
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
              const parsed = JSON.parse(text.slice(start, cursor + 1)) as { companies?: unknown; jobs?: unknown };
              if (parsed && (Array.isArray(parsed.companies) || Array.isArray(parsed.jobs))) return parsed as { companies?: Record<string, unknown>[]; jobs?: Record<string, unknown>[] };
            } catch (error) { lastError = error; }
            break;
          }
        }
      }
    }
  }
  if (lastError instanceof Error) throw lastError;
  throw new Error("Claude web search returned no JSON object containing a companies array");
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

function companyKey(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").replace(/\b(gmbh|ag|se|kgaa|ltd|limited|inc|incorporated|plc|corp|corporation|company|co)\b/g, " ").replace(/\s+/g, " ").trim();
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

function searchPrompt(profile: CandidateProfile, germanyTerms: string[], irelandTerms: string[], knownCompanies: string[]) {
  const p = profile as Record<string, unknown>;
  const countryProfiles = p.countryProfiles as Record<string, unknown> | undefined;
  const germany = countryProfiles?.germany || {};
  const ireland = countryProfiles?.ireland || {};
  return `You are an expert technical talent-market researcher. Find real employers that are likely to hire this candidate in the future or currently. Your deliverable is a shortlist of companies, not a list of job-board postings. You have live web search; you MUST use it. Do not answer from memory or return a search plan.

SEARCH ALLOCATION
- Return a useful discovery batch: aim for 8–12 NEW German employers and 1–3 Irish employers when search evidence supports them. Do not treat the previous shortlist as the whole market. Germany is broad and should normally produce several new names. Ireland is deliberately stricter: include only exceptional, direct profile fits.
- Germany role families: ${germanyTerms.join(", ")}. Ireland role families: ${irelandTerms.join(", ")}.
- Never return any company in this previously discovered list: ${JSON.stringify(knownCompanies.slice(0, 250))}. Find different employers. If a company has multiple subsidiaries or aliases, treat it as already discovered when it is clearly the same parent company.
- If early results are all known companies, continue with different role families, sectors, and German cities. Search beyond Berlin/Munich for Hamburg, Cologne, Frankfurt, Stuttgart, Heidelberg, Dresden, and remote-first teams. Explore AI/LLM startups, applied AI product companies, industrial/health/commerce AI, and data-platform employers.
- Choose research sites yourself; there is no domain allowlist or required website. Search company careers sites, job boards, professional networks, Glassdoor, startup/funding directories, accelerator or VC portfolios, and credible business news. Search for employers whose teams, products, and hiring patterns fit the candidate, including funded startups and scaleups. Funding is a useful prioritization signal, not a requirement. Established employers are also eligible. Do not require a job-board posting as the entry ticket.

CANDIDATE EVIDENCE
${JSON.stringify({ experienceSummary: p.experienceSummary, achievements: p.achievements, skills: p.skills, education: p.education, certifications: p.certifications, Germany: germany, Ireland: ireland }).slice(0, 11500)}

RESEARCH RULES
1. Prioritize companies with verifiable evidence of hiring relevant technical staff: a current careers page, a current or recent technical vacancy, repeated role openings, or credible expansion signals. A specific live vacancy is useful evidence but is not required to recommend an employer for exploration. A strong product/team fit with a verified company site is enough to keep a prospect when current hiring is unclear; label the hiring signal as unconfirmed rather than dropping the prospect. State clearly when a company is a promising fit rather than confirmed to be hiring now.
2. Match the profile to company product, teams, technical stack, and hiring evidence: applied AI/LLM/NLP/ML research engineering; Python/PyTorch; Spark, BigQuery, Airflow/Cloud Composer; regulated-data governance/lineage; production healthcare software/data; or closely related engineering. Treat a weakly adjacent employer as lower confidence and explain the link. Ireland requires an unusually direct fit.
3. Germany only: skip employers whose relevant roles clearly require C1/C2/native German. English-first teams and roles with German unstated or up to B2 are suitable. Candidate availability is March 2027; do not reject an employer because one current vacancy starts sooner.
4. Do not include staffing agencies, generic directories, or companies without a credible connection to relevant technical work. Include startups, scaleups, and established employers. For startups, record public funding, accelerator, or growth evidence only when verifiable; never invent funding amounts or dates.
5. Provide official company and careers URLs when verified. Add a short hiring signal, evidence-based profile fit, and source references. If a career URL is not directly found, use the official homepage and leave careers URL empty so the app can find it.
6. Avoid duplicate subsidiaries and company aliases. Do not invent Irish results to hit the limit. Return up to 12 Germany and 3 Ireland.

OUTPUT CONTRACT
Return only the JSON object matching the API's required schema. Include no Markdown fences or prose. Keep each evidence field concise (max 300 characters). Include company name, country, official homepage URL, careers URL if found, evidence of hiring or growth, evidence of profile fit, funding evidence if any, and up to three source page URLs as strings. Never claim a live opening or funding if the evidence only supports a likely-fit employer.`;
}

const SEARCH_OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    companies: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" }, country: { type: "string", enum: ["Germany", "Ireland"] }, companyUrl: { type: "string" }, careerUrl: { type: "string" },
          hiringEvidence: { type: "string" }, relevance: { type: "string" }, fundingEvidence: { type: "string" }, sources: { type: "array", items: { type: "string" } },
        },
        required: ["name", "country", "companyUrl", "careerUrl", "hiringEvidence", "relevance", "fundingEvidence", "sources"],
        additionalProperties: false,
      },
    },
  },
  required: ["companies"], additionalProperties: false,
};

async function claudeSearchCompanies(profile: CandidateProfile, germanyTerms: string[], irelandTerms: string[], knownCompanies: string[]) {
  const key = process.env.CLAUDE_API_KEY || "";
  if (!key) throw new Error("Claude API key is not configured");
  const messages: { role: "user" | "assistant"; content: unknown }[] = [{ role: "user", content: searchPrompt(profile, germanyTerms, irelandTerms, knownCompanies) }];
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
  const candidates: CompanyLead[] = [];
  const returnedCount = (parsed.companies || []).length;
  let rejected = 0;
  let repeats = 0;
  for (const entry of parsed.companies || []) {
    const country = entry.country === "Ireland" ? "Ireland" : entry.country === "Germany" ? "Germany" : null;
    const company = plain(entry.name);
    const key = companyKey(company);
    const companyUrl = /^https:\/\//i.test(String(entry.companyUrl || "")) ? absoluteUrl(String(entry.companyUrl), String(entry.companyUrl)) : "";
    const careerUrl = /^https:\/\//i.test(String(entry.careerUrl || "")) ? absoluteUrl(String(entry.careerUrl), String(entry.careerUrl)) : "";
    if (!country || !company || (!companyUrl && !careerUrl)) { rejected += 1; continue; }
    if (knownCompanies.some((known) => companyKey(known) === key)) { repeats += 1; continue; }
    const sources = Array.isArray(entry.sources) ? entry.sources.map(plain).filter(Boolean).slice(0, 5) : [];
    candidates.push({ company, country, leads: [], companyUrl, careerUrl, sources, relevance: plain(entry.relevance), hiringEvidence: plain(entry.hiringEvidence), fundingEvidence: plain(entry.fundingEvidence) });
  }
  const unique = new Map<string, CompanyLead>();
  for (const candidate of candidates) unique.set(companyKey(candidate.company), candidate);
  const germany = [...unique.values()].filter((item) => item.country === "Germany").slice(0, 12);
  const ireland = [...unique.values()].filter((item) => item.country === "Ireland").slice(0, 3);
  const result = [...germany, ...ireland];
  const notes = [`Claude employer search: ${searchesUsed} web searches; Claude returned ${returnedCount} candidates; ${result.length} new companies accepted (${germany.length} Germany, ${ireland.length} Ireland)${repeats ? `; ${repeats} previously discovered companies removed` : ""}${rejected ? `; ${rejected} skipped for missing verified company/careers links` : ""}.`];
  if (returnedCount === 0) notes.push("Claude returned an empty employer list; deduplication did not remove candidates. This is a search miss, not evidence that no suitable employers exist.");
  if (!result.length) notes.push("No employer candidates returned; this run did not establish that no suitable employers exist.");
  return { candidates: result, notes };
}

function roleTerms(profile: CandidateProfile) {
  const terms = (profile as { searchTerms?: unknown }).searchTerms;
  return Array.isArray(terms) ? terms.map(String) : ["AI engineer", "data engineer", "machine learning engineer"];
}

export async function discoverCompanyLeads(profile: CandidateProfile, previouslyDiscovered: string[] = []) {
  const terms = roleTerms(profile);
  const germanyTerms = terms.slice(0, 6);
  const irelandTerms = [...new Set(terms.filter((term) => /applied ai|ai engineer|llm|nlp|machine learning|research engineer|data engineer/i.test(term)))].slice(0, 4);
  if (!irelandTerms.length) irelandTerms.push(terms[0] || "AI engineer");
  const sourceNotes: string[] = [];
  try {
    const liveSearch = await claudeSearchCompanies(profile, germanyTerms, irelandTerms, previouslyDiscovered);
    sourceNotes.push(...liveSearch.notes);
    return { candidates: liveSearch.candidates, sourceNotes };
  } catch (error) {
    const note = error instanceof Error ? error.message.slice(0, 180) : "unknown search error";
    sourceNotes.push(`Claude employer search unavailable: ${note}. No company list was generated.`);
    console.warn("Claude employer search failed", { error: note });
    return { candidates: [], sourceNotes };
  }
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
  const companyContext = [
    candidate.relevance ? `Profile fit: ${candidate.relevance}` : "",
    candidate.hiringEvidence ? `Hiring signal: ${candidate.hiringEvidence}` : "",
    candidate.fundingEvidence ? `Funding/growth: ${candidate.fundingEvidence}` : "",
    explored.companyContext || "Glassdoor profile and reviews: open the linked Glassdoor search.",
  ].filter(Boolean).join(" · ");
  return { runId, company: candidate.company, country: candidate.country, careerUrl: explored.careerUrl, glassdoorUrl: explored.glassdoorUrl, companyContext, roles, sources: candidate.sources, exploredAt: new Date().toISOString(), outcome: filtered.length ? `${filtered.length} probable full-time role${filtered.length === 1 ? "" : "s"}` : "Explored; no strong full-time matches found", warning: assessment.warning };
}

export { INITIAL_CANDIDATE_PROFILE };
