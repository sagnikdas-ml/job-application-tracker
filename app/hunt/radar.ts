"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { StartupContact } from "../../lib/funding";
import type { JobBoard, JobLead } from "../../lib/types";
import { runRadarScan } from "./radar-scan";
import { api, type Notify } from "./store";

export type RadarSettings = { keywords: string[]; excludeTitle: string[]; countries: string[]; remoteEurope: boolean; publicFeeds: boolean; minScore: number };
export type ScanReport = { boardsScanned: number; feedsScanned: number; matched: number; newLeads: number; errors: { source: string; error: string }[]; at?: string; trigger?: string };
export type RadarState = { leads: JobLead[]; boards: JobBoard[]; settings: RadarSettings; lastScan: ScanReport | null; phdLastScan: ScanReport | null; suggested: { group: string; total: number; missing: string[] }[]; report?: ScanReport;
  phdLeads: JobLead[]; phdFeeds: JobBoard[]; phd: PhdSettings; phdSuggested: number;
  fundingLeads: JobLead[]; fundingFeeds: JobBoard[]; funding: FundingSettings; fundingContacts: Record<string, StartupContact>; fundingLastScan: ScanReport | null; fundingSuggested: number };
export type FundingSettings = { enabled: boolean; months: number; aiOnly: boolean };
export type PhdSettings = { enabled: boolean; countries: string[]; minScore: number; searchTerms: string[]; industry: boolean; fundedOnly: boolean };

/** Job leads and PhD leads live in separate lists; triage updates whichever holds the lead. */
function withLeadState(state: RadarState, id: string, next: JobLead["state"]): RadarState {
  const update = (list: JobLead[]) => list.map((entry) => entry.id === id ? { ...entry, state: next } : entry);
  return { ...state, leads: update(state.leads), phdLeads: update(state.phdLeads || []), fundingLeads: update(state.fundingLeads || []) };
}

const SCAN_EVERY_MS = 20 * 3_600_000;

/** Job radar state shared by Focus and Discover: leads, boards, scanning (in the browser), triage with undo. */
export function useRadar(notify: Notify, enabled: boolean) {
  const [state, setState] = useState<RadarState | null>(null);
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState<string>("");
  const autoStarted = useRef(false);

  const load = useCallback(async () => {
    try { setState(await api<RadarState>("/api/radar")); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn't load the job radar"); }
  }, []);

  useEffect(() => { if (enabled) queueMicrotask(() => void load()); }, [enabled, load]);

  const act = useCallback(async (body: Record<string, unknown>, message?: string) => {
    try {
      const next = await api<RadarState>("/api/radar", body);
      setState(next);
      if (message) notify(message);
      return next;
    } catch (cause) { notify(cause instanceof Error ? cause.message : "Job radar request failed"); return null; }
  }, [notify]);

  /** Triage: optimistic, with undo back to the previous state. */
  const setLead = useCallback(async (lead: JobLead, next: JobLead["state"], message?: string, applicationId = "") => {
    const previous = lead.state;
    setState((current) => current && withLeadState(current, lead.id, next));
    try {
      await api("/api/radar", { action: "setLead", id: lead.id, state: next, applicationId });
      if (message) notify(message, async () => {
        setState((current) => current && withLeadState(current, lead.id, previous));
        await api("/api/radar", { action: "setLead", id: lead.id, state: previous }).catch(() => undefined);
      });
    } catch (cause) {
      setState((current) => current && withLeadState(current, lead.id, previous));
      notify(cause instanceof Error ? cause.message : "Couldn't update the lead");
    }
  }, [notify]);

  const scan = useCallback(async (trigger: "manual" | "auto" = "manual", scope: "all" | "phd" | "funding" = "all") => {
    const snapshot = state || await api<RadarState>("/api/radar").catch(() => null);
    const sources = scope === "phd" ? snapshot?.phdFeeds : scope === "funding" ? snapshot?.fundingFeeds : snapshot?.boards;
    if (!snapshot || !sources?.some((board) => board.enabled)) { if (trigger === "manual") notify(scope === "phd" ? "Add a PhD source under PhD → Sources first" : scope === "funding" ? "Add a news feed under Funding → Sources first" : "Add a company board in Discover → Sources first"); return; }
    setScanning("Starting…");
    try {
      const report = await runRadarScan(snapshot, (done, total) => setScanning(`${done}/${total}`), scope);
      const next = await api<RadarState>("/api/radar", { action: "finishScan", report, trigger, scope });
      setState(next);
      if (trigger === "manual" || report.newLeads) notify(report.newLeads ? `Found ${report.newLeads} new ${scope === "funding" ? (report.newLeads === 1 ? "funded startup" : "funded startups") : report.newLeads === 1 ? "lead" : "leads"}` : "Scan done — nothing new since last time");
    } catch (cause) { if (trigger === "manual") notify(cause instanceof Error ? cause.message : "Scan failed"); }
    finally { setScanning(""); }
  }, [notify, state]);

  // Scan in the background when the app opens and the last scan is stale (the Workers Free plan can't do it on the server).
  useEffect(() => {
    if (!enabled || !state || autoStarted.current) return;
    autoStarted.current = true;
    const last = state.lastScan?.at ? new Date(state.lastScan.at).getTime() : 0;
    if (Date.now() - last > SCAN_EVERY_MS && state.boards.some((board) => board.enabled)) queueMicrotask(() => void scan("auto"));
  }, [enabled, state, scan]);

  return { state, error, scanning, load, act, setLead, scan };
}

export type Radar = ReturnType<typeof useRadar>;
