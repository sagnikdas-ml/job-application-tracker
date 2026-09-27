"use client";

import { CSSProperties, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";

type View = "overview" | "applications" | "map" | "companies" | "followups" | "manage" | "momentum";
type AuthState = "checking" | "locked" | "unlocked";
type SyncState = "loading" | "syncing" | "live" | "cached" | "demo";

type FollowUp = {
  id: string;
  applicationId: string;
  occurredAt: string;
  method: string;
  notes: string;
};

type Application = {
  id: string;
  company: string;
  position: string;
  city: string;
  workMode: string;
  jobUrl: string;
  source: string;
  salaryRange: string;
  contactName: string;
  contactEmail: string;
  status: string;
  appliedAt: string;
  lastFollowUpAt: string;
  nextActionAt: string;
  notes: string;
  updatedAt: string;
  followUps: FollowUp[];
};

type ApiResponse = {
  error?: string;
  application?: Application;
  applications?: Application[];
};

const SESSION_CACHE_KEY = "job-tracker-applications-v1";

function readApplicationCache() {
  try {
    const cached = JSON.parse(sessionStorage.getItem(SESSION_CACHE_KEY) || "null") as { applications?: Application[] } | null;
    return Array.isArray(cached?.applications) ? cached.applications : null;
  } catch {
    sessionStorage.removeItem(SESSION_CACHE_KEY);
    return null;
  }
}

function writeApplicationCache(applications: Application[]) {
  try {
    sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({ applications, savedAt: Date.now() }));
  } catch {
    // The live data still works if private browsing or a storage quota blocks the fast cache.
  }
}

// "Rejected" (no stage) is the pre-existing sheet value — old rows keep working with zero Apps Script
// changes, but are displayed as "Rejected – Application" (a label-only mapping, not a new stored value).
// "Rejected – Interview" and "Rejected – Offer" are genuinely new stored values — saving one of those
// requires Code.gs's ALLOWED_STATUSES to include them (a one-time redeploy of the existing deployment,
// see google-apps-script/README.md — no sheet data or columns change).
const REJECTED_STATUSES = ["Rejected", "Rejected – Interview", "Rejected – Offer"];
const STATUS_LABEL_OVERRIDES: Record<string, string> = { Rejected: "Rejected – Application" };
function statusLabel(status: string) {
  return STATUS_LABEL_OVERRIDES[status] || status;
}

const STATUS_GROUPS: { label: string; statuses: string[] }[] = [
  { label: "Active", statuses: ["Applied", "Recruiter Screen", "Interview", "Technical Challenge", "Final Round", "Offer"] },
  { label: "Outcome", statuses: ["Selected"] },
  { label: "Rejected", statuses: REJECTED_STATUSES },
  { label: "Withdrawn", statuses: ["Withdrawn"] },
];

const APPLICATION_SOURCES = [
  "LinkedIn",
  "GermanTechJobs",
  "Arbeitnow",
  "EnglishJobs.de",
  "Berlin Startup Jobs",
  "StepStone Germany",
  "Indeed Germany",
  "XING Jobs",
  "Bundesagentur für Arbeit",
  "Make it in Germany",
  "Company website",
  "Referral",
  "Recruiter",
  "Foorilla",
  "Glassdoor",
  "Wellfound (AngelList)",
  "Welcome to the Jungle",
  "Otta",
  "Monster",
  "Other",
];

const NAV_ITEMS: { id: View; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "⌁" },
  { id: "applications", label: "Applications", icon: "▤" },
  { id: "map", label: "Map", icon: "⌖" },
  { id: "companies", label: "Companies", icon: "◫" },
  { id: "followups", label: "Follow-ups", icon: "↗" },
  { id: "manage", label: "Manage records", icon: "✎" },
];

const DEMO_APPLICATIONS: Application[] = [
  {
    id: "demo-1", company: "Siemens", position: "AI Engineer", city: "Nuremberg", workMode: "Hybrid",
    jobUrl: "https://jobs.siemens.com", source: "Company website", salaryRange: "€62k–€74k", contactName: "Anna Weber",
    contactEmail: "", status: "Interview", appliedAt: "2026-08-21T09:30:00.000Z", lastFollowUpAt: "2026-08-25T13:00:00.000Z",
    nextActionAt: "2026-09-02T09:00:00.000Z", notes: "Hiring manager interview next week.", updatedAt: "2026-08-25T13:00:00.000Z",
    followUps: [{ id: "fu-1", applicationId: "demo-1", occurredAt: "2026-08-25T13:00:00.000Z", method: "Email", notes: "Shared portfolio." }],
  },
  {
    id: "demo-2", company: "Celonis", position: "NLP Engineer", city: "Munich", workMode: "Hybrid",
    jobUrl: "https://www.celonis.com/careers", source: "LinkedIn", salaryRange: "€68k–€80k", contactName: "",
    contactEmail: "", status: "Applied", appliedAt: "2026-08-17T11:15:00.000Z", lastFollowUpAt: "",
    nextActionAt: "", notes: "Strong multilingual NLP fit.", updatedAt: "2026-08-17T11:15:00.000Z", followUps: [],
  },
  {
    id: "demo-3", company: "Zalando", position: "Machine Learning Engineer", city: "Berlin", workMode: "Remote",
    jobUrl: "https://jobs.zalando.com", source: "Referral", salaryRange: "€70k–€86k", contactName: "Leon Fischer",
    contactEmail: "", status: "Technical Challenge", appliedAt: "2026-08-06T08:00:00.000Z", lastFollowUpAt: "2026-08-10T09:00:00.000Z",
    nextActionAt: "2026-08-30T09:00:00.000Z", notes: "Take-home submitted.", updatedAt: "2026-08-20T14:00:00.000Z",
    followUps: [{ id: "fu-2", applicationId: "demo-3", occurredAt: "2026-08-10T09:00:00.000Z", method: "LinkedIn", notes: "Thanked the referrer." }],
  },
  {
    id: "demo-4", company: "SAP", position: "Data & AI Developer", city: "Walldorf", workMode: "Hybrid",
    jobUrl: "https://jobs.sap.com", source: "Company website", salaryRange: "€64k–€78k", contactName: "",
    contactEmail: "", status: "Applied", appliedAt: "2026-07-28T10:00:00.000Z", lastFollowUpAt: "",
    nextActionAt: "", notes: "Application tailored to data engineering.", updatedAt: "2026-07-28T10:00:00.000Z", followUps: [],
  },
  {
    id: "demo-5", company: "Bosch", position: "Generative AI Engineer", city: "Stuttgart", workMode: "On-site",
    jobUrl: "https://www.bosch.de/karriere", source: "Job board", salaryRange: "", contactName: "Mira Klein",
    contactEmail: "", status: "Recruiter Screen", appliedAt: "2026-07-19T15:20:00.000Z", lastFollowUpAt: "2026-08-01T09:30:00.000Z",
    nextActionAt: "", notes: "Recruiter call completed.", updatedAt: "2026-08-01T09:30:00.000Z",
    followUps: [{ id: "fu-3", applicationId: "demo-5", occurredAt: "2026-08-01T09:30:00.000Z", method: "Call", notes: "Discussed relocation and team." }],
  },
  {
    id: "demo-6", company: "Deutsche Bahn", position: "ML Platform Engineer", city: "Frankfurt", workMode: "Hybrid",
    jobUrl: "https://db.jobs", source: "LinkedIn", salaryRange: "", contactName: "",
    contactEmail: "", status: "Rejected", appliedAt: "2026-07-11T12:00:00.000Z", lastFollowUpAt: "",
    nextActionAt: "", notes: "Keep an eye on future platform roles.", updatedAt: "2026-08-03T12:00:00.000Z", followUps: [],
  },
];

