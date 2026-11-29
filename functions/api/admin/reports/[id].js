// POST /api/admin/reports/:id {action: dismiss|actioned}  (Access-gated)
import { handle, json, readJson, requireDb, HttpError } from '../../../_lib/http.js';

export const onRequestPost = handle(async ({ request, env, params }) => {
  const db = requireDb(env);
  const id = parseInt(params.id, 10);
  if (!Number.isInteger(id)) throw new HttpError(400, 'Bad id');
  const { action } = await readJson(request, 1024);
  if (action !== 'dismiss' && action !== 'actioned') throw new HttpError(400, 'Unknown action');
  const status = action === 'dismiss' ? 'dismissed' : 'actioned';
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const res = await db.prepare(`UPDATE reports SET status=?2, resolved_at=?3 WHERE id=?1`).bind(id, status, now).run();
  if (!res.meta.changes) throw new HttpError(404, 'Not found');
  return json({ ok: true });
});
