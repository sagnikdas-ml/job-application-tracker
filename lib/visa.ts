/**
 * Work-permit salary thresholds for the target countries, with the date each takes effect.
 * Figures are gross. Verify against the official source before relying on them for a decision.
 */
export type PermitThreshold = {
  country: "Germany" | "Netherlands" | "Ireland";
  permit: string;
  appliesTo: string;
  annual: number;
  /** Dutch thresholds are monthly and exclude the 8% holiday allowance. */
  monthly?: number;
  effectiveFrom: string;
  confirmed: boolean;
  source: string;
};

export const PERMIT_THRESHOLDS: PermitThreshold[] = [
  { country: "Germany", permit: "EU Blue Card", appliesTo: "Standard threshold", annual: 50_700, effectiveFrom: "2026-01-01", confirmed: true, source: "https://www.make-it-in-germany.com/en/visa-residence/types/eu-blue-card" },
  { country: "Germany", permit: "EU Blue Card (reduced)", appliesTo: "IT specialists, shortage occupations and graduates within 3 years of their degree — you qualify as a recent German graduate", annual: 45_934, effectiveFrom: "2026-01-01", confirmed: true, source: "https://www.make-it-in-germany.com/en/visa-residence/types/eu-blue-card" },
  { country: "Germany", permit: "EU Blue Card", appliesTo: "Standard threshold", annual: 53_100, effectiveFrom: "2027-01-01", confirmed: true, source: "https://www.bal.com/immigration-news/germany-updated-eu-blue-card-salary-thresholds-effective-jan-1-2027/" },
  { country: "Germany", permit: "EU Blue Card (reduced)", appliesTo: "IT specialists, shortage occupations and graduates within 3 years of their degree — you qualify as a recent German graduate", annual: 48_109, effectiveFrom: "2027-01-01", confirmed: true, source: "https://www.bal.com/immigration-news/germany-updated-eu-blue-card-salary-thresholds-effective-jan-1-2027/" },
  { country: "Netherlands", permit: "Highly skilled migrant (30+)", appliesTo: "Aged 30 or over", annual: 5_942 * 12, monthly: 5_942, effectiveFrom: "2026-01-01", confirmed: true, source: "https://ind.nl/en/required-amounts-income-requirements" },
  { country: "Netherlands", permit: "Highly skilled migrant (under 30)", appliesTo: "Under 30", annual: 4_357 * 12, monthly: 4_357, effectiveFrom: "2026-01-01", confirmed: true, source: "https://ind.nl/en/required-amounts-income-requirements" },
  { country: "Netherlands", permit: "Highly skilled migrant (reduced)", appliesTo: "Mainly orientation-year (zoekjaar) holders — check eligibility", annual: 3_122 * 12, monthly: 3_122, effectiveFrom: "2026-01-01", confirmed: true, source: "https://ind.nl/en/required-amounts-income-requirements" },
  { country: "Netherlands", permit: "EU Blue Card (NL)", appliesTo: "Standard", annual: 5_942 * 12, monthly: 5_942, effectiveFrom: "2026-01-01", confirmed: true, source: "https://ind.nl/en/required-amounts-income-requirements" },
  { country: "Netherlands", permit: "EU Blue Card (NL, reduced)", appliesTo: "Recent graduates", annual: 4_754 * 12, monthly: 4_754, effectiveFrom: "2026-01-01", confirmed: true, source: "https://ind.nl/en/required-amounts-income-requirements" },
  { country: "Netherlands", permit: "Highly skilled migrant (30+)", appliesTo: "Aged 30 or over — reported, not yet confirmed by IND", annual: 6_168 * 12, monthly: 6_168, effectiveFrom: "2027-01-01", confirmed: false, source: "https://vialtopartners.com/regional-alerts/netherlands-immigration-new-immigration-salary-thresholds-2027" },
  { country: "Netherlands", permit: "Highly skilled migrant (under 30)", appliesTo: "Under 30 — reported, not yet confirmed by IND", annual: 4_523 * 12, monthly: 4_523, effectiveFrom: "2027-01-01", confirmed: false, source: "https://vialtopartners.com/regional-alerts/netherlands-immigration-new-immigration-salary-thresholds-2027" },
  { country: "Ireland", permit: "Critical Skills Employment Permit", appliesTo: "Critical-skills occupation with a relevant degree", annual: 40_904, effectiveFrom: "2026-03-01", confirmed: true, source: "https://enterprise.gov.ie/en/what-we-do/workplace-and-skills/economic-migration-policy/minimum-annual-remuneration/" },
  { country: "Ireland", permit: "Critical Skills Employment Permit (graduate)", appliesTo: "Recent graduates in critical-skills occupations", annual: 36_848, effectiveFrom: "2026-03-01", confirmed: true, source: "https://enterprise.gov.ie/en/what-we-do/workplace-and-skills/economic-migration-policy/minimum-annual-remuneration/" },
  { country: "Ireland", permit: "Critical Skills Employment Permit (no degree)", appliesTo: "Relevant experience but no relevant degree", annual: 68_911, effectiveFrom: "2026-03-01", confirmed: true, source: "https://enterprise.gov.ie/en/what-we-do/workplace-and-skills/economic-migration-policy/minimum-annual-remuneration/" },
];

