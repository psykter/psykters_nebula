// POST /api/admin/submissions/:id  {action: approve|reject|delete|unpublish, note?}  (Access-gated)
import { handle, json, readJson, requireDb, HttpError } from '../../../_lib/http.js';
import { cleanLine } from '../../../_lib/text.js';

export const onRequestPost = handle(async ({ request, env, params }) => {
  const db = requireDb(env);
  const id = params.id;
  if (!/^[0-9a-f]{16}$/.test(id)) throw new HttpError(400, 'Bad id');
  const { action, note } = await readJson(request, 4 * 1024);
  const n = cleanLine(note, 300) || null;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');

  let res;
  switch (action) {
    case 'approve':
      res = await db.prepare(`UPDATE experiences SET status='approved', published_at=COALESCE(published_at, ?2), moderated_at=?2, moderator_note=?3 WHERE id=?1`).bind(id, now, n).run();
      // Approving a flagged post clears its open reports as dismissed.
      await db.prepare(`UPDATE reports SET status='dismissed', resolved_at=?2 WHERE experience_id=?1 AND status='open'`).bind(id, now).run();
      break;
    case 'reject':
    case 'unpublish':
      res = await db.prepare(`UPDATE experiences SET status='rejected', moderated_at=?2, moderator_note=?3 WHERE id=?1`).bind(id, now, n).run();
      await db.prepare(`UPDATE reports SET status='actioned', resolved_at=?2 WHERE experience_id=?1 AND status='open'`).bind(id, now).run();
      break;
    case 'delete':
      // Hard delete (reports cascade). Use for anything that must not be retained at all.
      res = await db.prepare(`DELETE FROM experiences WHERE id=?1`).bind(id).run();
      break;
    default:
      throw new HttpError(400, 'Unknown action');
  }
  if (!res.meta.changes) throw new HttpError(404, 'Not found');
  return json({ ok: true });
});
