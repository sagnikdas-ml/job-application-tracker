import { INITIAL_CANDIDATE_PROFILE } from "./candidate-profile.ts";

/**
 * Deterministic, local job-description analysis. No AI service and no network:
 * keyword coverage against the CV profile plus rules for language, visa, seniority and work mode.
 */

type Term = { label: string; pattern: RegExp; weight: number };
const term = (label: string, pattern: string, weight = 2): Term => ({ label, pattern: new RegExp(`(?<![\\w-])(?:${pattern})(?![\\w-])`, "i"), weight });

// Skills from Sagnik's CV (Applied AI Engineer, Dec 2026), with common aliases.
// Weight 3 = core strengths the CV proves in depth, 2 = solid, 1 = generic (shows up in most postings).
const PROFILE_TERMS: Term[] = [
  term("Python", "python", 3), term("LLMs", "llms?|large language models?|gpt|generative ai|genai|gen ai|foundation models?", 3),
  term("NLP", "nlp|natural language processing|text mining|nlu|multilingual", 3), term("RAG", "rag|retrieval[- ]augmented(?: generation)?|hybrid (?:search|retrieval)|bm25", 3),
  term("Fine-tuning (LoRA/QLoRA/PEFT)", "fine[- ]?tun(?:e|ed|ing)|lora|qlora|peft|sft|distillation", 3), term("PyTorch", "pytorch|torch", 3),
  term("Alignment (PPO/DPO/GRPO)", "rlhf|dpo|ppo|grpo|preference optimi[sz]ation|alignment", 3), term("LLM serving (vLLM)", "vllm|llm serving|model serving|inference serving|quanti[sz](?:ation|ed)", 3),
  term("Spark", "spark|pyspark|apache spark", 3), term("Airflow / Composer", "airflow|cloud composer", 3), term("BigQuery", "bigquery|big query", 3),
  term("ETL / data pipelines", "etl|elt|data pipelines?|data ingestion|batch pipelines?|cdc|change data capture", 3), term("GCP", "gcp|google cloud(?: platform)?|vertex ai", 2),
  term("Hugging Face", "hugging ?face|transformers library", 2), term("Transformers", "transformers?(?! library)|attention mechanisms?", 2),
  term("LLM evaluation", "(?:llm|model) evaluation|evals?|benchmark(?:s|ing)?|evaluation (?:frameworks?|metrics|pipelines?|harness)|calibration", 2),
  term("Vector search", "faiss|vector (?:search|databases?|stores?|db)|embeddings?|semantic search", 2), term("SQL", "sql", 2),
  term("Machine learning", "machine learning|ml models?|deep learning|neural networks?", 2), term("Data modelling", "data model(?:l)?ing|dimensional model(?:l)?ing|data warehous(?:e|ing)", 2),
  term("Data lineage & governance", "data lineage|lineage|data governance|data quality|data validation", 2), term("Scala", "scala", 2),
  term("SAP data", "sap (?:ecc|s/4hana|s4hana|data|bw)|s/4hana", 2), term("Azure", "azure", 2), term("FastAPI", "fastapi", 2),
  term("Slurm / GPU training", "slurm|gpu (?:clusters?|training)|a100|h100|multi-gpu|hpc", 2), term("Agents", "agentic|ai agents?|llm agents?|tool use|function calling", 2),
  term("Computer vision", "computer vision|opencv|image (?:processing|recognition)|cnn", 2), term("OCR / documents", "ocr|document (?:ai|processing|understanding)", 2),
  term("Healthcare data (HL7)", "hl7|fhir|healthcare data|clinical data|hipaa", 2), term("Docker", "docker|containeri[sz](?:ed|ation)", 2),
  term("CI/CD", "ci/cd|ci ?cd|continuous (?:integration|delivery|deployment)|github actions", 1), term("TypeScript", "typescript", 1),
  term("PostgreSQL", "postgres(?:ql)?", 1), term("Looker / BI", "looker|bi dashboards?|business intelligence", 1), term("REST APIs", "rest(?:ful)? apis?|api development", 1),
  term("Prompt engineering", "prompt(?:ing| engineering)", 1), term("Pandas / NumPy", "pandas|numpy", 1), term("Git", "git|github|gitlab", 1), term("Linux", "linux|unix", 1),
];

