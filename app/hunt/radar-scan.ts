"use client";

import { runScan, type ScanReport, type ScanScope } from "../../lib/scan-run";
import type { JobBoard } from "../../lib/types";
import { relayFetch } from "./relay";
import { api } from "./store";

export type BrowserScanReport = ScanReport;

/** Scans from the browser: the Worker relays requests and stores matches; parsing and scoring happen here. */
export function runRadarScan(radar: { boards: JobBoard[]; settings: unknown; phdFeeds?: JobBoard[]; phd?: unknown }, onProgress?: (done: number, total: number) => void, scope: ScanScope = "all"): Promise<BrowserScanReport> {
  return runScan(radar, relayFetch, (body) => api("/api/radar", body), onProgress, scope);
}
