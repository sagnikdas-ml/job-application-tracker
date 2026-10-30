export type ExtractedJob = Partial<Record<"company" | "position" | "city" | "workMode" | "salaryRange" | "contactEmail" | "jobUrl", string>>;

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

export function extractJobDescription(raw: string): ExtractedJob {
  // Pasted job boards often use one line per field, including label/value pairs.
  const text = raw.replace(/<\/?(?:p|div|h[1-6]|li|br)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").slice(0, 60000);
  const lines = text.split(/\r?\n/).map(clean).filter(Boolean);
  const header = lines.slice(0, 22);
  const result: ExtractedJob = {};

  const explicitRole = labeled(lines.slice(0, 35), ["job title", "position", "role", "stellenbezeichnung", "stelle", "jobtitel"], 110);
  const headerRole = header.slice(0, 12).map(roleCandidate).find(Boolean);
  const proseRole = text.match(/\b(?:we are (?:currently )?(?:hiring|looking for|seeking)|wir suchen|join us as|as a)\s+(?:an?\s+)?([^\n.!?]{5,100}?\b(?:engineer|scientist|developer|architect|analyst|researcher|consultant|specialist|manager|lead|designer|intern|trainee|director|technician))\b/i)?.[1];
  const trimmedProseRole = proseRole?.replace(/^(?:curious and driven|highly skilled and analytical|motivated and skilled|experienced|passionate)\s+/i, "");
  const position = roleCandidate(explicitRole) || headerRole || (trimmedProseRole ? roleCandidate(trimmedProseRole) : "");
  if (position) result.position = position;

  const explicitCompany = labeled(lines.slice(0, 35), ["company", "employer", "unternehmen", "arbeitgeber", "firma"], 90);
  const aboutCompany = lines.slice(0, 22).find((line) => /^about [\p{L}\p{N}.& -]{2,65}$/iu.test(line) && !/^about (?:us|you|this|the |our |your )/i.test(line))?.replace(/^about\s+/i, "");
  const proseCompany = text.slice(0, 2200).match(/\b(?:at|bei)\s+([A-Z][\p{L}\p{N}.&-]*(?:\s+[A-Z][\p{L}\p{N}.&-]*){0,3})\s*,\s+we\b/u)?.[1];
  const company = clean(explicitCompany || aboutCompany || proseCompany || "");
  if (company && company.length <= 80 && !/^(?:the|our|this|we|job|role|team|a|an)$/i.test(company)) result.company = company;

  const explicitLocation = labeled(lines.slice(0, 45), ["location", "city", "standort", "arbeitsort", "ort"], 110);
  const standaloneLocationIndex = header.findIndex((line) => /^(?:location|city|standort|arbeitsort)$/i.test(line));
  const standaloneLocation = standaloneLocationIndex >= 0 ? header[standaloneLocationIndex + 1] : "";
  const embeddedLocation = header.find((line) => /^category\s+.{2,50}\s+location\s+.{2,55}$/i.test(line))?.match(/\blocation\s+(.+)$/i)?.[1];
  const inlineLocation = header.find((line) => /\bbased (?:in|at)\s+[A-ZÄÖÜ][\p{L}-]{2,30}(?:[,\s]|$)/u.test(line))?.match(/\bbased (?:in|at)\s+([A-ZÄÖÜ][\p{L}-]{2,30})/u)?.[1];
  const nearbyLocation = header.slice(1, 7).find((line) => line.length < 70 && /^(?:[\p{L} .-]+,\s*){1,3}(?:Germany|Deutschland|Ireland|UK|Poland|Portugal|Spain|Mexico|France|Netherlands|United States|USA|Bayern|Thuringia|Mazowieckie|Remote|Hybrid)$/iu.test(line));
  const city = locationCandidate(explicitLocation || standaloneLocation || embeddedLocation || inlineLocation || nearbyLocation || "");
  if (city) result.city = city;

  const modeLine = header.slice(0, 12).find((line) => /^(?:work (?:mode|model)|working (?:mode|model)|arbeitsmodell)\s*[:：]/i.test(line))
    || header.slice(0, 8).find((line) => /^(?:hybrid|remote|on[- ]?site|in-office|vor ort|präsenz|homeoffice|undefined\s*:\s*(?:hybrid|remote|on[- ]?site))$/i.test(line))
    || header.slice(0, 8).find((line) => line.length < 75 && /\((?:hybrid|remote|on[- ]?site)\)/i.test(line));
  const mode = modeLine || text.slice(0, 800).match(/(?:minimum of \w+ days per week on[- ]site|remote (?:or travel )?flexibility is not available|fully remote|100% remote)/i)?.[0] || "";
  if (/\bhybrid\b/i.test(mode)) result.workMode = "Hybrid";
  else if (/\b(?:remote|homeoffice)\b/i.test(mode) && !/not available/i.test(mode)) result.workMode = "Remote";
  else if (/\b(?:on[- ]?site|in-office|vor ort|präsenz)\b|not available/i.test(mode)) result.workMode = "On-site";

  const salaryLine = labeled(lines, ["salary(?: range)?", "annual gross salary range", "compensation", "gehalt", "vergütung"], 120);
  const salary = salaryLine || text.match(/(?:€|EUR\s*)\s*\d[\d.,]*(?:\s*[kK])?(?:\s*(?:-|–|—|to|bis)\s*(?:€|EUR\s*)?\s*\d[\d.,]*(?:\s*[kK])?)?(?:\s*(?:per year|annually|pro jahr|jährlich))?/i)?.[0];
  if (salary && /(?:€|EUR|\d)/i.test(salary)) result.salaryRange = clean(salary).slice(0, 100);

  const email = text.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/)?.[0];
  if (email) result.contactEmail = email;
  const jobUrl = labeled(lines, ["job (?:posting )?url", "application (?:url|link)", "job link"], 500) || lines.slice(0, 8).find((line) => /^https?:\/\/\S+$/i.test(line));
  if (jobUrl && /^https?:\/\//i.test(jobUrl)) result.jobUrl = jobUrl.replace(/[),.;]+$/, "");
  return result;
}
