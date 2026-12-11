import { getEnvString } from "./env.ts";

const COOKIE_NAME = "sagnik_job_hunt_session";
const SESSION_SECONDS = 60 * 60 * 12;
const SESSION_EPOCH = "2026-12-11";

/** The portal password comes only from the PORTAL_PASSWORD secret (`wrangler secret put PORTAL_PASSWORD`, or .dev.vars locally). */
export function getPortalPassword() {
  return getEnvString("PORTAL_PASSWORD") || (typeof process !== "undefined" ? process.env.PORTAL_PASSWORD || "" : "");
}

async function sessionToken() {
  // Bump SESSION_EPOCH (or set the SESSION_VERSION secret) to sign every browser out, even when the password is unchanged.
  const input = new TextEncoder().encode(`sagnik-job-hunt:${SESSION_EPOCH}:${getEnvString("SESSION_VERSION")}:${getPortalPassword()}`);
  const digest = await crypto.subtle.digest("SHA-256", input);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function cookieValue(request: Request, name: string) {
  const header = request.headers.get("cookie") || "";
  const cookie = header.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : "";
}

export async function isAuthorized(request: Request) {
  if (!getPortalPassword()) return false; // no secret configured: nobody gets in
  return cookieValue(request, COOKIE_NAME) === await sessionToken();
}

export async function createSessionCookie(request: Request) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE_NAME}=${encodeURIComponent(await sessionToken())}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_SECONDS}${secure}`;
}

export function clearSessionCookie(request: Request) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}
