-- Removeailabel: the site's own D1 tables (binding DB in wrangler.toml).
-- The tool itself is client-side and stores nothing; these tables back the
-- site's Worker routes: sign-in (Google), the paid-plan records behind
-- /api/pay/*, the contact form (/api/_site/contact) and first-party events
-- (/api/_site/events). Applied with:
--   npx wrangler d1 migrations apply DB --env preview --remote
--   npx wrangler d1 migrations apply DB --env production --remote

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  google_sub TEXT UNIQUE,
  email TEXT NOT NULL,
  name TEXT,
  picture_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- One row per checkout, created before the visitor is sent to the payment
-- provider; the provider order id is attached when the provider confirms.
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_order_id TEXT UNIQUE,
  user_id TEXT,
  session_id TEXT,
  project_id TEXT NOT NULL,
  store_id TEXT,
  tier_id TEXT NOT NULL,
  billing_period TEXT NOT NULL,
  amount_usd_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL,
  paid_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, paid_at);

-- The plan catalog /api/pay/plan serves from (mirrors content/pricing.json;
-- prices are what checkout charges: $9 Pro, $90 Pro yearly, $29 Studio,
-- $290 Studio yearly; the free tool is not a purchase).
CREATE TABLE IF NOT EXISTS plans (
  tier_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price_usd_cents INTEGER NOT NULL,
  billing_period TEXT NOT NULL,
  monthly_file_limit INTEGER NOT NULL,
  batch_size INTEGER NOT NULL,
  video_allowed INTEGER NOT NULL
);
INSERT OR REPLACE INTO plans (tier_id, name, price_usd_cents, billing_period, monthly_file_limit, batch_size, video_allowed) VALUES
  ('free', 'Free', 0, 'free', 999999, 1, 0),
  ('pro', 'Pro', 900, 'month', 500, 50, 1),
  ('pro-yearly', 'Pro yearly', 9000, 'year', 500, 50, 1),
  ('studio', 'Studio', 2900, 'month', 2000, 200, 1),
  ('studio-yearly', 'Studio yearly', 29000, 'year', 2000, 200, 1);

CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  ip_hash TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contact_rate ON contact_messages(ip_hash, created_at);

-- First-party analytics from the kit's SiteEvents. Aggregate events (no
-- consented sid) carry sid = NULL and no attempt_id or checkout reference.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  sid TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_name ON shipsite_events(name, created_at);
