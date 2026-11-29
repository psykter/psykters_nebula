// GET /api/admin/reports  — open reports with the reported account  (Access-gated)
import { handle, json, requireDb } from '../../_lib/http.js';

export const onRequestGet = handle(async ({ env }) => {
  const db = requireDb(env);
  const rows = await db
    .prepare(
      `SELECT r.id, r.reason, r.details, r.created_at,
              e.id AS experience_id, e.title, e.story, e.status AS experience_status, e.display_name
         FROM reports r JOIN experiences e ON e.id = r.experience_id
        WHERE r.status = 'open' ORDER BY r.created_at DESC LIMIT 100`
    )
    .all();
  return json({ ok: true, items: rows.results });
});
