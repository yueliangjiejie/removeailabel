// The site's sign-in routes. GET /api/auth/config tells the page whether
// sign-in is on; the four action routes (/api/auth/google/start,
// /api/auth/google/callback, /api/auth/me, POST /api/auth/logout) run the
// real Google OAuth flow once the owner's GOOGLE_CLIENT_ID / SECRET are on
// the Worker. Until then the site launches free-first: no sign-in control is
// rendered anywhere, config answers {"sign_in_ready": false}, start sends a
// browser back where it came from (scripts get 409), and me always answers
// 401 — nothing fakes a session.

import {
  jsonResponse,
  isBrowserNav,
  redirect,
  readCookie,
  cookieHeader,
  clearCookieHeader,
  randomHex,
  nowIso,
  safePath,
} from "./http.mjs";
import { activeTierForUser, PLANS } from "./pay.mjs";

export function signInReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export async function authConfig(request, env) {
  return jsonResponse({ sign_in_ready: signInReady(env) });
}

export async function authStart(request, env) {
  const url = new URL(request.url);
  const returnTo = safePath(url.searchParams.get("returnTo"));
  if (!signInReady(env)) {
    if (isBrowserNav(request)) return redirect(returnTo);
    return jsonResponse({ error: "sign_in_not_ready" }, 409);
  }
  const state = randomHex(16);
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", `${url.origin}/api/auth/google/callback`);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  const headers = new Headers({
    Location: authUrl.toString(),
    "Cache-Control": "no-store",
  });
  headers.append("Set-Cookie", cookieHeader("g_state", state, 600));
  headers.append("Set-Cookie", cookieHeader("g_return", encodeURIComponent(returnTo), 600));
  return new Response(null, { status: 302, headers });
}

function decodeIdToken(idToken) {
  try {
    const payload = String(idToken).split(".")[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function failBrowser(returnTo) {
  const sep = returnTo.includes("?") ? "&" : "?";
  const headers = new Headers({
    Location: `${returnTo}${sep}signin=failed`,
    "Cache-Control": "no-store",
  });
  headers.append("Set-Cookie", clearCookieHeader("g_state"));
  headers.append("Set-Cookie", clearCookieHeader("g_return"));
  return new Response(null, { status: 302, headers });
}

export async function authCallback(request, env) {
  const url = new URL(request.url);
  const returnTo = safePath(decodeURIComponent(readCookie(request, "g_return") || "/"));
  const fail = () => {
    if (isBrowserNav(request)) return failBrowser(returnTo);
    return jsonResponse({ error: "sign_in_failed" }, 401);
  };
  if (!signInReady(env)) return fail();
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || state !== readCookie(request, "g_state")) return fail();

  let tokenData;
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${url.origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenResponse.ok) return fail();
    tokenData = await tokenResponse.json();
  } catch {
    return fail();
  }
  const claims = decodeIdToken(tokenData?.id_token);
  if (!claims?.sub || !claims?.email) return fail();

  const db = env.DB;
  if (!db) return fail();
  const now = nowIso();
  let user;
  try {
    user = await db.prepare("SELECT id FROM users WHERE google_sub = ?").bind(claims.sub).first();
    if (user?.id) {
      await db
        .prepare("UPDATE users SET email = ?, name = ?, picture_url = ?, updated_at = ? WHERE id = ?")
        .bind(claims.email, claims.name ?? null, claims.picture ?? null, now, user.id)
        .run();
    } else {
      const id = `usr_${randomHex(12)}`;
      await db
        .prepare(
          "INSERT INTO users (id, google_sub, email, name, picture_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
        )
        .bind(id, claims.sub, claims.email, claims.name ?? null, claims.picture ?? null, now, now)
        .run();
      user = { id };
    }
    const sessionId = randomHex(32);
    const expires = new Date(Date.now() + 30 * 86400000).toISOString();
    await db
      .prepare("INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)")
      .bind(sessionId, user.id, now, expires, now)
      .run();
    const headers = new Headers({
      Location: returnTo,
      "Cache-Control": "no-store",
    });
    headers.append("Set-Cookie", cookieHeader("shipsite_session", sessionId, 30 * 86400));
    // The hint cookie is what the signed-out page reads to greet a returning
    // visitor; the session itself stays HttpOnly.
    const hint = JSON.stringify({ name: claims.name ?? "", email: claims.email });
    headers.append("Set-Cookie", cookieHeader("shipsite_session_hint", encodeURIComponent(hint), 30 * 86400));
    headers.append("Set-Cookie", clearCookieHeader("g_state"));
    headers.append("Set-Cookie", clearCookieHeader("g_return"));
    return new Response(null, { status: 303, headers });
  } catch {
    return fail();
  }
}

export async function authMe(request, env) {
  const sid = readCookie(request, "shipsite_session");
  const db = env.DB;
  if (!db || !sid || !signInReady(env)) return jsonResponse({ error: "not_signed_in" }, 401);
  try {
    const row = await db
      .prepare(
        "SELECT u.id, u.name, u.email, u.picture_url, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?"
      )
      .bind(sid)
      .first();
    if (!row || row.expires_at <= nowIso()) return jsonResponse({ error: "not_signed_in" }, 401);
    const tier = (await activeTierForUser(db, row.id)) ?? "free";
    const plan = PLANS[tier] ?? PLANS.free;
    return jsonResponse({
      signedIn: true,
      user: { name: row.name ?? "", email: row.email, picture: row.picture_url ?? null },
      plan: { tier, limits: plan.limits },
    });
  } catch {
    return jsonResponse({ error: "not_signed_in" }, 401);
  }
}

export async function authLogout(request, env) {
  const sid = readCookie(request, "shipsite_session");
  if (env.DB && sid) {
    try {
      await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sid).run();
    } catch {
      /* the cookies are cleared regardless */
    }
  }
  const headers = new Headers({ "Cache-Control": "no-store" });
  headers.append("Set-Cookie", clearCookieHeader("shipsite_session"));
  headers.append("Set-Cookie", clearCookieHeader("shipsite_session_hint"));
  if (isBrowserNav(request)) {
    headers.set("Location", "/");
    return new Response(null, { status: 303, headers });
  }
  return jsonResponse({ signedOut: true }, 200, headers);
}
