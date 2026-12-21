import { detectGerman } from "./fit.ts";
import { EUROPE, type RawJob } from "./job-sources.ts";

/**
 * PhD positions: detection, matching against Sagnik's research profile, and RSS/Atom feed parsing.
 * PhD leads share the job_leads table; their ids start with "phd:" so the two lists never mix.
 */

export type PhdSettings = { enabled: boolean; countries: string[]; minScore: number; searchTerms: string[]; industry: boolean; fundedOnly: boolean };
/** Countries where PhD positions are paid employment or well-funded studentships. */
export const FUNDED_PHD_COUNTRIES = ["Germany", "Switzerland", "United States", "Netherlands", "Denmark", "Sweden", "Norway", "Austria", "Finland", "Belgium", "Luxembourg"];
export const DEFAULT_PHD_SETTINGS: PhdSettings = { enabled: true, countries: FUNDED_PHD_COUNTRIES, minScore: 35, searchTerms: ["PhD", "Doktorand"], industry: true, fundedOnly: true };

export function phdSettings(stored: unknown): PhdSettings {
  const value = stored && typeof stored === "object" ? stored as Partial<PhdSettings> : {};
  const list = (input: unknown, fallback: string[]) => Array.isArray(input) ? input.map(String).map((item) => item.trim()).filter(Boolean).slice(0, 20) : fallback;
  return {
    enabled: typeof value.enabled === "boolean" ? value.enabled : DEFAULT_PHD_SETTINGS.enabled,
    countries: list(value.countries, DEFAULT_PHD_SETTINGS.countries),
    minScore: Number.isFinite(Number(value.minScore)) ? Math.max(0, Math.min(100, Number(value.minScore))) : DEFAULT_PHD_SETTINGS.minScore,
    searchTerms: list(value.searchTerms, DEFAULT_PHD_SETTINGS.searchTerms).slice(0, 3),
    industry: typeof value.industry === "boolean" ? value.industry : DEFAULT_PHD_SETTINGS.industry,
    fundedOnly: typeof value.fundedOnly === "boolean" ? value.fundedOnly : DEFAULT_PHD_SETTINGS.fundedOnly,
  };
}

/** The PhD section is switched off for now (Sagnik, Dec 2026): it is hidden and its sources aren't scanned. Its data and code stay. */
export const PHD_SECTION_ENABLED = false;

export const isPhdLeadId = (id: string) => id.startsWith("phd:");

const PHD_TITLE = /\b(?:ph\.?\s?d\.?|doctoral|doctorate|doktorand(?:in|\*in|:in)?|promotions?stelle|promotion|promovend(?:us|a)?|doktorarbeit|early[- ]stage researchers?|dphil|industrial phd|graduate research (?:assistant|fellow))\b/i;
const NOT_PHD = /\b(?:postdoc|post-doc|post doctoral|postdoctoral|professor|lecturer|faculty|tenure)\b/i;
const PHD_IN_TEXT = /\b(?:pursue a ph\.?d|obtain(?:ing)? a ph\.?d|leading to a ph\.?d|work towards a ph\.?d|doctoral (?:degree|thesis|candidate)|promotion (?:ist )?(?:möglich|erwünscht)|möglichkeit zur promotion|gelegenheit zur promotion)\b/i;

/** A PhD position: a PhD in the title, or a research-assistant post that leads to a doctorate. */
export function isPhdPosition(title: string, text = "") {
  if (NOT_PHD.test(title)) return false;
  if (PHD_TITLE.test(title)) return true;
  return /\b(?:wissenschaftliche\S* mitarbeiter|research (?:assistant|associate)|research engineer)\b/i.test(title) && PHD_IN_TEXT.test(text);
}

