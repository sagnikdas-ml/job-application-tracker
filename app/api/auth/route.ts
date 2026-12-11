import { clearSessionCookie, createSessionCookie, getPortalPassword, isAuthorized } from "../../../lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await isAuthorized(request))) {
    return Response.json({ authenticated: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ authenticated: true }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  let password = "";
  try {
    const body = await request.json() as { password?: string };
    password = String(body.password || "");
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }
  const expected = getPortalPassword();
  if (!expected) {
    return Response.json({ error: "Login is disabled until the PORTAL_PASSWORD secret is set" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (password !== expected) {
    return Response.json({ error: "Invalid password" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(
    { authenticated: true },
    { headers: { "Set-Cookie": await createSessionCookie(request), "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request) {
  return Response.json(
    { authenticated: false },
    { headers: { "Set-Cookie": clearSessionCookie(request), "Cache-Control": "no-store" } },
  );
}
