// POST /api/reports — anyone can flag a published account. 3 distinct reports auto-hide it for review.
import { handle, json, readJson, checkSameOrigin, requireDb, HttpError } from '../_lib/http.js';
import { cleanLine, REPORT_REASONS } from '../_lib/text.js';
import { ipHash, isOverLimit, countHit } from '../_lib/privacy.js';

const AUTO_HIDE_AT = 3;

export const onRequestPost = handle(async ({ request, env }) => {
  const csrf = checkSameOrigin(request);
  if (csrf) throw new HttpError(403, csrf);
  const db = requireDb(env);
  const body = await readJson(request, 8 * 1024);

  const id = typeof body.id === 'string' ? body.id : '';
  if (!/^[0-9a-f]{16}$/.test(id)) throw new HttpError(400, 'Unknown account.');
  if (!REPORT_REASONS.includes(body.reason)) throw new HttpError(400, 'Please choose a reason.');
  const details = cleanLine(body.details, 500) || null;

  const h = await ipHash(request, env, 'rep');
  if (await isOverLimit(db, `rep-h:${h}`, 10, 3600)) throw new HttpError(429, 'Too many reports. Please try again later.');

  const exp = await db.prepare(`SELECT id FROM experiences WHERE id = ?1 AND status = 'approved'`).bind(id).first();
  if (!exp) throw new HttpError(404, 'That account is no longer published.');

  await countHit(db, `rep-h:${h}`, 3600);
  const ins = await db
    .prepare(`INSERT OR IGNORE INTO reports (experience_id, reason, details, reporter_hash) VALUES (?1, ?2, ?3, ?4)`)
    .bind(id, body.reason, details, h)
    .run();
  const isNew = ins.meta.changes > 0;

  let hidden = false;
  if (isNew) {
    const open = (await db.prepare(`SELECT COUNT(*) AS n FROM reports WHERE experience_id = ?1 AND status = 'open'`).bind(id).first()).n;
    // Severe categories hide immediately on the first report; others after AUTO_HIDE_AT.
    const severe = body.reason === 'personal_info' || body.reason === 'illegal';
    if (severe || open >= AUTO_HIDE_AT) {
      await db.prepare(`UPDATE experiences SET status = 'flagged' WHERE id = ?1 AND status = 'approved'`).bind(id).run();
      hidden = true;
    }
  }
  // Same response whether or not it was a duplicate, so the endpoint reveals nothing.
  return json({ ok: true, hidden }, 201);
});
