import { env } from "cloudflare:workers";
import type { Db } from "./db.ts";

export class MissingDatabaseError extends Error {
  constructor() {
    super("The D1 database is not bound. Add a D1 binding named DB (see README › Cloudflare D1 setup).");
  }
}

/** Returns the D1 binding. Bindings are read via cloudflare:workers, as vinext recommends. */
export function getDb(): Db {
  const db = (env as unknown as { DB?: Db }).DB;
  if (!db) throw new MissingDatabaseError();
  return db;
}

/** Optional string secrets/vars (wrangler secret put NAME). */
export function getEnvString(name: string): string {
  const value = (env as unknown as Record<string, unknown>)[name];
  return typeof value === "string" ? value : "";
}
