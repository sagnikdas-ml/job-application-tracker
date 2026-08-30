import { getPortalPassword, isAuthorized } from "../../../lib/auth";

export const dynamic = "force-dynamic";

async function callAppsScript(payload: Record<string, unknown>) {
  const url = process.env.APPS_SCRIPT_URL?.trim();
  if (!url) {
    return Response.json(
      { error: "Google Sheets is not connected yet. Add APPS_SCRIPT_URL to the Worker environment." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const portalToken = getPortalPassword();
  const configuredToken = process.env.APPS_SCRIPT_TOKEN?.trim();
  const tokens = configuredToken && configuredToken !== portalToken
    ? [configuredToken, portalToken]
    : [portalToken];

  for (let index = 0; index < tokens.length; index += 1) {
    let upstream: Response;
    try {
      upstream = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify({ ...payload, token: tokens[index] }),
        redirect: "follow",
        cache: "no-store",
      });
    } catch {
      return Response.json({ error: "Could not reach Google Apps Script." }, { status: 502 });
    }

    const text = await upstream.text();
    try {
      const data = JSON.parse(text);
      const canRetryWithPortalPassword =
        data.ok === false && data.error === "Unauthorized" && index < tokens.length - 1;
      if (canRetryWithPortalPassword) continue;

      return Response.json(data, {
        status: upstream.ok && data.ok !== false ? 200 : 502,
        headers: { "Cache-Control": "no-store" },
      });
    } catch {
      return Response.json(
        { error: "Google Apps Script returned an unexpected response. Confirm the web app is deployed for anyone." },
        { status: 502 },
      );
    }
  }

  return Response.json({ error: "Google Apps Script authentication failed." }, { status: 502 });
}

export async function GET(request: Request) {
  if (!(await isAuthorized(request))) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return callAppsScript({ action: "list" });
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
  return callAppsScript(body);
}
