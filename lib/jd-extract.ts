import nlp from "compromise";

export type ExtractedJob = Partial<Record<"company" | "position" | "city" | "workMode" | "salaryRange" | "contactEmail" | "jobUrl", string>>;

function labeled(text: string, labels: string[]) {
  const escaped = labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const match = text.match(new RegExp(`^\\s*(?:${escaped})\\s*[:：-]\\s*(.+)$`, "im"));
  return match?.[1]?.trim().slice(0, 180) || "";
}

function firstLine(text: string) {
  return text.split(/\r?\n/).map((line) => line.trim()).find((line) => line && line.length < 100 && !/^https?:|^about |^über /i.test(line)) || "";
}

export function extractJobDescription(raw: string): ExtractedJob {
  const text = raw.replace(/<[^>]+>/g, " ").replace(/\u00a0/g, " ").slice(0, 30000);
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const header = lines.slice(0, 12).join("\n");
  const doc = nlp(header);
  const result: ExtractedJob = {};

  const position = labeled(header, ["job title", "position", "role", "stellenbezeichnung", "stelle", "jobtitel"])
    || lines.slice(0, 5).find((line) => /\b(engineer|scientist|developer|architect|analyst|researcher|consultant|entwickler|ingenieur|data|ai|ki)\b/i.test(line) && line.length < 95)
    || firstLine(header);
  if (position && !/^(company|location|standort|about|über uns)\s*:/i.test(position)) result.position = position.replace(/\s+[|–—-]\s+.*$/, "").trim();

  const company = labeled(header, ["company", "employer", "unternehmen", "arbeitgeber", "firma"])
    || header.match(/\b(?:at|bei)\s+([A-Z][\w.& -]{2,55})(?:\s*[|–—\n]|$)/)?.[1]?.trim()
    || (lines[1] && lines[1].length < 65 && /^[A-Z][\p{L}\p{N} .&/-]+$/u.test(lines[1]) && !/\b(remote|hybrid|full[- ]?time|part[- ]?time|germany|deutschland|berlin|munich|münchen|hamburg|cologne|köln|frankfurt)\b/i.test(lines[1]) ? lines[1] : "")
    || (doc.organizations().out("array") as string[])[0];
  if (company && company.length <= 80) result.company = company.replace(/[.,;:]$/, "").trim();

  const location = labeled(header, ["location", "city", "standort", "arbeitsort", "ort"]);
  const place = location || (doc.places().out("array") as string[])[0] || "";
  if (place) result.city = place.split(/[,|·]/)[0].replace(/\b(?:Germany|Deutschland|Ireland|Netherlands)\b/gi, "").trim();

  if (/\bhybrid\b/i.test(text)) result.workMode = "Hybrid";
  else if (/\b(remote|fully remote|home office|homeoffice|100% remote)\b/i.test(text)) result.workMode = "Remote";
  else if (/\b(on[- ]?site|onsite|vor ort|präsenz)\b/i.test(text)) result.workMode = "On-site";

  const salary = labeled(text, ["salary", "salary range", "compensation", "gehalt", "vergütung"])
    || text.match(/(?:€|EUR\s*)\s*\d[\d.,]*(?:\s*[kK])?(?:\s*(?:-|–|—|to|bis)\s*(?:€|EUR\s*)?\s*\d[\d.,]*(?:\s*[kK])?)?(?:\s*(?:per year|annually|pro jahr|jährlich))?/i)?.[0];
  if (salary) result.salaryRange = salary.slice(0, 100);

  const email = text.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/)?.[0];
  if (email) result.contactEmail = email;
  const url = text.match(/https:\/\/[^\s<>"']+/)?.[0]?.replace(/[),.;]+$/, "");
  if (url) result.jobUrl = url;
  return Object.fromEntries(Object.entries(result).filter(([, value]) => Boolean(value))) as ExtractedJob;
}