// Frequently requested skills the CV does not show; surfaced as gaps to address or learn.
const GAP_TERMS: Term[] = [
  term("Kubernetes", "kubernetes|k8s"), term("AWS", "aws|amazon web services|sagemaker|lambda"), term("Terraform / IaC", "terraform|infrastructure as code|iac|pulumi"),
  term("dbt", "dbt"), term("Snowflake", "snowflake"), term("Databricks", "databricks|delta lake"), term("Kafka / streaming", "kafka|kinesis|flink|stream processing"),
  term("TensorFlow / Keras", "tensorflow|keras"), term("LangChain / LlamaIndex", "langchain|llama ?index|langgraph"), term("MLOps tooling", "mlops|mlflow|kubeflow|weights (?:&|and) biases|wandb"),
  term("Go", "golang"), term("Java", "java"), term("JavaScript / React", "javascript|node\\.?js|react"), term("Rust", "rust"), term("C++", "c\\+\\+"),
  term("NoSQL", "mongodb|nosql|cassandra|dynamodb|redis"), term("Elasticsearch", "elasticsearch|opensearch"), term("Power BI / Tableau", "power ?bi|tableau"),
  term("Statistics / A/B testing", "a/b test(?:ing|s)?|experimentation platform|causal inference"),
  term("Distributed training", "deepspeed|fsdp|megatron"), term("Inference optimisation", "tensorrt|onnx|triton"),
];

/** Lines that only describe nice-to-haves, so a gap there costs little. */
const NICE_TO_HAVE = /\b(?:nice[- ]to[- ]have|a plus|is a bonus|bonus points?|preferred|ideally|advantage(?:ous)?|desirable|wünschenswert|von vorteil|optional)\b/i;

const TARGET_ROLE = /\b(?:ai|a\.i\.|ml|machine learning|llm|nlp|genai|generative|data|deep learning|research|applied scientist|mlops|analytics|ki|daten)\b/i;
// Titles that are not hands-on engineering/science roles, even when they mention AI or data.
const NON_ENGINEERING = /\b(?:product (?:manager|owner|lead)|program(?:me)? manager|project manager|sales|account (?:executive|manager|director)|business (?:partner|development|analyst)|(?:solution|solutions|functional|management|strategy) consultant|consultant|value engineer|customer success|marketing|recruit(?:er|ing)|talent|designer|people (?:ops|partner)|legal|counsel|finance manager|accountant|support specialist)\b/i;
const STRONG_ROLE = /\b(?:ai engineer|analytics engineer|big data engineer|nlp scientist|ml engineer|machine learning engineer|llm engineer|nlp engineer|applied (?:ai|ml)|data engineer|data platform|research engineer|ai developer|genai|generative ai|mlops|ki[- ]?(?:engineer|entwickler)|data scientist)\b/i;

export type Seniority = "Intern / student" | "Junior" | "Mid" | "Senior" | "Lead / Staff+" | "Unknown";
export type JobAnalysis = {
  score: number;
  /** How the score adds up: skills /45, role /25, experience /15, language and work rights /15. */
  parts: { skills: number; role: number; experience: number; access: number };
  matched: string[];
  gaps: string[];
  roleMatch: "strong" | "related" | "weak";
  seniority: Seniority;
  yearsRequired: number | null;
  language: "English only" | "German a plus" | "German required" | "Dutch required" | "Unknown";
  germanLevel: string;
  descriptionLanguage: "German" | "English";
  visa: "Sponsorship offered" | "No sponsorship" | "Unknown";
  workMode: "Remote" | "Hybrid" | "On-site" | "";
  track: "AI" | "Data";
  recommendedResume: string;
  flags: { tone: "good" | "warn" | "bad"; text: string }[];
};