// Research topics from the CV, weighted by how central they are (thesis: multilingual LLM inference; work: LLM
// fine-tuning, alignment, distillation, calibration, RAG; background: healthcare data, privacy, data engineering).
const TOPICS: { label: string; weight: number; pattern: RegExp }[] = [
  { label: "LLMs", weight: 14, pattern: /\b(?:large language models?|llms?|foundation models?|language models?|generative ai|genai|transformers?)\b/i },
  { label: "NLP", weight: 12, pattern: /\b(?:nlp|natural language|computational linguistics|text mining|language technolog(?:y|ies)|nlu)\b/i },
  { label: "Multilingual", weight: 12, pattern: /\b(?:multilingual|cross-?lingual|low-resource|machine translation|translation|bengali|indic languages)\b/i },
  { label: "Alignment & RL", weight: 9, pattern: /\b(?:alignment|rlhf|preference (?:learning|optimi[sz]ation)|dpo|reinforcement learning|reward model)/i },
  { label: "Trustworthy AI", weight: 9, pattern: /\b(?:calibration|uncertainty|trustworthy|reliab(?:le|ility)|robustness|interpretab(?:le|ility)|explainab(?:le|ility)|hallucination|safety)\b/i },
  { label: "Retrieval & RAG", weight: 8, pattern: /\b(?:retrieval|rag|information retrieval|search|question answering|knowledge graphs?)\b/i },
  { label: "Efficient models", weight: 7, pattern: /\b(?:distillation|compression|quantization|efficient (?:inference|training|models?)|small language models?)\b/i },
  { label: "Evaluation", weight: 6, pattern: /\b(?:evaluation|benchmark(?:s|ing)?)\b/i },
  { label: "Machine learning", weight: 6, pattern: /\b(?:machine learning|deep learning|neural networks?|representation learning|artificial intelligence|\bai\b)\b/i },
  { label: "Health AI", weight: 6, pattern: /\b(?:clinical|medical|healthcare|health data|biomedical)\b/i },
  { label: "Privacy", weight: 5, pattern: /\b(?:privacy|federated learning|de-?identification|anonymi[sz]ation)\b/i },
  { label: "Speech & multimodal", weight: 5, pattern: /\b(?:speech|spoken|multimodal|vision[- ]language)\b/i },
  { label: "Robotics & vision", weight: 4, pattern: /\b(?:robotics?|computer vision|embodied)\b/i },
  { label: "Data systems", weight: 3, pattern: /\b(?:data engineering|big data|distributed systems|databases?)\b/i },
];
/** Topic names, for the PhD section's Topic filter. */
export const PHD_TOPICS = TOPICS.map((topic) => topic.label);
const FUNDED = /\b(?:fully[- ]funded|funded (?:position|phd|studentship|doctoral)|funding (?:is )?(?:available|provided)|stipends?|scholarships?|studentships?|bursary|fellowships?|tuition fees? (?:are |will be )?(?:covered|paid|waived)|tv-?l|tv-?öd|tv entgo|e ?13|eg ?13|entgeltgruppe|pay (?:group|grade|scale)|remuneration|salary|gehalt|vergütung|bezahlung|employment contract|paid position|cdd|full[- ]time position|marie (?:skłodowska-)?curie|msca)\b/i;
const SALARIED_PHD_COUNTRIES = new Set(["Germany", "Switzerland", "Netherlands", "Denmark", "Sweden", "Norway", "Finland", "Austria", "Luxembourg", "Belgium"]);
// No funding: the candidate pays or brings their own money.
const UNFUNDED = /\b(?:self[- ]funded|unfunded|not funded|no funding|without funding|own funding|bring (?:their|your) own funding|must (?:secure|obtain) (?:their|your) own funding|fees? apply|tuition fees? (?:of|are) (?:£|€|\$)|competition[- ]funded)\b/i;
// A university research post (wissenschaftliche Mitarbeiterin, research associate) is a paid contract even when the ad names no pay grade.
const PAID_POST = /\b(?:wissenschaftliche\S* mitarbeiter\S*|research (?:assistant|associate)|doktorand\S*stelle|promotionsstelle|early[- ]stage researchers?)\b/i;

