"use client";

import type { ReactNode } from "react";
import { isTerminal, REJECTED_STATUSES, type Application } from "../../lib/types";

export const STATUS_LABEL_OVERRIDES: Record<string, string> = { Rejected: "Rejected – Application" };
export function statusLabel(status: string) { return STATUS_LABEL_OVERRIDES[status] || status; }
export function statusKey(status: string) {
  return status.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export const STATUS_GROUPS: { label: string; statuses: string[] }[] = [
  { label: "Active", statuses: ["Applied", "Recruiter Screen", "Interview", "Technical Challenge", "Final Round", "Offer"] },
  { label: "Outcome", statuses: ["Selected"] },
  { label: "Rejected", statuses: REJECTED_STATUSES },
  { label: "Withdrawn", statuses: ["Withdrawn"] },
];

export function StatusOptions() {
  return <>{STATUS_GROUPS.map((group) => (
    <optgroup label={group.label} key={group.label}>
      {group.statuses.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
    </optgroup>
  ))}</>;
}

export function startOfDay(ms: number) { const date = new Date(ms); date.setHours(0, 0, 0, 0); return date.getTime(); }

export function daysSince(value: string) {
  if (!value) return 999;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return 999;
  return Math.max(0, Math.round((startOfDay(Date.now()) - startOfDay(time)) / 86_400_000));
}

export function formatDate(value: string, fallback = "—") {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat("en-DE", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

export function formatDateTime(value: string, fallback = "—") {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat("en-DE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}

export function dateInputValue(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function dateTimeInputValue(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function todayInputValue() { return dateInputValue(new Date().toISOString()); }

export function followUpAge(application: Application) { return daysSince(application.lastFollowUpAt || application.appliedAt); }

export function coldnessOf(application: Application) {
  if (isTerminal(application.status)) return { label: "Closed", level: "closed", days: 0 };
  const days = followUpAge(application);
  if (days >= 60) return { label: "Chilled — ghosted", level: "chilled", days };
  if (days >= 58) return { label: "Frozen", level: "frozen", days };
  if (days >= 55) return { label: "Icy", level: "icy", days };
  if (days >= 50) return { label: "Frosty", level: "frosty", days };
  if (days >= 45) return { label: "Colder", level: "colder", days };
  if (days >= 40) return { label: "Cold", level: "cold", days };
  if (days >= 35) return { label: "Cooler", level: "cooler", days };
  if (days >= 30) return { label: "Cool", level: "cool", days };
  return { label: "—", level: "none", days };
}

/** Bucket index 0 = current calendar week (Sun–Sat), 1 = last week, etc. */
export function weeklyBuckets(applications: Application[], weeks: number) {
  const buckets = Array.from({ length: weeks }, () => 0);
  const now = startOfDay(Date.now());
  const startOfThisWeek = now - new Date(now).getDay() * 86_400_000;
  applications.forEach((application) => {
    const appTime = startOfDay(new Date(application.appliedAt).getTime());
    const weekIndex = appTime >= startOfThisWeek ? 0 : Math.ceil((startOfThisWeek - appTime) / (7 * 86_400_000));
    if (weekIndex >= 0 && weekIndex < weeks) buckets[weekIndex] += 1;
  });
  return buckets;
}

/** An empty in-progress current week doesn't break a streak still building from prior weeks. */
export function weeklyStreak(buckets: number[]) {
  let index = buckets[0] > 0 ? 0 : 1;
  let streak = 0;
  while (index < buckets.length && buckets[index] > 0) { streak += 1; index += 1; }
  return streak;
}

export function pad(value: number) { return String(value).padStart(2, "0"); }
export function percent(value: number) { return `${Math.round(value * 100)}%`; }

export function Modal({ labelledBy, className = "", onClose, children, role = "dialog" }: { labelledBy: string; className?: string; onClose: () => void; children: ReactNode; role?: "dialog" | "alertdialog" }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()} onKeyDown={(event) => event.key === "Escape" && onClose()}>
    <section className={`modal ${className}`} role={role} aria-modal="true" aria-labelledby={labelledBy}>{children}</section>
  </div>;
}

export function ScoreBadge({ score, size = "normal" }: { score: number | null; size?: "normal" | "small" }) {
  if (score === null || score === undefined) return null;
  const tone = score >= 70 ? "high" : score >= 50 ? "mid" : "low";
  return <span className={`score-badge ${size}`} data-tone={tone} title="Profile fit score (local keyword and rule analysis)">{score}<small>fit</small></span>;
}

/** POSTs JSON to a same-origin API route and returns parsed data or throws the server's message. */
export async function api<T = Record<string, unknown>>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

export async function copyText(value: string) {
  try { await navigator.clipboard.writeText(value); return true; } catch { return false; }
}
