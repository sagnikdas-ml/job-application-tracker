/**
 * Public job sources: applicant-tracking-system (ATS) job boards, two public German job feeds,
 * and single-posting import from a URL. Parsers are pure functions (tested with fixtures);
 * fetchers wrap them with timeouts. Everything runs in the Worker, never in the browser.
 */

export type Provider = "ashby" | "greenhouse" | "lever" | "lever-eu" | "personio" | "recruitee" | "smartrecruiters" | "workable" | "teamtailor" | "workday" | "successfactors" | "eightfold" | "amazon" | "feed";
export const PROVIDERS: Provider[] = ["ashby", "greenhouse", "lever", "lever-eu", "personio", "recruitee", "smartrecruiters", "workable", "teamtailor", "workday", "successfactors", "eightfold", "amazon", "feed"];
/**
 * Large employers (Workday, SAP SuccessFactors, Eightfold, Amazon) list thousands of roles worldwide, so instead of
 * downloading the whole board these providers are searched once per keyword and only the hits are parsed.
 */
export const SEARCH_PROVIDERS: Provider[] = ["workday", "successfactors", "eightfold", "amazon"];
export const DEFAULT_SEARCH_TERMS = ["machine learning", "data engineer", "AI engineer", "data scientist", "MLOps"];
const MAX_SEARCH_TERMS = 8;

export type RawJob = {
  externalId: string;
  company: string;
  title: string;
  location: string;
  country: string;
  url: string;
  postedAt: string;
  description: string;
  remote?: boolean;
  salary?: string;
};

// ---------- text helpers ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", "#39": "'", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß", euro: "€", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…", bull: "•" };
export function decodeEntities(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+\d*);/gi, (entity, code: string) => {
    if (code[0] === "#") { const number = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1)); return Number.isFinite(number) ? String.fromCodePoint(number) : entity; }
    return ENTITIES[code] ?? entity;
  });
}