const MONTHS: Record<string, number> = { jan: 0, january: 0, januar: 0, feb: 1, february: 1, februar: 1, mar: 2, march: 2, märz: 2, apr: 3, april: 3, may: 4, mai: 4, jun: 5, june: 5, juni: 5, jul: 6, july: 6, juli: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9, okt: 9, oktober: 9, nov: 10, november: 10, dec: 11, december: 11, dez: 11, dezember: 11 };
/** Reads an application deadline such as "Closing date: 15 January 2027" or "Bewerbungsfrist: 15.01.2027". */
export function findDeadline(text: string): string {
  const near = text.match(/(?:deadline|closing date|apply (?:by|before|until)|applications? (?:close|due|until|by)|bewerbungsfrist|bewerbungsschluss|bewerbung bis)[^0-9a-z]{0,25}([^\n]{0,40})/i)?.[1] || "";
  let match = near.match(/(\d{1,2})\.\s?(\d{1,2})\.\s?(20\d{2})/);
  if (match) return new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]))).toISOString().slice(0, 10);
  match = near.match(/(20\d{2})-(\d{2})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  match = near.match(/(\d{1,2})(?:st|nd|rd|th)?\.?\s+([a-zä]{3,9})\.?,?\s+(20\d{2})/i) || null;
  if (match && MONTHS[match[2].toLowerCase()] !== undefined) return new Date(Date.UTC(Number(match[3]), MONTHS[match[2].toLowerCase()], Number(match[1]))).toISOString().slice(0, 10);
  match = near.match(/([a-zä]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})/i);
  if (match && MONTHS[match[1].toLowerCase()] !== undefined) return new Date(Date.UTC(Number(match[3]), MONTHS[match[1].toLowerCase()], Number(match[2]))).toISOString().slice(0, 10);
  return "";
}

export type PhdAnalysis = { score: number; topics: string[]; funded: boolean; language: string; deadline: string };
export function analyzePhd(title: string, text: string): PhdAnalysis {
  const all = `${title}\n${text}`;
  const topics = TOPICS.filter((topic) => topic.pattern.test(all));
  // Topics named in the title count double: they are what the position is about.
  const topicScore = Math.min(60, topics.reduce((sum, topic) => sum + topic.weight * (topic.pattern.test(title) ? 2 : 1), 0));
  const funded = !UNFUNDED.test(all) && (FUNDED.test(all) || PAID_POST.test(title));
  const german = detectGerman(all);
  const language = german.language === "German required" ? "German required" : "";
  let score = 25 + topicScore + (funded ? 10 : 0) - (language ? 15 : 0);
  if (!topics.length) score -= 15;
  return { score: Math.max(0, Math.min(100, Math.round(score))), topics: topics.map((topic) => topic.label), funded, language, deadline: findDeadline(all) };
}

/** Turns raw postings into PhD leads (ids "phd:…"), keeping open positions in the chosen countries above the minimum score. */
export function scorePhd(jobs: RawJob[], provider: string, source: string, settings: PhdSettings, now = Date.now()) {
  const countries = new Set(settings.countries);
  // Feeds that list only doctoral positions (DAAD PhDGermany) keep every item, not only those titled "PhD".
  const allPhd = provider === "feed" && isPhdOnlyFeed(source);
  const out = [];
  for (const job of jobs) {
    if (allPhd ? NOT_PHD.test(job.title) : !isPhdPosition(job.title, job.description)) continue;
    // A posting with no readable country is kept: the feeds themselves are chosen by country.
    const inCountry = !job.country || countries.has(job.country) || (countries.has("Europe") && EUROPE.has(job.country));
    if (!inCountry) continue;
    const analysis = analyzePhd(job.title, job.description);
    if (analysis.deadline && Date.parse(analysis.deadline) + 86_400_000 < now) continue;
    if (analysis.score < settings.minScore) continue;
    // In these countries a doctoral position is a salaried job (or a funded fellowship), unless the ad says otherwise.
    const funded = analysis.funded || (SALARIED_PHD_COUNTRIES.has(job.country) && !UNFUNDED.test(`${job.title}\n${job.description}`));
    if (settings.fundedOnly && !funded) continue;
    const flags = [funded ? "Funded" : "", analysis.deadline ? `Deadline ${analysis.deadline}` : ""].filter(Boolean);
    out.push({
      id: `phd:${provider}:${source}:${job.externalId}`.slice(0, 300), provider, company: job.company || source, title: job.title, location: job.location, country: job.country,
      url: job.url, postedAt: job.postedAt, snippet: [analysis.topics.slice(0, 6).join(", "), flags.join(" · ")].filter(Boolean).join(" — "),
      fitScore: analysis.score, visaSignal: funded ? "Funded" : "", languageSignal: analysis.language,
    });
  }
  return out;
}

