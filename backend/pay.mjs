// The site's pay routes: /api/pay/plan, /api/pay/status, /api/pay/checkout,
// /api/pay/portal, /api/pay/webhook, /api/pay/return.
//
// This site launches free-first: the owner's payment platform (Waffo) is not
// connected yet, so nothing sells and the UI shows no checkout control. The
// routes still exist and answer honestly:
//   - /api/pay/plan answers the caller's tier limits to everyone (Free when
//     not signed in) — the pricing page's numbers stay readable by tools.
//   - checkout / portal / webhook / return answer 503
//     {"error":"payment_not_connected"} until the Waffo credentials are on the
//     Worker AND the provider call is implemented against the pinned SDK
//     (@waffo/pancake-ts — its webhook public key comes with the SDK). The
//     provider call is deliberately NOT faked from guessed signatures: enabling
//     real charges on an unverified protocol is a defect (owner rule P48).
//   - a browser that opens checkout/portal/return gets a redirect to the
//     pricing page (which states what is free now), never raw JSON.

import {
  jsonResponse,
  isBrowserNav,
  redirect,
  readCookie,
  randomHex,
  nowIso,
} from "./http.mjs";

// Mirrors the migration seed and content/pricing.json. Prices are what
// checkout charges; the intro offer (Pro first month $4.99) is a
// first-period coupon created the provider's own way when payments connect.
export const PLANS = {
  free: {
    name: "Free",
    price_usd_cents: 0,
    billing_period: "free",
    limits: { monthly_file_limit: 999999, batch_size: 1, video_allowed: false },
  },
  pro: {
    name: "Pro",
    price_usd_cents: 900,
    billing_period: "month",
    limits: { monthly_file_limit: 500, batch_size: 50, video_allowed: true },
  },
  "pro-yearly": {
    name: "Pro yearly",
    price_usd_cents: 9000,
    billing_period: "year",
    limits: { monthly_file_limit: 500, batch_size: 50, video_allowed: true },
  },
  studio: {
    name: "Studio",
    price_usd_cents: 2900,
    billing_period: "month",
    limits: { monthly_file_limit: 2000, batch_size: 200, video_allowed: true },
  },
  "studio-yearly": {
    name: "Studio yearly",
    price_usd_cents: 29000,
    billing_period: "year",
    limits: { monthly_file_limit: 2000, batch_size: 200, video_allowed: true },
  },
};

// The credentials the Worker charges with, chosen by environment — never by
// "which key happens to be present": production always charges live keys,
// the preview charges test keys.
function credentialsFor(env) {
  const live = env.SHIPSITE_ENVIRONMENT === "production";
  const merchant = live ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID;
  const privateKey = live ? env.PAYMENT_PRIVATE_KEY : env.PAYMENT_TEST_PRIVATE_KEY;
  return { live, merchant, privateKey, bound: Boolean(merchant && privateKey) };
}

function sessionUserId(env, request) {
  const sid = readCookie(request, "shipsite_session");
  if (!sid || !env.DB) return Promise.resolve(null);
  return env.DB.prepare("SELECT user_id FROM sessions WHERE id = ? AND expires_at > ?")
    .bind(sid, nowIso())
    .first()
    .then((row) => row?.user_id ?? null)
    .catch(() => null);
}

// The caller's active paid tier: the most recent paid order whose period has
// not ended. Yearly rows carry the same limits as their monthly tier.
export async function activeTierForUser(db, userId) {
  if (!db || !userId) return null;
  try {
    const row = await db
      .prepare(
        `SELECT tier_id, billing_period, paid_at FROM orders
         WHERE user_id = ? AND status = 'paid' AND paid_at IS NOT NULL
         ORDER BY paid_at DESC LIMIT 1`
      )
      .bind(userId)
      .first();
    if (!row) return null;
    const days = row.billing_period === "year" ? 366 : 31;
    const end = Date.parse(row.paid_at) + days * 86400000;
    if (Date.now() >= end) return null;
    return String(row.tier_id || "").replace(/-yearly$/, "") || null;
  } catch {
    return null;
  }
}

export async function payPlan(request, env) {
  let tier = "free";
  const userId = await sessionUserId(env, request);
  if (userId) {
    const active = await activeTierForUser(env.DB, userId);
    if (active && PLANS[active]) tier = active;
  }
  const plan = PLANS[tier] ?? PLANS.free;
  return jsonResponse({ tier, limits: plan.limits });
}

export async function payStatus(request, env) {
  const creds = credentialsFor(env);
  const bound = creds.bound;
  return jsonResponse({
    keysBound: bound,
    mode: bound ? (creds.live ? "live" : "test") : "setup",
    project: env.SHIPSITE_PROJECT_ID ?? null,
    products: {},
  });
}

// Not implemented while payments are disconnected (see the file comment). When
// they connect this route: validates the plan, requires sign-in (a signed-out
// browser is sent through sign-in with returnTo back here), persists the
// opaque order row (project, store, tier, period, amount, currency) BEFORE the
// provider redirect, then creates the Waffo hosted checkout with the pinned
// SDK and 302s the browser to it (scripts get {"url": ...}).
export async function payCheckout(request, env) {
  const url = new URL(request.url);
  const userAgent = request.headers.get("User-Agent") || "";
  if (/bot|crawl|spider|slurp|bingpreview|facebookexternalhit|linkedin|embedly/i.test(userAgent)) {
    return jsonResponse({ error: "blocked" }, 403);
  }
  const planId = url.searchParams.get("plan") || "";
  const plan = PLANS[planId];
  if (!plan || planId === "free") {
    if (isBrowserNav(request)) return redirect("/pricing/");
    return jsonResponse({ error: "unknown_plan" }, 400);
  }
  if (isBrowserNav(request)) return redirect("/pricing/");
  return jsonResponse({ error: "payment_not_connected" }, 503);
}

export async function payPortal(request, env) {
  if (isBrowserNav(request)) return redirect("/pricing/");
  return jsonResponse({ error: "payment_not_connected" }, 503);
}

// Verifies the provider signature BEFORE any write (bad signature 400), then
// processes purchase/refund events idempotently: deduped by provider order id
// and event kind, refunds by refund id, unrelated notifications acknowledged
// without side effects. Dormant until payments connect.
export async function payWebhook(request, env) {
  return jsonResponse({ error: "payment_not_connected" }, 503);
}

// The provider sends the buyer back here after checkout. The original order is
// retrieved server-side with the provider's own credentials, the settled
// payment and every binding (amount, currency, discounts) are matched to the
// saved order, and the grant is the same atomic idempotent write the webhook
// uses. Mismatched or unverifiable orders stay ungranted and the buyer sees
// the pricing page with an honest state. Dormant until payments connect.
export async function payReturn(request, env) {
  if (isBrowserNav(request)) return redirect("/pricing/");
  return jsonResponse({ error: "payment_not_connected" }, 503);
}

// Order id for a new checkout (opaque, unguessable).
export function newOrderId() {
  return `ord_${randomHex(12)}`;
}
