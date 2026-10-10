import { isAuthorized } from "../../../lib/auth";
import { callAppsScript, UPSTREAM_WRITE_TIMEOUT_MS, type UpstreamResult } from "../../../lib/apps-script";

export const dynamic = "force-dynamic";

const LIST_CACHE_MS = 45_000;
const STALE_CACHE_MS = 30 * 60_000;

type ListCache = { result: UpstreamResult; storedAt: number };

let listCache: ListCache | null = null;
let pendingList: Promise<UpstreamResult> | null = null;
let listGeneration = 0;


function resultResponse(result: UpstreamResult, source = "google-sheets") {
  return Response.json(result.data, {
    status: result.status,
    headers: { "Cache-Control": "private, no-store", "X-Data-Source": source },
  });
}

export async function GET(request: Request) {
  if (!(await isAuthorized(request))) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const now = Date.now();
  if (listCache && now - listCache.storedAt < LIST_CACHE_MS) return resultResponse(listCache.result, "memory-cache");

  let listPromise: Promise<UpstreamResult> | null = null;
  try {
    const generation = listGeneration;
    listPromise = pendingList ||= callAppsScript({ action: "list" }, true);
    const result = await listPromise;
    if (generation !== listGeneration) return GET(request);
    if (result.status === 200) listCache = { result, storedAt: Date.now() };
    return resultResponse(result);
  } catch {
    if (listCache && now - listCache.storedAt < STALE_CACHE_MS) return resultResponse(listCache.result, "stale-cache");
    return Response.json({ error: "Google Sheets did not respond in time. Please try again." }, { status: 504, headers: { "Cache-Control": "no-store" } });
  } finally {
    if (pendingList === listPromise) pendingList = null;
  }
}

export async function POST(request: Request) {
  if (!(await isAuthorized(request))) return Response.json({ error: "Unauthorized" }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }
  const allowed = new Set(["create", "update", "followUp", "archive"]);
  if (!allowed.has(String(body.action || ""))) {
    return Response.json({ error: "Unsupported action" }, { status: 400 });
  }
  try {
    const archiveUpdate = body.action === "update" && typeof body.changes === "object" && body.changes !== null && (body.changes as Record<string, unknown>).archived === true;
    const result = await callAppsScript(body, archiveUpdate, UPSTREAM_WRITE_TIMEOUT_MS);
    if (result.status === 200) {
      listGeneration += 1;
      listCache = null;
      pendingList = null;
    }
    return resultResponse(result);
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    return Response.json({ error: timedOut ? "Google Apps Script timed out while saving. Refresh to check whether the change was saved." : "Could not reach Google Apps Script." }, { status: timedOut ? 504 : 502, headers: { "Cache-Control": "no-store" } });
  }
}
