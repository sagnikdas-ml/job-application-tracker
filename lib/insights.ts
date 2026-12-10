import { CONVERSATION_STATUSES, isRejected, type Application } from "./types.ts";

/** Funnel and conversion analytics derived from status history. Pure, so unit-tested. */

const RESPONDED = (application: Application) => application.status !== "Applied" && application.status !== "Withdrawn"
  || application.statusHistory.some((change) => change.toStatus !== "Applied" && change.toStatus !== "Withdrawn");
const reached = (application: Application, statuses: string[]) => statuses.includes(application.status) || application.statusHistory.some((change) => statuses.includes(change.toStatus));
const INTERVIEW_PLUS = [...CONVERSATION_STATUSES, "Offer", "Selected", "Rejected – Interview", "Rejected – Offer"];
const FINAL_PLUS = ["Final Round", "Offer", "Selected", "Rejected – Offer"];
const OFFER_PLUS = ["Offer", "Selected", "Rejected – Offer"];

export function funnel(applications: Application[]) {
  const total = applications.length;
  return [
    { label: "Applied", count: total },
    { label: "Heard back", count: applications.filter(RESPONDED).length },
    { label: "Interviewing", count: applications.filter((application) => reached(application, INTERVIEW_PLUS) || application.interviews.length > 0).length },
    { label: "Final round", count: applications.filter((application) => reached(application, FINAL_PLUS)).length },
    { label: "Offer", count: applications.filter((application) => reached(application, OFFER_PLUS)).length },
  ];
}

export type Breakdown = { key: string; total: number; responded: number; interviews: number; rejected: number; responseRate: number; interviewRate: number };

export function breakdown(applications: Application[], keyOf: (application: Application) => string): Breakdown[] {
  const groups = new Map<string, Application[]>();
  for (const application of applications) {
    const key = keyOf(application).trim() || "Not set";
    groups.set(key, [...(groups.get(key) || []), application]);
  }
  return [...groups.entries()].map(([key, list]) => {
    const responded = list.filter(RESPONDED).length;
    const interviews = list.filter((application) => reached(application, INTERVIEW_PLUS) || application.interviews.length > 0).length;
    return { key, total: list.length, responded, interviews, rejected: list.filter((application) => isRejected(application.status)).length, responseRate: responded / list.length, interviewRate: interviews / list.length };
  }).sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
}

/** Days from applying to the first status change (any response, including rejection). */
export function responseTimes(applications: Application[]) {
  return applications.map((application) => {
    const first = application.statusHistory.find((change) => change.fromStatus && change.toStatus !== "Applied" && change.toStatus !== "Withdrawn");
    if (!first) return null;
    return Math.max(0, Math.round((new Date(first.changedAt).getTime() - new Date(application.appliedAt).getTime()) / 86_400_000));
  }).filter((days): days is number => days !== null && Number.isFinite(days));
}

export function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}
