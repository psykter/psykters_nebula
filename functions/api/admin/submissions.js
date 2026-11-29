// GET /api/admin/submissions?status=pending|approved|rejected|flagged|all  (Access-gated)
import { handle, json, requireDb } from '../../_lib/http.js';
import { purgeExpired } from '../../_lib/purge.js';

export const onRequestGet = handle(async ({ request, env }) => {
  const db = requireDb(env);
  // Loading the queue triggers the retention purge (90 days for declined posts/reports, 30 for hashes).
  const purged = await purgeExpired(db);
  const u = new URL(request.url);
  const status = u.searchParams.get('status') || 'pending';
  const valid = ['pending', 'approved', 'rejected', 'flagged'];
  const where = valid.includes(status) ? `WHERE e.status = '${status}'` : '';
  const rows = await db
    .prepare(
      `SELECT e.id, e.created_at, e.status, e.title, e.story, e.event_date, e.category, e.location_label, e.lat_cell, e.lon_cell,
              e.display_name, e.contact_email, e.consent_version, e.published_at, e.moderated_at, e.moderator_note,
              (SELECT COUNT(*) FROM reports r WHERE r.experience_id = e.id AND r.status = 'open') AS open_reports
         FROM experiences e ${where}
        ORDER BY e.created_at DESC LIMIT 100`
    )
    .all();
  const counts = await db.prepare(`SELECT status, COUNT(*) AS n FROM experiences GROUP BY status`).all();
  return json({ ok: true, purged, items: rows.results, counts: Object.fromEntries(counts.results.map((r) => [r.status, r.n])) });
});
