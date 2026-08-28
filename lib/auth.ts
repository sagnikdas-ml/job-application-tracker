const FALLBACK_PASSWORD = "***REMOVED***";
const COOKIE_NAME = "sagnik_job_hunt_session";
const SESSION_SECONDS = 60 * 60 * 12;

export function getPortalPassword() {
  return process.env.PORTAL_PASSWORD || FALLBACK_PASSWORD;
}

async function sessionToken() {
  const input = new TextEncoder().encode(`sagnik-job-hunt:${getPortalPassword()}`);
  const digest = await crypto.subtle.digest("SHA-256", input);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function cookieValue(request: Request, name: string) {
  const header = request.headers.get("cookie") || "";
  const cookie = header.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : "";
}

export async function isAuthorized(request: Request) {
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
