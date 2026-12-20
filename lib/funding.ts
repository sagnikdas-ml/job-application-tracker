import { decodeEntities, detectBoard, feedTag, fetchBoard, htmlToText, type Fetcher, type Provider } from "./job-sources.ts";

/**
 * Funding radar: German startups that recently raised money (so they can hire), read from startup-news RSS feeds.
 * Each round becomes a lead with an id "fund:<company>" in job_leads; contact details found later live in settings.
 */

export type FundingSettings = { enabled: boolean; months: number; aiOnly: boolean };
export const DEFAULT_FUNDING_SETTINGS: FundingSettings = { enabled: true, months: 6, aiOnly: false };
export function fundingSettings(stored: unknown): FundingSettings {
  const value = stored && typeof stored === "object" ? stored as Partial<FundingSettings> : {};
  return {
    enabled: typeof value.enabled === "boolean" ? value.enabled : DEFAULT_FUNDING_SETTINGS.enabled,
    months: Number.isFinite(Number(value.months)) ? Math.max(1, Math.min(24, Math.round(Number(value.months)))) : DEFAULT_FUNDING_SETTINGS.months,
    aiOnly: typeof value.aiOnly === "boolean" ? value.aiOnly : DEFAULT_FUNDING_SETTINGS.aiOnly,
  };
}

export const FUNDING_PROVIDER = "fundfeed";
export const isFundingLeadId = (id: string) => id.startsWith("fund:");

/** Startup-news feeds that report funding rounds. Germany-only feeds keep every round; the others need a German clue. */
export const SUGGESTED_FUNDING_FEEDS: { name: string; url: string }[] = [
  { name: "EU-Startups · Germany", url: "https://www.eu-startups.com/category/germany-startups/feed/" },
  { name: "EU-Startups · Funding", url: "https://www.eu-startups.com/category/fundin/feed/" },
  { name: "deutsche-startups.de", url: "https://www.deutsche-startups.de/feed/" },
  { name: "TechCrunch · Germany", url: "https://techcrunch.com/region/europe/germany/feed/" },
  { name: "Munich Startup", url: "https://en.munich-startup.de/feed/" },
  { name: "Google News · German startups raise", url: "https://news.google.com/rss/search?q=German+startup+raises+million+when:30d&hl=en-US&gl=US&ceid=US:en" },
  { name: "Google News · Finanzierungsrunde", url: "https://news.google.com/rss/search?q=Startup+Finanzierungsrunde+Millionen+when:30d&hl=de&gl=DE&ceid=DE:de" },
];
const GERMAN_FEED = /germany|deutsche-startups|munich-startup|gl=DE/i;

const CITIES: [RegExp, string][] = [
  [/\bberlin/i, "Berlin"], [/\b(?:munich|münchen|muenchen|münchner|muenchner)\b/i, "Munich"], [/\bhamburg/i, "Hamburg"], [/\b(?:cologne|köln|koeln|kölner)\b/i, "Cologne"],
  [/\bfrankfurt/i, "Frankfurt"], [/\bstuttgart/i, "Stuttgart"], [/\b(?:düsseldorf|dusseldorf|duesseldorf)\b/i, "Düsseldorf"], [/\bleipzig/i, "Leipzig"],
  [/\bdresden/i, "Dresden"], [/\bkarlsruhe/i, "Karlsruhe"], [/\bheidelberg/i, "Heidelberg"], [/\baachen/i, "Aachen"], [/\bdarmstadt/i, "Darmstadt"],
  [/\b(?:hannover|hanover)\b/i, "Hannover"], [/\b(?:nuremberg|nürnberg)\b/i, "Nuremberg"], [/\bpotsdam/i, "Potsdam"], [/\bbonn\b/i, "Bonn"],
  [/\bmannheim/i, "Mannheim"], [/\bbremen/i, "Bremen"], [/\b(?:münster|muenster)\b/i, "Münster"], [/\bfreiburg/i, "Freiburg"], [/\bjena\b/i, "Jena"],
  [/\bregensburg/i, "Regensburg"], [/\bingolstadt/i, "Ingolstadt"], [/\bessen\b/i, "Essen"], [/\bdortmund/i, "Dortmund"], [/\bkiel\b/i, "Kiel"],
];
const GERMAN_CLUE = /\b(?:german|germany|deutsch\w*|bavarian|bayern|nrw)\b/i;
const OTHER_COUNTRY = /\b(?:french|paris|london|british|uk-based|spanish|madrid|barcelona|dutch|amsterdam|swedish|stockholm|finnish|helsinki|danish|copenhagen|estonian|tallinn|polish|warsaw|italian|milan|swiss|zurich|austrian|vienna|irish|dublin|portuguese|lisbon|belgian|brussels|norwegian|oslo|lithuanian|vilnius|greek|athens|czech|prague|us-based|american|israeli|indian)\b/i;

