import { INITIAL_CANDIDATE_PROFILE } from "./candidate-profile.ts";

/**
 * Deterministic, local job-description analysis. No AI service and no network:
 * keyword coverage against the CV profile plus rules for language, visa, seniority and work mode.
 */

type Term = { label: string; pattern: RegExp };
const term = (label: string, pattern: string): Term => ({ label, pattern: new RegExp(`(?<![\\w-])(?:${pattern})(?![\\w-])`, "i") });

// Skills the candidate can honestly claim (from the CV profile), with common aliases.
const PROFILE_TERMS: Term[] = [
  term("Python", "python"), term("SQL", "sql"), term("PyTorch", "pytorch|torch"), term("Hugging Face", "hugging ?face|transformers library"),
  term("LLMs", "llms?|large language models?|gpt|generative ai|genai|gen ai"), term("NLP", "nlp|natural language processing|text mining"),
  term("RAG", "rag|retrieval[- ]augmented(?: generation)?"), term("Vector search", "faiss|vector (?:search|databases?|stores?)|embeddings?"),
  term("Fine-tuning (LoRA/QLoRA/PEFT)", "fine[- ]?tun(?:e|ing)|lora|qlora|peft"), term("Spark", "spark|pyspark|apache spark"),
  term("BigQuery", "bigquery|big query"), term("GCP", "gcp|google cloud(?: platform)?"), term("Airflow / Composer", "airflow|cloud composer|composer"),
  term("SAP data", "sap(?: ecc| s/4hana| s4hana)?"), term("FastAPI", "fastapi"), term("REST APIs", "rest(?:ful)? apis?|apis?"),
  term("Scala", "scala"), term("PostgreSQL", "postgres(?:ql)?"), term("Looker / BI", "looker|bi dashboards?|business intelligence"),
  term("Data lineage & governance", "data lineage|lineage|data governance|data quality|data validation"),
  term("ETL / data pipelines", "etl|elt|data pipelines?|pipelines?|data ingestion"), term("Data modelling", "data model(?:l)?ing|dimensional model(?:l)?ing"),
  term("Computer vision", "computer vision|opencv|image (?:processing|recognition)|cnn"), term("OCR / documents", "ocr|document (?:ai|processing|understanding)"),
  term("Healthcare data (HL7)", "hl7|fhir|healthcare data|clinical data"), term("Edge AI", "edge ai|raspberry pi|embedded ml|esp32"),
  term("Machine learning", "machine learning|ml models?|deep learning"), term("Evaluation", "evaluation|evals?|benchmark(?:s|ing)?"),
  term("Docker", "docker|containers?"), term("Linux", "linux|unix"), term("Git", "git|github|gitlab"), term("Azure IAM", "azure"),
  term("Agents", "agents?|agentic|tool use"), term("Prompt engineering", "prompt(?:ing| engineering)"), term("Pandas / NumPy", "pandas|numpy"),
];

// Frequently requested skills the CV does not show; surfaced as gaps to address or learn.
const GAP_TERMS: Term[] = [
  term("Kubernetes", "kubernetes|k8s"), term("AWS", "aws|amazon web services|sagemaker|s3|lambda"), term("Terraform / IaC", "terraform|infrastructure as code|iac|pulumi"),
  term("dbt", "dbt"), term("Snowflake", "snowflake"), term("Databricks", "databricks|delta lake"), term("Kafka / streaming", "kafka|kinesis|flink|streaming"),
  term("TensorFlow / Keras", "tensorflow|keras"), term("LangChain / LlamaIndex", "langchain|llama ?index|langgraph"), term("MLOps", "mlops|mlflow|kubeflow|model serving|vertex ai"),
  term("CI/CD", "ci/cd|ci ?cd|continuous (?:integration|delivery|deployment)|github actions|jenkins"), term("Go", "golang"), term("Java", "java"),
  term("TypeScript / JavaScript", "typescript|javascript|node\\.?js"), term("React", "react"), term("Rust", "rust"), term("C++", "c\\+\\+"),
  term("NoSQL", "mongodb|nosql|cassandra|dynamodb|redis"), term("Elasticsearch", "elasticsearch|opensearch"), term("Power BI / Tableau", "power ?bi|tableau"),
  term("Statistics / A/B testing", "a/b test(?:ing|s)?|experimentation|causal inference"), term("Reinforcement learning", "reinforcement learning|rlhf"),
  term("Distributed training", "distributed training|deepspeed|fsdp|megatron"), term("Inference optimisation", "vllm|tensorrt|onnx|quantization|triton"),
];

const TARGET_ROLE = /\b(?:ai|a\.i\.|ml|machine learning|llm|nlp|genai|generative|data|deep learning|research|applied scientist|mlops|analytics|ki|daten)\b/i;
// Titles that are not hands-on engineering/science roles, even when they mention AI or data.
const NON_ENGINEERING = /\b(?:product (?:manager|owner|lead)|program(?:me)? manager|project manager|sales|account (?:executive|manager|director)|business (?:partner|development|analyst)|(?:solution|solutions|functional|management|strategy) consultant|consultant|value engineer|customer success|marketing|recruit(?:er|ing)|talent|designer|people (?:ops|partner)|legal|counsel|finance manager|accountant|support specialist)\b/i;
const STRONG_ROLE = /\b(?:ai engineer|ml engineer|machine learning engineer|llm engineer|nlp engineer|applied (?:ai|ml)|data engineer|data platform|research engineer|ai developer|genai|generative ai|mlops|ki[- ]?(?:engineer|entwickler)|data scientist)\b/i;

