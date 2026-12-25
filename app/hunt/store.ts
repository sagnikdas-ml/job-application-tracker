"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Application, FollowUp, Interview } from "../../lib/types";
import { DAY } from "./model";
import { LEGACY_FORM_DETAILS } from "./form-defaults";

export type Mode = "loading" | "live" | "cached" | "demo";
export type Notify = (message: string, undo?: () => void | Promise<void>) => void;

const CACHE_KEY = "hunt-cache-v3";

export async function api<T = Record<string, unknown>>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, body === undefined
    ? { cache: "no-store" }
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* non-JSON error page */ }
  if (response.status === 401) { window.dispatchEvent(new Event("hunt:locked")); throw new Error("Your session ended. Unlock again."); }
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status})`);
  return data as T;
}

/** Fills fields newer records have, so older cached or demo records render safely. */
export function withDefaults(application: Partial<Application> & { id: string }): Application {
  return {
    company: "", position: "", city: "", country: "", workMode: "", jobUrl: "", source: "", salaryRange: "", salaryMin: null, contactName: "", contactEmail: "", contactUrl: "",
    status: "Applied", priority: 2, resumeVersion: "", visaSponsorship: "Unknown", languageRequirement: "Unknown", fitScore: null, appliedAt: "", lastFollowUpAt: "", nextActionAt: "",
    nextAction: "", deadlineAt: "", notes: "", updatedAt: "", followUps: [], interviews: [], statusHistory: [], ...application,
  };
}

const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const history = (id: string, steps: [string, number][]) => steps.map(([status, days], index) => ({ id: `${id}-h${index}`, applicationId: id, fromStatus: index ? steps[index - 1][0] : "", toStatus: status, changedAt: ago(days) }));
const DEMO: Application[] = [
  withDefaults({ id: "demo-1", company: "Helsing", position: "AI Research Engineer", city: "Munich", country: "Germany", workMode: "Hybrid", source: "Job radar", status: "Interview", fitScore: 81, resumeVersion: "26a", appliedAt: ago(20), lastFollowUpAt: ago(4), updatedAt: ago(6), contactName: "Anna Weber", interviews: [{ id: "iv-1", applicationId: "demo-1", scheduledAt: new Date(Date.now() + DAY + 3_600_000 * 3).toISOString(), stage: "Technical interview", format: "Video", withWhom: "Two ML engineers", notes: "Revise RAG evaluation, PyTorch internals.", outcome: "" }], statusHistory: history("demo-1", [["Applied", 20], ["Recruiter Screen", 12], ["Interview", 6]]) }),
  withDefaults({ id: "demo-2", company: "Adyen", position: "Senior Data Engineer", city: "Amsterdam", country: "Netherlands", workMode: "Hybrid", source: "Company website", status: "Applied", fitScore: 93, priority: 1, resumeVersion: "26c data", appliedAt: ago(9), updatedAt: ago(9), statusHistory: history("demo-2", [["Applied", 9]]) }),
  withDefaults({ id: "demo-3", company: "Intercom", position: "Senior Machine Learning Scientist", city: "Dublin", country: "Ireland", workMode: "Hybrid", source: "LinkedIn", status: "Recruiter Screen", fitScore: 79, resumeVersion: "26c", appliedAt: ago(15), lastFollowUpAt: ago(10), updatedAt: ago(10), statusHistory: history("demo-3", [["Applied", 15], ["Recruiter Screen", 10]]) }),
  withDefaults({ id: "demo-4", company: "Aleph Alpha", position: "AI Researcher – Pre-training", city: "Heidelberg", country: "Germany", workMode: "On-site", source: "Job radar", status: "Applied", fitScore: 81, resumeVersion: "26a", appliedAt: ago(41), updatedAt: ago(41), statusHistory: history("demo-4", [["Applied", 41]]) }),
  withDefaults({ id: "demo-5", company: "Celonis", position: "NLP Engineer", city: "Munich", country: "Germany", workMode: "Hybrid", source: "LinkedIn", status: "Rejected", languageRequirement: "German required", appliedAt: ago(45), updatedAt: ago(30), statusHistory: history("demo-5", [["Applied", 45], ["Rejected", 30]]) }),
];

function readCache(): Application[] | null {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null") as { applications?: Application[] } | null;
    return Array.isArray(cached?.applications) ? cached.applications.map(withDefaults) : null;
  } catch { return null; }
}
function writeCache(applications: Application[]) {
  try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ applications })); } catch { /* storage full or private mode */ }
}
export function clearCache() { try { sessionStorage.removeItem(CACHE_KEY); } catch { /* ignore */ } }

type JobResponse = { application: Application };

/** All application data plus every mutation the UI needs. Updates are optimistic; failures roll back and say why. */
export function useHunt(notify: Notify) {
  const [initial] = useState(() => (typeof window === "undefined" ? null : readCache()));
  const [applications, setApplications] = useState<Application[]>(initial || []);
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [mode, setMode] = useState<Mode>(initial ? "cached" : "loading");
  const [reloadKey, setReloadKey] = useState(0);
  const latest = useRef<Application[]>([]);
  useEffect(() => { latest.current = applications; }, [applications]);
  const demo = mode === "demo";

  useEffect(() => {
    let alive = true;
    const cached = reloadKey ? null : initial;
    let prefsLoaded = false;
    (async () => {
      try {
        const [jobs, prefs] = await Promise.all([
          api<{ applications: Application[] }>("/api/jobs"),
          api<{ settings: Record<string, unknown> }>("/api/settings").then((value) => { prefsLoaded = true; return value; }).catch(() => ({ settings: {} })),
        ]);
        if (!alive) return;
        setApplications(jobs.applications.map(withDefaults));
        setSettings(prefs.settings || {});
        setMode("live");
        if (prefsLoaded && !Array.isArray((prefs.settings as Record<string, unknown> | undefined)?.formDetails)) {
          // One-time move of the form answers from the code into the database.
          const formDetails = LEGACY_FORM_DETAILS;
          api("/api/settings", { settings: { formDetails } }).then(() => { if (alive) setSettings((current) => ({ ...current, formDetails })); }).catch(() => undefined);
        }
      } catch {
        if (!alive) return;
        if (cached) { setMode("cached"); notify("Couldn't reach the database — showing your last loaded data"); }
        else { setApplications(DEMO); setMode("demo"); }
      }
    })();
    return () => { alive = false; };
  }, [reloadKey, notify, initial]);

  useEffect(() => { if (mode === "live") writeCache(applications); }, [applications, mode]);

  const replace = useCallback((updated: Application) => {
    setApplications((current) => current.map((application) => application.id === updated.id ? withDefaults(updated) : application));
  }, []);

  /** Runs a jobs API action, or simulates it in demo mode. */
  const run = useCallback(async (body: Record<string, unknown>, simulate: (application: Application) => Application, id: string) => {
    if (demo) {
      const current = latest.current.find((application) => application.id === id);
      if (!current) throw new Error("Not found");
      const next = simulate(current);
      replace(next);
      return next;
    }
    const { application } = await api<JobResponse>("/api/jobs", body);
    replace(application);
    return withDefaults(application);
  }, [demo, replace]);

  const update = useCallback(async (id: string, changes: Record<string, unknown>, message?: string, undoable = false) => {
    const before = latest.current.find((application) => application.id === id);
    if (!before) return null;
    const optimistic = withDefaults({ ...before, ...changes, updatedAt: new Date().toISOString() } as Application);
    replace(optimistic);
    try {
      const saved = await run({ action: "update", id, changes }, () => optimistic, id);
      if (message) {
        const undo = undoable ? async () => {
          const revert = Object.fromEntries(Object.keys(changes).map((key) => [key, before[key as keyof Application]]));
          replace(before);
          await run({ action: "update", id, changes: revert }, () => before, id).catch(() => undefined);
        } : undefined;
        notify(message, undo);
      }
      return saved;
    } catch (error) {
      replace(before);
      notify(error instanceof Error ? error.message : "Couldn't save that change");
      return null;
    }
  }, [notify, replace, run]);

  const create = useCallback(async (payload: Record<string, unknown>) => {
    if (demo) {
      const now = new Date().toISOString();
      const application = withDefaults({ ...(payload as Partial<Application>), id: `demo-${Date.now()}`, appliedAt: String(payload.appliedAt || now), updatedAt: now, fitScore: typeof payload.fitScore === "number" ? payload.fitScore : null, priority: Number(payload.priority || 2), salaryMin: null, statusHistory: [] });
      setApplications((current) => [application, ...current]);
      return application;
    }
    const { application } = await api<JobResponse>("/api/jobs", { action: "create", application: payload });
    const saved = withDefaults(application);
    setApplications((current) => [saved, ...current]);
    return saved;
  }, [demo]);

  const logTouch = useCallback(async (id: string, touch: { occurredAt?: string; method?: string; notes?: string } = {}, message = "Touch logged") => {
    const occurredAt = touch.occurredAt || new Date().toISOString();
    try {
      const before = latest.current.find((application) => application.id === id);
      const saved = await run({ action: "followUp", applicationId: id, occurredAt, method: touch.method || "Email", notes: touch.notes || "" }, (application) => ({
        ...application, lastFollowUpAt: occurredAt > application.lastFollowUpAt ? occurredAt : application.lastFollowUpAt,
        followUps: [...application.followUps, { id: `fu-${Date.now()}`, applicationId: id, occurredAt, method: touch.method || "Email", notes: touch.notes || "" } as FollowUp],
      }), id);
      // Logging a touch completes a planned next step.
      if (before?.nextActionAt) await update(id, { nextActionAt: "", nextAction: "" });
      const added = saved.followUps.filter((followUp) => !before?.followUps.some((old) => old.id === followUp.id)).at(-1);
      notify(message, added ? async () => { await run({ action: "deleteFollowUp", followUpId: added.id }, (application) => ({ ...application, followUps: application.followUps.filter((followUp) => followUp.id !== added.id), lastFollowUpAt: before?.lastFollowUpAt || "" }), id).catch(() => undefined); } : undefined);
    } catch (error) { notify(error instanceof Error ? error.message : "Couldn't log the touch"); }
  }, [notify, run, update]);

  const deleteTouch = useCallback(async (id: string, followUpId: string) => {
    try {
      await run({ action: "deleteFollowUp", followUpId }, (application) => ({ ...application, followUps: application.followUps.filter((followUp) => followUp.id !== followUpId) }), id);
      notify("Touch removed");
    } catch (error) { notify(error instanceof Error ? error.message : "Couldn't remove it"); }
  }, [notify, run]);

  const saveInterview = useCallback(async (id: string, interview: Partial<Interview>, message = "Interview saved") => {
    try {
      await run({ action: "saveInterview", interview: { ...interview, applicationId: id } }, (application) => {
        const existing = application.interviews.find((entry) => entry.id === interview.id);
        const interviews = existing
          ? application.interviews.map((entry) => entry.id === interview.id ? { ...entry, ...interview } as Interview : entry)
          : [...application.interviews, { id: `iv-${Date.now()}`, applicationId: id, scheduledAt: "", stage: "", format: "", withWhom: "", notes: "", outcome: "", ...interview } as Interview];
        return { ...application, interviews };
      }, id);
      notify(message);
      return true;
    } catch (error) { notify(error instanceof Error ? error.message : "Couldn't save the interview"); return false; }
  }, [notify, run]);

  const deleteInterview = useCallback(async (id: string, interviewId: string) => {
    try {
      await run({ action: "deleteInterview", interviewId }, (application) => ({ ...application, interviews: application.interviews.filter((entry) => entry.id !== interviewId) }), id);
      notify("Interview removed");
    } catch (error) { notify(error instanceof Error ? error.message : "Couldn't remove it"); }
  }, [notify, run]);

  /** Removes from every view; recoverable with Undo (and kept archived in D1). */
  const archive = useCallback(async (id: string) => {
    const before = latest.current.find((application) => application.id === id);
    if (!before) return;
    setApplications((current) => current.filter((application) => application.id !== id));
    try {
      if (!demo) await api("/api/jobs", { action: "archive", id });
      notify(`Deleted ${before.company}`, async () => {
        setApplications((current) => [before, ...current]);
        if (!demo) await api("/api/jobs", { action: "update", id, changes: { archived: false } }).catch(() => undefined);
      });
    } catch (error) {
      setApplications((current) => [before, ...current]);
      notify(error instanceof Error ? error.message : "Couldn't delete it");
    }
  }, [demo, notify]);

  /** Closes many at once (e.g. ghosted), with a single undo. */
  const bulkStatus = useCallback(async (ids: string[], status: string, message: string) => {
    const before = latest.current.filter((application) => ids.includes(application.id));
    setApplications((current) => current.map((application) => ids.includes(application.id) ? { ...application, status, updatedAt: new Date().toISOString() } : application));
    const failures: string[] = [];
    if (!demo) {
      for (let start = 0; start < ids.length; start += 6) {
        await Promise.all(ids.slice(start, start + 6).map((id) => api<JobResponse>("/api/jobs", { action: "update", id, changes: { status } }).then(({ application }) => replace(application)).catch(() => failures.push(id))));
      }
    }
    if (failures.length) notify(`${failures.length} couldn't be updated — try again`);
    notify(message, async () => {
      setApplications((current) => current.map((application) => before.find((old) => old.id === application.id) || application));
      if (!demo) for (const old of before) await api("/api/jobs", { action: "update", id: old.id, changes: { status: old.status } }).catch(() => undefined);
    });
  }, [demo, notify, replace]);

  const saveSettings = useCallback(async (values: Record<string, unknown>) => {
    setSettings((current) => ({ ...current, ...values }));
    if (demo) return;
    try { await api("/api/settings", { settings: values }); } catch (error) { notify(error instanceof Error ? error.message : "Couldn't save settings"); }
  }, [demo, notify]);

  const reload = useCallback(() => setReloadKey(Date.now()), []);

  return useMemo(() => ({ applications, settings, mode, demo, reload, update, create, logTouch, deleteTouch, saveInterview, deleteInterview, archive, bulkStatus, saveSettings }),
    [applications, settings, mode, demo, reload, update, create, logTouch, deleteTouch, saveInterview, deleteInterview, archive, bulkStatus, saveSettings]);
}

export type Hunt = ReturnType<typeof useHunt>;