const CITY_COORDS: Record<string, { lon: number; lat: number }> = {
  berlin: { lon: 13.405, lat: 52.52 }, hamburg: { lon: 9.9937, lat: 53.5511 }, munich: { lon: 11.582, lat: 48.1351 },
  munchen: { lon: 11.582, lat: 48.1351 }, nuremberg: { lon: 11.0767, lat: 49.4521 }, nurnberg: { lon: 11.0767, lat: 49.4521 },
  frankfurt: { lon: 8.6821, lat: 50.1109 }, "frankfurt am main": { lon: 8.6821, lat: 50.1109 }, cologne: { lon: 6.9603, lat: 50.9375 }, koln: { lon: 6.9603, lat: 50.9375 },
  stuttgart: { lon: 9.1829, lat: 48.7758 }, dusseldorf: { lon: 6.7735, lat: 51.2277 },
  leipzig: { lon: 12.3731, lat: 51.3397 }, dresden: { lon: 13.7373, lat: 51.0504 }, hannover: { lon: 9.732, lat: 52.3759 },
  bremen: { lon: 8.8017, lat: 53.0793 }, karlsruhe: { lon: 8.4037, lat: 49.0069 }, mannheim: { lon: 8.466, lat: 49.4875 },
  walldorf: { lon: 8.6432, lat: 49.3064 }, bonn: { lon: 7.0982, lat: 50.7374 }, dortmund: { lon: 7.4653, lat: 51.5136 },
  aachen: { lon: 6.0839, lat: 50.7753 }, augsburg: { lon: 10.8978, lat: 48.3705 }, bielefeld: { lon: 8.5325, lat: 52.0302 },
  bochum: { lon: 7.2162, lat: 51.4818 }, braunschweig: { lon: 10.5268, lat: 52.2689 }, chemnitz: { lon: 12.9204, lat: 50.8278 },
  darmstadt: { lon: 8.6512, lat: 49.8728 }, duisburg: { lon: 6.7623, lat: 51.4344 }, erfurt: { lon: 11.0299, lat: 50.9848 },
  essen: { lon: 7.0123, lat: 51.4556 }, freiburg: { lon: 7.8421, lat: 47.999 }, "freiburg im breisgau": { lon: 7.8421, lat: 47.999 },
  gottingen: { lon: 9.9352, lat: 51.5413 }, heidelberg: { lon: 8.6724, lat: 49.3988 }, heilbronn: { lon: 9.2187, lat: 49.1427 },
  jena: { lon: 11.5892, lat: 50.9271 }, kaiserslautern: { lon: 7.768, lat: 49.4401 }, kiel: { lon: 10.1228, lat: 54.3233 },
  koblenz: { lon: 7.5889, lat: 50.3569 }, lubeck: { lon: 10.6866, lat: 53.8655 }, mainz: { lon: 8.2473, lat: 49.9929 },
  munster: { lon: 7.6261, lat: 51.9607 }, oldenburg: { lon: 8.2146, lat: 53.1435 }, osnabruck: { lon: 8.0472, lat: 52.2799 },
  potsdam: { lon: 13.0645, lat: 52.3906 }, regensburg: { lon: 12.0956, lat: 49.0134 }, rostock: { lon: 12.0991, lat: 54.0924 },
  saarbrucken: { lon: 6.9969, lat: 49.2402 }, ulm: { lon: 9.9876, lat: 48.4011 }, wolfsburg: { lon: 10.7865, lat: 52.4227 },
  wurzburg: { lon: 9.9534, lat: 49.7913 }, magdeburg: { lon: 11.6276, lat: 52.1205 }, paderborn: { lon: 8.7544, lat: 51.7189 },
  schwerin: { lon: 11.4075, lat: 53.6355 }, cottbus: { lon: 14.334, lat: 51.7563 },
  halle: { lon: 11.9688, lat: 51.4969 }, "halle saale": { lon: 11.9688, lat: 51.4969 }, zwickau: { lon: 12.4961, lat: 50.7189 },
  weimar: { lon: 11.329, lat: 50.9795 }, gera: { lon: 12.076, lat: 50.877 }, dessau: { lon: 12.243, lat: 51.831 },
  flensburg: { lon: 9.4469, lat: 54.7937 }, neumunster: { lon: 9.984, lat: 54.0729 }, wilhelmshaven: { lon: 8.112, lat: 53.5299 },
  bremerhaven: { lon: 8.5809, lat: 53.5396 }, gutersloh: { lon: 8.3834, lat: 51.9069 },
  hamm: { lon: 7.815, lat: 51.6739 }, hagen: { lon: 7.4702, lat: 51.3671 }, herne: { lon: 7.2197, lat: 51.5369 },
  gelsenkirchen: { lon: 7.1003, lat: 51.5177 }, oberhausen: { lon: 6.8516, lat: 51.4963 }, mulheim: { lon: 6.8845, lat: 51.418 },
  moers: { lon: 6.6267, lat: 51.4516 }, krefeld: { lon: 6.5657, lat: 51.3388 }, monchengladbach: { lon: 6.4428, lat: 51.1805 },
  wuppertal: { lon: 7.1508, lat: 51.2562 }, solingen: { lon: 7.0831, lat: 51.1652 }, leverkusen: { lon: 6.9838, lat: 51.0459 },
  siegen: { lon: 8.0243, lat: 50.8748 }, trier: { lon: 6.6371, lat: 49.7499 }, offenbach: { lon: 8.7761, lat: 50.0956 },
  wiesbaden: { lon: 8.2398, lat: 50.0782 }, hanau: { lon: 8.928, lat: 50.1264 }, kassel: { lon: 9.4797, lat: 51.3127 },
  marburg: { lon: 8.7676, lat: 50.8074 }, fulda: { lon: 9.6748, lat: 50.5558 }, landau: { lon: 8.1169, lat: 49.1989 },
  ludwigshafen: { lon: 8.4353, lat: 49.4774 }, "ludwigshafen am rhein": { lon: 8.4353, lat: 49.4774 }, speyer: { lon: 8.4412, lat: 49.3173 },
  pforzheim: { lon: 8.6946, lat: 48.8922 }, reutlingen: { lon: 9.2043, lat: 48.4914 }, tubingen: { lon: 9.0576, lat: 48.5216 },
  konstanz: { lon: 9.1732, lat: 47.6779 }, offenburg: { lon: 7.9498, lat: 48.4735 }, freidrichshafen: { lon: 9.4797, lat: 47.6511 },
  friedrichshafen: { lon: 9.4797, lat: 47.6511 }, ingolstadt: { lon: 11.4257, lat: 48.7665 }, furth: { lon: 10.9887, lat: 49.4771 },
  erlangen: { lon: 11.005, lat: 49.5897 }, bamberg: { lon: 10.886, lat: 49.8988 }, bayreuth: { lon: 11.5789, lat: 49.9456 },
  coburg: { lon: 10.9649, lat: 50.2612 }, rosenheim: { lon: 12.128, lat: 47.8564 }, passau: { lon: 13.4319, lat: 48.5667 },
  landshut: { lon: 12.15, lat: 48.5442 }, kempten: { lon: 10.3139, lat: 47.7267 }, freising: { lon: 11.748, lat: 48.4029 },
  "ramstein-miesenbach": { lon: 7.555, lat: 49.4453 },
  amsterdam: { lon: 4.9041, lat: 52.3676 }, brussels: { lon: 4.3517, lat: 50.8503 }, vienna: { lon: 16.3738, lat: 48.2082 },
  wien: { lon: 16.3738, lat: 48.2082 }, paris: { lon: 2.3522, lat: 48.8566 }, madrid: { lon: -3.7038, lat: 40.4168 },
  barcelona: { lon: 2.1734, lat: 41.3851 }, lisbon: { lon: -9.1393, lat: 38.7223 }, rome: { lon: 12.4964, lat: 41.9028 },
  milan: { lon: 9.19, lat: 45.4642 }, zurich: { lon: 8.5417, lat: 47.3769 },
  prague: { lon: 14.4378, lat: 50.0755 }, warsaw: { lon: 21.0122, lat: 52.2297 }, copenhagen: { lon: 12.5683, lat: 55.6761 },
  stockholm: { lon: 18.0686, lat: 59.3293 }, helsinki: { lon: 24.9384, lat: 60.1699 }, dublin: { lon: -6.2603, lat: 53.3498 },
  cork: { lon: -8.4756, lat: 51.8985 }, galway: { lon: -9.0568, lat: 53.2707 }, limerick: { lon: -8.6305, lat: 52.6638 },
  waterford: { lon: -7.1119, lat: 52.2593 }, kilkenny: { lon: -7.2523, lat: 52.6541 }, sligo: { lon: -8.4761, lat: 54.2766 },
  drogheda: { lon: -6.3478, lat: 53.7179 }, dundalk: { lon: -6.405, lat: 54.0009 }, athlone: { lon: -7.9407, lat: 53.4239 },
  bray: { lon: -6.1111, lat: 53.2028 }, wexford: { lon: -6.457, lat: 52.3369 }, letterkenny: { lon: -7.734, lat: 54.95 },
  killarney: { lon: -9.5044, lat: 52.0599 }, tralee: { lon: -9.7026, lat: 52.2713 }, ennis: { lon: -8.986, lat: 52.8436 },
  shannon: { lon: -8.8642, lat: 52.7038 }, navan: { lon: -6.6814, lat: 53.6528 }, naas: { lon: -6.6669, lat: 53.2158 },
  carlow: { lon: -6.9261, lat: 52.8365 }, mullingar: { lon: -7.3381, lat: 53.5259 }, tullamore: { lon: -7.4889, lat: 53.2739 },
  castlebar: { lon: -9.3008, lat: 53.8568 }, westport: { lon: -9.5167, lat: 53.8 }, clonmel: { lon: -7.7039, lat: 52.355 },
  wicklow: { lon: -6.0446, lat: 52.9808 }, greystones: { lon: -6.0639, lat: 53.144 }, swords: { lon: -6.2197, lat: 53.4597 },
  maynooth: { lon: -6.5939, lat: 53.3813 }, ballina: { lon: -9.1551, lat: 54.1149 }, monaghan: { lon: -6.968, lat: 54.249 },
  donegal: { lon: -8.11, lat: 54.65 }, longford: { lon: -7.798, lat: 53.727 }, portlaoise: { lon: -7.2998, lat: 53.0344 },
  newbridge: { lon: -6.802, lat: 53.181 },
  london: { lon: -0.1276, lat: 51.5072 }, budapest: { lon: 19.0402, lat: 47.4979 }, bucharest: { lon: 26.1025, lat: 44.4268 },
  sofia: { lon: 23.3219, lat: 42.6977 }, athens: { lon: 23.7275, lat: 37.9838 }, tallinn: { lon: 24.7536, lat: 59.437 },
  riga: { lon: 24.1052, lat: 56.9496 }, vilnius: { lon: 25.2797, lat: 54.6872 }, ljubljana: { lon: 14.5058, lat: 46.0569 },
  zagreb: { lon: 15.9819, lat: 45.815 }, bratislava: { lon: 17.1077, lat: 48.1486 }, luxembourg: { lon: 6.1319, lat: 49.6116 },
  rotterdam: { lon: 4.4777, lat: 51.9244 }, "the hague": { lon: 4.3007, lat: 52.0705 }, "den haag": { lon: 4.3007, lat: 52.0705 },
  utrecht: { lon: 5.1214, lat: 52.0907 }, eindhoven: { lon: 5.4697, lat: 51.4416 }, groningen: { lon: 6.5665, lat: 53.2194 },
  maastricht: { lon: 5.6909, lat: 50.8514 }, delft: { lon: 4.3571, lat: 52.0116 }, leiden: { lon: 4.497, lat: 52.1601 },
  antwerp: { lon: 4.4025, lat: 51.2194 }, antwerpen: { lon: 4.4025, lat: 51.2194 }, ghent: { lon: 3.7174, lat: 51.0543 },
  gent: { lon: 3.7174, lat: 51.0543 }, leuven: { lon: 4.7005, lat: 50.8798 }, liege: { lon: 5.5797, lat: 50.6326 }, bruges: { lon: 3.2247, lat: 51.2093 },
  strasbourg: { lon: 7.7521, lat: 48.5734 }, lyon: { lon: 4.8357, lat: 45.764 }, lille: { lon: 3.0573, lat: 50.6292 },
  bordeaux: { lon: -0.5792, lat: 44.8378 }, toulouse: { lon: 1.4442, lat: 43.6047 }, nantes: { lon: -1.5536, lat: 47.2184 },
  grenoble: { lon: 5.7245, lat: 45.1885 }, nice: { lon: 7.262, lat: 43.7102 }, geneva: { lon: 6.1432, lat: 46.2044 },
  geneve: { lon: 6.1432, lat: 46.2044 }, basel: { lon: 7.5886, lat: 47.5596 }, bern: { lon: 7.4474, lat: 46.948 },
  lausanne: { lon: 6.6323, lat: 46.5197 }, zug: { lon: 8.5155, lat: 47.1662 }, "st gallen": { lon: 9.3767, lat: 47.4245 }, winterthur: { lon: 8.7241, lat: 47.4988 },
  graz: { lon: 15.4395, lat: 47.0707 }, linz: { lon: 14.2858, lat: 48.3069 }, salzburg: { lon: 13.055, lat: 47.8095 },
  innsbruck: { lon: 11.4041, lat: 47.2692 }, klagenfurt: { lon: 14.305, lat: 46.6247 }, brno: { lon: 16.6068, lat: 49.1951 },
  ostrava: { lon: 18.2625, lat: 49.8209 }, pilsen: { lon: 13.3776, lat: 49.7384 }, plzen: { lon: 13.3776, lat: 49.7384 },
  krakow: { lon: 19.945, lat: 50.0647 }, wroclaw: { lon: 17.0385, lat: 51.1079 }, poznan: { lon: 16.9252, lat: 52.4064 },
  gdansk: { lon: 18.6466, lat: 54.352 }, katowice: { lon: 19.0238, lat: 50.2649 }, lodz: { lon: 19.456, lat: 51.7592 },
  szczecin: { lon: 14.5528, lat: 53.4285 }, aarhus: { lon: 10.2039, lat: 56.1629 }, odense: { lon: 10.4024, lat: 55.4038 },
  aalborg: { lon: 9.9217, lat: 57.0488 }, esbjerg: { lon: 8.4594, lat: 55.4765 },
};