export type Seniority = "Intern / student" | "Junior" | "Mid" | "Senior" | "Lead / Staff+" | "Unknown";
export type JobAnalysis = {
  score: number;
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

function hits(terms: Term[], text: string) { return terms.filter((entry) => entry.pattern.test(text)).map((entry) => entry.label); }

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

export function detectSeniority(title: string, text: string): { seniority: Seniority; years: number | null } {
  const yearsMatches = [...text.matchAll(/(\d{1,2})\s*\+?\s*(?:-|–|to|bis)?\s*(?:\d{1,2}\s*)?(?:years?|jahre?n?)\b[^.\n]{0,40}?(?:experience|erfahrung|berufserfahrung)/gi)].map((match) => Number(match[1])).filter((years) => years > 0 && years < 25);
  const years = yearsMatches.length ? Math.max(...yearsMatches) : null;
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

export function analyzeJob(input: { title?: string; text: string; country?: string }): JobAnalysis {
  const title = input.title || "";
  const text = `${title}\n${input.text || ""}`;
  const matched = hits(PROFILE_TERMS, text);
  const gaps = hits(GAP_TERMS, text);
  const roleText = title || text.slice(0, 300);
  const roleMatch: JobAnalysis["roleMatch"] = NON_ENGINEERING.test(roleText) ? "weak" : STRONG_ROLE.test(roleText) ? "strong" : TARGET_ROLE.test(roleText) ? "related" : "weak";
  const { seniority, years } = detectSeniority(title, text);
  const dutch = detectDutch(`${title}\n${input.text || ""}`);
  const detected = detectGerman(input.text || "");
  const german: { language: JobAnalysis["language"]; level: string; descriptionLanguage: JobAnalysis["descriptionLanguage"] } = dutch ? { ...detected, language: "Dutch required" } : detected;
  const visa = detectVisa(text);
  const workMode = detectWorkMode(text);
  const dataSignals = (text.match(/\b(?:data engineer(?:ing)?|etl|elt|pipelines?|warehouse|bigquery|spark|dbt|airflow|lakehouse|data platform|analytics engineer)\b/gi) || []).length;
  const aiSignals = (text.match(/\b(?:llms?|nlp|machine learning|deep learning|genai|generative|rag|pytorch|fine-tun\w*|transformers?|computer vision|ai engineer)\b/gi) || []).length;
  const track: JobAnalysis["track"] = dataSignals > aiSignals ? "Data" : "AI";
  const country = input.country || "";
  const flags: JobAnalysis["flags"] = [];

  // Score: skills coverage (55) + role relevance (30) + base (15), then penalties for blockers.
  const coverage = matched.length / Math.max(4, matched.length + gaps.length);
  let score = 15 + coverage * 55 + (roleMatch === "strong" ? 30 : roleMatch === "related" ? 18 : 0);
  if (german.language === "German required") {
    score -= german.level === "B1" || german.level === "B2" ? 5 : 22;
    flags.push({ tone: german.level === "B1" ? "good" : german.level === "B2" ? "warn" : "bad", text: german.level ? `German ${german.level} requested (you: B1, B2 in progress)` : "Fluent German expected (you: B1)" });
  } else if (german.language === "German a plus") flags.push({ tone: "good", text: "German is a plus, not required" });
  else if (german.language === "Dutch required") { score -= 25; flags.push({ tone: "bad", text: dutch === "text" ? "Posting is written in Dutch — Dutch is almost certainly required" : "Fluent Dutch required" }); }
  else if (german.language === "English only") flags.push({ tone: "good", text: "English working language" });
  const abroad = country && !/germany|deutschland/i.test(country);
  if (visa === "No sponsorship") {
    if (abroad) score -= 25;
    flags.push({ tone: abroad ? "bad" : "warn", text: abroad ? "States no visa sponsorship / existing work rights required" : "Mentions existing work authorisation — your German permit route may still apply" });
  } else if (visa === "Sponsorship offered") { score += 5; flags.push({ tone: "good", text: "Visa sponsorship or relocation support mentioned" }); }
  if (seniority === "Lead / Staff+") { score -= 15; flags.push({ tone: "warn", text: "Lead/Staff-level title — stretch role" }); }
  if (seniority === "Junior") { score += 6; flags.push({ tone: "good", text: "Entry-level role" }); }
  if (seniority === "Intern / student") { score -= 20; flags.push({ tone: "warn", text: "Internship / working-student role" }); }
  if (years !== null && years > 7) { score -= 8; flags.push({ tone: "warn", text: `Asks for ${years}+ years` }); }
  else if (years !== null) flags.push({ tone: "good", text: `${years}+ years requested (you have 6+ across data, software and AI)` });
  if (roleMatch === "weak") flags.push({ tone: "warn", text: "Title is outside your AI / data targets" });

  return {
    score: Math.max(0, Math.min(100, Math.round(score))), matched, gaps, roleMatch, seniority, yearsRequired: years,
    language: german.language, germanLevel: german.level, descriptionLanguage: german.descriptionLanguage, visa, workMode, track,
    recommendedResume: recommendResume(country, track, german.descriptionLanguage), flags,
  };
}

export const TARGET_ROLES = INITIAL_CANDIDATE_PROFILE.targetRoles;