const FUNDING_WORDS = /\b(?:raise[sd]?|raising|secure[sd]?|lands?|bags?|closes?|closed|nabs?|snags?|grabs?|scores?|pulls? in|picks? up|funding|financing|investment|invests?|round|seed|series|sammelt|erhält|bekommt|holt|sichert|kassiert|finanzierung\w*|investment|investier\w*|kapital|millionen für|geld für)\b/i;
const NOT_A_ROUND = /^#?(?:wochenrückblick|dealmonitor|startup-radar|insights?|interview|podcast|ranking|report|exit|weekly|newsletter|week in review|this week)\b|\b(?:fund (?:i|ii|iii|iv|v)\b|launches? (?:a )?(?:new )?(?:€|\$)?\d+.*fund|closes? (?:its )?(?:first|second|third|new)? ?fund|vc fund|venture fund|acquires|acquired|übernimmt|übernahme|ipo|insolvenz|layoffs?)\b/i;

/** "€12 million", "$5M", "12 Millionen Euro", "1,5 Mio. Euro" → { label: "€12M", eur: 12_000_000 } */
export function parseAmount(text: string): { label: string; eur: number } | null {
  const scale = (unit: string) => /^(?:b|bn|billion|milliarden?|mrd\.?)$/i.test(unit) ? 1e9 : /^(?:k|thousand|tausend)$/i.test(unit) ? 1e3 : 1e6;
  const rate = (currency: string) => /\$|usd|dollar/i.test(currency) ? 0.92 : /£|gbp|pfund/i.test(currency) ? 1.17 : /chf|franken/i.test(currency) ? 1.05 : 1;
  const number = (raw: string) => Number(raw.replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
  let match = text.match(/(€|eur\b|\$|usd\b|£|gbp\b|chf\b)\s?(\d+(?:[.,]\d+)?)\s?(billion|bn|b|million|mn|mio\.?|m|k|thousand)\b/i);
  if (match) return label(number(match[2]) * scale(match[3]) * rate(match[1]));
  match = text.match(/(\d+(?:[.,]\d+)?)\s?(milliarden?|mrd\.?|billion|bn|millionen|million|mio\.?|mn|tausend|thousand)\s?(euro|€|eur\b|us-dollar|dollar|usd|\$|pfund|£|franken|chf)?/i);
  if (match) return label(number(match[1]) * scale(match[2].replace(/\.$/, "")) * rate(match[3] || "€"));
  return null;
  function label(eur: number) {
    if (!Number.isFinite(eur) || eur < 50_000) return null;
    const text = eur >= 1e9 ? `€${round(eur / 1e9)}B` : eur >= 1e6 ? `€${round(eur / 1e6)}M` : `€${Math.round(eur / 1e3)}K`;
    return { label: text, eur };
  }
  function round(value: number) { return value >= 10 ? String(Math.round(value)) : String(Math.round(value * 10) / 10); }
}

export function parseRound(text: string) {
  const match = text.match(/\b(pre-?seed|seed|series[- ][a-f]|serie[- ][a-f]|growth|bridge|venture debt|debt)\b/i);
  if (!match) return "";
  const value = match[1].toLowerCase().replace(/^serie[- ]/, "series ").replace("-", " ");
  return value.replace(/\b[a-z]/g, (letter) => letter.toUpperCase()).replace(/^Pre Seed$/, "Pre-seed").replace(/^Series ([a-f])$/i, (_, letter: string) => `Series ${letter.toUpperCase()}`);
}

const VERB = /\s(?:raises|raised|secures|secured|lands|bags|closes|nabs|snags|grabs|scores|pulls in|picks up|gets|receives|collects|attracts|clinches|completes|announces|sammelt|erhält|bekommt|holt sich|holt|sichert sich|kassiert|schließt|streicht)\b/i;
const DESCRIPTOR = /^.*\b(?:startup|start-up|scale-?up|company|firm|platform|provider|maker|developer|specialist|unicorn|spin-?off|newcomer|jungunternehmen|unternehmen|anbieter|plattform|[\w-]+-based|[\w-]+-backed|aus \w+)\s+/i;

/** Pulls the company name out of a funding headline: "Berlin-based AI startup Foo raises €5M" → "Foo". */
export function companyFromHeadline(headline: string) {
  const title = headline.replace(/^#\S+\s*[-–:]\s*/, "").replace(/\s[-–|]\s[^-–|]+$/, "").trim();
  const verb = title.match(VERB);
  let name = "";
  if (verb?.index) name = title.slice(0, verb.index);
  else {
    const forMatch = title.match(/(?:millionen|million|mio\.?)\s+(?:euro\s+|€\s*)?(?:für|for|in)\s+(?:das\s+|die\s+|den\s+|the\s+)?(?:[\w-]+-startups?\s+|startups?\s+)?([A-ZÄÖÜ0-9][\w.&'’-]*(?:\s+[A-ZÄÖÜ0-9][\w.&'’-]*){0,2})/i);
    name = forMatch?.[1] || "";
  }
  name = name.replace(DESCRIPTOR, "").replace(/^(?:[A-ZÄÖÜ][\w-]+(?:'s|’s))\s+/, "").replace(/^(?:the|das|die|der)\s+/i, "")
    .replace(/[“”"«»„]/g, "").replace(/[,:;.!?]+$/, "").trim();
  const words = name.split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 4 || !/[A-Za-zÄÖÜäöü]/.test(name)) return "";
  if (/^(?:startups?|investors?|investoren|vcs?|german|germany|berlin|munich)$/i.test(name)) return "";
  return name;
}

export const companyKey = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\b(?:gmbh|ag|se|inc|ltd|labs?|technologies|technology|tech|ai|io|hq)\b/g, "").replace(/[^a-z0-9]/g, "");

const AI_WORDS = /\b(?:ai|ki|a\.i\.|artificial intelligence|künstliche[rn]? intelligenz|machine learning|deep learning|ml|llms?|genai|generative|language models?|agents?|agentic|data|analytics|computer vision|nlp|robotics?|autonomous|deep ?tech)\b/i;
const SKIP_HOSTS = /(?:^|\.)(?:linkedin|twitter|x|facebook|instagram|youtube|tiktok|crunchbase|dealroom|google|bit|t|wikipedia|eu-startups|techcrunch|deutsche-startups|munich-startup|sifted|tech|gruenderszene|businessinsider|handelsblatt|wordpress|gravatar|w|feedburner|apple|spotify|medium|substack)\.[a-z.]+$/i;

export type FundingRound = { id: string; provider: string; company: string; title: string; location: string; country: string; url: string; postedAt: string; snippet: string; fitScore: number; visaSignal: string; languageSignal: string };
export type FundingDetails = { amount: string; amountEur: number; round: string; website: string; ai: boolean; source: string };

/** Funding details are kept as JSON in the lead's snippet. */
export function fundingDetails(snippet: string): FundingDetails {
  try { const value = JSON.parse(snippet) as Partial<FundingDetails>; return { amount: String(value.amount || ""), amountEur: Number(value.amountEur) || 0, round: String(value.round || ""), website: String(value.website || ""), ai: Boolean(value.ai), source: String(value.source || "") }; }
  catch { return { amount: "", amountEur: 0, round: "", website: "", ai: false, source: "" }; }
}

function websiteFromHtml(html: string, company: string, feedHost: string) {
  const key = companyKey(company);
  for (const match of html.matchAll(/<a[^>]+href="(https?:\/\/[^"]+)"/gi)) {
    let url: URL;
    try { url = new URL(decodeEntities(match[1])); } catch { continue; }
    const host = url.hostname.replace(/^www\./, "");
    if (host === feedHost.replace(/^www\./, "") || SKIP_HOSTS.test(host)) continue;
    const root = companyKey(host.split(".").slice(-2, -1)[0] || "");
    if (key.length >= 3 && root.length >= 3 && (root.includes(key) || key.includes(root))) return `${url.protocol}//${url.hostname}`;
  }
  return "";
}

/** Reads funding rounds of German startups from a news feed (RSS or Atom). */
export function parseFundingFeed(feedUrl: string, source: string, body: string, settings: FundingSettings = DEFAULT_FUNDING_SETTINGS, now = Date.now()): FundingRound[] {
  let feedHost = "";
  try { feedHost = new URL(feedUrl).hostname; } catch { /* keep empty */ }
  const germanFeed = GERMAN_FEED.test(feedUrl);
  const blocks = [...body.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map((match) => match[0]);
  const entries = blocks.length ? blocks : [...body.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi)].map((match) => match[0]);
  const oldest = now - settings.months * 30.5 * 86_400_000;
  const out = new Map<string, FundingRound>();
  for (const block of entries) {
    const title = htmlToText(feedTag(block, "title"));
    const html = decodeEntities(feedTag(block, "content:encoded") || feedTag(block, "description") || feedTag(block, "summary") || feedTag(block, "content"));
    const text = htmlToText(html).slice(0, 1500);
    const link = decodeEntities(feedTag(block, "link") || block.match(/<link[^>]+href="([^"]+)"/i)?.[1] || feedTag(block, "guid"));
    const time = Date.parse(feedTag(block, "pubDate") || feedTag(block, "published") || feedTag(block, "updated") || feedTag(block, "dc:date"));
    if (!title || !link || NOT_A_ROUND.test(title)) continue;
    if (Number.isFinite(time) && time < oldest) continue;
    const lead = `${title}\n${text.slice(0, 500)}`;
    const amount = parseAmount(title) || parseAmount(text.slice(0, 500));
    if (!amount || !FUNDING_WORDS.test(lead)) continue;
    const company = companyFromHeadline(title);
    if (!company) continue;
    // A German clue near the company: the feed is about Germany, or the headline/lede names a German city or "German".
    const cityMatch = CITIES.find(([pattern]) => pattern.test(lead));
    const german = germanFeed ? !OTHER_COUNTRY.test(title) : Boolean(cityMatch) || GERMAN_CLUE.test(lead);
    if (!german) continue;
    const ai = AI_WORDS.test(lead);
    if (settings.aiOnly && !ai) continue;
    const round = parseRound(lead);
    const website = websiteFromHtml(html, company, feedHost);
    const days = Number.isFinite(time) ? (now - time) / 86_400_000 : 30;
    const later = /series [b-f]|growth/i.test(round);
    // Fresh, sizeable rounds at AI/data companies rank first: they are the likeliest to be hiring ML people now.
    const score = 40 + (ai ? 25 : 0) + Math.min(20, Math.max(0, Math.log10(amount.eur / 1e5) * 8)) + (/series a/i.test(round) || later ? 8 : 0) - Math.min(25, days / 6);
    const details: FundingDetails = { amount: amount.label, amountEur: Math.round(amount.eur), round, website, ai, source };
    const id = `fund:${companyKey(company) || company.toLowerCase()}`.slice(0, 120);
    const entry: FundingRound = {
      id, provider: "funding", company, title: title.replace(/\s[-–|]\s[^-–|]+$/, (tail) => feedHost.includes("news.google") ? "" : tail).slice(0, 300),
      location: cityMatch?.[1] || "", country: "Germany", url: link, postedAt: Number.isFinite(time) ? new Date(time).toISOString() : "",
      snippet: JSON.stringify(details), fitScore: Math.max(0, Math.min(100, Math.round(score))), visaSignal: round, languageSignal: amount.label,
    };
    const known = out.get(id);
    if (!known || known.postedAt < entry.postedAt) out.set(id, entry);
  }
  return [...out.values()];
}

// ---------- hiring and contact lookup ----------

export type StartupContact = { website: string; emails: string[]; careersUrl: string; board: { provider: Provider; slug: string; jobs: number } | null; checkedAt: string };

const EMAIL = /[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,12}/gi;
const BAD_EMAIL = /\.(?:png|jpe?g|gif|webp|svg|css|js)$|@(?:\dx|sentry|wixpress|example|domain|email|yourcompany|sentry-next)\.|^(?:name|your|email|user|vorname)[.@]/i;
function emailRank(email: string) {
  const user = email.split("@")[0].toLowerCase();
  if (/jobs?|career|karriere|bewerbung|recruit|talent|hiring|^hr$|people|apply/.test(user)) return 0;
  if (/^(?:hello|hallo|hi|hey|team|contact|kontakt|info|office|mail)$/.test(user)) return 1;
  if (/privacy|datenschutz|dpo|gdpr|legal|abuse|noreply|no-reply|support|billing|invoice|rechnung/.test(user)) return 3;
  return 2;
}

/** Emails in a page: mailto links and plain text ("jobs [at] foo.de" too), best for job seekers first. */
export function findEmails(html: string, domain = "") {
  const text = decodeEntities(html).replace(/\s?(?:\[at\]|\(at\)|\{at\})\s?/gi, "@").replace(/\s?(?:\[dot\]|\(dot\))\s?/gi, ".");
  const found = new Set<string>();
  for (const match of text.matchAll(EMAIL)) {
    const email = match[0].toLowerCase().replace(/\.+$/, "");
    if (!BAD_EMAIL.test(email)) found.add(email);
  }
  const root = domain.replace(/^www\./, "").split(".").slice(-2).join(".");
  return [...found].sort((a, b) => emailRank(a) - emailRank(b) || Number(!a.endsWith(root)) - Number(!b.endsWith(root))).filter((email) => emailRank(email) < 3).slice(0, 4);
}

function links(html: string, base: string) {
  const out: string[] = [];
  for (const match of html.matchAll(/href=["']([^"'#]+)["']/gi)) {
    try { out.push(new URL(decodeEntities(match[1]), base).toString()); } catch { /* skip */ }
  }
  return out;
}

const PROBE_PROVIDERS: Provider[] = ["personio", "ashby", "greenhouse", "lever", "recruitee", "workable"];

/**
 * Looks a startup up: its job board (found on its website, else guessed from the name), the number of open jobs,
 * its careers page, and public emails from its website and Impressum (German companies must publish one).
 */
export async function lookupStartup(company: string, website: string, fetcher: Fetcher): Promise<StartupContact> {
  const key = companyKey(company) || company.toLowerCase().replace(/[^a-z0-9]/g, "");
  const result: StartupContact = { website: "", emails: [], careersUrl: "", board: null, checkedAt: new Date().toISOString() };
  const get = async (url: string) => { try { return await fetcher(url); } catch { return ""; } };

  // 1. The website: from the news article, else a guess that must mention the company.
  const guesses = website ? [website] : [".com", ".de", ".ai", ".io"].map((tld) => `https://www.${key}${tld}`);
  let home = "";
  for (const url of guesses) {
    const html = await get(url);
    if (html && (website || html.toLowerCase().replace(/[^a-z0-9]/g, "").includes(key))) { home = html; result.website = url.replace(/\/$/, ""); break; }
  }

  // 2. Careers page, Impressum and any job-board link on the site.
  let boardLink: { provider: Provider; slug: string } | null = null;
  const pages: string[] = [];
  if (home) {
    const all = links(home, result.website);
    const host = new URL(result.website).hostname;
    result.careersUrl = all.find((url) => /karriere|career|jobs?\b|join-?us|work-with-us|open-positions|stellen/i.test(url)) || "";
    const imprint = all.find((url) => /impressum|imprint|legal-notice|legal/i.test(url) && new URL(url).hostname === host) || `${result.website}/impressum`;
    const [careers, legal] = await Promise.all([result.careersUrl ? get(result.careersUrl) : Promise.resolve(""), get(imprint)]);
    pages.push(home, careers, legal);
    for (const url of [...all, ...links(careers, result.careersUrl || result.website)]) {
      const detected = detectBoard(url);
      if (detected && PROBE_PROVIDERS.concat(["smartrecruiters", "teamtailor", "lever-eu"]).includes(detected.provider)) { boardLink = { provider: detected.provider, slug: detected.slug }; break; }
    }
    result.emails = findEmails(pages.join("\n"), host);
  }

  // 3. Open jobs: the board linked on the site, else the usual job boards under the company's name.
  const candidates = boardLink ? [boardLink] : PROBE_PROVIDERS.flatMap((provider) => [...new Set([key, company.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-")])].map((slug) => ({ provider, slug })));
  const counts = await Promise.all(candidates.map(async (candidate) => {
    try { return { ...candidate, jobs: (await fetchBoard(candidate.provider, candidate.slug, company, fetcher)).length }; }
    catch { return { ...candidate, jobs: -1 }; }
  }));
  const best = counts.filter((entry) => entry.jobs > 0 || (boardLink && entry.jobs === 0)).sort((a, b) => b.jobs - a.jobs)[0];
  if (best) result.board = { provider: best.provider, slug: best.slug, jobs: Math.max(0, best.jobs) };
  return result;
}

export function cleanContact(input: unknown): StartupContact | null {
  const value = input && typeof input === "object" ? input as Record<string, unknown> : null;
  if (!value) return null;
  const url = (raw: unknown) => typeof raw === "string" && /^https?:\/\//i.test(raw) ? raw.slice(0, 300) : "";
  const board = value.board && typeof value.board === "object" ? value.board as Record<string, unknown> : null;
  return {
    website: url(value.website), careersUrl: url(value.careersUrl), checkedAt: typeof value.checkedAt === "string" ? value.checkedAt.slice(0, 40) : new Date().toISOString(),
    emails: (Array.isArray(value.emails) ? value.emails : []).map(String).filter((email) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)).slice(0, 4),
    board: board && typeof board.provider === "string" && typeof board.slug === "string" ? { provider: board.provider as Provider, slug: board.slug.slice(0, 200), jobs: Math.max(0, Math.round(Number(board.jobs) || 0)) } : null,
  };
}
