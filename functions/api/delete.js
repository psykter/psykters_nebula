// POST /api/delete {code} — a member removes their own post using the one-time code shown at submission.
// Works for any status (pending, approved, declined). It is a hard delete: the row and its reports are gone.
import { handle, json, readJson, checkSameOrigin, requireDb, HttpError } from '../_lib/http.js';
import { ipHash, isOverLimit, countHit, normalizeDeleteCode, hashDeleteCode } from '../_lib/privacy.js';

export const onRequestPost = handle(async ({ request, env }) => {
  const csrf = checkSameOrigin(request);
  if (csrf) throw new HttpError(403, csrf);
  const db = requireDb(env);
  const body = await readJson(request, 2 * 1024);

  // Guessing protection: every attempt counts (8 per hour per visitor hash). 100-bit codes make guessing hopeless anyway.
  const h = await ipHash(request, env, 'del');
  if (await isOverLimit(db, `del-h:${h}`, 8, 3600)) throw new HttpError(429, 'Too many attempts. Please try again later.');
  await countHit(db, `del-h:${h}`, 3600);

  const raw = normalizeDeleteCode(body.code);
  if (!raw) throw new HttpError(400, 'That does not look like a delete code. It has 20 letters and numbers, like ABCDE-FGHJK-LMNPQ-RSTUV.');
  const hash = await hashDeleteCode(raw);
  const res = await db.prepare('DELETE FROM experiences WHERE delete_code_hash = ?1').bind(hash).run();
  if (!res.meta.changes) throw new HttpError(404, 'No post matches that code. It may already have been deleted.');
  return json({ ok: true });
});
