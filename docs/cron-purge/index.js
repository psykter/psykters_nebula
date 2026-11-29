// OPTIONAL: a separate Cron Worker that runs the same retention purge once a day, instead of relying
// on the opportunistic purge inside the Pages Functions. NOT deployed by this repo; deploying it creates
// a new Cloudflare Worker, so it needs the owner's approval. Keep the SQL in sync with functions/_lib/purge.js.
const isoDaysAgo = (d) => new Date(Date.now() - d * 86400e3).toISOString().replace(/\.\d+Z$/, 'Z');

export default {
  async scheduled(_event, env) {
    const c90 = isoDaysAgo(90), c30 = isoDaysAgo(30), c180 = isoDaysAgo(180), now = Math.floor(Date.now() / 1000);
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM reports WHERE status IN ('actioned','dismissed') AND COALESCE(resolved_at, created_at) < ?1`).bind(c90),
      env.DB.prepare(`DELETE FROM experiences WHERE status = 'rejected' AND COALESCE(moderated_at, created_at) < ?1`).bind(c90),
      env.DB.prepare(`DELETE FROM experiences WHERE status = 'pending' AND created_at < ?1`).bind(c180),
      env.DB.prepare(`UPDATE reports SET reporter_hash = NULL WHERE reporter_hash IS NOT NULL AND created_at < ?1`).bind(c30),
      env.DB.prepare(`DELETE FROM rate_limits WHERE expires_at < ?1`).bind(now),
    ]);
  },
};