const GERMAN_WORDS = /\b(?:und|wir|sie|der|die|das|mit|für|ihre|deine|bei|eine?n?|auf|sowie|kenntnisse|erfahrung|aufgaben|profil)\b/gi;

const DUTCH_WORDS = /\b(?:het|een|van|voor|zijn|wij|jij|je|ons|onze|naar|bij|ook|werk|ervaring|kennis|functie|wat ga je doen|wie ben jij|wat bieden wij)\b/gi;

/** "text" when the posting itself is in Dutch, "required" when it asks for fluent Dutch, otherwise null. */
export function detectDutch(text: string): "text" | "required" | null {
  if (/\b(?:fluent|native|excellent|proficient|strong|business[- ]level|vloeiend|uitstekende?)\b[^.\n]{0,30}\b(?:dutch|nederlands)\b|\b(?:dutch|nederlands)\b[^.\n]{0,30}\b(?:is (?:a )?(?:must|required|mandatory)|required|vereist|noodzakelijk)\b/i.test(text)
    && !/\bdutch\b[^.\n]{0,30}\b(?:a plus|nice to have|advantage|bonus)\b/i.test(text)) return "required";
  return (text.match(DUTCH_WORDS)?.length || 0) > Math.max(10, text.split(/\s+/).length * 0.05) ? "text" : null;
}

export function detectGerman(text: string) {
  const lower = text.toLowerCase();
  const levelMatch = lower.match(/\b(?:german|deutsch(?:kenntnisse)?)\b[^.\n]{0,40}?\b(c2|c1|b2|b1)\b|\b(c2|c1|b2|b1)\b[^.\n]{0,25}?\b(?:german|deutsch)/i);
  const level = (levelMatch?.[1] || levelMatch?.[2] || "").toUpperCase();
  const required = /\b(?:fluent|fließend(?:e|es)?|verhandlungssicher(?:e|es)?|excellent|very good|sehr gute?|native|business[- ]fluent|proficient|strong)\b[^.\n]{0,40}\b(?:german|deutsch)|\b(?:german|deutsch)\b[^.\n]{0,30}\b(?:is (?:a )?(?:must|required|mandatory)|required|zwingend|erforderlich|vorausgesetzt|in wort und schrift)|\bgerman (?:and|&) english\b[^.\n]{0,30}\b(?:fluent|required|essential)|\bdeutsch(?:- und |\s*(?:&|und)\s*)englisch/i.test(text);
  const plus = /\b(?:german|deutsch)\b[^.\n]{0,40}\b(?:a plus|is a plus|nice to have|advantage|bonus|wünschenswert|von vorteil|plus)\b|\b(?:nice to have|plus|bonus)\b[^.\n]{0,30}\bgerman\b/i.test(text);
  const englishOnly = /\b(?:no german (?:required|needed)|german (?:is )?not (?:required|necessary|needed)|english[- ]speaking (?:team|environment|company)|working language is english|company language is english|keine deutschkenntnisse)\b/i.test(text);
  const descriptionLanguage = (text.match(GERMAN_WORDS)?.length || 0) > Math.max(12, text.split(/\s+/).length * 0.04) ? "German" as const : "English" as const;
  let language: JobAnalysis["language"] = "Unknown";
  if (englishOnly) language = "English only";
  else if (required || ["C1", "C2"].includes(level)) language = "German required";
  else if (plus || level === "B1" || level === "B2") language = "German a plus";
  else if (descriptionLanguage === "German") language = "German required";
  else if (text.length > 400) language = "English only";
  return { language, level, descriptionLanguage };
}

