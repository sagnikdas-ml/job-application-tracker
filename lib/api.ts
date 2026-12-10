import { isAuthorized } from "./auth.ts";
import { ValidationError, type Db } from "./db.ts";
import { getDb, MissingDatabaseError } from "./env.ts";

export const NO_STORE = { "Cache-Control": "private, no-store" };

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { ...NO_STORE, ...headers } });
}

/** Authenticates, resolves the D1 binding and maps known errors to HTTP responses. */
export async function handle(request: Request, label: string, run: (db: Db) => Promise<Response>): Promise<Response> {
  if (!(await isAuthorized(request))) return json({ error: "Unauthorized" }, 401);
  try {
    return await run(getDb());
  } catch (error) {
    if (error instanceof ValidationError) return json({ error: error.message }, 400);
    if (error instanceof MissingDatabaseError) return json({ error: error.message, code: "NO_DATABASE" }, 503);
    console.error(label, error);
    return json({ error: `${label} failed. Try again shortly.` }, 500);
  }
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch { return null; }
}