export function htmlToText(html: string) {
  return decodeEntities(decodeEntities(html || "")
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/?(?:p|div|h[1-6]|li|ul|ol|br|tr|section|article|header|footer)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " "))
    .replace(/[ \t ]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

const COUNTRY_CODES: Record<string, string> = { DE: "Germany", DEU: "Germany", NL: "Netherlands", NLD: "Netherlands", IE: "Ireland", IRL: "Ireland", AT: "Austria", CH: "Switzerland", BE: "Belgium", LU: "Luxembourg", FR: "France", ES: "Spain", PT: "Portugal", IT: "Italy", DK: "Denmark", SE: "Sweden", FI: "Finland", NO: "Norway", PL: "Poland", CZ: "Czechia", GB: "United Kingdom", UK: "United Kingdom", US: "United States", USA: "United States", EE: "Estonia", LT: "Lithuania", LV: "Latvia", RO: "Romania", GR: "Greece", HU: "Hungary" };
const COUNTRY_WORDS: [RegExp, string][] = [
  [/\b(?:germany|deutschland|berlin|munich|münchen|muenchen|hamburg|frankfurt|cologne|köln|stuttgart|nuremberg|nürnberg|düsseldorf|dusseldorf|leipzig|dresden|heidelberg|karlsruhe|walldorf|erlangen|bonn|hannover|mannheim|darmstadt|potsdam|aachen|freiburg|bremen|essen|dortmund|ingolstadt|regensburg|augsburg|tübingen|jena|münster|muenster|wuppertal|weimar|freising|kaiserslautern|bielefeld|bochum|kiel|lübeck|rostock|magdeburg|mainz|wiesbaden|würzburg|göttingen|ulm|garching|paderborn|osnabrück|oldenburg|saarbrücken|braunschweig|wolfsburg|halle|chemnitz|erfurt|kassel|koblenz|trier|konstanz)\b/i, "Germany"],
  [/\b(?:netherlands|nederland|holland|amsterdam|rotterdam|utrecht|eindhoven|the hague|den haag|delft|leiden|groningen|veldhoven|nijmegen)\b/i, "Netherlands"],
  [/\b(?:ireland|dublin|cork|galway|limerick|waterford)\b/i, "Ireland"],
  [/\b(?:austria|österreich|vienna|wien|graz|linz)\b/i, "Austria"], [/\b(?:switzerland|schweiz|zurich|zürich|geneva|basel|lausanne|zug|bern|lucerne|luzern|lugano|winterthur|st\. gallen)\b/i, "Switzerland"],
  [/\b(?:belgium|brussels|antwerp|ghent|leuven)\b/i, "Belgium"], [/\b(?:luxembourg)\b/i, "Luxembourg"], [/\b(?:france|paris|lyon|toulouse|grenoble)\b/i, "France"],
  [/\b(?:spain|madrid|barcelona|valencia)\b/i, "Spain"], [/\b(?:portugal|lisbon|porto)\b/i, "Portugal"], [/\b(?:denmark|copenhagen|aarhus)\b/i, "Denmark"],
  [/\b(?:sweden|stockholm|gothenburg|malmö)\b/i, "Sweden"], [/\b(?:finland|helsinki)\b/i, "Finland"], [/\b(?:poland|warsaw|krakow|kraków|wroclaw|wrocław|gdansk)\b/i, "Poland"],
  [/\b(?:czechia|czech republic|prague|brno)\b/i, "Czechia"], [/\b(?:united kingdom|uk|london|manchester|edinburgh|cambridge|oxford)\b/i, "United Kingdom"],
  [/\b(?:italy|milan|rome|turin)\b/i, "Italy"], [/\b(?:estonia|tallinn)\b/i, "Estonia"],
  [/\b(?:united states|usa|new york|san francisco|seattle|boston|austin|chicago)\b/i, "United States"], [/\b(?:canada|toronto|vancouver|montreal)\b/i, "Canada"], [/\b(?:mexico|méxico|guadalajara|zapopan|monterrey)\b/i, "Mexico"], [/\b(?:india|bangalore|bengaluru|hyderabad|pune|mumbai)\b/i, "India"],
];

export function normalizeCountry(value: string, location = ""): string {
  const raw = (value || "").trim();
  if (raw && COUNTRY_CODES[raw.toUpperCase()]) return COUNTRY_CODES[raw.toUpperCase()];
  // "Walldorf, BW, DE" / "Berlin, BE, DEU": trust a trailing country code (checked from the end, so "Dover, DE, US" stays American).
  for (const token of location.split(/[,;]/).map((part) => part.trim()).reverse()) {
    if (/^[A-Z]{2,3}$/.test(token) && COUNTRY_CODES[token]) return COUNTRY_CODES[token];
    if (token && !/^[A-Z0-9 -]{1,6}$/.test(token)) break;
  }
  for (const [pattern, country] of COUNTRY_WORDS) if (pattern.test(raw) || pattern.test(location)) return country;
  if (/\b(?:remote|anywhere)\b/i.test(`${raw} ${location}`) && /\b(?:eu|europe|emea|cet)\b/i.test(`${raw} ${location}`)) return "Remote (EU)";
  return raw.length > 2 ? raw : "";
}

export const EUROPE = new Set(["Germany", "Netherlands", "Ireland", "Austria", "Switzerland", "Belgium", "Luxembourg", "France", "Spain", "Portugal", "Denmark", "Sweden", "Finland", "Norway", "Poland", "Czechia", "United Kingdom", "Italy", "Estonia", "Lithuania", "Latvia", "Romania", "Greece", "Hungary", "Remote (EU)"]);

// ---------- board detection ----------

export function detectBoard(input: string): { provider: Provider; slug: string; jobId?: string } | null {
  let url: URL;
  try { url = new URL(input.trim()); } catch { return null; }
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);
  if (host === "jobs.ashbyhq.com" && parts[0]) return { provider: "ashby", slug: parts[0], jobId: parts[1] };
  if (/^(?:job-)?boards(?:\.eu)?\.greenhouse\.io$/.test(host) && parts[0] && parts[0] !== "embed") {
    const jobIndex = parts.indexOf("jobs");
    return { provider: "greenhouse", slug: parts[0], jobId: jobIndex > 0 ? parts[jobIndex + 1] : url.searchParams.get("gh_jid") || undefined };
  }
  if (/greenhouse\.io$/.test(host) && url.searchParams.get("for")) return { provider: "greenhouse", slug: url.searchParams.get("for")!, jobId: url.searchParams.get("token") || undefined };
  if (host === "jobs.lever.co" && parts[0]) return { provider: "lever", slug: parts[0], jobId: parts[1] };
  if (host === "jobs.eu.lever.co" && parts[0]) return { provider: "lever-eu", slug: parts[0], jobId: parts[1] };
  const personio = host.match(/^([a-z0-9-]+)\.jobs\.personio\.(?:de|com)$/);
  if (personio) return { provider: "personio", slug: personio[1], jobId: parts[0] === "job" ? parts[1] : undefined };
  const recruitee = host.match(/^([a-z0-9-]+)\.recruitee\.com$/);
  if (recruitee) return { provider: "recruitee", slug: recruitee[1], jobId: parts[0] === "o" ? parts[1] : undefined };
  if ((host === "jobs.smartrecruiters.com" || host === "careers.smartrecruiters.com") && parts[0]) return { provider: "smartrecruiters", slug: parts[0], jobId: parts[1]?.split("-")[0] };
  if (host === "apply.workable.com" && parts[0]) return { provider: "workable", slug: parts[0], jobId: parts[1] === "j" ? parts[2] : undefined };
  const teamtailor = host.match(/^([a-z0-9-]+)\.teamtailor\.com$/);
  if (teamtailor) return { provider: "teamtailor", slug: teamtailor[1], jobId: parts[0] === "jobs" ? parts[1] : undefined };
  const workday = host.match(/^([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com$/);
  if (workday) {
    const site = (/^[a-z]{2}-[A-Z]{2}$/.test(parts[0] || "") ? parts[1] : parts[0]) || "";
    if (site && site !== "wday") return { provider: "workday", slug: `${workday[1]}.${workday[2]}/${site}` };
  }
  if (host === "www.amazon.jobs" || host === "amazon.jobs") return { provider: "amazon", slug: "amazon" };
  // Eightfold-hosted career sites: <host>/careers?domain=company.com
  if (parts[0] === "careers" && url.searchParams.get("domain")) return { provider: "eightfold", slug: `${host}|${url.searchParams.get("domain")}` };
  if (host === "apply.careers.microsoft.com") return { provider: "eightfold", slug: `${host}|microsoft.com` };
  // SAP SuccessFactors career sites (BMW, SAP, Volkswagen Group…): /job/<City-Title-Zip>/<id>/ or /search/
  const sfIndex = parts.findIndex((part) => part === "job" || part === "search");
  if (sfIndex >= 0 && (parts[sfIndex] === "search" || /^\d{6,}$/.test(parts[sfIndex + 2] || ""))) return { provider: "successfactors", slug: [host, ...parts.slice(0, sfIndex)].join("/"), jobId: parts[sfIndex] === "job" ? parts[sfIndex + 2] : undefined };
  return null;
}

export function boardUrl(provider: Provider, slug: string) {
  switch (provider) {
    case "ashby": return `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`;
    case "greenhouse": return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`;
    case "lever": return `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;
    case "lever-eu": return `https://api.eu.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;
    case "personio": return `https://${encodeURIComponent(slug)}.jobs.personio.de/xml?language=en`;
    case "recruitee": return `https://${encodeURIComponent(slug)}.recruitee.com/api/offers/`;
    case "smartrecruiters": return `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=100`;
    case "workable": return `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}`;
    case "teamtailor": return `https://${encodeURIComponent(slug)}.teamtailor.com/jobs.rss`;
    case "feed": return slug; // the feed's own address (RSS or Atom)
    default: return searchUrl(provider, slug, DEFAULT_SEARCH_TERMS[0]).url;
  }
}

const AMAZON_COUNTRIES = ["DEU", "NLD", "IRL", "GBR", "FRA", "ESP", "ITA", "POL", "AUT", "CHE", "BEL", "LUX", "DNK", "SWE", "FIN", "NOR", "CZE", "PRT", "ROU"];

function workdayParts(slug: string) {
  const [tenantHost, site] = slug.split("/");
  const [tenant, pod] = tenantHost.split(".");
  return { host: `https://${tenant}.${pod}.myworkdayjobs.com`, tenant, site: site || "" };
}
// Career sites that moved: boards saved under the old host keep working.
const EIGHTFOLD_HOSTS: Record<string, string> = { "jobs.siemens.com": "siemens.eightfold.ai" };
function splitHostSlug(slug: string) {
  const [rawHost, domain = ""] = slug.split("|");
  const host = rawHost.replace(/\/+$/, "").toLowerCase();
  return { host: EIGHTFOLD_HOSTS[host] || host, domain };
}

/** One keyword search on a large employer's career site. Workday's search is the only one that needs a POST. */
export function searchUrl(provider: Provider, slug: string, term: string, offset = 0, variant: "default" | "pcsx" | "basic" = "default"): { url: string; init?: { method: "POST"; body: string; headers: Record<string, string> } } {
  switch (provider) {
    case "workday": {
      const { host, tenant, site } = workdayParts(slug);
      return { url: `${host}/wday/cxs/${tenant}/${site}/jobs`, init: { method: "POST", body: JSON.stringify({ appliedFacets: {}, limit: 20, offset, searchText: term }), headers: { "Content-Type": "application/json", Accept: "application/json" } } };
    }
    case "successfactors":
      return { url: `https://${slug.replace(/\/+$/, "")}/search/?${new URLSearchParams({ q: term, sortColumn: "referencedate", sortDirection: "desc", startrow: String(offset) })}` };
    case "eightfold": {
      const { host, domain } = splitHostSlug(slug);
      // Newer Eightfold sites (Microsoft, Siemens…) only serve the PCSX search API; older ones the v2 API.
      if (variant === "basic") return { url: `https://${host}/api/apply/v2/jobs?${new URLSearchParams({ domain, query: term, start: String(offset), num: "10" })}` };
      if (variant === "pcsx") return { url: `https://${host}/api/pcsx/search?${new URLSearchParams({ domain, query: term, location: "", start: String(offset), sort_by: "relevance" })}` };
      return { url: `https://${host}/api/apply/v2/jobs?${new URLSearchParams({ domain, query: term, start: String(offset), num: "50", sort_by: "relevance" })}` };
    }
    case "amazon": {
      const params = new URLSearchParams({ base_query: term, result_limit: "100", offset: String(offset), sort: "recent" });
      for (const code of AMAZON_COUNTRIES) params.append("normalized_country_code[]", code);
      return { url: `https://www.amazon.jobs/en/search.json?${params}` };
    }
    default: return { url: boardUrl(provider, slug) };
  }
}

export function careersPageUrl(provider: Provider, slug: string) {
  switch (provider) {
    case "ashby": return `https://jobs.ashbyhq.com/${slug}`;
    case "greenhouse": return `https://job-boards.greenhouse.io/${slug}`;
    case "lever": return `https://jobs.lever.co/${slug}`;
    case "lever-eu": return `https://jobs.eu.lever.co/${slug}`;
    case "personio": return `https://${slug}.jobs.personio.de`;
    case "recruitee": return `https://${slug}.recruitee.com`;
    case "smartrecruiters": return `https://jobs.smartrecruiters.com/${slug}`;
    case "workable": return `https://apply.workable.com/${slug}`;
    case "teamtailor": return `https://${slug}.teamtailor.com/jobs`;
    case "feed": return slug;
    case "workday": { const { host, site } = workdayParts(slug); return `${host}/${site}`; }
    case "successfactors": return `https://${slug.replace(/\/+$/, "")}/search/`;
    case "eightfold": { const { host, domain } = splitHostSlug(slug); return `https://${host}/careers?domain=${encodeURIComponent(domain)}`; }
    case "amazon": return "https://www.amazon.jobs/en/";
  }
}

// ---------- parsers ----------

type Json = Record<string, unknown>;
const str = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");
const obj = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? value as Json : {});
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const iso = (value: unknown) => { const raw = typeof value === "number" ? (value < 1e12 ? value * 1000 : value) : str(value); if (!raw) return ""; const time = new Date(raw).getTime(); return Number.isNaN(time) ? "" : new Date(time).toISOString(); };

function xmlTag(block: string, tag: string) {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? match[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").trim() : "";
}

/** Workday shows "Posted Today", "Posted Yesterday", "Posted 3 Days Ago", "Posted 30+ Days Ago". */
export function relativePosted(text: string, now = Date.now()) {
  const lower = text.toLowerCase();
  const days = lower.includes("today") ? 0 : lower.includes("yesterday") ? 1 : Number(lower.match(/(\d+)\+?\s*days?/)?.[1] ?? NaN);
  return Number.isFinite(days) ? new Date(now - days * 86_400_000).toISOString() : "";
}

/** SAP SuccessFactors career sites render search results as a table of job-title links with a location cell. */
export function parseSuccessFactors(slug: string, company: string, html: string): RawJob[] {
  const origin = `https://${slug.split("/")[0]}`;
  const jobs = new Map<string, RawJob>();
  const rows = html.split(/<tr[^>]*class="[^"]*data-row/i).slice(1);
  const blocks = rows.length ? rows : html.split(/(?=<a[^>]+class="[^"]*jobTitle-link)/i).slice(1);
  for (const block of blocks) {
    const link = block.match(/<a[^>]+href="([^"]*\/job\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!link) continue;
    const href = decodeEntities(link[1]);
    const id = href.match(/\/(\d{6,})\/?(?:[?#]|$)/)?.[1] || href;
    if (jobs.has(id)) continue;
    const location = htmlToText(block.match(/<span[^>]+class="[^"]*jobLocation[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || "").replace(/\s+/g, " ");
    const date = htmlToText(block.match(/<span[^>]+class="[^"]*jobDate[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || "");
    // Fallback location: the URL slug starts with the city ("/job/München-Senior-AI-Engineer-BY-80809/…").
    const urlCity = decodeURIComponent(href.split("/job/")[1]?.split("/")[0] || "").split("-")[0];
    jobs.set(id, { externalId: id, company, title: htmlToText(link[2]), location: location || urlCity, country: normalizeCountry("", location || urlCity), url: href.startsWith("http") ? href : `${origin}${href}`, postedAt: iso(date), description: "" });
  }
  return [...jobs.values()].filter((job) => job.title);
}

export function parseBoard(provider: Provider, slug: string, company: string, body: string): RawJob[] {
  if (provider === "personio") {
    return [...body.matchAll(/<position>([\s\S]*?)<\/position>/gi)].map(([, block]) => {
      const id = xmlTag(block, "id");
      const office = decodeEntities(xmlTag(block, "office"));
      const description = [...block.matchAll(/<jobDescription>([\s\S]*?)<\/jobDescription>/gi)].map(([, part]) => `${xmlTag(part, "name")}\n${htmlToText(xmlTag(part, "value"))}`).join("\n");
      return { externalId: id, company, title: decodeEntities(xmlTag(block, "name")), location: office, country: normalizeCountry("", office), url: `https://${slug}.jobs.personio.de/job/${id}`, postedAt: iso(xmlTag(block, "createdAt")), description };
    }).filter((job) => job.externalId && job.title);
  }
  if (provider === "teamtailor") {
    return [...body.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map(([, block]) => {
      const link = decodeEntities(xmlTag(block, "link"));
      const location = decodeEntities(xmlTag(block, "tt:location") || xmlTag(block, "location") || [...block.matchAll(/<tt:city>([\s\S]*?)<\/tt:city>/gi)].map((match) => match[1]).join(", "));
      return { externalId: link.split("/jobs/")[1]?.split(/[/?-]/)[0] || link, company, title: decodeEntities(xmlTag(block, "title")), location, country: normalizeCountry("", location), url: link, postedAt: iso(xmlTag(block, "pubDate")), description: htmlToText(xmlTag(block, "description")) };
    }).filter((job) => job.title && job.url);
  }
  if (provider === "successfactors") return parseSuccessFactors(slug, company, body);
  if (provider === "feed") return parseFeed(slug, company, body);
  const data = JSON.parse(body) as unknown;
  switch (provider) {
    case "workday": {
      const { host, site } = workdayParts(slug);
      return arr(obj(data).jobPostings).map((raw) => {
        const job = obj(raw);
        const path = str(job.externalPath);
        const location = str(job.locationsText);
        // Workday paths start with the primary location: /job/Germany-Munich/Title_JR123 or /job/Munich/…
        const pathLocation = decodeURIComponent(path.split("/")[2] || "").replace(/-/g, " ");
        return { externalId: arr(job.bulletFields).map(str)[0] || path, company, title: str(job.title), location: /^\d+ locations?$/i.test(location) ? `${pathLocation} (+ more)` : location, country: normalizeCountry("", /^\d+ locations?$/i.test(location) ? pathLocation : `${location} ${pathLocation}`), url: `${host}/${site}${path}`, postedAt: relativePosted(str(job.postedOn)), description: "" };
      }).filter((job) => job.externalId && job.title);
    }
    case "eightfold": {
      const { host } = splitHostSlug(slug);
      const root = obj(data);
      const positions = arr(root.positions).length ? arr(root.positions) : arr(obj(root.data).positions);
      return positions.map((raw) => {
        const job = obj(raw);
        const locations = [...arr(job.locations).map(str), str(job.location)].filter((value, index, list) => value && list.indexOf(value) === index);
        const link = str(job.canonicalPositionUrl) || str(job.positionUrl);
        return { externalId: str(job.id) || str(job.ats_job_id), company, title: str(job.name) || str(job.title), location: locations.join("; "), country: normalizeCountry("", locations[0] || ""), url: link.startsWith("http") ? link : `https://${host}${link || `/careers/job/${str(job.id)}`}`, postedAt: iso(job.t_create || job.postedTs || job.t_update), description: htmlToText(str(job.job_description)), remote: /remote/i.test(str(job.work_location_option) || str(job.workLocationOption)) };
      }).filter((job) => job.externalId && job.title);
    }
    case "amazon":
      return arr(obj(data).jobs).map((raw) => {
        const job = obj(raw);
        const location = str(job.normalized_location) || str(job.location);
        return { externalId: str(job.id_icims) || str(job.id), company: company || "Amazon", title: str(job.title), location, country: normalizeCountry(str(job.country_code), location), url: `https://www.amazon.jobs${str(job.job_path)}`, postedAt: iso(job.posted_date), description: htmlToText([str(job.description_short) || str(job.description), str(job.basic_qualifications), str(job.preferred_qualifications)].join("\n")) };
      }).filter((job) => job.externalId && job.title);
    case "ashby":
      return arr(obj(data).jobs).map((raw) => {
        const job = obj(raw);
        const address = obj(obj(job.address).postalAddress);
        const locations = [str(job.location), ...arr(job.secondaryLocations).map((entry) => str(obj(entry).location))].filter(Boolean);
        const compensation = obj(job.compensation);
        return { externalId: str(job.id), company, title: str(job.title), location: locations.join("; "), country: normalizeCountry(str(address.addressCountry), locations.join(" ")), url: str(job.jobUrl) || `https://jobs.ashbyhq.com/${slug}/${str(job.id)}`, postedAt: iso(job.publishedAt), description: str(job.descriptionPlain) || htmlToText(str(job.descriptionHtml)), remote: job.isRemote === true || str(job.workplaceType) === "Remote", salary: str(compensation.scrapeableCompensationSalarySummary) || str(compensation.compensationTierSummary) };
      }).filter((job) => job.externalId && job.title);
    case "greenhouse":
      return arr(obj(data).jobs).map((raw) => {
        const job = obj(raw);
        const location = str(obj(job.location).name);
        return { externalId: str(job.id), company, title: str(job.title), location, country: normalizeCountry("", location), url: str(job.absolute_url), postedAt: iso(job.first_published || job.updated_at), description: htmlToText(str(job.content)) };
      }).filter((job) => job.externalId && job.title);
    case "lever":
    case "lever-eu":
      return arr(data).map((raw) => {
        const job = obj(raw);
        const categories = obj(job.categories);
        const location = [str(categories.location), ...arr(categories.allLocations).map(str)].filter((value, index, list) => value && list.indexOf(value) === index).join("; ");
        const lists = arr(job.lists).map((entry) => `${str(obj(entry).text)}\n${htmlToText(str(obj(entry).content))}`).join("\n");
        return { externalId: str(job.id), company, title: str(job.text), location, country: normalizeCountry(str(job.country), location), url: str(job.hostedUrl), postedAt: iso(job.createdAt), description: [str(job.descriptionPlain), lists, str(job.additionalPlain)].filter(Boolean).join("\n"), remote: str(job.workplaceType) === "remote" };
      }).filter((job) => job.externalId && job.title);
    case "recruitee":
      return arr(obj(data).offers).map((raw) => {
        const job = obj(raw);
        const location = str(job.location) || [str(job.city), str(job.country)].filter(Boolean).join(", ");
        return { externalId: str(job.id), company, title: str(job.title), location, country: normalizeCountry(str(job.country_code) || str(job.country), location), url: str(job.careers_url) || `https://${slug}.recruitee.com/o/${str(job.slug)}`, postedAt: iso(job.published_at || job.created_at), description: htmlToText(`${str(job.description)}\n${str(job.requirements)}`), remote: job.remote === true };
      }).filter((job) => job.externalId && job.title);
    case "smartrecruiters":
      return arr(obj(data).content).map((raw) => {
        const job = obj(raw);
        const location = obj(job.location);
        const label = str(location.fullLocation) || [str(location.city), str(location.country).toUpperCase()].filter(Boolean).join(", ");
        return { externalId: str(job.id), company, title: str(job.name), location: label, country: normalizeCountry(str(location.country), label), url: `https://jobs.smartrecruiters.com/${slug}/${str(job.id)}`, postedAt: iso(job.releasedDate), description: "", remote: location.remote === true };
      }).filter((job) => job.externalId && job.title);
    case "workable":
      return arr(obj(data).jobs).map((raw) => {
        const job = obj(raw);
        const location = [str(job.city), str(job.state), str(job.country)].filter(Boolean).join(", ");
        return { externalId: str(job.shortcode) || str(job.id), company, title: str(job.title), location, country: normalizeCountry(str(job.country), location), url: str(job.url) || str(job.shortlink), postedAt: iso(job.published_on || job.created_at), description: htmlToText(str(job.description)), remote: job.telecommuting === true };
      }).filter((job) => job.externalId && job.title);
  }
  return [];
}

// ---------- RSS / Atom feeds (university job pages, jobs.ac.uk, …) ----------

const TLD_COUNTRY: Record<string, string> = { de: "Germany", nl: "Netherlands", ie: "Ireland", uk: "United Kingdom", at: "Austria", ch: "Switzerland", be: "Belgium", lu: "Luxembourg", fr: "France", es: "Spain", pt: "Portugal", it: "Italy", dk: "Denmark", se: "Sweden", fi: "Finland", no: "Norway", pl: "Poland", cz: "Czechia", ee: "Estonia" };
export function feedTag(block: string, name: string) {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return match ? match[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").trim() : "";
}

/** Parses an RSS 2.0 or Atom feed. The feed's address supplies a default country (.de → Germany, .ac.uk → UK). */
export function parseFeed(feedUrl: string, source: string, body: string): RawJob[] {
  let host = "";
  try { host = new URL(feedUrl).hostname; } catch { /* keep empty */ }
  const fallbackCountry = TLD_COUNTRY[host.split(".").pop() || ""] || "";
  const blocks = [...body.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map((match) => match[0]);
  const atom = blocks.length ? [] : [...body.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi)].map((match) => match[0]);
  // Job-board XML exports (Helmholtz: <jobs><job>…</job></jobs>) work too.
  const entries = blocks.length ? blocks : atom.length ? atom : [...body.matchAll(/<job[\s>][\s\S]*?<\/job>/gi)].map((match) => match[0]);
  // No feed at all: a university's job-listing web page. Its links to research and doctoral posts become entries.
  if (!entries.length && /<html[\s>]|<body[\s>]|<a\s/i.test(body)) return parseListingPage(feedUrl, source, body, fallbackCountry);
  return entries.map((block) => {
    const link = decodeEntities(feedTag(block, "link") || block.match(/<link[^>]+href="([^"]+)"/i)?.[1] || feedTag(block, "applicationUrl") || feedTag(block, "url") || feedTag(block, "guid"));
    const jobType = htmlToText(feedTag(block, "jobType"));
    const rawTitle = htmlToText(feedTag(block, "title"));
    // An export that types the post as a PhD studentship says so in the title, where PhD detection looks.
    const title = /ph\.?d|doctoral/i.test(jobType) && !/ph\.?d|doctoral|doktorand/i.test(rawTitle) ? `${rawTitle} (PhD)` : rawTitle;
    const deadline = htmlToText(feedTag(block, "applicationDeadline") || feedTag(block, "closingDate") || feedTag(block, "deadline") || feedTag(block, "expiresOn"));
    const body = htmlToText(feedTag(block, "description") || feedTag(block, "content:encoded") || feedTag(block, "summary") || feedTag(block, "content"));
    const description = deadline ? `${body}\nApplication deadline: ${deadline}` : body;
    const place = feedTag(block, "address");
    const location = htmlToText(feedTag(block, "location") || feedTag(block, "job:location") || [feedTag(place, "city"), feedTag(place, "country")].filter(Boolean).join(", ") || "");
    const country = normalizeCountry("", `${location} ${title}`) || fallbackCountry || normalizeCountry("", description.slice(0, 300));
    const date = feedTag(block, "pubDate") || feedTag(block, "published") || feedTag(block, "updated") || feedTag(block, "dc:date") || feedTag(block, "createdOn");
    const time = Date.parse(date);
    return { externalId: (feedTag(block, "guid") || feedTag(block, "requisitionNumber") || link || title).slice(-200), company: htmlToText(feedTag(block, "company") || feedTag(block, "employer") || feedTag(block, "employerName") || "") || source, title, location: location || country, country, url: link, postedAt: Number.isFinite(time) ? new Date(time).toISOString() : "", description };
  }).filter((job) => job.title && job.url);
}

const RESEARCH_POST = /ph\.?\s?d|doctoral|doctorate|doktorand|promotion|wissenschaftliche\S* mitarbeit|research (?:assistant|associate)|early[- ]stage researcher|graduate (?:research|school)|fellowship/i;
/** Links on a job-listing page whose text names a research or doctoral post (navigation and other links are skipped). */
export function parseListingPage(pageUrl: string, source: string, html: string, country = ""): RawJob[] {
  const jobs = new Map<string, RawJob>();
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,800}?)<\/a>/gi)) {
    const title = htmlToText(match[2]).replace(/\s+/g, " ").trim();
    if (title.length < 15 || title.length > 220 || !RESEARCH_POST.test(title) || /^(?:open positions|phd program|doctoral program|doctoral school|apply|more|read more)/i.test(title)) continue;
    let url = "";
    try { url = new URL(decodeEntities(match[1]), pageUrl).toString(); } catch { continue; }
    if (!/^https?:/.test(url) || jobs.has(url)) continue;
    const after = htmlToText(html.slice((match.index || 0) + match[0].length, (match.index || 0) + match[0].length + 600)).slice(0, 300);
    jobs.set(url, { externalId: url.slice(-200), company: source, title, location: country, country: normalizeCountry("", title) || country, url, postedAt: "", description: after });
  }
  return [...jobs.values()];
}

/** Bundesagentur für Arbeit job search (Germany's federal job board). */
export function parseBundesagentur(body: string): RawJob[] {
  return arr(obj(JSON.parse(body)).stellenangebote).map((raw) => {
    const job = obj(raw);
    const place = obj(job.arbeitsort);
    const location = [str(place.ort), str(place.region)].filter(Boolean).join(", ");
    return { externalId: str(job.refnr), company: str(job.arbeitgeber), title: str(job.titel) || str(job.beruf), location, country: normalizeCountry(str(place.land) || "Deutschland", location), url: str(job.externeUrl) || `https://www.arbeitsagentur.de/jobsuche/jobdetail/${encodeURIComponent(str(job.refnr))}`, postedAt: iso(job.aktuelleVeroeffentlichungsdatum || job.modifikationsTimestamp), description: str(job.beruf) };
  }).filter((job) => job.externalId && job.title);
}

/** Arbeitnow: an English-friendly job board focused on Germany. */
export function parseArbeitnow(body: string): RawJob[] {
  return arr(obj(JSON.parse(body)).data).map((raw) => {
    const job = obj(raw);
    const tags = arr(job.tags).map(str).join(", ");
    return { externalId: str(job.slug), company: str(job.company_name), title: str(job.title), location: str(job.location), country: normalizeCountry("", str(job.location)) || "Germany", url: str(job.url), postedAt: iso(job.created_at), description: `${htmlToText(str(job.description))}\n${tags}`, remote: job.remote === true };
  }).filter((job) => job.externalId && job.title);
}

// ---------- schema.org JobPosting (most job pages embed it for search engines) ----------

export type ImportedJob = { company?: string; position?: string; city?: string; country?: string; workMode?: string; salaryRange?: string; jobUrl?: string; deadlineAt?: string; description?: string; source?: string };

function findJobPosting(node: unknown): Json | null {
  if (Array.isArray(node)) { for (const item of node) { const found = findJobPosting(item); if (found) return found; } return null; }
  const record = obj(node);
  const type = record["@type"];
  if (type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"))) return record;
  if (record["@graph"]) return findJobPosting(record["@graph"]);
  return null;
}

function formatSalary(baseSalary: unknown) {
  const salary = obj(baseSalary);
  const value = obj(salary.value);
  const currency = str(salary.currency) || "EUR";
  const symbol = currency === "EUR" ? "€" : `${currency} `;
  const min = Number(value.minValue ?? value.value ?? salary.value);
  const max = Number(value.maxValue);
  if (!Number.isFinite(min) || min <= 0) return "";
  const unit = str(value.unitText).toUpperCase();
  const fmt = (amount: number) => `${symbol}${amount >= 1000 ? `${Math.round(amount / 100) / 10}k` : amount}`;
  return `${fmt(min)}${Number.isFinite(max) && max > min ? `–${fmt(max)}` : ""}${unit && unit !== "YEAR" ? ` per ${unit.toLowerCase()}` : ""}`;
}

export function parseJobPostingHtml(html: string, pageUrl: string): ImportedJob | null {
  for (const [, json] of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let parsed: unknown;
    try { parsed = JSON.parse(json.trim()); } catch { continue; }
    const posting = findJobPosting(parsed);
    if (!posting) continue;
    const locations = arr(posting.jobLocation).length ? arr(posting.jobLocation) : [posting.jobLocation];
    const address = obj(obj(locations[0]).address);
    const countryField = address.addressCountry;
    const country = normalizeCountry(typeof countryField === "string" ? countryField : str(obj(countryField).name), str(address.addressLocality));
    const remote = /telecommute/i.test(str(posting.jobLocationType));
    const description = htmlToText(str(posting.description));
    return {
      position: decodeEntities(str(posting.title)).trim(),
      company: decodeEntities(str(obj(posting.hiringOrganization).name) || str(posting.hiringOrganization)).trim(),
      city: decodeEntities(str(address.addressLocality)).trim(),
      country,
      workMode: remote ? "Remote" : "",
      salaryRange: formatSalary(posting.baseSalary),
      deadlineAt: iso(posting.validThrough),
      jobUrl: str(posting.url) || pageUrl,
      description,
    };
  }
  return null;
}

// ---------- fetching ----------

const USER_AGENT = "Mozilla/5.0 (compatible; PersonalJobTracker/1.0)";
/** DAAD refuses requests that don't look like a browser (403/503), so its pages get browser headers (Sagnik's choice, Dec 2026). */
export function requestHeadersFor(url: string): Record<string, string> {
  let host = "";
  try { host = new URL(url).hostname; } catch { /* keep empty */ }
  if (/(?:^|\.)daad\.de$/i.test(host)) return { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "en-US,en;q=0.9,de;q=0.8" };
  return { "User-Agent": USER_AGENT, Accept: "application/json, text/html, application/xml;q=0.9, */*;q=0.8" };
}

export class ResponseTooLargeError extends Error {}
/** Fetches a URL as text. Server code uses fetchText; the browser passes a fetcher that goes through the Worker relay. */
export type Fetcher = (url: string, init?: { headers?: Record<string, string>; method?: "GET" | "POST"; body?: string }) => Promise<string>;
const MAX_RESPONSE_CHARS = 6_000_000;

/** Fetches text. Oversized bodies throw instead of being truncated (a cut-off JSON document cannot be parsed). */
export async function fetchText(url: string, init: RequestInit = {}, timeoutMs = 12_000, maxChars = MAX_RESPONSE_CHARS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, headers: { ...requestHeadersFor(url), ...(init.headers || {}) }, redirect: "follow", signal: controller.signal });
    const text = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (text.length > maxChars) throw new ResponseTooLargeError(`Response too large (${Math.round(text.length / 1e6)} MB)`);
    return text;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error("Timed out");
    throw error;
  } finally { clearTimeout(timer); }
}

