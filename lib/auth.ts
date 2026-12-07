// Mission Control login: one password (MC_PASSWORD), a signed session cookie (MC_SESSION_SECRET).
// Uses Web Crypto so it runs in the proxy and in server actions alike.
export const SESSION_COOKIE = "mc_session";
export const SESSION_DAYS = 90;

const enc = new TextEncoder();

export function authConfigured() {
  return Boolean(process.env.MC_PASSWORD && process.env.MC_SESSION_SECRET);
}

function b64url(bytes: ArrayBuffer) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(process.env.MC_SESSION_SECRET ?? ""),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function createSessionValue() {
  const payload = `v1.${Date.now() + SESSION_DAYS * 864e5}`;
  return `${payload}.${await sign(payload)}`;
}

export async function verifySessionValue(value: string | undefined | null) {
  if (!value || !authConfigured()) return false;
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const payload = `${parts[0]}.${parts[1]}`;
  if (!safeEqual(parts[2], await sign(payload))) return false;
  return Number(parts[1]) > Date.now();
}

/** Only allow redirects back into Mission Control itself. */
export function safeNextPath(value: unknown) {
  const s = typeof value === "string" ? value : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/login") ? s : "/";
}
