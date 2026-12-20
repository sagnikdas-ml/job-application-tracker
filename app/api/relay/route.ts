import { NO_STORE, json, readJson } from "../../../lib/api";
import { isAuthorized } from "../../../lib/auth";
import { assertPublicUrl } from "../../../lib/job-sources";

export const dynamic = "force-dynamic";

const USER_AGENT = "Mozilla/5.0 (compatible; PersonalJobTracker/1.0)";
const FORWARDED_HEADERS = ["accept", "x-api-key", "content-type"];
/** Job-search APIs that only answer POST requests (a JSON search body, never credentials). */
const POST_HOSTS = /(?:\.myworkdayjobs\.com|^jobs\.ashbyhq\.com)$/i;

/**
 * Fetches a public job page or job-board API for the signed-in owner and streams the body back untouched.
 * Parsing and scoring happen in the browser, so this stays within the Workers Free plan's CPU budget.
 */
export async function POST(request: Request) {
  if (!(await isAuthorized(request))) return json({ error: "Unauthorized" }, 401);
  const body = await readJson(request);
  let url: URL;
  try { url = assertPublicUrl(typeof body?.url === "string" ? body.url : ""); }
  catch (error) { return json({ error: error instanceof Error ? error.message : "Invalid URL" }, 400); }
  const headers: Record<string, string> = { "User-Agent": USER_AGENT, Accept: "application/json, text/html, application/xml;q=0.9, */*;q=0.8" };
  const requested = body?.headers && typeof body.headers === "object" ? body.headers as Record<string, unknown> : {};
  for (const [name, value] of Object.entries(requested)) {
    if (FORWARDED_HEADERS.includes(name.toLowerCase()) && typeof value === "string") headers[name] = value;
  }
  const post = body?.method === "POST";
  if (post && (!POST_HOSTS.test(url.hostname) || typeof body?.body !== "string" || body.body.length > 4_000)) return json({ error: "POST is only relayed to job-search APIs" }, 400);
  try {
    const upstream = await fetch(url.toString(), { method: post ? "POST" : "GET", body: post ? body.body as string : undefined, headers, redirect: "follow", signal: AbortSignal.timeout(45_000) /* covers the whole body: big boards (Stripe, Helsing) take a while to stream */ });
    // Buffer the body and send it as one chunk. Streaming it through chunk by chunk costs Worker CPU per chunk,
    // and on the free plan a large board could hit the CPU limit mid-stream, which cut the body off.
    const buffer = await upstream.arrayBuffer();
    return new Response(buffer, { status: upstream.ok ? 200 : 502, headers: { ...NO_STORE, "Content-Type": upstream.headers.get("content-type") || "text/plain", "Content-Length": String(buffer.byteLength), "X-Upstream-Status": String(upstream.status) } });
  } catch (error) {
    return json({ error: error instanceof Error && error.name === "TimeoutError" ? "Timed out" : "Could not reach that site" }, 502);
  }
}