export async function fetchBoard(provider: Provider, slug: string, company: string, fetcher: Fetcher = fetchText, terms: string[] = DEFAULT_SEARCH_TERMS) {
  if (provider === "feed" && DAAD_FEED.test(slug)) return fetchDaad(slug, company, fetcher);
  if (SEARCH_PROVIDERS.includes(provider)) return searchBoard(provider, slug, company, fetcher, terms);
  const full = async () => parseBoard(provider, slug, company, await fetcher(boardUrl(provider, slug)));
  let firstError: unknown;
  try { return await full(); } catch (error) { firstError = error; }
  // A body cut off on the way fails to parse (SyntaxError): try once more before falling back.
  if (firstError instanceof SyntaxError) { try { return await full(); } catch (error) { firstError = error; } }
  if (!(firstError instanceof SyntaxError || firstError instanceof ResponseTooLargeError)) throw firstError;
  // Boards with descriptions can be many MB (Stripe, OpenAI, GetYourGuide): fall back to a compact listing,
  // so roles are still found and scored on title and location.
  if (provider === "greenhouse") return parseBoard(provider, slug, company, await fetcher(boardUrl(provider, slug).replace("?content=true", "")));
  if (provider === "ashby") return parseAshbyCompact(slug, company, await fetcher(ASHBY_GRAPHQL, { method: "POST", body: ashbyCompactQuery(slug), headers: { "Content-Type": "application/json", Accept: "application/json" } }));
  throw firstError;
}

