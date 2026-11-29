// GET /api/experiences — approved accounts only, paginated, filterable.
import { handle, json, requireDb } from '../_lib/http.js';
import { CATEGORIES } from '../_lib/text.js';

const escLike = (s) => s.replace(/[\\%_]/g, (c) => '\\' + c);

export const onRequestGet = handle(async ({ request, env }) => {
  const db = requireDb(env);
  const u = new URL(request.url);
  const page = Math.max(1, parseInt(u.searchParams.get('page') || '1', 10) || 1);
  const limit = Math.min(30, Math.max(1, parseInt(u.searchParams.get('limit') || '12', 10) || 12));
  const category = u.searchParams.get('category');
  const year = u.searchParams.get('year');
  const q = (u.searchParams.get('q') || '').trim().slice(0, 80);
  const sort = u.searchParams.get('sort') === 'oldest' ? 'ASC' : 'DESC';

  const where = [`status = 'approved'`];
  const args = [];
  if (category && CATEGORIES.includes(category)) { args.push(category); where.push(`category = ?${args.length}`); }
  if (year && /^\d{4}$/.test(year)) { args.push(year); where.push(`substr(event_date, 1, 4) = ?${args.length}`); }
  if (q) {
    args.push(`%${escLike(q)}%`);
    const n = args.length;
    where.push(`(title LIKE ?${n} ESCAPE '\\' OR story LIKE ?${n} ESCAPE '\\' OR location_label LIKE ?${n} ESCAPE '\\')`);
  }
  const whereSql = where.join(' AND ');

  const total = (await db.prepare(`SELECT COUNT(*) AS n FROM experiences WHERE ${whereSql}`).bind(...args).first()).n;
  const rows = await db
    .prepare(
      // Public columns only: never contact_email, moderator_note, or coordinates.
      `SELECT id, title, story, event_date, category, location_label, display_name, published_at
         FROM experiences WHERE ${whereSql}
        ORDER BY published_at ${sort}, id
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`
    )
    .bind(...args)
    .all();

  return json(
    { ok: true, page, limit, total, pages: Math.max(1, Math.ceil(total / limit)), items: rows.results },
    200,
    { 'Cache-Control': 'public, max-age=60' }
  );
});
