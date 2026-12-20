"use client";

import { ResponseTooLargeError, type Fetcher } from "../../lib/job-sources";

// The browser parses large boards easily (OpenAI's Ashby board is ~16 MB), so only refuse truly huge bodies.
const MAX_CHARS = 40_000_000;

/** Browser-side fetcher: the Worker relays the request (no CORS), the browser does the parsing. */
export const relayFetch: Fetcher = async (url, init = {}) => {
  const response = await fetch("/api/relay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, headers: init.headers || {}, method: init.method, body: init.body }) });
  const text = await response.text();
  if (!response.ok) {
    const upstream = response.headers.get("x-upstream-status");
    if (upstream) throw new Error(`HTTP ${upstream}`);
    let message = `Relay failed (${response.status})`;
    try { message = (JSON.parse(text) as { error?: string }).error || message; } catch { /* plain text */ }
    throw new Error(message);
  }
  if (text.length > MAX_CHARS) throw new ResponseTooLargeError(`Response too large (${Math.round(text.length / 1e6)} MB)`);
  return text;
};
