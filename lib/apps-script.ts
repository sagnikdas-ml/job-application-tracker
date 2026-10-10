const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwHpFp28rOzpnAzj1ekaFcXlnK3ueNXnz9mTQZ-sj4OJvIpRQcZ_1N_fVijKSSJOKC8qA/exec";
const APPS_SCRIPT_TOKEN = "***REMOVED***";
const UPSTREAM_READ_TIMEOUT_MS = 10_000;
export const UPSTREAM_WRITE_TIMEOUT_MS = 30_000;

export type UpstreamResult = { data: Record<string, unknown>; status: number };

export async function callAppsScript(payload: Record<string, unknown>, retryOnce = false, timeoutMs = UPSTREAM_READ_TIMEOUT_MS): Promise<UpstreamResult> {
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