const TERMINAL_STATUSES = new Set(["Selected", "Withdrawn", ...REJECTED_STATUSES]);
const REJECTED_STATUS_SET = new Set(REJECTED_STATUSES);
function isRejected(status: string) { return REJECTED_STATUS_SET.has(status); }
function isTerminal(status: string) { return TERMINAL_STATUSES.has(status); }

type MapCountry = "germany" | "ireland";
type MapConfig = {
  label: string;
  bounds: { west: number; east: number; south: number; north: number };
  padding: { x: number; y: number };
  image: string;
  imageWidth: number;
  imageHeight: number;
};

const MAP_CONFIGS: Record<MapCountry, MapConfig> = {
  germany: { label: "Germany", bounds: { west: 5.8, east: 15.1, south: 47.2, north: 55.1 }, padding: { x: 2, y: 2.3 }, image: "/germany-map.svg", imageWidth: 900, imageHeight: 780 },
  ireland: { label: "Ireland", bounds: { west: -10.75, east: -5.35, south: 51.35, north: 55.5 }, padding: { x: 2.5, y: 2 }, image: "/ireland-map.svg", imageWidth: 720, imageHeight: 900 },
};

function cityKey(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").split(",")[0].replace(/\s+/g, " ");
}

function isCoordinateInMap(coords: { lon: number; lat: number }, config: MapConfig) {
  return coords.lon >= config.bounds.west && coords.lon <= config.bounds.east && coords.lat >= config.bounds.south && coords.lat <= config.bounds.north;
}

// Display-name overrides for CITY_COORDS keys whose accent-stripped spelling isn't a clean title-case of itself.
const CITY_DISPLAY_OVERRIDES: Record<string, string> = {
  munchen: "München", nurnberg: "Nürnberg", koln: "Köln", dusseldorf: "Düsseldorf",
  "frankfurt am main": "Frankfurt am Main", gottingen: "Göttingen", lubeck: "Lübeck",
  wurzburg: "Würzburg", saarbrucken: "Saarbrücken", munster: "Münster", osnabruck: "Osnabrück",
  wien: "Wien (Vienna)", "freiburg im breisgau": "Freiburg im Breisgau",
  geneve: "Genève", "den haag": "Den Haag", antwerpen: "Antwerpen", gent: "Gent",
  plzen: "Plzeň", "st gallen": "St. Gallen", ghent: "Ghent",
  neumunster: "Neumünster", gutersloh: "Gütersloh", mulheim: "Mülheim", monchengladbach: "Mönchengladbach",
  tubingen: "Tübingen", furth: "Fürth",
};

