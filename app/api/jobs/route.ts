import { isAuthorized } from "../../../lib/auth";

export const dynamic = "force-dynamic";

const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwHpFp28rOzpnAzj1ekaFcXlnK3ueNXnz9mTQZ-sj4OJvIpRQcZ_1N_fVijKSSJOKC8qA/exec";
const APPS_SCRIPT_TOKEN = "***REMOVED***";
const UPSTREAM_READ_TIMEOUT_MS = 10_000;
const UPSTREAM_WRITE_TIMEOUT_MS = 30_000;
const LIST_CACHE_MS = 45_000;
const STALE_CACHE_MS = 30 * 60_000;

type UpstreamResult = { data: Record<string, unknown>; status: number };
type ListCache = { result: UpstreamResult; storedAt: number };

let listCache: ListCache | null = null;
let pendingList: Promise<UpstreamResult> | null = null;
let listGeneration = 0;

async function callAppsScript(payload: Record<string, unknown>, retryOnce = false, timeoutMs = UPSTREAM_READ_TIMEOUT_MS): Promise<UpstreamResult> {
  const attempts = retryOnce ? 2 : 1;
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const upstream = await fetch(APPS_SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify({ ...payload, token: APPS_SCRIPT_TOKEN }),
        redirect: "follow",
        cache: "no-store",
        signal: controller.signal,
      });
      const text = await upstream.text();
      const data = JSON.parse(text) as Record<string, unknown>;
      return { data, status: upstream.ok && data.ok !== false ? 200 : 502 };
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError;
}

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