export function detectVisa(text: string): JobAnalysis["visa"] {
  if (/\b(?:(?:unable|not able|cannot|can't|do not|don't|will not|won't|no)\b[^.\n]{0,30}\b(?:visa )?sponsor(?:ship)?|without (?:the need for )?(?:visa )?sponsorship|must (?:already )?(?:have|hold|possess) (?:the |a )?(?:valid )?(?:right|permit|authori[sz]ation) to work|eu (?:citizenship|passport) (?:is )?required|eligible to work in the (?:eu|eea|netherlands|ireland|uk) without)/i.test(text)) return "No sponsorship";
  if (/\b(?:visa sponsorship (?:is )?(?:available|offered|provided|possible)|we (?:can |will |do )?sponsor|sponsor(?:ship)? (?:for )?(?:visas?|work permits?)|relocation (?:support|package|assistance)|blue card support|kennismigrant|highly skilled migrant|critical skills (?:employment )?permit|visa support|unterstützung bei (?:visum|umzug))/i.test(text)) return "Sponsorship offered";
  return "Unknown";
}

const WORD_NUMBERS: Record<string, string> = { one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", zwei: "2", drei: "3", vier: "4", fünf: "5", sechs: "6" };

/** Years of experience asked for: the lowest number of a range ("3-5 years" = 3), the highest across requirements. */
export function detectYears(text: string): number | null {
  const normalized = text.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|zwei|drei|vier|fünf|sechs)\b(?=\s*\+?\s*(?:\(\d+\)\s*)?(?:years?|jahre))/gi, (word) => WORD_NUMBERS[word.toLowerCase()]);
  const found = [
    ...[...normalized.matchAll(/(\d{1,2})\s*\+?\s*(?:-|–|to|bis)?\s*(?:\d{1,2}\s*\+?\s*)?(?:years?|yrs?|jahre?n?)\b[^.\n]{0,40}?(?:experience|erfahrung|berufserfahrung|in (?:a |an )?(?:similar|relevant|comparable))/gi)].map((match) => Number(match[1])),
    ...[...normalized.matchAll(/(?:experience|erfahrung|berufserfahrung)[^.\n\d]{0,30}?(?:of |von |at least |mindestens |minimum (?:of )?)?(\d{1,2})\s*\+?\s*(?:years?|yrs?|jahre?n?)\b/gi)].map((match) => Number(match[1])),
  ].filter((years) => years > 0 && years < 25);
  return found.length ? Math.max(...found) : null;
}

export function detectSeniority(title: string, text: string): { seniority: Seniority; years: number | null } {
  const years = detectYears(text);
  if (/\b(?:intern(?:ship)?|praktik(?:um|ant)|werkstudent|working student|student assistant|thesis|abschlussarbeit|trainee)\b/i.test(title)) return { seniority: "Intern / student", years };
  if (/\b(?:principal|staff|head of|director|vp|lead|leiter|chief|architect)\b/i.test(title)) return { seniority: "Lead / Staff+", years };
  if (/\b(?:senior|sr\.?)\b/i.test(title)) return { seniority: "Senior", years };
  if (/\b(?:junior|jr\.?|graduate|entry[- ]level|berufseinsteiger|new grad)\b/i.test(title)) return { seniority: "Junior", years };
  if (years !== null) return { seniority: years >= 7 ? "Senior" : years <= 2 ? "Junior" : "Mid", years };
  return { seniority: "Unknown", years };
}

function detectWorkMode(text: string): JobAnalysis["workMode"] {
  const head = text.slice(0, 3000);
  if (/\bhybrid\b/i.test(head)) return "Hybrid";
  if (/\b(?:fully remote|100% remote|remote[- ]first|remote-friendly|work from anywhere|remote \(|\(remote\)|homeoffice|home office)\b/i.test(head)) return "Remote";
  if (/\b(?:on[- ]?site|in[- ]office|vor ort|präsenz)\b/i.test(head)) return "On-site";
  return "";
}

/** Which résumé to send: Germany → 26a (English) / 26b (German Lebenslauf); elsewhere → 26c. Data-heavy roles use the data variant. */
export function recommendResume(country: string, track: "AI" | "Data", descriptionLanguage: "German" | "English") {
  const germany = !country || /germany|deutschland|^de$/i.test(country);
  const base = germany ? (descriptionLanguage === "German" ? "26b" : "26a") : "26c";
  return track === "Data" ? `${base} data` : base;
}

/** Sagnik's CV: about six years of production data and software work (2018–2024), applied AI since 2026, German B1. */
export const CANDIDATE_YEARS = 6;
const SWEET_SPOT = /\b(?:llm|nlp|genai|generative|applied (?:ai|ml)|ai engineer|data engineer(?:ing)?|data platform|analytics engineer|machine learning engineer|ml engineer)\b/i;
const DATA_TITLE = /\b(?:data|analytics|etl|bi|platform)\b/i;

export function analyzeJob(input: { title?: string; text: string; country?: string }): JobAnalysis {
  const title = input.title || "";
  const body = input.text || "";
  const text = `${title}\n${body}`;
  const lines = text.split(/\n|(?<=[.;•])\s+/);
  const mustText = lines.filter((line) => !NICE_TO_HAVE.test(line)).join("\n");
  const matchedTerms = PROFILE_TERMS.filter((entry) => entry.pattern.test(text));
  const gapTerms = GAP_TERMS.filter((entry) => entry.pattern.test(text));
  const mustGaps = gapTerms.filter((entry) => entry.pattern.test(mustText));
  const matched = matchedTerms.map((entry) => entry.label);
  const gaps = gapTerms.map((entry) => entry.label);
  const roleText = title || text.slice(0, 300);
  const roleMatch: JobAnalysis["roleMatch"] = NON_ENGINEERING.test(roleText) ? "weak" : STRONG_ROLE.test(roleText) ? "strong" : TARGET_ROLE.test(roleText) ? "related" : "weak";
  const { seniority, years } = detectSeniority(title, text);
  const dutch = detectDutch(text);
  const detected = detectGerman(body);
  const german: { language: JobAnalysis["language"]; level: string; descriptionLanguage: JobAnalysis["descriptionLanguage"] } = dutch ? { ...detected, language: "Dutch required" } : detected;
  const visa = detectVisa(text);
  const workMode = detectWorkMode(text);
  const dataSignals = (text.match(/\b(?:data engineer(?:ing)?|etl|elt|pipelines?|warehouse|bigquery|spark|dbt|airflow|lakehouse|data platform|analytics engineer)\b/gi) || []).length;
  const aiSignals = (text.match(/\b(?:llms?|nlp|machine learning|deep learning|genai|generative|rag|pytorch|fine-tun\w*|transformers?|computer vision|ai engineer)\b/gi) || []).length;
  const track: JobAnalysis["track"] = dataSignals > aiSignals ? "Data" : "AI";
  const country = input.country || "";
  const abroad = Boolean(country) && !/germany|deutschland/i.test(country);
  const dataTitle = DATA_TITLE.test(title);
  const flags: JobAnalysis["flags"] = [];

  // 1. Skills (45): weighted CV matches against weighted gaps; a must-have gap costs more than a nice-to-have.
  //    The +5 keeps a thin posting that names two skills from scoring like a perfect match.
  const have = matchedTerms.reduce((sum, entry) => sum + entry.weight, 0);
  const missing = gapTerms.reduce((sum, entry) => sum + (mustGaps.includes(entry) ? 2.5 : 0.75), 0);
  const thin = body.trim().length < 300;
  const skills = Math.min(thin ? 18 : 45, Math.round(45 * Math.min(1, (have / (have + missing + 5)) * 1.1)));

  // 2. Role (25): a core target title, plus 5 when it is in the sweet spot of the CV (LLM/NLP/applied AI or data engineering).
  const role = (roleMatch === "strong" ? 20 : roleMatch === "related" ? 11 : 0) + (roleMatch !== "weak" && SWEET_SPOT.test(roleText) ? 5 : 0);

  // 3. Experience (15): years asked against the CV's six, then the title level.
  let experience = years === null ? 12 : years <= CANDIDATE_YEARS ? 15 : years === 7 ? 11 : years === 8 ? 7 : years <= 10 ? 2 : -5;
  if (seniority === "Lead / Staff+") experience -= /\b(?:principal|head of|director|vp|chief)\b/i.test(title) ? 18 : dataTitle ? 6 : 12;
  else if (seniority === "Senior" && !dataTitle) experience -= 3;
  else if (seniority === "Intern / student") experience -= 25;

  // 4. Language and work rights (15).
  let access = 15;
  if (german.language === "German required") access = german.level === "B1" ? 13 : german.level === "B2" ? 8 : -10;
  else if (german.language === "Dutch required") access = -15;
  if (visa === "No sponsorship") access -= abroad ? 20 : 2;
  else if (visa === "Sponsorship offered") access += 3;

  const parts = { skills, role, experience: Math.max(-25, experience), access };
  const score = Math.max(0, Math.min(100, skills + role + parts.experience + access));

  if (german.language === "German required") {
    flags.push({ tone: german.level === "B1" ? "good" : german.level === "B2" ? "warn" : "bad", text: german.level ? `German ${german.level} requested (you: B1, B2 in progress)` : "Fluent German expected (you: B1)" });
  } else if (german.language === "German a plus") flags.push({ tone: "good", text: "German is a plus, not required" });
  else if (german.language === "Dutch required") flags.push({ tone: "bad", text: dutch === "text" ? "Posting is written in Dutch — Dutch is almost certainly required" : "Fluent Dutch required" });
  else if (german.language === "English only") flags.push({ tone: "good", text: "English working language" });
  if (visa === "No sponsorship") flags.push({ tone: abroad ? "bad" : "warn", text: abroad ? "States no visa sponsorship / existing work rights required" : "Mentions existing work authorisation — your German permit route may still apply" });
  else if (visa === "Sponsorship offered") flags.push({ tone: "good", text: "Visa sponsorship or relocation support mentioned" });
  if (seniority === "Lead / Staff+") flags.push({ tone: "warn", text: dataTitle ? "Lead/Staff data title — possible with your 6 years" : "Lead/Staff-level title — stretch role" });
  if (seniority === "Senior" && !dataTitle) flags.push({ tone: "warn", text: "Senior AI title — lead with your 6 years of production data work" });
  if (seniority === "Junior") flags.push({ tone: "warn", text: "Junior title — check the level and that pay clears the Blue Card threshold" });
  if (seniority === "Intern / student") flags.push({ tone: "warn", text: "Internship / working-student role" });
  if (years !== null && years > CANDIDATE_YEARS) flags.push({ tone: "warn", text: `Asks for ${years}+ years` });
  else if (years !== null) flags.push({ tone: "good", text: `${years}+ years requested (you have 6+ across data, software and AI)` });
  if (mustGaps.length) flags.push({ tone: "warn", text: `Missing: ${mustGaps.slice(0, 3).map((entry) => entry.label).join(", ")}` });
  if (roleMatch === "weak") flags.push({ tone: "warn", text: "Title is outside your AI / data targets" });
  if (thin) flags.push({ tone: "warn", text: "Short posting — the score is rough" });

  return {
    score, parts, matched, gaps, roleMatch, seniority, yearsRequired: years,
    language: german.language, germanLevel: german.level, descriptionLanguage: german.descriptionLanguage, visa, workMode, track,
    recommendedResume: recommendResume(country, track, german.descriptionLanguage), flags,
  };
}

export const TARGET_ROLES = INITIAL_CANDIDATE_PROFILE.targetRoles;
