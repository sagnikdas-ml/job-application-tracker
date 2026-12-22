export type ExtractedJob = Partial<Record<"company" | "position" | "city" | "country" | "workMode" | "salaryRange" | "deadlineAt" | "contactEmail" | "jobUrl", string>>;
/** cities: known city names, so a city named once in the prose ("our Zurich office") can be picked up safely. */
export type ExtractOptions = { cities?: string[] };

// Country names (English, German, local) to the names the app uses.
const COUNTRY_NAMES: [RegExp, string][] = [
  [/\b(?:germany|deutschland)\b/i, "Germany"], [/\b(?:netherlands|the netherlands|nederland|holland)\b/i, "Netherlands"], [/\b(?:ireland|éire)\b/i, "Ireland"],
  [/\b(?:austria|österreich)\b/i, "Austria"], [/\b(?:switzerland|schweiz|suisse|svizzera)\b/i, "Switzerland"], [/\b(?:belgium|belgien|belgique|belgië)\b/i, "Belgium"],
  [/\bluxembourg\b/i, "Luxembourg"], [/\b(?:france|frankreich)\b/i, "France"], [/\b(?:spain|españa|spanien)\b/i, "Spain"], [/\b(?:portugal)\b/i, "Portugal"],
  [/\b(?:denmark|danmark|dänemark)\b/i, "Denmark"], [/\b(?:sweden|sverige|schweden)\b/i, "Sweden"], [/\b(?:finland|suomi|finnland)\b/i, "Finland"],
  [/\b(?:poland|polska|polen)\b/i, "Poland"], [/\b(?:czechia|czech republic|tschechien)\b/i, "Czechia"], [/\b(?:united kingdom|uk|england|great britain)\b/, "United Kingdom"],
];
export function countryIn(text: string) {
  return COUNTRY_NAMES.find(([pattern]) => pattern.test(text))?.[1] || "";
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", euro: "€", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', bull: "•", hellip: "…" };
function decode(value: string) {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => code[0] === "#" ? String.fromCodePoint(parseInt(code.slice(1).replace(/^x/i, ""), /^#x/i.test(code) ? 16 : 10)) : ENTITIES[code.toLowerCase()] ?? whole);
}
const SMALL_WORDS = /^(?:and|of|for|the|in|at|to|with|und|für|&)$/i;
/** "data & ai engineer" from prose becomes "Data & AI Engineer"; titles that already have capitals keep them. */
function titleCase(value: string) {
  return value.split(" ").map((word, index) => index > 0 && SMALL_WORDS.test(word) ? word.toLowerCase()
    : /^(?:ai|ml|llm|nlp|bi|ui|ux|qa|it|ki|genai|mlops)$/i.test(word) ? word.toUpperCase().replace("GENAI", "GenAI").replace("MLOPS", "MLOps")
    : word === word.toLowerCase() ? word.charAt(0).toUpperCase() + word.slice(1) : word).join(" ");
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12, januar: 1, februar: 2, märz: 3, mai: 5, juni: 6, juli: 7, okt: 10, dez: 12 };
/** Reads 31.01.2027, 2027-01-31, 31 January 2027 or January 31, 2027 as YYYY-MM-DD. */
export function parseDate(value: string) {
  let day = 0, month = 0, year = 0;
  let match = value.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (match) [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = value.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/))) [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = value.match(/\b(\d{1,2})(?:st|nd|rd|th)?\.?\s+([a-zä]{3,9})\.?,?\s+(\d{4})\b/i))) [day, month, year] = [Number(match[1]), MONTHS[match[2].toLowerCase()] ?? MONTHS[match[2].toLowerCase().slice(0, 3)] ?? 0, Number(match[3])];
  else if ((match = value.match(/\b([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i))) [month, day, year] = [MONTHS[match[1].toLowerCase().slice(0, 3)] ?? 0, Number(match[2]), Number(match[3])];
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const NOT_A_COMPANY = /^(?:we|our|the|this|you|it|they|here|there|about|join|why|who|what|how|data|ai|python|europe|germany|today|founded|requirements|benefits|team|company|position|role|job)$/i;
const NAME = "([A-Z][\\p{L}\\p{N}.&'-]*(?:\\s+(?:[A-Z][\\p{L}\\p{N}.&'-]*|&|de|of|und|and)){0,3})";
const COMPANY_PATTERNS = [
  new RegExp(`\\bFounded in \\d{4},?\\s+${NAME}\\s+(?:is|has|was)\\b`, "u"),
  new RegExp(`(?:^|[.!?]\\s+|\\n)${NAME}\\s+is\\s+(?:a|an|the|one of|Europe's|Germany's)\\b[^.\\n]{0,90}?\\b(?:company|companies|startup|start-up|scale-?up|provider|platform|firm|group|leader|business|consultancy|agency|bank|manufacturer|organi[sz]ation|employer|studio|lab)\\b`, "u"),
  new RegExp(`\\b(?:At|Bei)\\s+${NAME}\\s*,\\s+(?:we|our|wir)\\b`, "u"),
  new RegExp(`(?:^|\\n)Why\\s+${NAME}\\s*\\?`, "u"),
  new RegExp(`(?:^|\\n)(?:Life|Working) at\\s+${NAME}\\s*$`, "mu"),
  new RegExp(`\\bJoin\\s+${NAME}\\s+(?:as|and|to|in)\\b`, "u"),
  new RegExp(`(?:^|\\n)${NAME}\\s+is hiring\\b`, "u"),
];


const ROLE_WORDS = /\b(engineer|scientist|developer|architect|analyst|researcher|consultant|specialist|manager|lead|designer|intern|trainee|director|technician|entwickler|ingenieur|berater|wissenschaftler)\b/i;
const ROLE_NOISE = /^(?:jobs?|careers?|apply|job description|about (?:us|the company)|who we are|your (?:mission|role|profile)|the role|full[- ]time|part[- ]time|employment type|location|standort|job id|id|category|department|recruiter|back to|continue application|save job|role overview)$/i;
const COUNTRY = /\b(?:Germany|Deutschland|Ireland|United Kingdom|UK|Netherlands|Poland|Portugal|Spain|France|Mexico|United States|USA|Österreich|Austria)\b/gi;

function clean(value: string) {
  return value.replace(/\s+/g, " ").replace(/^[\s:：–—-]+|[\s:：–—-]+$/g, "").trim();
}

function labeled(lines: string[], labels: string[], max = 180) {
  const pattern = new RegExp(`^(?:${labels.join("|")})\\s*[:：]\\s*(.*)$`, "i");
  for (let index = 0; index < lines.length; index++) {
    const match = lines[index].match(pattern);
    if (!match) continue;
    const value = clean(match[1] || lines[index + 1] || "");
    if (value && value.length <= max && !ROLE_NOISE.test(value)) return value;
  }
  return "";
}

function roleCandidate(value: string) {
  const role = clean(value.replace(/\s+(?:\||•)\s+.*$/, "").replace(/\s*\((?:all genders|[mfdwx/ ]{3,})\)\s*$/i, ""));
  return role.length >= 5 && role.length <= 105 && ROLE_WORDS.test(role) && !ROLE_NOISE.test(role) && !/^(?:as a|we |you |at |in this role)/i.test(role) && !/\b(?:you will|we are|we offer)\b/i.test(role) && !/[.!?]$/.test(role) ? role : "";
}

function locationCandidate(value: string) {
  // Multi-city listings cannot identify which office the applicant chose.
  if (/[;|]/.test(value) || /\s+or\s+/i.test(value)) return "";
  const location = clean(value.replace(/^(?:category\s+.*?)?location\s*/i, "").replace(/\([^)]*\)/g, "").replace(COUNTRY, ""));
  const first = clean(location.split(/[,;|—]|\s+or\s+/i)[0].replace(/\b(?:area|HQ|remote|hybrid|on[- ]site)\b/gi, ""));
  return first && first.length <= 45 && !/:/.test(first) && !/^(?:remote|virtual|multiple|various|anywhere|an allen standorten)$/i.test(first) && !ROLE_WORDS.test(first) && !/\d/.test(first) ? first : "";
}

export function extractJobDescription(raw: string, options: ExtractOptions = {}): ExtractedJob {
  // Pasted job boards often use one line per field, including label/value pairs.
  const text = decode(raw.replace(/<\/?(?:p|div|h[1-6]|li|br)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ")).replace(/\u00a0/g, " ").slice(0, 60000);
  const lines = text.split(/\r?\n/).map((line) => clean(line.replace(/^(?:\s*[*•·▪◦‣-]\s*)+/, ""))).filter(Boolean);
  const header = lines.slice(0, 22);
  const result: ExtractedJob = {};

  const explicitRole = labeled(lines.slice(0, 35), ["job title", "position", "role", "stellenbezeichnung", "stelle", "jobtitel"], 110);
  const headerRole = header.slice(0, 12).map(roleCandidate).find(Boolean);
  const proseRole = text.match(/\b(?:we are (?:currently )?(?:hiring|looking for|seeking)|we're (?:hiring|looking for)|looking for|wir suchen|join (?:us|the team|our team) as|as (?:a|an|our))\s+(?:an?\s+)?(?:(?:senior|junior|talented|motivated)\s+)?([^\n.!?]{5,100}?\b(?:engineer|scientist|developer|architect|analyst|researcher|consultant|specialist|manager|lead|designer|intern|trainee|director|technician))\b/i)?.[1];
  const trimmedProseRole = proseRole?.replace(/^(?:curious and driven|highly skilled and analytical|motivated and skilled|experienced|passionate)\s+/i, "");
  const position = roleCandidate(explicitRole) || headerRole || (trimmedProseRole ? titleCase(roleCandidate(trimmedProseRole)) : "");
  if (position) result.position = position;

  const explicitCompany = labeled(lines.slice(0, 35), ["company", "employer", "unternehmen", "arbeitgeber", "firma"], 90);
  const aboutCompany = lines.slice(0, 22).find((line) => /^about [\p{L}\p{N}.& -]{2,65}$/iu.test(line) && !/^about (?:us|you|this|the |our |your )/i.test(line))?.replace(/^about\s+/i, "");
  const proseCompany = text.slice(0, 2200).match(/\b(?:at|bei)\s+([A-Z][\p{L}\p{N}.&-]*(?:\s+[A-Z][\p{L}\p{N}.&-]*){0,3})\s*,\s+we\b/u)?.[1];
  const head = text.slice(0, 4000);
  const patternCompany = COMPANY_PATTERNS.map((pattern) => (pattern.test(head) ? head : text).match(pattern)?.[1]).map((name) => clean(name || "").replace(/\s+(?:and|und|&)$/i, "")).find((name) => name && !NOT_A_COMPANY.test(name.split(" ")[0]));
  const company = clean(explicitCompany || aboutCompany || proseCompany || patternCompany || "");
  if (company && company.length <= 80 && !/^(?:the|our|this|we|job|role|team|a|an)$/i.test(company)) result.company = company;

  const explicitLocation = labeled(lines.slice(0, 45), ["location", "city", "standort", "arbeitsort", "ort"], 110);
  const standaloneLocationIndex = header.findIndex((line) => /^(?:location|city|standort|arbeitsort)$/i.test(line));
  const standaloneLocation = standaloneLocationIndex >= 0 ? header[standaloneLocationIndex + 1] : "";
  const embeddedLocation = header.find((line) => /^category\s+.{2,50}\s+location\s+.{2,55}$/i.test(line))?.match(/\blocation\s+(.+)$/i)?.[1];
  const inlineLocation = header.find((line) => /\bbased (?:in|at)\s+[A-ZÄÖÜ][\p{L}-]{2,30}(?:[,\s]|$)/u.test(line))?.match(/\bbased (?:in|at)\s+([A-ZÄÖÜ][\p{L}-]{2,30})/u)?.[1];
  const nearbyLocation = header.slice(1, 7).find((line) => line.length < 70 && /^(?:[\p{L} .-]+,\s*){1,3}(?:Germany|Deutschland|Ireland|UK|Poland|Portugal|Spain|Mexico|France|Netherlands|United States|USA|Bayern|Thuringia|Mazowieckie|Remote|Hybrid)$/iu.test(line));
  // LinkedIn-style header line: "Berlin, Germany · Hybrid" or "Munich, Bavaria, Germany (On-site)".
  const boardLine = header.slice(0, 10).map((line) => line.match(/^([\p{L} .'-]{2,40}),\s*(?:[\p{L} .'-]{2,40},\s*)?([\p{L} .'-]{2,40}?)\s*(?:[·•|]\s*(.*)|\((.*)\))?$/u)).find((match) => match && countryIn(match[2]));
  const locationText = explicitLocation || standaloneLocation || embeddedLocation || inlineLocation || nearbyLocation || (boardLine ? `${boardLine[1]}, ${boardLine[2]}` : "");
  const known = (options.cities || []).filter((name) => name.length > 3);
  const foldName = (value: string) => value.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const mentioned = (pattern: (name: string) => RegExp) => known.filter((name) => pattern(name).test(foldName(text)));
  const escape = (value: string) => foldName(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // "based in Munich", "our Zurich office", "office in Berlin"; otherwise a city that is the only one the ad names.
  const proseCities = mentioned((name) => new RegExp(`\\b(?:based in|located in|office in|position in|role in|job in|work from|standort|in unserem büro in)\\s+(?:the heart of\\s+)?${escape(name)}\\b|\\b${escape(name)}\\s+(?:office|hq|headquarters|büro)\\b`));
  const allCities = [...new Set(mentioned((name) => new RegExp(`\\b${escape(name)}\\b`)).map(foldName))];
  const city = locationCandidate(locationText) || (proseCities.length === 1 ? proseCities[0] : "") || (allCities.length === 1 ? known.find((name) => foldName(name) === allCities[0]) || "" : "");
  if (city) result.city = city;
  const country = countryIn(locationText) || (boardLine ? countryIn(boardLine[2]) : "") || countryIn(text.match(/\b(?:based in|located in|offices? in|work from|position in|role in|remote (?:in|from|within))\s+[^.\n]{0,40}/i)?.[0] || "");
  if (country) result.country = country;

  const modeLine = header.slice(0, 12).find((line) => /^(?:work (?:mode|model)|working (?:mode|model)|arbeitsmodell)\s*[:：]/i.test(line))
    || header.slice(0, 8).find((line) => /^(?:hybrid|remote|on[- ]?site|in-office|vor ort|präsenz|homeoffice|undefined\s*:\s*(?:hybrid|remote|on[- ]?site))$/i.test(line))
    || header.slice(0, 8).find((line) => line.length < 75 && /\((?:hybrid|remote|on[- ]?site)\)/i.test(line));
  const mode = modeLine || text.slice(0, 800).match(/(?:minimum of \w+ days per week on[- ]site|remote (?:or travel )?flexibility is not available|fully remote|100% remote)/i)?.[0] || "";
  const proseMode = mode || boardLine?.[3] || boardLine?.[4] || text.match(/\b(?:hybride?s? arbeiten|mobiles arbeiten|hybrid (?:work(?:ing)?|model|set-?up|role|position|office)|\d(?:-\d)? days? (?:a|per) week (?:in|at) (?:the|our) office|remote[- ]first|fully remote|100% remote|work from anywhere|remote (?:position|role|job)|on[- ]site (?:role|position)|this (?:role|position) is (?:based )?on[- ]site)\b/i)?.[0] || "";
  if (/\bhybrid|days? (?:a|per) week|mobiles arbeiten/i.test(proseMode)) result.workMode = "Hybrid";
  else if (/\b(?:remote|homeoffice|anywhere)\b/i.test(proseMode) && !/not available/i.test(proseMode)) result.workMode = "Remote";
  else if (/\b(?:on[- ]?site|in-office|vor ort|präsenz)\b|not available/i.test(proseMode)) result.workMode = "On-site";

  const salaryLine = labeled(lines, ["salary(?: range)?", "annual gross salary range", "compensation", "gehalt", "vergütung"], 120);
  const salary = salaryLine || text.match(/\b\d{2,3}(?:[.,]\d{3}|\s?[kK])\s*(?:€|EUR)?\s*(?:-|–|—|to|bis)\s*\d{2,3}(?:[.,]\d{3}|\s?[kK])\s*(?:€|EUR)(?:\s*(?:per year|p\.a\.|annually|pro jahr|brutto|gross))?/i)?.[0] || text.match(/(?:€|EUR\s*)\s*\d[\d.,]*(?:\s*[kK])?(?:\s*(?:-|–|—|to|bis)\s*(?:€|EUR\s*)?\s*\d[\d.,]*(?:\s*[kK])?)?(?:\s*(?:per year|annually|pro jahr|jährlich))?/i)?.[0];
  if (salary && /(?:€|EUR|\d)/i.test(salary)) result.salaryRange = clean(salary).slice(0, 100);

  const deadlineText = text.match(/\b(?:application deadline|apply by|apply before|deadline(?: for applications)?|closing date|bewerbungsfrist|bewerbungsschluss|bewerben sie sich bis)\b[^\n]{0,40}/i)?.[0];
  const deadline = deadlineText ? parseDate(deadlineText) : "";
  if (deadline) result.deadlineAt = deadline;

  const email = text.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/)?.[0];
  if (email) result.contactEmail = email;
  const jobUrl = labeled(lines, ["job (?:posting )?url", "application (?:url|link)", "job link"], 500) || lines.slice(0, 8).find((line) => /^https?:\/\/\S+$/i.test(line));
  if (jobUrl && /^https?:\/\//i.test(jobUrl)) result.jobUrl = jobUrl.replace(/[),.;]+$/, "");
  return result;
}
