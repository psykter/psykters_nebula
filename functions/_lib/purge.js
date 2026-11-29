// Opportunistic data retention. Pages Functions have no cron, so this runs:
//   * every time the moderator loads the admin queue (force = true), and
//   * on a small fraction of submissions (maybeRun), at most about once an hour.
// An optional Cron Worker alternative is documented in docs/COMMUNITY_PLAN.md (docs/cron-purge/).

export const RETAIN_DAYS = 90;       // declined/unpublished posts and resolved reports
export const HASH_RETAIN_DAYS = 30;  // salted visitor hashes (report de-dup)
export const PENDING_RETAIN_DAYS = 180; // posts nobody ever reviewed
const MIN_INTERVAL_SECONDS = 3600;

const isoDaysAgo = (days) => new Date(Date.now() - days * 86400 * 1000).toISOString().replace(/\.\d+Z$/, 'Z');

export async function purgeExpired(db) {
  const now = Math.floor(Date.now() / 1000);
  const c90 = isoDaysAgo(RETAIN_DAYS);
  const c30 = isoDaysAgo(HASH_RETAIN_DAYS);
  const c180 = isoDaysAgo(PENDING_RETAIN_DAYS);
  // Reports about a post vanish with the post (ON DELETE CASCADE); delete resolved reports first anyway.
  const results = await db.batch([
    db.prepare(`DELETE FROM reports WHERE status IN ('actioned','dismissed') AND COALESCE(resolved_at, created_at) < ?1`).bind(c90),
    db.prepare(`DELETE FROM experiences WHERE status = 'rejected' AND COALESCE(moderated_at, created_at) < ?1`).bind(c90),
    db.prepare(`DELETE FROM experiences WHERE status = 'pending' AND created_at < ?1`).bind(c180),
    db.prepare(`UPDATE reports SET reporter_hash = NULL WHERE reporter_hash IS NOT NULL AND created_at < ?1`).bind(c30),
    db.prepare(`DELETE FROM rate_limits WHERE expires_at < ?1`).bind(now),
    db.prepare(`INSERT INTO maintenance (key, value) VALUES ('last_purge', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1`).bind(now),
  ]);
  const n = (i) => results[i].meta.changes || 0;
  return { reports_deleted: n(0), posts_deleted: n(1) + n(2), report_hashes_cleared: n(3), rate_limit_rows_deleted: n(4) };
}

// Cheap probabilistic trigger for the public submission path.
export async function maybeRun(db, probability = 0.1) {
  if (Math.random() >= probability) return null;
  const row = await db.prepare(`SELECT value FROM maintenance WHERE key = 'last_purge'`).first();
  if (row && Math.floor(Date.now() / 1000) - row.value < MIN_INTERVAL_SECONDS) return null;
  return purgeExpired(db);
}