function cityDisplayName(key: string) {
  return CITY_DISPLAY_OVERRIDES[key] || key.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const CITY_SUGGESTIONS = Object.keys(CITY_COORDS).map(cityDisplayName).sort((a, b) => a.localeCompare(b));

type CompanySummary = { name: string; total: number; active: number; latest: string };

function getCompanyStats(applications: Application[]) {
  const grouped = new Map<string, CompanySummary>();
  applications.forEach((application) => {
    const key = application.company.trim().toLowerCase();
    const current = grouped.get(key) || { name: application.company, total: 0, active: 0, latest: application.appliedAt };
    current.total += 1;
    if (!isTerminal(application.status)) current.active += 1;
    if (new Date(application.appliedAt) > new Date(current.latest)) current.latest = application.appliedAt;
    grouped.set(key, current);
  });
  return [...grouped.values()].sort((a, b) => b.active - a.active || b.total - a.total || a.name.localeCompare(b.name));
}

function startOfDay(ms: number) {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function daysSince(value: string) {
  if (!value) return 999;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return 999;
  return Math.max(0, Math.round((startOfDay(Date.now()) - startOfDay(time)) / 86_400_000));
}

// Bucket index 0 = current calendar week (Sun–Sat), 1 = last week, etc.
function weeklyBuckets(applications: Application[], weeks: number) {
  const buckets = Array.from({ length: weeks }, () => 0);
  const now = startOfDay(Date.now());
  const todayWeekDay = new Date(now).getDay();
  const startOfThisWeek = now - (todayWeekDay * 86_400_000);

  applications.forEach((application) => {
    const appTime = startOfDay(new Date(application.appliedAt).getTime());
    let weekIndex;
    if (appTime >= startOfThisWeek) {
      weekIndex = 0;
    } else {
      weekIndex = Math.ceil((startOfThisWeek - appTime) / (7 * 86_400_000));
    }
    if (weekIndex >= 0 && weekIndex < weeks) buckets[weekIndex] += 1;
  });
  return buckets;
}

// Duolingo-style streak: an empty in-progress current week doesn't break a streak still building from prior weeks.
function weeklyStreak(buckets: number[]) {
  let index = buckets[0] > 0 ? 0 : 1;
  let streak = 0;
  while (index < buckets.length && buckets[index] > 0) {
    streak += 1;
    index += 1;
  }
  return streak;
}

function formatDate(value: string, fallback = "—") {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat("en-DE", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function formatDateTime(value: string, fallback = "—") {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat("en-DE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}

function escapeCsvValue(value: string) {
  const stringValue = value ?? "";
  return /[",\r\n]/.test(stringValue) ? `"${stringValue.replace(/"/g, '""')}"` : stringValue;
}

function downloadApplicationsCsv(applications: Application[]) {
  const headers = ["Company", "Position", "City", "Work mode", "Applied", "Last touch", "Last changed", "Status", "JD"];
  const rows = applications.map((application) => [
    application.company,
    application.position,
    application.city,
    application.workMode,
    formatDate(application.appliedAt),
    application.lastFollowUpAt ? formatDate(application.lastFollowUpAt) : "",
    formatDateTime(application.updatedAt),
    statusLabel(application.status),
    application.notes,
  ]);
  const csv = [headers, ...rows].map((row) => row.map(escapeCsvValue).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `applications-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function dateInputValue(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function statusKey(status: string) {
  return status.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function followUpAge(application: Application) {
  return daysSince(application.lastFollowUpAt || application.appliedAt);
}

function PasswordWall({ onUnlock }: { onUnlock: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        setError("That password did not open the door. Try again.");
        return;
      }
      onUnlock();
    } catch {
      setError("Could not reach the portal. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="gate-shell">
      <div className="gate-dashboard" aria-hidden="true">
        <header className="topbar"><Brand /><span className="year-chip">Germany · 2026</span></header>
        <div className="gate-grid">
          <aside><p className="eyebrow">Job command centre</p><h1>Make the next move count.</h1>{NAV_ITEMS.map((item) => <span key={item.id}>{item.icon} {item.label}</span>)}</aside>
          <section><div className="gate-stats"><i>24<small>Total applications</small></i><i>06<small>In conversation</small></i><i>03<small>Need a nudge</small></i></div><div className="gate-table"><h2>Recent applications</h2>{DEMO_APPLICATIONS.slice(0, 4).map((app) => <p key={app.id}><b>{app.company}</b><span>{app.position}</span><em>{app.status}</em></p>)}</div></section>
        </div>
      </div>
      <section className="lock-card" aria-labelledby="lock-title">
        <div className="lock-icon">✦</div>
        <p className="eyebrow">Private workspace</p>
        <h2 id="lock-title">The hunt stays personal.</h2>
        <p>Enter your portal password to see applications, follow-ups, and the map.</p>
        <form onSubmit={submit}>
          <label htmlFor="portal-password">Portal password</label>
          <div className="password-field">
            <input id="portal-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your secret phrase" autoComplete="current-password" autoFocus required />
            <button type="submit" disabled={busy}>{busy ? "Opening…" : "Unlock"} <span>→</span></button>
          </div>
          <small className={error ? "gate-error" : ""}>{error || "Protected by a private, server-checked session."}</small>
        </form>
      </section>
    </main>
  );
}

function Brand() {
  return <a className="brand" href="#top" aria-label="Sagnik's Job Hunt home"><span className="brand-mark">S</span><span>Sagnik’s Job Hunt</span></a>;
}

function StatusOptions() {
  return <>{STATUS_GROUPS.map((group) => (
    <optgroup label={group.label} key={group.label}>
      {group.statuses.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
    </optgroup>
  ))}</>;
}

function ApplicationModal({ application, onClose, onSave, busy, companyOptions, positionOptions }: { application?: Application | null; onClose: () => void; onSave: (application: Partial<Application>) => Promise<void>; busy: boolean; companyOptions: string[]; positionOptions: string[] }) {
  const editing = Boolean(application);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await onSave(Object.fromEntries(data.entries()) as Partial<Application>);
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal application-modal" role="dialog" aria-modal="true" aria-labelledby="new-application-title">
        <div className="modal-head"><div><p className="eyebrow">{editing ? "Record maintenance" : "A fresh possibility"}</p><h2 id="new-application-title">{editing ? "Edit application" : "Add an application"}</h2>{editing && <p>{application!.company} · applied {formatDate(application!.appliedAt)}</p>}</div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
        <form onSubmit={submit}>
          <div className="form-grid">
            <label><span>Company name *</span><input name="company" list="company-suggestions" defaultValue={application?.company || ""} placeholder="e.g. Siemens" required autoFocus /></label>
            <label><span>Position name *</span><input name="position" list="role-suggestions" defaultValue={application?.position || ""} placeholder="e.g. AI Engineer" required /></label>
            <label><span>City *</span><input name="city" list="city-suggestions" defaultValue={application?.city || ""} placeholder="e.g. Nuremberg" required /></label>
            <label><span>Work mode</span><select name="workMode" defaultValue={application?.workMode || "Hybrid"}><option>Hybrid</option><option>On-site</option><option>Remote</option></select></label>
            <label><span>Status</span><select name="status" defaultValue={application?.status || "Applied"}><StatusOptions /></select></label>
            <label><span>Application source</span><select name="source" defaultValue={application?.source || "LinkedIn"}>{application?.source && !APPLICATION_SOURCES.includes(application.source) && <option>{application.source}</option>}{APPLICATION_SOURCES.map((source) => <option key={source}>{source}</option>)}</select></label>
            {editing && <label><span>Application date *</span><input name="appliedAt" type="date" defaultValue={dateInputValue(application!.appliedAt)} required /></label>}
            <label className="wide"><span>Job posting URL</span><input name="jobUrl" type="url" defaultValue={application?.jobUrl || ""} placeholder="https://…" /></label>
            <label><span>Salary range</span><input name="salaryRange" defaultValue={application?.salaryRange || ""} placeholder="e.g. €65k–€78k" /></label>
            <label><span>Contact name</span><input name="contactName" defaultValue={application?.contactName || ""} placeholder="Recruiter or hiring manager" /></label>
            <label className="wide"><span>Contact email</span><input name="contactEmail" type="email" defaultValue={application?.contactEmail || ""} placeholder="name@company.com" /></label>
            <label className="wide"><span>Job description / notes</span><textarea name="notes" rows={3} defaultValue={application?.notes || ""} placeholder="Paste the JD, referral context, preparation notes…" /></label>
          </div>
          <datalist id="company-suggestions">{companyOptions.map((name) => <option key={name} value={name} />)}</datalist>
          <datalist id="role-suggestions">{positionOptions.map((name) => <option key={name} value={name} />)}</datalist>
          <datalist id="city-suggestions">{CITY_SUGGESTIONS.map((name) => <option key={name} value={name} />)}</datalist>
          <div className="auto-date"><span>✦</span><div><strong>{editing ? "Application date can be corrected" : "Application date is automatic"}</strong><small>{editing ? `Currently ${formatDate(application!.appliedAt)} · change the date field above if needed` : `${formatDate(new Date().toISOString())} · you can trace it back any time`}</small></div></div>
          <div className="modal-actions"><button className="button ghost" type="button" onClick={onClose}>Cancel</button><button className="button primary" type="submit" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Save application"} <span>→</span></button></div>
        </form>
      </section>
    </div>
  );
}

function FollowUpModal({ application, onClose, onSave, busy }: { application: Application; onClose: () => void; onSave: (payload: { applicationId: string; occurredAt: string; method: string; notes: string }) => Promise<void>; busy: boolean }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await onSave({ applicationId: application.id, occurredAt: String(data.get("occurredAt")), method: String(data.get("method")), notes: String(data.get("notes")) });
  }
  const now = new Date();
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal followup-modal" role="dialog" aria-modal="true" aria-labelledby="followup-title">
        <div className="modal-head"><div><p className="eyebrow">Keep the thread warm</p><h2 id="followup-title">Log a follow-up</h2><p>{application.company} · {application.position}</p></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
        <form onSubmit={submit}>
          <div className="form-grid">
            <label><span>Date</span><input type="date" name="occurredAt" defaultValue={localDate} required /></label>
            <label><span>Method</span><select name="method" defaultValue="Email"><option>Email</option><option>LinkedIn</option><option>Call</option><option>Interview thank-you</option><option>Other</option></select></label>
            <label className="wide"><span>What happened?</span><textarea name="notes" rows={4} placeholder="Sent a short note and reiterated interest…" /></label>
          </div>
          <div className="modal-actions"><button className="button ghost" type="button" onClick={onClose}>Cancel</button><button className="button primary" type="submit" disabled={busy}>{busy ? "Logging…" : "Log follow-up"} <span>↗</span></button></div>
        </form>
      </section>
    </div>
  );
}

function JobDetailModal({ application, onClose, onEdit }: { application: Application; onClose: () => void; onEdit: () => void }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-title">
        <div className="modal-head">
          <div>
            <p className="eyebrow">Application detail</p>
            <h2 id="detail-title">{application.company}</h2>
            <p>{application.position} · {application.city}</p>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button>
        </div>
        <span className="status-pill" data-status={statusKey(application.status)}>{statusLabel(application.status)}</span>
        <dl className="detail-grid">
          <div><dt>Work mode</dt><dd>{application.workMode || "—"}</dd></div>
          <div><dt>Source</dt><dd>{application.source || "—"}</dd></div>
          <div><dt>Salary range</dt><dd>{application.salaryRange || "—"}</dd></div>
          <div><dt>Applied</dt><dd>{formatDate(application.appliedAt)}</dd></div>
          <div><dt>Last follow-up</dt><dd>{application.lastFollowUpAt ? formatDate(application.lastFollowUpAt) : "Not yet"}</dd></div>
          <div><dt>Contact</dt><dd>{application.contactName || "—"}{application.contactEmail ? ` · ${application.contactEmail}` : ""}</dd></div>
        </dl>
        <div className="detail-notes">
          <p className="eyebrow">Job description &amp; notes</p>
          <div>{application.notes || "No notes recorded yet."}</div>
        </div>
        <div className="modal-actions">
          {application.jobUrl && <a className="button primary" href={application.jobUrl} target="_blank" rel="noopener noreferrer">View job posting <span>↗</span></a>}
          <button className="button ghost" type="button" onClick={onEdit}>✎ Edit record</button>
        </div>
      </section>
    </div>
  );
}

function StatusSelect({ application, onChange }: { application: Application; onChange: (id: string, status: string) => void }) {
  return <select className="status-select" data-status={statusKey(application.status)} value={application.status} onChange={(event) => onChange(application.id, event.target.value)} aria-label={`Status for ${application.company}`}><StatusOptions /></select>;
}

function ApplicationsTable({ applications, onStatus, onFollowUp, onView, showUpdatedAt = false }: { applications: Application[]; onStatus: (id: string, status: string) => void; onFollowUp: (application: Application) => void; onView: (application: Application) => void; showUpdatedAt?: boolean }) {
  return (
    <div className="table-scroll">
      <table className="applications-table">
        <thead><tr><th>Company / role</th><th>Location</th><th>Applied</th><th>Last touch</th>{showUpdatedAt && <th>Last changed</th>}<th>Status</th><th><span className="sr-only">Action</span></th></tr></thead>
        <tbody>{applications.map((application) => {
          const age = followUpAge(application);
          const overdue = age >= 14 && !isTerminal(application.status);
          const changedDays = daysSince(application.updatedAt);
          return <tr key={application.id}>
            <td><button type="button" className="company-cell company-cell-button" onClick={() => onView(application)} aria-label={`View details for ${application.company} · ${application.position}`}><span className="company-avatar">{application.company.slice(0, 1).toUpperCase()}</span><div><strong>{application.company}</strong><span>{application.position}</span></div></button></td>
            <td><strong className="location-name">{application.city}</strong><span className="cell-subtext">{application.workMode || "—"}</span></td>
            <td><strong>{formatDate(application.appliedAt)}</strong><span className="cell-subtext">{daysSince(application.appliedAt)} days ago</span></td>
            <td><strong className={overdue ? "overdue-text" : ""}>{application.lastFollowUpAt ? formatDate(application.lastFollowUpAt) : "Not yet"}</strong><span className="cell-subtext">{overdue ? `${age} days · overdue` : `${age} days ago`}</span></td>
            {showUpdatedAt && <td><strong>{formatDateTime(application.updatedAt)}</strong><span className="cell-subtext">{changedDays === 0 ? "Today" : `${changedDays} day${changedDays === 1 ? "" : "s"} ago`}</span></td>}
            <td><StatusSelect application={application} onChange={onStatus} /></td>
            <td>{!isTerminal(application.status) && <button className="nudge-button" onClick={() => onFollowUp(application)}>↗ <span>Follow up</span></button>}</td>
          </tr>;
        })}</tbody>
      </table>
      {!applications.length && <div className="empty-state"><span>⌕</span><h3>No applications found</h3><p>Try a different search or add the next opportunity.</p></div>}
    </div>
  );
}

function WeeklyMomentumCard({ applications, onOpen }: { applications: Application[]; onOpen: () => void }) {
  const buckets = useMemo(() => weeklyBuckets(applications, 2), [applications]);
  const [thisWeek, lastWeek] = buckets;
  const delta = thisWeek - lastWeek;
  const trendClass = delta > 0 ? "trend-up" : delta < 0 ? "trend-down" : "";
  const trendArrow = delta > 0 ? "↑" : delta < 0 ? "↓" : "→";
  const trendLabel = delta === 0 ? "Same pace as last week" : `${delta > 0 ? "+" : ""}${delta} vs last week (${lastWeek})`;
  return <button type="button" className="stat-card momentum-trigger" onClick={onOpen} aria-label="View weekly momentum details">
    <div><span className="stat-icon green">↥</span><small>This week&apos;s momentum</small></div>
    <strong>{String(thisWeek).padStart(2, "0")}</strong>
    <p className={trendClass}>{trendLabel} <span>{trendArrow}</span></p>
  </button>;
}

function MomentumView({ applications, onBack }: { applications: Application[]; onBack: () => void }) {
  const weeks = 8;
  const buckets = useMemo(() => weeklyBuckets(applications, weeks), [applications]);
  const streak = useMemo(() => weeklyStreak(buckets), [buckets]);
  const [thisWeek, lastWeek] = buckets;
  const delta = thisWeek - lastWeek;
  const maxBucket = Math.max(...buckets, 1);
  const rejectedThisWeek = useMemo(() => applications.filter((application) => isRejected(application.status) && daysSince(application.updatedAt) <= 6).length, [applications]);
  const advancedThisWeek = useMemo(() => applications.filter((application) => ["Recruiter Screen", "Interview", "Technical Challenge", "Final Round", "Offer", "Selected"].includes(application.status) && daysSince(application.updatedAt) <= 6).length, [applications]);
  const weekLabel = (index: number) => index === 0 ? "This week" : index === 1 ? "Last week" : `${index} weeks ago`;

  return <>
    <section className="page-intro momentum-intro">
      <div>
        <button className="text-button back-link" type="button" onClick={onBack}>← Back to overview</button>
        <p className="eyebrow">Keep the pace up</p>
        <h1>Weekly momentum.</h1>
        <p>How your search is trending, week over week — hindrances, progress, and whether you&apos;re keeping a steady pace.</p>
      </div>
    </section>
    <section className="stats-grid">
      <article className="stat-card streak-card">
        <div><span className="stat-icon amber">🔥</span><small>Week streak</small></div>
        <strong>{String(streak).padStart(2, "0")}</strong>
        <p>{streak > 0 ? `${streak} week${streak === 1 ? "" : "s"} in a row with an application` : "Apply this week to start a streak"}</p>
      </article>
      <article className="stat-card">
        <div><span className="stat-icon">▤</span><small>This week</small></div>
        <strong>{String(thisWeek).padStart(2, "0")}</strong>
        <p className={delta > 0 ? "trend-up" : delta < 0 ? "trend-down" : ""}>{delta === 0 ? "Same as last week" : `${delta > 0 ? "+" : ""}${delta} vs last week`} <span>{delta > 0 ? "↑" : delta < 0 ? "↓" : "→"}</span></p>
      </article>
      <article className="stat-card">
        <div><span className="stat-icon violet">⌁</span><small>Moved forward</small></div>
        <strong>{String(advancedThisWeek).padStart(2, "0")}</strong>
        <p>Applications that progressed this week</p>
      </article>
      <article className="stat-card attention">
        <div><span className="stat-icon amber">↘</span><small>Hindrances</small></div>
        <strong>{String(rejectedThisWeek).padStart(2, "0")}</strong>
        <p>Rejections logged this week</p>
      </article>
    </section>
    <section className="panel momentum-history">
      <div className="panel-head"><div><p className="eyebrow">Last {weeks} weeks</p><h2>Application volume over time</h2></div></div>
      <div className="week-bars">
        {buckets.map((count, index) => <div className="week-bar-row" key={index}>
          <span className="week-bar-label">{weekLabel(index)}</span>
          <div className="bar-track"><i style={{ width: `${(count / maxBucket) * 100}%` }} /></div>
          <span className="week-bar-count">{count}</span>
        </div>)}
      </div>
    </section>
  </>;
}

function Overview({ applications, allApplications, overdue, onStatus, onFollowUp, onView, onAdd, onViewFollowups, onOpenMomentum, showAlertNudge, onEnableAlerts }: { applications: Application[]; allApplications: Application[]; overdue: Application[]; onStatus: (id: string, status: string) => void; onFollowUp: (application: Application) => void; onView: (application: Application) => void; onAdd: () => void; onViewFollowups: () => void; onOpenMomentum: () => void; showAlertNudge: boolean; onEnableAlerts: () => void }) {
  const active = applications.filter((application) => !isTerminal(application.status)).length;
  const conversations = applications.filter((application) => ["Recruiter Screen", "Interview", "Technical Challenge", "Final Round"].includes(application.status)).length;
  return <>
    <section className="page-intro"><div><p className="eyebrow">Job command centre</p><h1>Make the next move count.</h1><p>One calm place for every application, conversation, and well-timed nudge.</p></div><button className="button primary add-top" onClick={onAdd}>＋ New application</button></section>
    {showAlertNudge && <section className="alert-nudge"><span>♩</span><p>Turn on browser alerts to get notified when applications need a follow-up.</p><button className="text-button" onClick={onEnableAlerts}>Enable alerts <span>→</span></button></section>}
    <section className="stats-grid">
      <article className="stat-card"><div><span className="stat-icon">▤</span><small>Still in motion</small></div><strong className="motion-count"><span>{String(active).padStart(2, "0")}</span><i>/</i><small>{String(allApplications.length).padStart(2, "0")}</small></strong><p>Active / all applications to date <span>↗</span></p></article>
      <article className="stat-card"><div><span className="stat-icon violet">⌁</span><small>In conversation</small></div><strong>{String(conversations).padStart(2, "0")}</strong><p>Recruiter to final round</p></article>
      <article className="stat-card attention"><div><span className="stat-icon amber">↗</span><small>Need a nudge</small></div><strong>{String(overdue.length).padStart(2, "0")}</strong><p>Quiet for 14+ days</p></article>
      <WeeklyMomentumCard applications={allApplications} onOpen={onOpenMomentum} />
    </section>
    {overdue.length > 0 && <section className="reminder-banner"><span className="reminder-bell">♩</span><div><strong>{overdue.length} {overdue.length === 1 ? "application has" : "applications have"} gone quiet.</strong><p>A thoughtful follow-up can move a conversation back to the top of the inbox.</p></div><button onClick={onViewFollowups}>Review follow-ups <span>→</span></button></section>}
    <section className="panel table-panel">
      <div className="panel-head"><div><p className="eyebrow">The pipeline</p><h2>Recent applications</h2></div><button className="text-button" onClick={onAdd}>＋ Add another</button></div>
      <ApplicationsTable applications={applications.slice(0, 6)} onStatus={onStatus} onFollowUp={onFollowUp} onView={onView} />
    </section>
  </>;
}

function MapView({ applications }: { applications: Application[] }) {
  const [country, setCountry] = useState<MapCountry>("germany");
  const locations = useMemo(() => {
    const grouped = new Map<string, { city: string; active: number; total: number; coords?: { lon: number; lat: number } }>();
    applications.forEach((application) => {
      const key = cityKey(application.city);
      const current = grouped.get(key);
      grouped.set(key, {
        city: current?.city || application.city,
        active: (current?.active || 0) + (isTerminal(application.status) ? 0 : 1),
        total: (current?.total || 0) + 1,
        coords: CITY_COORDS[key],
      });
    });
    return [...grouped.values()].sort((a, b) => b.active - a.active || b.total - a.total);
  }, [applications]);
  const config = MAP_CONFIGS[country];
  const locationsByCountry = useMemo(() => ({
    germany: locations.filter((location) => location.coords && isCoordinateInMap(location.coords, MAP_CONFIGS.germany)),
    ireland: locations.filter((location) => location.coords && isCoordinateInMap(location.coords, MAP_CONFIGS.ireland)),
  }), [locations]);
  const mapped = locationsByCountry[country];
  return <>
    <section className="page-intro map-intro"><div><p className="eyebrow">Germany + Ireland</p><h1>Your search, mapped.</h1><p>Switch countries and hover over a city to see active and total applications.</p></div></section>
    <section className="map-layout">
      <article className="panel map-panel">
        <div className="country-map-switcher" role="tablist" aria-label="Choose a country map">
          {(Object.keys(MAP_CONFIGS) as MapCountry[]).map((mapCountry) => <button type="button" role="tab" aria-selected={country === mapCountry} className={country === mapCountry ? "active" : ""} onClick={() => setCountry(mapCountry)} key={mapCountry}>
            <span>{mapCountry === "germany" ? "DE" : "IE"}</span><strong>{MAP_CONFIGS[mapCountry].label}</strong><small>{locationsByCountry[mapCountry].length} {locationsByCountry[mapCountry].length === 1 ? "city" : "cities"}</small>
          </button>)}
        </div>
        <div className="map-stage country-map-stage" role="tabpanel" aria-label={`${config.label} application map`}>
          <div className={`country-map-canvas ${country}`} style={{ aspectRatio: `${config.imageWidth} / ${config.imageHeight}` }}>
            <Image className="country-map" src={config.image} alt={`Outline map of ${config.label}`} width={config.imageWidth} height={config.imageHeight} priority />
            {mapped.map((location) => {
              const coords = location.coords!;
              const left = config.padding.x + ((coords.lon - config.bounds.west) / (config.bounds.east - config.bounds.west)) * (100 - config.padding.x * 2);
              const top = config.padding.y + (1 - (coords.lat - config.bounds.south) / (config.bounds.north - config.bounds.south)) * (100 - config.padding.y * 2);
              const markerSize = 30 + Math.min(location.total, 5) * 5;
              return <button className="map-marker" style={{ left: `${left}%`, top: `${top}%`, width: `${markerSize}px`, height: `${markerSize}px` }} key={location.city} aria-label={`${location.city}: ${location.active} active, ${location.total} total applications`}><b>{location.active}</b><span><strong>{location.city}</strong><small>{location.active} active / {location.total} total</small></span></button>;
            })}
            {!mapped.length && <div className="map-empty"><span>⌖</span><strong>No {config.label} applications yet</strong><small>Your first mapped city will appear here.</small></div>}
          </div>
        </div>
        <div className="map-meta"><span>{mapped.length} mapped {mapped.length === 1 ? "city" : "cities"} in {config.label}</span><a className="map-credit" href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Boundary data · Natural Earth</a></div>
      </article>
    </section>
  </>;
}

function CompaniesView({ applications }: { applications: Application[] }) {
  const companies = useMemo(() => getCompanyStats(applications), [applications]);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const selected = companies.find((company) => company.name === selectedName) || null;
  const maxActive = Math.max(...companies.map((company) => company.active), 1);
  return <>
    <section className="page-intro"><div><p className="eyebrow">Company signals</p><h1>Who has your attention?</h1><p>See where you are concentrating your search and where the conversations remain active.</p></div></section>
    <section className="panel companies-panel word-cloud-panel">
      <div className="panel-head"><div><p className="eyebrow">Active application cloud</p><h2>{companies.length} companies in the mix</h2></div><span className="cloud-hint">Select a company for the full count</span></div>
      {companies.length ? <div className="company-word-cloud" aria-label="Companies sized by their number of open applications">
        {companies.map((company, index) => {
          const scale = company.active / maxActive;
          const fontSize = 18 + scale * 42;
          return <button
            key={company.name}
            className={selectedName === company.name ? "selected" : ""}
            style={{ fontSize: `${fontSize}px`, "--word-delay": `${(index % 8) * -0.42}s` } as CSSProperties}
            onClick={() => setSelectedName(company.name)}
            aria-pressed={selectedName === company.name}
            aria-label={`${company.name}, ${company.active} open applications`}
          >{company.name}</button>;
        })}
      </div> : <div className="empty-state"><span>◫</span><h3>No companies yet</h3><p>Add an application to start the cloud.</p></div>}
      {selected && <aside className="company-cloud-detail" aria-live="polite">
        <div><span className="company-avatar large">{selected.name.slice(0, 1).toUpperCase()}</span><div><small>Selected company</small><strong>{selected.name}</strong></div></div>
        <dl><div><dt>Open applications</dt><dd>{selected.active}</dd></div><div><dt>Total applications</dt><dd>{selected.total}</dd></div></dl>
        <p>Total includes rejected, withdrawn, and selected applications.</p>
        <button className="icon-button" onClick={() => setSelectedName(null)} aria-label="Close company details">×</button>
      </aside>}
    </section>
  </>;
}

function FollowUpsView({ applications, onFollowUp, onEnableAlerts }: { applications: Application[]; onFollowUp: (application: Application) => void; onEnableAlerts: () => void }) {
  const candidates = applications.filter((application) => !isTerminal(application.status)).sort((a, b) => followUpAge(b) - followUpAge(a));
  return <>
    <section className="page-intro"><div><p className="eyebrow">Keep the thread warm</p><h1>A nudge at the right time.</h1><p>Applications become due after 14 quiet days, measured from the last follow-up—or the application date if you have not followed up yet.</p></div><button className="button secondary" onClick={onEnableAlerts}>♩ Enable browser alerts</button></section>
    <section className="followup-grid">{candidates.map((application) => {
      const age = followUpAge(application); const overdue = age >= 14;
      return <article className={`followup-card ${overdue ? "is-overdue" : ""}`} key={application.id}><div className="followup-top"><span className="company-avatar large">{application.company.slice(0, 1)}</span><span className={`due-chip ${overdue ? "overdue" : "calm"}`}>{overdue ? `${age - 13}d overdue` : `Due in ${14 - age}d`}</span></div><h3>{application.company}</h3><p>{application.position}</p><div className="followup-meta"><span><small>Last touch</small><strong>{application.lastFollowUpAt ? formatDate(application.lastFollowUpAt) : "Never followed up"}</strong></span><span><small>Status</small><strong>{statusLabel(application.status)}</strong></span></div><button onClick={() => onFollowUp(application)}>Log follow-up <span>↗</span></button></article>;
    })}</section>
    {!candidates.length && <section className="panel empty-page"><span>✓</span><h2>Inbox zero, job-hunt edition.</h2><p>No active applications need a follow-up.</p></section>}
  </>;
}

function ManageRecordsView({ applications, onEdit, onDelete }: { applications: Application[]; onEdit: (application: Application) => void; onDelete: (application: Application) => void }) {
  const [manageQuery, setManageQuery] = useState("");
  const records = applications.filter((application) => `${application.company} ${application.position} ${application.city} ${application.status}`.toLowerCase().includes(manageQuery.toLowerCase()));

  return <>
    <section className="page-intro"><div><p className="eyebrow">Record maintenance</p><h1>Change it. Clean it up.</h1><p>Edit every stored detail or remove a record from the portal. Deleted records are archived in Google Sheets so an accidental click remains recoverable.</p></div></section>
    <section className="panel manage-panel">
      <div className="manage-toolbar"><label className="search-field"><span>⌕</span><input value={manageQuery} onChange={(event) => setManageQuery(event.target.value)} placeholder="Find a record to manage…" /></label><span>{records.length} {records.length === 1 ? "record" : "records"}</span></div>
      <div className="record-list">{records.map((application) => <article className="record-row" key={application.id}>
        <div className="record-identity"><span className="company-avatar large">{application.company.slice(0, 1).toUpperCase()}</span><div><strong>{application.company}</strong><span>{application.position}</span></div></div>
        <div className="record-detail"><small>Location</small><strong>{application.city}</strong><span>{application.workMode || "—"}</span></div>
        <div className="record-detail"><small>Applied</small><strong>{formatDate(application.appliedAt)}</strong><span>Updated {formatDate(application.updatedAt)}</span></div>
        <div className="record-detail"><small>Status</small><strong>{statusLabel(application.status)}</strong><span>{application.followUps.length} follow-up{application.followUps.length === 1 ? "" : "s"}</span></div>
        <div className="record-actions"><button className="edit-record" onClick={() => onEdit(application)}>✎ <span>Edit</span></button><button className="delete-record" onClick={() => onDelete(application)}>⌫ <span>Delete</span></button></div>
      </article>)}</div>
      {!records.length && <div className="empty-state"><span>⌕</span><h3>No matching records</h3><p>Try a company, position, city, or status.</p></div>}
    </section>
  </>;
}

function DeleteRecordModal({ application, onClose, onDelete, busy }: { application: Application; onClose: () => void; onDelete: () => Promise<void>; busy: boolean }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="modal delete-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-record-title" aria-describedby="delete-record-description">
      <div className="delete-symbol">⌫</div>
      <p className="eyebrow">Remove from portal</p>
      <h2 id="delete-record-title">Delete {application.company}?</h2>
      <p id="delete-record-description">The {application.position} application will disappear from every portal view. Its Sheet row will be marked archived for recovery.</p>
      <div className="delete-summary"><span className="company-avatar large">{application.company.slice(0, 1).toUpperCase()}</span><div><strong>{application.company}</strong><span>{application.city} · applied {formatDate(application.appliedAt)}</span></div></div>
      <div className="modal-actions"><button className="button ghost" type="button" onClick={onClose}>Keep record</button><button className="button danger" type="button" onClick={onDelete} disabled={busy}>{busy ? "Deleting…" : "Delete record"}</button></div>
    </section>
  </div>;
}

function LoadingProgress({ progress, label }: { progress: number; label: string }) {
  return <section className="loading-page" aria-live="polite" aria-busy="true">
    <div className="loading-orbit"><span>✦</span></div>
    <strong>{progress}%</strong>
    <p>{label}</p>
    <div className="loading-track" aria-label={`${progress}% loaded`}><i style={{ width: `${progress}%` }} /></div>
  </section>;
}

function Portal({ onLogout }: { onLogout: () => void }) {
  const [view, setView] = useState<View>("overview");
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState(10);
  const [loadingLabel, setLoadingLabel] = useState("Opening workspace");
  const [syncState, setSyncState] = useState<SyncState>("loading");
  const [demoMode, setDemoMode] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [applicationModal, setApplicationModal] = useState(false);
  const [editingApplication, setEditingApplication] = useState<Application | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Application | null>(null);
  const [followUpTarget, setFollowUpTarget] = useState<Application | null>(null);
  const [detailTarget, setDetailTarget] = useState<Application | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | "unsupported">(() => (typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"));

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  }, []);

  const companyOptions = useMemo(() => [...new Set(applications.map((application) => application.company).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [applications]);
  const positionOptions = useMemo(() => [...new Set(applications.map((application) => application.position).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [applications]);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoadingProgress(25);
      setLoadingLabel("Checking saved data");
      const cached = readApplicationCache();
      if (cached && alive) {
        setApplications(cached);
        setLoadingProgress(100);
        setLoading(false);
        setSyncState("syncing");
      } else {
        setLoadingProgress(40);
        setLoadingLabel("Connecting to Google Sheets");
      }
      try {
        const response = await fetch("/api/jobs", { cache: "no-store" });
        if (alive && !cached) {
          setLoadingProgress(80);
          setLoadingLabel("Downloading applications");
        }
        const responseText = await response.text();
        if (alive && !cached) {
          setLoadingProgress(92);
          setLoadingLabel("Preparing your dashboard");
        }
        const data = JSON.parse(responseText) as ApiResponse;
        if (!response.ok) throw new Error(data.error || "Storage unavailable");
        if (alive) {
          const nextApplications = data.applications || [];
          setApplications(nextApplications);
          writeApplicationCache(nextApplications);
          setDemoMode(false);
          setSyncState(response.headers.get("X-Data-Source") === "stale-cache" ? "cached" : "live");
          setLoadingProgress(100);
        }
      } catch {
        if (alive && cached) {
          setSyncState("cached");
          showToast("Sheets is taking a break · showing your last synced data");
        } else if (alive) {
          setApplications(DEMO_APPLICATIONS);
          setDemoMode(true);
          setSyncState("demo");
          setLoadingProgress(100);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [showToast]);

  useEffect(() => {
    if (!loading && (syncState === "live" || syncState === "cached")) writeApplicationCache(applications);
  }, [applications, loading, syncState]);

  const overdue = useMemo(() => applications.filter((application) => !isTerminal(application.status) && followUpAge(application) >= 14).sort((a, b) => followUpAge(b) - followUpAge(a)), [applications]);
  const sortedApplications = useMemo(() => [...applications].sort((a, b) => new Date(b.appliedAt).getTime() - new Date(a.appliedAt).getTime() || a.id.localeCompare(b.id)), [applications]);
  // Overview must stay independent of whatever is typed into the Applications tab's search/filter.
  const overviewApplications = useMemo(() => sortedApplications.filter((application) => !isRejected(application.status)), [sortedApplications]);
  const filtered = useMemo(() => sortedApplications.filter((application) => {
    const matchesQuery = `${application.company} ${application.position} ${application.city}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (statusFilter === "All statuses" || application.status === statusFilter);
  }), [sortedApplications, query, statusFilter]);

  useEffect(() => {
    if (!loading && overdue.length && "Notification" in window && Notification.permission === "granted") {
      const key = `notified-${new Date().toISOString().slice(0, 10)}`;
      if (!sessionStorage.getItem(key)) {
        new Notification("Job applications need a nudge", { body: `${overdue.length} ${overdue.length === 1 ? "application has" : "applications have"} been quiet for at least two weeks.` });
        sessionStorage.setItem(key, "1");
      }
    }
  }, [loading, overdue.length]);

  function openCreateApplication() {
    setEditingApplication(null);
    setApplicationModal(true);
  }

  function openEditApplication(application: Application) {
    setEditingApplication(application);
    setApplicationModal(true);
  }

  function closeApplicationModal() {
    setApplicationModal(false);
    setEditingApplication(null);
  }

  async function saveApplication(payload: Partial<Application>) {
    setBusy(true);
    try {
      const changes = { ...payload };
      if (editingApplication && changes.appliedAt === dateInputValue(editingApplication.appliedAt)) {
        // Date field wasn't touched — don't overwrite the precisely stored timestamp with a re-derived noon value.
        delete changes.appliedAt;
      } else if (typeof changes.appliedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(changes.appliedAt)) {
        changes.appliedAt = new Date(`${changes.appliedAt}T12:00:00`).toISOString();
      }
      if (editingApplication && demoMode) {
        const updated: Application = { ...editingApplication, ...changes, id: editingApplication.id, followUps: editingApplication.followUps, updatedAt: new Date().toISOString() } as Application;
        setApplications((current) => current.map((application) => application.id === editingApplication.id ? updated : application));
      } else if (editingApplication) {
        const response = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update", id: editingApplication.id, changes }) });
        const data = await response.json() as ApiResponse;
        if (!response.ok) throw new Error(data.error || "Could not update record");
        if (!data.application) throw new Error("Storage returned no application");
        setApplications((current) => current.map((application) => application.id === editingApplication.id ? data.application! : application));
      } else if (demoMode) {
        const now = new Date().toISOString();
        const application: Application = { id: `demo-${Date.now()}`, company: String(payload.company || ""), position: String(payload.position || ""), city: String(payload.city || ""), workMode: String(payload.workMode || ""), jobUrl: String(payload.jobUrl || ""), source: String(payload.source || ""), salaryRange: String(payload.salaryRange || ""), contactName: String(payload.contactName || ""), contactEmail: String(payload.contactEmail || ""), status: String(payload.status || "Applied"), appliedAt: now, lastFollowUpAt: "", nextActionAt: "", notes: String(payload.notes || ""), updatedAt: now, followUps: [] };
        setApplications((current) => [application, ...current]);
      } else {
        const response = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", application: payload }) });
        const data = await response.json() as ApiResponse;
        if (!response.ok) throw new Error(data.error || "Could not save");
        if (!data.application) throw new Error("Storage returned no application");
        setApplications((current) => [data.application!, ...current]);
      }
      const wasEditing = Boolean(editingApplication);
      closeApplicationModal();
      showToast(wasEditing ? (demoMode ? "Record updated in this preview" : "Record updated in Google Sheets") : (demoMode ? "Added to this preview · connect Sheets for durable saving" : "Application saved to Google Sheets"));
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not save the application"); }
    finally { setBusy(false); }
  }

  async function updateStatus(id: string, status: string) {
    const previous = applications;
    setApplications((current) => current.map((application) => application.id === id ? { ...application, status, updatedAt: new Date().toISOString() } : application));
    if (demoMode) { showToast(`Moved to ${status} · preview only`); return; }
    try {
      const response = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update", id, changes: { status } }) });
      const data = await response.json() as ApiResponse;
      if (!response.ok) throw new Error(data.error || "Could not update status");
      if (!data.application) throw new Error("Storage returned no application");
      setApplications((current) => current.map((application) => application.id === id ? data.application! : application));
      showToast(`Status updated to ${status}`);
    } catch (error) { setApplications(previous); showToast(error instanceof Error ? error.message : "Could not update status"); }
  }

  async function saveFollowUp(payload: { applicationId: string; occurredAt: string; method: string; notes: string }) {
    setBusy(true);
    try {
      const occurredAt = new Date(`${payload.occurredAt}T12:00:00`).toISOString();
      if (demoMode) {
        const followUp: FollowUp = { id: `fu-${Date.now()}`, applicationId: payload.applicationId, occurredAt, method: payload.method, notes: payload.notes };
        setApplications((current) => current.map((application) => application.id === payload.applicationId ? { ...application, lastFollowUpAt: occurredAt, updatedAt: occurredAt, followUps: [...application.followUps, followUp] } : application));
      } else {
        const response = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "followUp", ...payload, occurredAt }) });
        const data = await response.json() as ApiResponse;
        if (!response.ok) throw new Error(data.error || "Could not log follow-up");
        if (!data.application) throw new Error("Storage returned no application");
        setApplications((current) => current.map((application) => application.id === payload.applicationId ? data.application! : application));
      }
      setFollowUpTarget(null);
      showToast(demoMode ? "Follow-up logged in this preview" : "Follow-up logged in Google Sheets");
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not log follow-up"); }
    finally { setBusy(false); }
  }

  async function deleteApplication() {
    if (!deleteTarget) return;
    setBusy(true);
    const target = deleteTarget;
    try {
      if (!demoMode) {
        const response = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "archive", id: target.id }) });
        const data = await response.json() as ApiResponse;
        if (!response.ok) throw new Error(data.error || "Could not delete record");
      }
      setApplications((current) => current.filter((application) => application.id !== target.id));
      setDeleteTarget(null);
      showToast(demoMode ? "Record removed from this preview" : "Record deleted from portal · archived in Google Sheets");
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not delete record"); }
    finally { setBusy(false); }
  }

  async function enableAlerts() {
    if (!("Notification" in window)) { showToast("Browser alerts are not supported here"); return; }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    showToast(permission === "granted" ? "Browser alerts enabled" : "Alerts remain off");
  }

  async function logout() {
    await fetch("/api/auth", { method: "DELETE" });
    sessionStorage.removeItem(SESSION_CACHE_KEY);
    onLogout();
  }

  return <div className="portal" id="top">
    <aside className="sidebar"><Brand /><div className="sidebar-copy"><p className="eyebrow">Job command centre</p><h2>Make the next move count.</h2></div><nav aria-label="Portal navigation">{NAV_ITEMS.map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}><span>{item.icon}</span>{item.label}{item.id === "followups" && overdue.length > 0 && <b>{overdue.length}</b>}</button>)}</nav><div className="sidebar-bottom"><div className="sheet-status"><i className={syncState === "live" ? "live" : syncState === "syncing" ? "syncing" : "demo"} /><div><strong>{syncState === "live" ? "Google Sheets live" : syncState === "syncing" ? "Refreshing Sheets…" : syncState === "cached" ? "Last synced data" : "Preview data"}</strong><span>{syncState === "live" ? "Changes save automatically" : syncState === "syncing" ? "Dashboard is ready" : syncState === "cached" ? "Will retry on next visit" : "Connect the script to sync"}</span></div></div><button className="logout-button" onClick={logout}>↙ Lock portal</button></div></aside>
    <main className="main-content">
      <header className="mobile-header"><Brand /><button onClick={openCreateApplication}>＋</button></header>
      <div className="content-wrap">
        {loading ? <LoadingProgress progress={loadingProgress} label={loadingLabel} /> : <>
          {view === "overview" && <Overview applications={overviewApplications} allApplications={applications} overdue={overdue} onStatus={updateStatus} onFollowUp={setFollowUpTarget} onView={setDetailTarget} onAdd={openCreateApplication} onViewFollowups={() => setView("followups")} onOpenMomentum={() => setView("momentum")} showAlertNudge={notificationPermission === "default"} onEnableAlerts={enableAlerts} />}
          {view === "momentum" && <MomentumView applications={applications} onBack={() => setView("overview")} />}
          {view === "applications" && <><section className="page-intro"><div><p className="eyebrow">The full pipeline</p><h1>Every application, one table.</h1><p>Search, filter, update a status, or log a follow-up without losing your flow.</p></div><button className="button primary add-top" onClick={openCreateApplication}>＋ New application</button></section><section className="panel table-panel all-applications"><div className="filters"><label className="search-field"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search company, role, or city…" /></label><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option>All statuses</option><StatusOptions /></select><span>{filtered.length} results</span><button className="button ghost download-csv" type="button" onClick={() => downloadApplicationsCsv(filtered)} disabled={!filtered.length}>⭳ Download CSV</button></div><ApplicationsTable applications={filtered} onStatus={updateStatus} onFollowUp={setFollowUpTarget} onView={setDetailTarget} showUpdatedAt /></section></>}
          {view === "map" && <MapView applications={applications} />}
          {view === "companies" && <CompaniesView applications={applications} />}
          {view === "followups" && <FollowUpsView applications={applications} onFollowUp={setFollowUpTarget} onEnableAlerts={enableAlerts} />}
          {view === "manage" && <ManageRecordsView applications={applications} onEdit={openEditApplication} onDelete={setDeleteTarget} />}
        </>}
      </div>
    </main>
    <nav className="mobile-nav" aria-label="Mobile portal navigation">{NAV_ITEMS.map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}><span>{item.icon}</span><small>{item.label.split(" ")[0]}</small>{item.id === "followups" && overdue.length > 0 && <b>{overdue.length}</b>}</button>)}</nav>
    {applicationModal && <ApplicationModal application={editingApplication} onClose={closeApplicationModal} onSave={saveApplication} busy={busy} companyOptions={companyOptions} positionOptions={positionOptions} />}
    {followUpTarget && <FollowUpModal application={followUpTarget} onClose={() => setFollowUpTarget(null)} onSave={saveFollowUp} busy={busy} />}
    {deleteTarget && <DeleteRecordModal application={deleteTarget} onClose={() => setDeleteTarget(null)} onDelete={deleteApplication} busy={busy} />}
    {detailTarget && <JobDetailModal application={detailTarget} onClose={() => setDetailTarget(null)} onEdit={() => { const target = detailTarget; setDetailTarget(null); openEditApplication(target); }} />}
    {toast && <div className="toast" role="status"><span>✦</span>{toast}</div>}
  </div>;
}

export default function Home() {
  const [auth, setAuth] = useState<AuthState>("checking");
  useEffect(() => { fetch("/api/auth", { cache: "no-store" }).then((response) => setAuth(response.ok ? "unlocked" : "locked")).catch(() => setAuth("locked")); }, []);
  if (auth === "checking") return <main className="auth-check"><span>✦</span><p>Checking the lock…</p></main>;
  if (auth === "locked") return <PasswordWall onUnlock={() => setAuth("unlocked")} />;
  return <Portal onLogout={() => setAuth("locked")} />;
}
