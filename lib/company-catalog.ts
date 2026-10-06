export type CompanyTrack = "LLM" | "Applied AI" | "ML platform" | "Computer vision";

export type CatalogCompany = {
  name: string;
  city: string;
  track: CompanyTrack;
  website: string;
  source: "German AI Association" | "German Startup Association" | "Company";
  note: string;
  aliases?: string[];
};

export const CATALOG_SOURCES = {
  "German AI Association": "https://ki-verband.de/community/ki-unternehmen/",
  "German Startup Association": "https://mitglieder.deutschestartups.org/memberview/mitgliederliste/",
} as const;

// A discovery shortlist, not a live vacancy feed. Directory membership and product focus
// are evidence of relevance; the company site is where a current role must be checked.
export const COMPANY_CATALOG: CatalogCompany[] = [
  { name: "Aleph Alpha", city: "Heidelberg", track: "LLM", website: "https://aleph-alpha.com", source: "German AI Association", note: "Sovereign language models and enterprise AI" },
  { name: "Parloa", city: "Berlin", track: "LLM", website: "https://www.parloa.com", source: "German Startup Association", note: "Conversational AI for customer operations" },
  { name: "Langdock", city: "Berlin", track: "LLM", website: "https://www.langdock.com", source: "German Startup Association", note: "Enterprise AI assistants and workflows" },
  { name: "TextCortex", city: "Berlin", track: "LLM", website: "https://textcortex.com", source: "German Startup Association", note: "Knowledge-connected AI assistants", aliases: ["Text Cortex AI"] },
  { name: "neuland.ai", city: "Cologne", track: "LLM", website: "https://neuland.ai", source: "German Startup Association", note: "Enterprise generative AI", aliases: ["neuland AI AG"] },
  { name: "DeepL", city: "Cologne", track: "LLM", website: "https://www.deepl.com", source: "Company", note: "Language AI and translation" },
  { name: "Black Forest Labs", city: "Freiburg", track: "LLM", website: "https://blackforestlabs.ai", source: "Company", note: "Generative foundation models" },
  { name: "n8n", city: "Berlin", track: "LLM", website: "https://n8n.io", source: "Company", note: "AI workflow automation" },
  { name: "voize", city: "Berlin", track: "LLM", website: "https://www.voize.de", source: "Company", note: "Voice AI for care documentation" },
  { name: "octonomy", city: "Cologne", track: "LLM", website: "https://www.octonomy.ai", source: "Company", note: "AI agents for service teams" },
  { name: "Peec AI", city: "Berlin", track: "LLM", website: "https://peec.ai", source: "Company", note: "Analytics for AI search" },
  { name: "INA GPT", city: "Berlin", track: "LLM", website: "https://community.ki-verband.de/organizations", source: "German AI Association", note: "Self-hosted multimodal AI platform" },
  { name: "Alae", city: "Frankfurt", track: "LLM", website: "https://community.ki-verband.de/organizations", source: "German AI Association", note: "Private enterprise AI and agents" },
  { name: "Alexander Thamm", city: "Munich", track: "Applied AI", website: "https://www.alexanderthamm.com", source: "German AI Association", note: "Data and AI consulting", aliases: ["Alexander Thamm GmbH"] },
  { name: "AI Superior", city: "Darmstadt", track: "Applied AI", website: "https://aisuperior.com", source: "German AI Association", note: "Custom machine learning systems" },
  { name: "ai-omatic", city: "Hamburg", track: "Applied AI", website: "https://www.ai-omatic.com", source: "German AI Association", note: "Industrial predictive maintenance", aliases: ["ai-omatic solutions", "ai-omatic solutions GmbH"] },
  { name: "7Learnings", city: "Berlin", track: "Applied AI", website: "https://7learnings.com", source: "German AI Association", note: "Retail pricing optimization" },
  { name: "Adspert", city: "Berlin", track: "Applied AI", website: "https://www.adspert.net", source: "German AI Association", note: "AI for advertising optimization" },
  { name: "AIMpower", city: "Frankfurt", track: "Applied AI", website: "https://www.aimpower.ai", source: "German AI Association", note: "AI marketing analytics" },
  { name: "AITAD", city: "Offenburg", track: "Applied AI", website: "https://aitad.de", source: "German AI Association", note: "Embedded AI and industrial sensing" },
  { name: "Celonis", city: "Munich", track: "Applied AI", website: "https://www.celonis.com", source: "German Startup Association", note: "Process intelligence and automation" },
  { name: "HAWK:AI", city: "Munich", track: "Applied AI", website: "https://hawk.ai", source: "German Startup Association", note: "AI for financial crime detection" },
  { name: "brighter AI", city: "Berlin", track: "Computer vision", website: "https://brighter.ai", source: "German Startup Association", note: "Visual data anonymization" },
  { name: "vialytics", city: "Stuttgart", track: "Computer vision", website: "https://www.vialytics.com", source: "German Startup Association", note: "Computer vision for road maintenance" },
  { name: "Industrial AI", city: "Karlsruhe", track: "Applied AI", website: "https://mitglieder.deutschestartups.org/memberview/mitgliederliste/", source: "German Startup Association", note: "Industrial AI systems" },
  { name: "Procure Ai", city: "Heidelberg", track: "LLM", website: "https://www.procure.ai", source: "German Startup Association", note: "AI for procurement workflows" },
  { name: "logen.ai", city: "Berlin", track: "LLM", website: "https://mitglieder.deutschestartups.org/memberview/mitgliederliste/", source: "German Startup Association", note: "Language AI products" },
  { name: "The AI People", city: "Berlin", track: "Applied AI", website: "https://mitglieder.deutschestartups.org/memberview/mitgliederliste/", source: "German Startup Association", note: "AI product and transformation services" },
  { name: "AI2Connect", city: "Dortmund", track: "Applied AI", website: "https://ki-verband.de/community/ki-unternehmen/", source: "German AI Association", note: "Applied AI integration" },
  { name: "99BOTS", city: "Düsseldorf", track: "LLM", website: "https://ki-verband.de/community/ki-unternehmen/", source: "German AI Association", note: "AI infrastructure and automation" },
  { name: "SAP", city: "Walldorf", track: "LLM", website: "https://jobs.sap.com", source: "Company", note: "Enterprise AI and business software", aliases: ["SAP SE", "SAP Deutschland"] },
  { name: "Siemens", city: "Munich", track: "Applied AI", website: "https://jobs.siemens.com", source: "Company", note: "Industrial AI and digital twins", aliases: ["Siemens AG"] },
  { name: "Bosch", city: "Stuttgart", track: "Applied AI", website: "https://www.bosch.de/karriere", source: "Company", note: "Industrial and mobility AI", aliases: ["Robert Bosch", "Robert Bosch GmbH"] },
  { name: "Zalando", city: "Berlin", track: "Applied AI", website: "https://jobs.zalando.com", source: "Company", note: "Personalization and retail ML", aliases: ["Zalando SE"] },
  { name: "Deutsche Bahn", city: "Berlin", track: "Applied AI", website: "https://db.jobs", source: "Company", note: "Mobility and operations AI", aliases: ["DB", "DB Systel"] },
  { name: "Mercedes-Benz", city: "Stuttgart", track: "Applied AI", website: "https://group.mercedes-benz.com/careers", source: "Company", note: "Mobility AI and automation", aliases: ["Mercedes Benz", "Mercedes-Benz Group"] },
  { name: "BMW Group", city: "Munich", track: "Applied AI", website: "https://www.bmwgroup.jobs", source: "Company", note: "Mobility AI and production ML", aliases: ["BMW"] },
  { name: "Volkswagen Group", city: "Wolfsburg", track: "Applied AI", website: "https://www.volkswagen-group.com/en/careers-16019", source: "Company", note: "Automotive AI and software", aliases: ["Volkswagen", "VW"] },
  { name: "Deutsche Telekom", city: "Bonn", track: "LLM", website: "https://www.telekom.com/en/careers", source: "Company", note: "Network AI and AI assistants", aliases: ["Telekom", "T-Systems"] },
  { name: "Infineon", city: "Munich", track: "Applied AI", website: "https://www.infineon.com/careers", source: "Company", note: "Semiconductor and industrial AI", aliases: ["Infineon Technologies"] },
  { name: "Bayer", city: "Leverkusen", track: "Applied AI", website: "https://career.bayer.com", source: "Company", note: "Life sciences and clinical AI" },
  { name: "BioNTech", city: "Mainz", track: "Applied AI", website: "https://www.biontech.com/careers", source: "Company", note: "AI for biotechnology" },
  { name: "Merck", city: "Darmstadt", track: "Applied AI", website: "https://www.merckgroup.com/en/careers.html", source: "Company", note: "Life sciences and materials AI", aliases: ["Merck KGaA"] },
  { name: "MHP", city: "Ludwigsburg", track: "Applied AI", website: "https://www.mhp.com/en/career", source: "Company", note: "Industrial AI consulting" },
  { name: "adesso", city: "Dortmund", track: "Applied AI", website: "https://www.adesso.de/en/career", source: "Company", note: "AI engineering and consulting", aliases: ["adesso SE"] },
  { name: "IONOS", city: "Karlsruhe", track: "ML platform", website: "https://www.ionos-group.com/careers", source: "German Startup Association", note: "Cloud and AI infrastructure", aliases: ["IONOS Cloud"] },
  { name: "Helsing", city: "Munich", track: "Applied AI", website: "https://helsing.ai", source: "Company", note: "AI systems for defence" },
  { name: "Flix", city: "Munich", track: "Applied AI", website: "https://flix.careers", source: "Company", note: "Transport optimization and ML", aliases: ["FlixBus"] },
  { name: "Delivery Hero", city: "Berlin", track: "Applied AI", website: "https://careers.deliveryhero.com", source: "Company", note: "Marketplace optimization and ML" },
  { name: "HelloFresh", city: "Berlin", track: "Applied AI", website: "https://careers.hellofresh.com", source: "Company", note: "Forecasting and personalization" },
  { name: "N26", city: "Berlin", track: "Applied AI", website: "https://n26.com/en-eu/careers", source: "Company", note: "Fintech ML and fraud detection" },
  { name: "Personio", city: "Munich", track: "LLM", website: "https://www.personio.com/about-personio/careers", source: "Company", note: "HR software and AI assistants" },
];

export function normalizeCompanyName(value: string) {
  return value.toLocaleLowerCase("de-DE").normalize("NFKD").replace(/\p{Diacritic}/gu, "")
    .replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(gmbh|ag|se|kgaa|holding|group|deutschland)\b/g, "")
    .replace(/\s+/g, " ").trim();
}

export function catalogMatch(name: string) {
  const normalized = normalizeCompanyName(name);
  return COMPANY_CATALOG.find((company) => [company.name, ...(company.aliases || [])].some((alias) => normalizeCompanyName(alias) === normalized));
}