// ---------- DAAD PhDGermany ----------

const DAAD_FEED = /\/\/api\.daad\.de\/api\/feeds\/rss\//i;
const DAAD_SEARCH = "https://www.daad.de/en/studying-in-germany/phd-studies-research/phd-germany/";

/** "university-of-hamburg" → "University of Hamburg" */
const titleCaseSlug = (slug: string) => slug.split("-").filter(Boolean).map((word, index) => index > 0 && /^(?:of|for|and|the|in|an|der|die|das|für|und)$/.test(word) ? word : word[0].toUpperCase() + word.slice(1)).join(" ");

/** PhD offers linked from DAAD's PhDGermany search page (detail links look like …/phd-germany/detail/<institution>-<id>/?phd-id=<id>). */
export function parseDaadPage(html: string): RawJob[] {
  const jobs = new Map<string, RawJob>();
  for (const match of html.matchAll(/<a\b[^>]*href="([^"]*\/phd-germany\/detail\/([a-z0-9-]+?)-(\d+)\/?(?:\?[^"]*)?)"[^>]*>([\s\S]{0,1500}?)<\/a>/gi)) {
    const [, href, institution, id, inner] = match;
    let title = htmlToText(inner).replace(/\s+/g, " ").trim();
    // A card that wraps several lines: the longest line is the position's title.
    if (title.length > 200) title = htmlToText(inner).split("\n").map((line) => line.trim()).sort((a, b) => b.length - a.length)[0]?.slice(0, 200) || "";
    if (title.length < 8 || jobs.has(id)) continue;
    const after = htmlToText(html.slice((match.index || 0) + match[0].length, (match.index || 0) + match[0].length + 1200)).slice(0, 400);
    const url = new URL(decodeEntities(href), DAAD_SEARCH).toString();
    jobs.set(id, { externalId: id, company: titleCaseSlug(institution), title, location: "Germany", country: "Germany", url, postedAt: "", description: `${htmlToText(inner)}\n${after}` });
  }
  return [...jobs.values()];
}

/** One DAAD offer page (…/phd-germany/detail/<institution>-<id>/?phd-id=<id>): its heading is the title, its text the description. */
export function parseDaadDetail(url: string, html: string): RawJob | null {
  const match = url.match(/\/phd-germany\/detail\/([a-z0-9-]+?)-(\d+)\/?/i) || url.match(/[?&]phd-id=(\d+)/i);
  if (!match) return null;
  const id = match[2] || match[1];
  const institution = match[2] ? titleCaseSlug(match[1]) : "";
  const main = html.match(/<main[\s>][\s\S]*?<\/main>/i)?.[0] || html;
  const title = htmlToText(main.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/^PhDGermany:\s*/i, "").replace(/\s*[-|–]\s*DAAD.*$/i, "").trim();
  if (!title) return null;
  const text = htmlToText(main).slice(0, 6000);
  const town = text.match(/\b(?:Location|Town|City|Ort|Stadt)\s*:?\s*\n?\s*([A-ZÄÖÜ][\wäöüß .-]{2,40})/)?.[1]?.trim() || "";
  return { externalId: id, company: institution || "DAAD", title, location: town || "Germany", country: "Germany", url: url.split("#")[0], postedAt: "", description: text };
}

/** Positions from a DAAD page sent by the browser bookmarklet: a search-results page or one offer's page. */
export function parseDaadImport(url: string, html: string): RawJob[] {
  const one = /\/phd-germany\/detail\/|[?&]phd-id=/i.test(url) ? parseDaadDetail(url, html) : null;
  const list = parseDaadPage(html).filter((job) => job.externalId !== one?.externalId);
  return one ? [one, ...list] : list;
}

/** DAAD's RSS feed first; when it fails or is empty (503 since Dec 2026), the offers listed on the PhDGermany search page. */
async function fetchDaad(feedUrl: string, company: string, fetcher: Fetcher): Promise<RawJob[]> {
  let feedError = "";
  try {
    const jobs = parseFeed(feedUrl, company, await fetcher(feedUrl));
    if (jobs.length) return jobs;
    feedError = "feed is empty";
  } catch (error) { feedError = error instanceof Error ? error.message : String(error); }
  const pages = [DAAD_SEARCH, `${DAAD_SEARCH}?sorting=created`, feedUrl.replace("/en/", "/de/")];
  const errors: string[] = [];
  for (const url of pages) {
    try {
      const body = await fetcher(url);
      const jobs = url.includes("api.daad.de") ? parseFeed(url, company, body) : parseDaadPage(body);
      if (jobs.length) return jobs;
      errors.push(`${url.includes("api.") ? "German feed" : "search page"}: no positions found`);
    } catch (error) { errors.push(`${url.includes("api.") ? "German feed" : "search page"}: ${error instanceof Error ? error.message : String(error)}`); }
  }
  throw new Error(`DAAD feed: ${feedError}; ${errors.slice(0, 2).join("; ")}`);
}

const ASHBY_GRAPHQL = "https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobBoardWithTeams";
export function ashbyCompactQuery(slug: string) {
  return JSON.stringify({
    operationName: "ApiJobBoardWithTeams",
    variables: { organizationHostedJobsPageName: slug },
    query: "query ApiJobBoardWithTeams($organizationHostedJobsPageName: String!) { jobBoard: jobBoardWithTeams(organizationHostedJobsPageName: $organizationHostedJobsPageName) { jobPostings { id title locationName workplaceType secondaryLocations { locationName } } } }",
  });
}
/** Ashby's job-board page data: titles and locations only, a few KB even for large boards. */
export function parseAshbyCompact(slug: string, company: string, body: string): RawJob[] {
  return arr(obj(obj(obj(JSON.parse(body)).data).jobBoard).jobPostings).map((raw) => {
    const job = obj(raw);
    const locations = [str(job.locationName), ...arr(job.secondaryLocations).map((entry) => str(obj(entry).locationName))].filter(Boolean);
    return { externalId: str(job.id), company, title: str(job.title), location: locations.join("; "), country: normalizeCountry("", locations[0] || ""), url: `https://jobs.ashbyhq.com/${slug}/${str(job.id)}`, postedAt: "", description: "", remote: str(job.workplaceType) === "Remote" };
  }).filter((job) => job.externalId && job.title);
}

type SearchVariant = "default" | "pcsx" | "basic";
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Searches a large employer once per keyword and merges the hits. Fails only if every search fails.
 * Eightfold sites differ in which search API they serve, so the first search tries each until one answers,
 * and Eightfold is searched gently (fewer keywords, a pause between them) because it rate-limits (HTTP 429).
 */
export async function searchBoard(provider: Provider, slug: string, company: string, fetcher: Fetcher = fetchText, terms: string[] = DEFAULT_SEARCH_TERMS, pause: (ms: number) => Promise<void> = sleep) {
  const jobs = new Map<string, RawJob>();
  const gentle = provider === "eightfold";
  const queries = [...new Set((terms.length ? terms : DEFAULT_SEARCH_TERMS).map((term) => term.trim()).filter(Boolean))].slice(0, gentle ? 4 : MAX_SEARCH_TERMS);
  let variants: SearchVariant[] = gentle ? ["default", "pcsx", "basic"] : ["default"];
  let lastError: unknown = null;
  let succeeded = 0;
  const run = async (term: string, variant: SearchVariant) => {
    const request = searchUrl(provider, slug, term, 0, variant);
    for (let attempt = 0; ; attempt += 1) {
      try { return parseBoard(provider, slug, company, await fetcher(request.url, request.init)); }
      catch (error) {
        if (attempt >= 2 || !(error instanceof Error && /HTTP 429/.test(error.message))) throw error;
        await pause(2000 * (attempt + 1));
      }
    }
  };
  for (const [index, term] of queries.entries()) {
    if (gentle && index) await pause(800);
    for (const variant of variants) {
      try {
        for (const job of await run(term, variant)) if (!jobs.has(job.externalId)) jobs.set(job.externalId, job);
        succeeded += 1;
        variants = [variant];
        break;
      } catch (error) { lastError = error; }
    }
  }
  if (!succeeded && lastError) throw lastError;
  if (provider === "workday") await enrichWorkday(slug, [...jobs.values()], fetcher);
  return [...jobs.values()];
}

/** Workday's search list has no description and says "3 Locations" for multi-site roles: fetch details for a capped number. */
async function enrichWorkday(slug: string, jobs: RawJob[], fetcher: Fetcher, limit = 15) {
  const { host, tenant, site } = workdayParts(slug);
  for (const job of jobs.filter((entry) => !entry.country || EUROPE.has(entry.country) || entry.location.includes("(+ more)")).slice(0, limit)) {
    try {
      const path = job.url.slice(`${host}/${site}`.length);
      const info = obj(obj(JSON.parse(await fetcher(`${host}/wday/cxs/${tenant}/${site}${path}`, { headers: { Accept: "application/json" } }))).jobPostingInfo);
      const locations = [str(info.location), ...arr(info.additionalLocations).map(str)].filter(Boolean);
      if (locations.length) job.location = locations.join("; ");
      const country = normalizeCountry(str(obj(info.country).descriptor), locations.join(" "));
      if (country) job.country = locations.map((place) => normalizeCountry("", place)).find((place) => EUROPE.has(place)) || country;
      job.description = htmlToText(str(info.jobDescription));
      if (str(info.startDate)) job.postedAt = iso(info.startDate) || job.postedAt;
      job.remote = /remote/i.test(str(info.remoteType)) || job.remote;
    } catch { /* keep the list data */ }
  }
}

export async function fetchBundesagentur(query: string, where = "", days = 14, fetcher: Fetcher = fetchText) {
  const params = new URLSearchParams({ was: query, angebotsart: "1", size: "50", page: "1", veroeffentlichtseit: String(days) });
  if (where) params.set("wo", where);
  return parseBundesagentur(await fetcher(`https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/jobs?${params}`, { headers: { "X-API-Key": "jobboerse-jobsuche" } }));
}

export async function fetchArbeitnow(pages = 2, fetcher: Fetcher = fetchText) {
  const jobs: RawJob[] = [];
  for (let page = 1; page <= pages; page += 1) jobs.push(...parseArbeitnow(await fetcher(`https://www.arbeitnow.com/api/job-board-api?page=${page}`)));
  return jobs;
}

export function assertPublicUrl(raw: string) {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { throw new Error("That is not a valid URL"); }
  if (!/^https?:$/.test(url.protocol)) throw new Error("Only http(s) links can be imported");
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || /^[\d.]+$/.test(host) || host.includes(":")) throw new Error("That host cannot be imported");
  return url;
}

