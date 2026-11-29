-- Psykter's Space community: experiences, reports, rate limits.
-- Apply with: npx wrangler d1 migrations apply psykter-community [--local|--remote]

CREATE TABLE IF NOT EXISTS experiences (
  id            TEXT PRIMARY KEY,                 -- random 16-hex id
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','approved','rejected','flagged')),
  title         TEXT NOT NULL,
  story         TEXT NOT NULL,
  event_date    TEXT,                             -- YYYY-MM-DD (approximate is fine)
  category      TEXT NOT NULL
                CHECK (category IN ('lights','craft','encounter','other')),
  location_label TEXT,                            -- city/region text, max 80 chars
  lat_cell      REAL,                             -- fuzzed grid cell centre (0.25 deg, ~25-28 km), never raw
  lon_cell      REAL,
  display_name  TEXT,                             -- optional handle; NULL => "Anonymous"
  contact_email TEXT,                             -- optional, PRIVATE, moderators only
  delete_code_hash TEXT NOT NULL,                 -- SHA-256 of the one-time member delete code (code itself is never stored)
  consent_version TEXT NOT NULL,                  -- which guidelines/terms text was accepted
  published_at  TEXT,
  moderated_at  TEXT,
  moderator_note TEXT
);
CREATE INDEX IF NOT EXISTS idx_exp_status_pub ON experiences (status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_exp_category   ON experiences (category);
CREATE INDEX IF NOT EXISTS idx_exp_event_date ON experiences (event_date);
CREATE UNIQUE INDEX IF NOT EXISTS uq_exp_delete_code ON experiences (delete_code_hash);
CREATE INDEX IF NOT EXISTS idx_exp_moderated ON experiences (status, moderated_at);

CREATE TABLE IF NOT EXISTS reports (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  experience_id TEXT NOT NULL REFERENCES experiences(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  reason        TEXT NOT NULL
                CHECK (reason IN ('personal_info','harassment','spam','illegal','hoax_or_fake','other')),
  details       TEXT,
  reporter_hash TEXT,                             -- daily-rotating salted hash, de-duplication only; set to NULL after 30 days
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','actioned','dismissed')),
  resolved_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports (status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS uq_reports_once ON reports (experience_id, reporter_hash);

-- Counters for per-IP rate limiting. Keys are salted hashes, never raw IPs.
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT NOT NULL,                     -- e.g. "sub:<hash>:<hour-bucket>"
  count        INTEGER NOT NULL DEFAULT 0,
  expires_at   INTEGER NOT NULL,                  -- unix seconds
  PRIMARY KEY (key)
);
CREATE INDEX IF NOT EXISTS idx_rate_expires ON rate_limits (expires_at);

-- Bookkeeping so the opportunistic purge (functions/_lib/purge.js) runs at most about once an hour.
CREATE TABLE IF NOT EXISTS maintenance (
  key   TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);
