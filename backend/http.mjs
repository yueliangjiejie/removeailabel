// Shared helpers for the site's own Worker API routes (worker.mjs imports
// these). Every handler answers the JSON contract to fetch/API callers; a
// browser that lands on a backend URL (typed, bookmarked, stale link) is
// redirected to a real page instead of being shown raw JSON or an error.

export function jsonResponse(data, status = 200, extraHeaders = undefined) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  if (extraHeaders) for (const [k, v] of extraHeaders) headers.append(k, v);
  return new Response(JSON.stringify(data), { status, headers });
}

// Browser navigation (Sec-Fetch-Mode: navigate, or an Accept that asks for
// HTML when the client sends no fetch metadata) gets human answers.
export function isBrowserNav(request) {
  const mode = request.headers.get("Sec-Fetch-Mode") || "";
  if (mode === "navigate") return true;
  if (mode) return false;
  return (request.headers.get("Accept") || "").includes("text/html");
}

export function redirect(location, status = 302, extraHeaders = undefined) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  if (extraHeaders) for (const [k, v] of extraHeaders) headers.append(k, v);
  return new Response(null, { status, headers });
}

export function readCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(/;\s*/)) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq) === name) return part.slice(eq + 1);
  }
  return null;
}

// Only same-origin absolute paths may be followed after sign-in or a checkout
// return; anything else falls back to the home page.
export function safePath(path) {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return "/";
  return path;
}

export function cookieHeader(name, value, maxAge) {
  const parts = [`${name}=${value}`, "Path=/", "SameSite=Lax", `Max-Age=${maxAge}`, "Secure"];
  if (maxAge > 0 && name === "shipsite_session") parts.push("HttpOnly");
  if (maxAge > 0 && name === "g_state") parts.push("HttpOnly");
  if (maxAge > 0 && name === "g_return") parts.push("HttpOnly");
  return parts.join("; ");
}

export function clearCookieHeader(name) {
  return `${name}=; Path=/; SameSite=Lax; Max-Age=0`;
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomHex(bytes = 16) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function nowIso() {
  return new Date().toISOString();
}

// Accepts JSON or form bodies; never throws.
export async function readBody(request) {
  const type = (request.headers.get("Content-Type") || "").toLowerCase();
  try {
    if (type.includes("application/json")) return await request.json();
    if (type.includes("form")) return Object.fromEntries((await request.formData()).entries());
    const text = await request.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      return {};
    }
  } catch {
    return {};
  }
}

// The visitor ip is only ever stored salted-and-hashed, for the contact
// rate limit; it is never linked to a message body in clear.
export async function clientIpHash(request) {
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (!ip) return null;
  const salted = await sha256Hex(`${ip}|${saltFor(request)}`);
  return salted.slice(0, 24);
}

function saltFor(request) {
  // Per-worker salt is not persisted; the hash only needs to be stable within
  // a deployment for the rate limit window to work.
  return "ral-contact-salt-v1";
}