/** Imports a single posting: ATS API when the URL identifies one, else JSON-LD, else page text. */
export async function importJobFromUrl(raw: string, fetcher: Fetcher = fetchText): Promise<ImportedJob & { method: string }> {
  const url = assertPublicUrl(raw);
  const board = detectBoard(url.toString());
  if (board?.jobId && board.provider !== "teamtailor" && !SEARCH_PROVIDERS.includes(board.provider)) {
    try {
      let jobs: RawJob[] = [];
      if (board.provider === "greenhouse") {
        const body = await fetcher(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.slug)}/jobs/${encodeURIComponent(board.jobId)}`);
        jobs = parseBoard("greenhouse", board.slug, "", JSON.stringify({ jobs: [JSON.parse(body)] }));
      } else if (board.provider === "lever" || board.provider === "lever-eu") {
        const base = board.provider === "lever" ? "https://api.lever.co" : "https://api.eu.lever.co";
        const body = await fetcher(`${base}/v0/postings/${encodeURIComponent(board.slug)}/${encodeURIComponent(board.jobId)}`);
        jobs = parseBoard(board.provider, board.slug, "", `[${body}]`);
      } else {
        jobs = (await fetchBoard(board.provider, board.slug, "", fetcher)).filter((job) => job.externalId === board.jobId || job.url.includes(board.jobId!));
      }
      const job = jobs[0];
      if (job) return { method: `${board.provider} API`, position: job.title, city: job.location.split(/[;,]/)[0].trim(), country: job.country, workMode: job.remote ? "Remote" : "", salaryRange: job.salary || "", jobUrl: url.toString(), description: job.description, company: "" };
    } catch { /* fall through to the page itself */ }
  }
  const html = await fetcher(url.toString(), { headers: { Accept: "text/html,application/xhtml+xml" } });
  const posting = parseJobPostingHtml(html, url.toString());
  if (posting && (posting.position || posting.description)) return { ...posting, jobUrl: url.toString(), method: "structured data" };
  const title = decodeEntities(html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i)?.[1] || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim();
  const body = htmlToText(html.match(/<main[\s\S]*?<\/main>/i)?.[0] || html.match(/<body[\s\S]*<\/body>/i)?.[0] || html);
  // No structured data: take the company from og:site_name, or from a "Role - Company" / "Role | Company" page title.
  const site = decodeEntities(html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)/i)?.[1] || "").trim();
  const parts = title.split(/\s+[|–—-]\s+/).map((part) => part.trim()).filter((part) => part && !/^(?:careers?|jobs?|karriere|stellenangebote?|join us|apply)$/i.test(part));
  const company = site || (parts.length >= 2 ? parts[parts.length - 1].replace(/\s+(?:careers?|jobs?|karriere)$/i, "") : "");
  const position = parts.length >= 2 ? parts[0] : "";
  return { method: "page text", company, position, description: `${title}\n${body}`.slice(0, 60_000), jobUrl: url.toString() };
}

// ---------- suggested boards ----------

export const BOARD_GROUPS = ["European AI startups", "German corporates", "European tech", "Global tech"] as const;
export type BoardGroup = typeof BOARD_GROUPS[number];
type Suggested = { company: string; provider: Provider; slug: string; group?: BoardGroup };

/**
 * Big employers with a public careers search. Google, Apple, Meta, Mercedes-Benz and IBM have no public job feed,
 * so they can't be scanned. Slugs can change: a wrong one shows as a scan error you can remove.
 */
const BIG_EMPLOYERS: Suggested[] = [
  // Germany's largest employers (SAP SuccessFactors, Eightfold, Workday, SmartRecruiters career sites)
  { company: "SAP", provider: "successfactors", slug: "jobs.sap.com", group: "German corporates" },
  { company: "BMW Group", provider: "successfactors", slug: "jobs.bmwgroup.com", group: "German corporates" },
  { company: "Audi", provider: "successfactors", slug: "jobs.volkswagen-group.com/Audi", group: "German corporates" },
  { company: "CARIAD (Volkswagen software)", provider: "successfactors", slug: "jobs.volkswagen-group.com/cariad", group: "German corporates" },
  { company: "Siemens", provider: "eightfold", slug: "jobs.siemens.com|siemens.com", group: "German corporates" },
  { company: "Infineon", provider: "eightfold", slug: "jobs.infineon.com|infineon.com", group: "German corporates" },
  { company: "Bosch", provider: "smartrecruiters", slug: "BoschGroup", group: "German corporates" },
  { company: "Deutsche Bank", provider: "workday", slug: "db.wd3/DBWebsite", group: "German corporates" },
  // European tech
  { company: "Spotify", provider: "lever", slug: "spotify", group: "European tech" },
  { company: "Philips", provider: "workday", slug: "philips.wd3/jobs-and-careers", group: "European tech" },
  { company: "Canonical", provider: "greenhouse", slug: "canonical", group: "European tech" },
  { company: "Grafana Labs", provider: "greenhouse", slug: "grafanalabs", group: "European tech" },
  { company: "Hugging Face", provider: "workable", slug: "huggingface", group: "European tech" },
  { company: "ElevenLabs", provider: "ashby", slug: "elevenlabs", group: "European tech" },
  { company: "Synthesia", provider: "ashby", slug: "synthesia", group: "European tech" },
  { company: "Monzo", provider: "greenhouse", slug: "monzo", group: "European tech" },
  // Global tech companies hiring across Europe
  { company: "Amazon / AWS", provider: "amazon", slug: "amazon", group: "Global tech" },
  { company: "Microsoft", provider: "eightfold", slug: "apply.careers.microsoft.com|microsoft.com", group: "Global tech" },
  { company: "NVIDIA", provider: "workday", slug: "nvidia.wd5/NVIDIAExternalCareerSite", group: "Global tech" },
  { company: "Salesforce", provider: "workday", slug: "salesforce.wd12/External_Career_Site", group: "Global tech" },
  { company: "Adobe", provider: "workday", slug: "adobe.wd5/external_experienced", group: "Global tech" },
  { company: "Intel", provider: "workday", slug: "intel.wd1/External", group: "Global tech" },
  { company: "Red Hat", provider: "workday", slug: "redhat.wd5/jobs", group: "Global tech" },
  { company: "Workday", provider: "workday", slug: "workday.wd5/Workday", group: "Global tech" },
  { company: "Mastercard", provider: "workday", slug: "mastercard.wd1/CorporateCareers", group: "Global tech" },
  { company: "ServiceNow", provider: "smartrecruiters", slug: "ServiceNow", group: "Global tech" },
  { company: "Visa", provider: "smartrecruiters", slug: "Visa", group: "Global tech" },
  { company: "OpenAI", provider: "ashby", slug: "openai", group: "Global tech" },
  { company: "Palantir", provider: "lever", slug: "palantir", group: "Global tech" },
  { company: "Cloudflare", provider: "greenhouse", slug: "cloudflare", group: "Global tech" },
  { company: "GitLab", provider: "greenhouse", slug: "gitlab", group: "Global tech" },
  { company: "Twilio", provider: "greenhouse", slug: "twilio", group: "Global tech" },
  { company: "Okta", provider: "greenhouse", slug: "okta", group: "Global tech" },
  { company: "Figma", provider: "greenhouse", slug: "figma", group: "Global tech" },
  { company: "Airbnb", provider: "greenhouse", slug: "airbnb", group: "Global tech" },
];

/** European employers whose public ATS boards are worth scanning, then the big employers above. */
export const SUGGESTED_BOARDS: (Suggested & { group: BoardGroup })[] = ([

  { company: "Qontext", provider: "ashby", slug: "qontext" }, { company: "Kuro", provider: "ashby", slug: "kuro" },
  { company: "Integral", provider: "ashby", slug: "integral-de" }, { company: "Cortea AI", provider: "ashby", slug: "cortea" },
  { company: "DeepL", provider: "ashby", slug: "DeepL" }, { company: "n8n", provider: "ashby", slug: "n8n" },
  { company: "Langfuse", provider: "ashby", slug: "langfuse" },
  { company: "Helsing", provider: "greenhouse", slug: "helsing" }, { company: "Celonis", provider: "greenhouse", slug: "celonis" },
  { company: "N26", provider: "greenhouse", slug: "n26" }, { company: "GetYourGuide", provider: "ashby", slug: "getyourguide" },
  { company: "Trade Republic", provider: "greenhouse", slug: "traderepublicbank" }, { company: "Contentful", provider: "greenhouse", slug: "contentful" },
  { company: "Adyen", provider: "greenhouse", slug: "adyen" }, { company: "Anthropic", provider: "greenhouse", slug: "anthropic" },
  { company: "Intercom", provider: "greenhouse", slug: "intercom" }, { company: "Stripe", provider: "greenhouse", slug: "stripe" },
  { company: "Datadog", provider: "greenhouse", slug: "datadog" }, { company: "MongoDB", provider: "greenhouse", slug: "mongodb" },
  { company: "Delivery Hero", provider: "smartrecruiters", slug: "DeliveryHero" },
  { company: "Aignostics", provider: "teamtailor", slug: "aignostics" },
  { company: "Black Forest Labs", provider: "ashby", slug: "black-forest-labs" }, { company: "Parloa", provider: "ashby", slug: "parloa" },
  { company: "Aleph Alpha", provider: "ashby", slug: "AlephAlpha" }, { company: "Langdock", provider: "ashby", slug: "langdock" },
  { company: "Tacto", provider: "ashby", slug: "tacto" }, { company: "Knowunity", provider: "ashby", slug: "knowunity" },
  { company: "Buena", provider: "ashby", slug: "buena" }, { company: "Photoroom", provider: "ashby", slug: "photoroom" },
  { company: "SumUp", provider: "greenhouse", slug: "sumup" }, { company: "HelloFresh", provider: "greenhouse", slug: "hellofresh" },
  { company: "Elastic", provider: "greenhouse", slug: "elastic" }, { company: "Databricks", provider: "greenhouse", slug: "databricks" },
  { company: "Wolt", provider: "greenhouse", slug: "wolt" }, { company: "IONOS", provider: "greenhouse", slug: "ionos" },
  { company: "Bitpanda", provider: "greenhouse", slug: "bitpanda" },
] as Suggested[]).map((board) => ({ ...board, group: "European AI startups" as BoardGroup })).concat(BIG_EMPLOYERS.map((board) => ({ ...board, group: board.group || "Global tech" })));
