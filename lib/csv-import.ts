import { analyzeJob, detectGerman } from "./fit.ts";
import { normalizeCountry } from "./job-sources.ts";
import { ALL_STATUSES } from "./types.ts";

/**
 * Converts the tracker's CSV export (Company, Position, City, Work mode, Applied, Last touch,
 * Last changed, Status, JD — plus any newer columns) into an importSnapshot payload.
 * Runs in the browser (Data view) and in Node (scripts/csv-to-d1.mjs).
 */

/** RFC 4180 parser: quoted fields, doubled quotes, embedded newlines, BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const input = text.replace(/^﻿/, "");
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === "\"" && input[index + 1] === "\"") { field += "\""; index += 1; }
      else if (char === "\"") quoted = false;
      else field += char;
    } else if (char === "\"") quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += char;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((cells) => cells.some((cell) => cell.trim()));
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11, mär: 2, mai: 4, okt: 9, dez: 11 };

/** Parses "03 Sept 2026", "08 Nov 2026, 16:15", ISO dates and YYYY-MM-DD. Times are Berlin local. */
export function parseExportDate(value: string): string {
  const raw = (value || "").trim();
  if (!raw) return "";
  const match = raw.match(/^(\d{1,2})[.\s]+([A-Za-zäÄ]{3,5})\.?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2}))?$/);
  if (match) {
    const month = MONTHS[match[2].toLowerCase()];
    if (month === undefined) return "";
    const day = Number(match[1]);
    const hasTime = match[4] !== undefined;
    const hour = hasTime ? Number(match[4]) : 12;
    const minute = hasTime ? Number(match[5]) : 0;
    // Central European time: UTC+2 from late March to late October, otherwise UTC+1.
    const summer = (month > 2 && month < 9) || (month === 2 && day >= 25) || (month === 9 && day < 25);
    return new Date(Date.UTC(Number(match[3]), month, day, hour - (hasTime ? (summer ? 2 : 1) : 0), minute)).toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return `${raw}T12:00:00.000Z`;
  const time = new Date(raw).getTime();
  return Number.isNaN(time) ? "" : new Date(time).toISOString();
}

export function normalizeStatus(label: string): string {
  const value = (label || "").trim().replace(/\s+[-–—]\s+/, " – ");
  if (!value) return "Applied";
  if (/^rejected – application$/i.test(value) || /^rejected$/i.test(value)) return "Rejected";
  return ALL_STATUSES.find((status) => status.toLowerCase() === value.toLowerCase()) || "Applied";
}

/** Small stable hash so a row always gets the same id (re-imports are idempotent). */
function hash(text: string) {
  let a = 0x811c9dc5, b = 0x01000193;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x5bd1e995) >>> 0;
  }
  return a.toString(36) + b.toString(36);
}

const HEADER_ALIASES: Record<string, string[]> = {
  company: ["company", "company name", "employer"], position: ["position", "role", "job title", "title"], city: ["city", "location"],
  country: ["country"], workMode: ["work mode", "workmode", "mode"], appliedAt: ["applied", "applied at", "application date", "date applied"],
  lastTouch: ["last touch", "last follow-up", "last follow up"], updatedAt: ["last changed", "updated", "updated at"], status: ["status"],
  notes: ["jd", "notes", "job description", "job description / notes"], source: ["source"], jobUrl: ["job url", "jd link", "url", "job posting url"],
  salaryRange: ["salary", "salary range"], fit: ["fit", "fit score"], resumeVersion: ["résumé", "resume", "résumé version", "resume version"],
  visaSponsorship: ["visa"], languageRequirement: ["german", "german requirement"], nextAction: ["next step"], nextActionAt: ["next step date"],
  contactName: ["contact", "contact name"], contactEmail: ["contact email", "email"],
};

export type CsvImport = { applications: Record<string, unknown>[]; warnings: string[] };

export function csvToSnapshot(text: string): CsvImport {
  const rows = parseCsv(text);
  if (rows.length < 2) return { applications: [], warnings: ["The file has no data rows."] };
  const headers = rows[0].map((header) => header.trim().toLowerCase());
  const column: Record<string, number> = {};
  for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
    const index = headers.findIndex((header) => aliases.includes(header));
    if (index >= 0) column[key] = index;
  }
  const warnings: string[] = [];
  if (column.company === undefined || column.position === undefined) return { applications: [], warnings: ["Could not find Company and Position columns."] };

  const seen = new Map<string, number>();
  const applications = rows.slice(1).map((cells, rowIndex) => {
    const get = (key: string) => (column[key] === undefined ? "" : (cells[column[key]] || "").trim());
    const company = get("company");
    const position = get("position");
    if (!company || !position) { warnings.push(`Row ${rowIndex + 2}: missing company or position, skipped.`); return null; }
    const appliedAt = parseExportDate(get("appliedAt"));
    if (!appliedAt) warnings.push(`Row ${rowIndex + 2} (${company}): unreadable applied date "${get("appliedAt")}".`);
    const updatedAt = parseExportDate(get("updatedAt")) || appliedAt;
    const lastTouch = parseExportDate(get("lastTouch"));
    const status = normalizeStatus(get("status"));
    const rawCity = get("city");
    const remote = /^(remote|virtual|anywhere)$/i.test(rawCity);
    const city = remote ? "Remote" : rawCity.split(",")[0].trim();
    const notes = get("notes");
    // Small towns aren't in the city list; for on-site/hybrid roles the JD usually names the country (or is written in German).
    const country = get("country") || (remote ? "" : normalizeCountry("", rawCity)
      || normalizeCountry("", notes.slice(0, 3000))
      || (notes.length >= 160 && detectGerman(notes).descriptionLanguage === "German" ? "Germany" : ""));
    const analysis = notes.length >= 160 ? analyzeJob({ title: position, text: notes, country }) : null;

    const base = `${company.toLowerCase()}|${position.toLowerCase()}|${appliedAt.slice(0, 10)}`;
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    const id = `csv-${hash(base)}${count ? `-${count}` : ""}`;

    const workMode = get("workMode");
    const application: Record<string, unknown> = {
      id, company, position, city, country, workMode: remote && !workMode ? "Remote" : workMode, status, appliedAt, updatedAt, notes,
      source: get("source"), jobUrl: get("jobUrl"), salaryRange: get("salaryRange"), contactName: get("contactName"), contactEmail: get("contactEmail"),
      resumeVersion: get("resumeVersion"), nextAction: get("nextAction"), nextActionAt: parseExportDate(get("nextActionAt")),
      fitScore: get("fit") || (analysis ? analysis.score : ""),
      languageRequirement: get("languageRequirement") || (analysis && analysis.language !== "Unknown" ? analysis.language : "Unknown"),
      visaSponsorship: get("visaSponsorship") || (analysis && analysis.visa !== "Unknown" ? analysis.visa : "Unknown"),
      lastFollowUpAt: lastTouch,
      followUps: lastTouch ? [{ id: `${id}-touch`, occurredAt: lastTouch, method: "Recorded touch", notes: "Imported from CSV (details were not exported)." }] : [],
      statusHistory: [
        { fromStatus: "", toStatus: "Applied", changedAt: appliedAt },
        ...(status !== "Applied" ? [{ fromStatus: "Applied", toStatus: status, changedAt: updatedAt }] : []),
      ],
    };
    return application;
  }).filter((application): application is Record<string, unknown> => application !== null);
  return { applications, warnings };
}