/** Feeds that publish only doctoral positions. */
export const isPhdOnlyFeed = (url: string) => /\/\/api\.daad\.de\/api\/feeds\/rss\/[a-z]{2}\/phd\.xml|naturecareers\/jobsrss\/\?(?:.*&)?JobType=24\b/i.test(url);

/** DAAD's PhDGermany database comes first: it lists doctoral positions across Germany, most with a pay grade and deadline. */
export const DAAD_PHD_FEED = { name: "DAAD PhDGermany", url: "https://api.daad.de/api/feeds/rss/en/phd.xml" };

/** PhD sources in well-funded countries, DAAD first. Nature Careers' PhD listings cover the US and Switzerland too. Add more in the PhD section. */
export const SUGGESTED_PHD_FEEDS: { name: string; url: string }[] = [
  DAAD_PHD_FEED,
  { name: "Max Planck Society", url: "https://www.mpg.de/feeds/jobs.rss" },
  // PhDFinder republishes PhD adverts (many from DAAD's database) with a link to the original.
  { name: "PhDFinder (many DAAD adverts)", url: "https://phdfinder.com/feed/" },
  { name: "Helmholtz Association", url: "https://helmholtz.de/en/xml-export-nature" },
  { name: "Nature Careers · PhD positions", url: "https://www.nature.com/naturecareers/jobsrss/?JobType=24" },
  { name: "Nature Careers · PhD in machine learning", url: "https://www.nature.com/naturecareers/jobsrss/?JobType=24&Keywords=machine+learning" },
];
/**
 * Top universities in Germany and Switzerland (Sagnik's list, Dec 2026). Job feeds where the university has one,
 * otherwise its job-listing page, whose links to doctoral and research posts are read.
 */
export const UNIVERSITY_PHD_SOURCES: { name: string; url: string }[] = [
  { name: "TU Munich (TUM)", url: "https://portal.mytum.de/jobs/asRss" },
  { name: "University of Tübingen", url: "https://uni-tuebingen.de/en/university/careers/job-vacancies/feed.xml" },
  { name: "TU Berlin", url: "https://www.jobs.tu-berlin.de/en/job-postings.atom" },
  { name: "Karlsruhe Institute of Technology (KIT)", url: "https://www.kit.edu/career/jobs.php" },
  { name: "University of Bonn", url: "https://www.uni-bonn.de/en/university/working-at-the-university/job-opportunities/vacancies" },
  { name: "University of Freiburg", url: "https://uni-freiburg.de/en/jobs/" },
  { name: "Cyber Valley (Stuttgart · Tübingen AI)", url: "https://www.cyber-valley.de/en/jobs" },
  { name: "DKFZ Heidelberg", url: "https://www.dkfz.de/xml/rssfeed/2.0/jobs.php" },
  { name: "ETH Zurich · Computer Science", url: "https://inf.ethz.ch/department/open-positions.html" },
  { name: "EPFL · PhD positions", url: "https://epfl.ch/about/working/working-at-epfl/job-openings/phd-student" },
];
SUGGESTED_PHD_FEEDS.push(...UNIVERSITY_PHD_SOURCES);

/** UK feeds suggested before Dec 2026; UK studentships pay less, so they are no longer suggested. */
export const RETIRED_PHD_FEEDS = ["https://jobs.leeds.ac.uk/RSS/rss.aspx", "https://jobs.soton.ac.uk/RSS", "https://jobs.surrey.ac.uk/RSS/rss.aspx", "https://hr-jobs.lancaster.ac.uk/RSS"];