export const GERMANY_GRADUATE_NOTE = "As a graduate of a German university you can also get a skilled-worker residence permit (§18b AufenthG) for a job matching your degree, without the Blue Card salary minimum.";

export function permitCountry(country: string, city = ""): PermitThreshold["country"] | null {
  const value = `${country} ${city}`.toLowerCase();
  if (/netherlands|nederland|holland|amsterdam|rotterdam|utrecht|eindhoven|the hague|den haag|delft|leiden|groningen|veldhoven/.test(value)) return "Netherlands";
  if (/ireland|dublin|cork|galway|limerick|waterford/.test(value)) return "Ireland";
  if (/germany|deutschland|berlin|munich|münchen|hamburg|frankfurt|cologne|köln|stuttgart|nuremberg|nürnberg|düsseldorf|leipzig|dresden|heidelberg|karlsruhe|walldorf|erlangen/.test(value)) return "Germany";
  return null;
}

/** Thresholds for a country in force on `date`: the latest of each permit tier with effectiveFrom <= date. */
export function thresholdsOn(country: PermitThreshold["country"], date: Date) {
  const iso = date.toISOString().slice(0, 10);
  const latest = new Map<string, PermitThreshold>();
  for (const threshold of PERMIT_THRESHOLDS) {
    if (threshold.country !== country || threshold.effectiveFrom > iso) continue;
    const current = latest.get(threshold.permit);
    if (!current || current.effectiveFrom < threshold.effectiveFrom) latest.set(threshold.permit, threshold);
  }
  return [...latest.values()];
}

/** Parses "€62k–€74k", "62.000 - 74.000 EUR", "€5,500/month" into an annual lower bound. */
export function parseSalaryMin(value: string): number | null {
  if (!value) return null;
  const monthly = /\b(?:month|monthly|monat|p\.?m\.?|\/\s*mo)\b/i.test(value);
  const numbers = [...value.matchAll(/(\d{1,3}(?:[.,\s]\d{3})+|\d+(?:[.,]\d+)?)\s*(k|tsd|thousand)?/gi)].map((match) => {
    let number = Number(match[1].replace(/[.,\s](?=\d{3}\b)/g, "").replace(",", "."));
    if (match[2]) number *= 1000;
    return number;
  }).filter((number) => number >= 1000 || (number >= 20 && /k/i.test(value)));
  const normalized = numbers.map((number) => (number < 1000 ? number * 1000 : number));
  if (!normalized.length) return null;
  const min = Math.min(...normalized);
  return Math.round(monthly ? min * 12 : min);
}

export type SalaryCheck = { threshold: PermitThreshold; passes: boolean; shortfall: number };

export function checkSalary(country: string, city: string, annualSalary: number | null, date = new Date()) {
  const permitCountryName = permitCountry(country, city);
  if (!permitCountryName) return { country: null, checks: [] as SalaryCheck[], upcoming: [] as PermitThreshold[] };
  const checks = thresholdsOn(permitCountryName, date).map((threshold) => {
    // Dutch offers are often quoted including 8% holiday allowance; compare conservatively.
    const comparable = annualSalary === null ? null : threshold.monthly ? annualSalary / 12.96 : annualSalary;
    const target = threshold.monthly ?? threshold.annual;
    return { threshold, passes: comparable !== null && comparable >= target, shortfall: comparable === null ? 0 : Math.max(0, Math.round((target - comparable) * (threshold.monthly ? 12.96 : 1))) };
  });
  const iso = date.toISOString().slice(0, 10);
  const upcoming = PERMIT_THRESHOLDS.filter((threshold) => threshold.country === permitCountryName && threshold.effectiveFrom > iso);
  return { country: permitCountryName, checks, upcoming };
}
