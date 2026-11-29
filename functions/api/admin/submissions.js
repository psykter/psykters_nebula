// GET /api/admin/submissions?status=pending|approved|rejected|flagged|all  (Access-gated)
import { handle, json, requireDb } from '../../_lib/http.js';

export const onRequestGet = handle(async ({ request, env }) => {
  const db = requireDb(env);
  const u = new URL(request.url);
  const status = u.searchParams.get('status') || 'pending';
  const valid = ['pending', 'approved', 'rejected', 'flagged'];
  const where = valid.includes(status) ? `WHERE e.status = '${status}'` : '';
  const rows = await db
    .prepare(
      `SELECT e.*, (SELECT COUNT(*) FROM reports r WHERE r.experience_id = e.id AND r.status = 'open') AS open_reports
         FROM experiences e ${where}
        ORDER BY e.created_at DESC LIMIT 100`
    )
    .all();
  const counts = await db.prepare(`SELECT status, COUNT(*) AS n FROM experiences GROUP BY status`).all();
  return json({ ok: true, items: rows.results, counts: Object.fromEntries(counts.results.map((r) => [r.status, r.n])) });
});
