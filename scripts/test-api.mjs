// End-to-end API check against a running `wrangler pages dev` (uses Turnstile TEST keys + ADMIN_DEV_BYPASS).
//   1) cp .dev.vars.example .dev.vars
//   2) npx wrangler d1 migrations apply psykter-community --local
//   3) npx wrangler pages dev . --port 8788 --d1 DB=REPLACE_WITH_D1_DATABASE_ID
//   4) node scripts/test-api.mjs
const BASE = process.env.BASE || 'http://localhost:8788';
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { (cond ? pass++ : fail++); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };

let ipn = Math.floor(Math.random() * 200) + 20;
const newIp = () => `10.${ipn}.${Math.floor(Math.random() * 250)}.${++ipn % 250}`;
async function call(method, path, body, headers = {}) {
  const res = await fetch(BASE + path, {
    method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined,
  });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data, headers: res.headers };
}
const good = (over = {}) => ({
  title: 'Three amber lights over the lake', story: 'Around 9pm I was on the porch and saw three amber lights hold still above the lake, then drift apart slowly and fade. It lasted about four minutes and made no sound at all.',
  category: 'lights', eventDate: '2026-10-01', locationLabel: 'Riverton', displayName: 'nightwatcher', confirm18: true, agreeGuidelines: true, agreePublic: true,
  turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', ...over,
});
const submit = (over, ip = newIp()) => call('POST', '/api/submissions', good(over), { 'CF-Connecting-IP': ip });

// --- config & basics
let r = await call('GET', '/api/config');
ok('config returns Turnstile site key', r.status === 200 && !!r.data.turnstileSiteKey);

// --- validation
r = await submit({ confirm18: false }); ok('rejects without 18+ confirmation', r.status === 400, JSON.stringify(r.data));
r = await submit({ agreePublic: false }); ok('rejects without public-posting consent', r.status === 400);
r = await submit({ agreeGuidelines: false }); ok('rejects without guidelines consent', r.status === 400);
r = await submit({ turnstileToken: '' }); ok('rejects missing Turnstile token', r.status === 400);
r = await submit({ category: 'bogus' }); ok('rejects unknown category', r.status === 400);
r = await submit({ story: 'too short' }); ok('rejects too-short story', r.status === 400);
r = await submit({ eventDate: '2999-01-01' }); ok('rejects future date', r.status === 400);
r = await submit({ story: good().story + ' Call me on 214-555-0199 if you saw it too.' }); ok('rejects phone number in story', r.status === 400, JSON.stringify(r.data));
r = await submit({ story: good().story + ' Email me at someone@example.com please.' }); ok('rejects email in story', r.status === 400);
r = await submit({ locationLabel: '1234 Oak Ridge Blvd, Riverton' }); ok('rejects street address as location', r.status === 400);
r = await submit({ story: good().story + ' It was at 32.78155, -96.79812 exactly.' }); ok('rejects precise coordinates in story', r.status === 400);
r = await submit({ story: good().story + ' See https://a.example/x and https://b.example/y' }); ok('rejects >1 link', r.status === 400);
r = await call('POST', '/api/submissions', good(), { Origin: 'https://evil.example', 'CF-Connecting-IP': newIp() }); ok('blocks cross-origin POST', r.status === 403);
r = await fetch(BASE + '/api/submissions', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' }); ok('blocks non-JSON content type (CSRF)', r.status === 403);
r = await submit({ website: 'http://spam.example' }); ok('honeypot silently "succeeds" without storing', r.status === 201);

// --- happy path + sanitising + fuzzing
const ip = newIp();
r = await submit({ title: '<b>Bright</b> light <script>alert(1)</script>', story: '<img src=x onerror=alert(1)> ' + good().story + ' <script>steal()</script>', lat: 32.78155, lon: -96.79812, contactEmail: 'private@example.com' }, ip);
ok('valid submission accepted as pending', r.status === 201 && r.data.status === 'pending', JSON.stringify(r.data));
const id = r.data.id;
const CODE_RE = /^[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){3}$/;
ok('response includes a one-time delete code (XXXXX-XXXXX-XXXXX-XXXXX)', CODE_RE.test(r.data.deleteCode || ''), r.data.deleteCode);
const myCode = r.data.deleteCode;

r = await call('GET', '/api/experiences'); ok('public list hides pending', r.status === 200 && !r.data.items.some((i) => i.id === id));

r = await call('GET', '/api/admin/submissions?status=pending');
const mine = r.data.items.find((i) => i.id === id);
ok('admin sees pending submission', !!mine);
ok('HTML stripped from title', mine && !/[<>]/.test(mine.title) && /Bright/.test(mine.title), mine && mine.title);
ok('HTML/script stripped from story', mine && !/<|onerror|script/i.test(mine.story.replace(/\bdescribe\b/g, '')) || (mine && !/<[a-z]/i.test(mine.story)), mine && mine.story.slice(0, 80));
ok('coordinates snapped to the 0.25° (~25 km) grid', mine && mine.lat_cell === 32.75 && mine.lon_cell === -96.75, mine && `${mine.lat_cell},${mine.lon_cell}`);
ok('raw coordinates not stored anywhere in row', mine && !JSON.stringify(mine).includes('32.78155') && !JSON.stringify(mine).includes('96.79812'));
ok('private email stored for moderators only', mine && mine.contact_email === 'private@example.com');
ok('delete code / its hash never returned by admin API', mine && !JSON.stringify(mine).includes(myCode) && !('delete_code_hash' in mine));

// --- moderation
r = await call('POST', `/api/admin/submissions/${id}`, { action: 'approve', note: 'ok' }); ok('admin approves', r.status === 200);
r = await call('GET', '/api/experiences');
const pub = r.data.items.find((i) => i.id === id);
ok('approved shows in public list', !!pub);
ok('public item exposes no email/coordinates/notes', pub && !('contact_email' in pub) && !('lat_cell' in pub) && !('moderator_note' in pub) && !('status' in pub), JSON.stringify(Object.keys(pub || {})));
r = await call('GET', '/api/experiences?category=craft'); ok('category filter excludes non-matching', !r.data.items.some((i) => i.id === id));
r = await call('GET', '/api/experiences?category=lights&year=2026&q=bright'); ok('category+year+search filter finds it', r.data.items.some((i) => i.id === id), JSON.stringify(r.data));
r = await call('GET', '/api/experiences?q=%25'); ok('search treats % literally (no wildcard abuse)', !r.data.items.some((i) => i.id === id));
r = await call('GET', '/api/experiences?limit=1&page=1'); ok('pagination metadata', r.data.limit === 1 && r.data.pages >= 1 && typeof r.data.total === 'number');

// --- reports
r = await call('POST', '/api/reports', { id, reason: 'spam', details: 'looks off' }, { 'CF-Connecting-IP': newIp() }); ok('report accepted', r.status === 201 && r.data.hidden === false, JSON.stringify(r.data));
const sameIp = newIp();
await call('POST', '/api/reports', { id, reason: 'spam' }, { 'CF-Connecting-IP': sameIp });
r = await call('POST', '/api/reports', { id, reason: 'spam' }, { 'CF-Connecting-IP': sameIp }); ok('duplicate report from same visitor is a no-op', r.status === 201);
r = await call('GET', '/api/experiences'); ok('2 distinct reports do not hide it yet', r.data.items.some((i) => i.id === id));
await call('POST', '/api/reports', { id, reason: 'spam' }, { 'CF-Connecting-IP': newIp() });
r = await call('GET', '/api/admin/reports'); ok('admin sees open reports', r.data.items.filter((i) => i.experience_id === id).length >= 3, JSON.stringify(r.data.items.length));
r = await call('GET', '/api/experiences'); ok('3 distinct reports auto-hide the account', !r.data.items.some((i) => i.id === id));
r = await call('GET', '/api/admin/submissions?status=flagged'); ok('flagged account is in admin flagged queue', r.data.items.some((i) => i.id === id));
r = await call('POST', `/api/admin/submissions/${id}`, { action: 'approve' }); ok('admin restores flagged account', r.status === 200);
r = await call('GET', '/api/experiences'); ok('restored account is public again', r.data.items.some((i) => i.id === id));
r = await call('POST', '/api/reports', { id, reason: 'personal_info' }, { 'CF-Connecting-IP': newIp() }); ok('personal_info report hides immediately', r.data.hidden === true);
r = await call('GET', '/api/experiences'); ok('immediately hidden from public', !r.data.items.some((i) => i.id === id));
r = await call('POST', '/api/reports', { id: 'ffffffffffffffff', reason: 'spam' }, { 'CF-Connecting-IP': newIp() }); ok('report on unknown id is 404', r.status === 404);
r = await call('POST', '/api/reports', { id, reason: 'nope' }, { 'CF-Connecting-IP': newIp() }); ok('report with bad reason is 400', r.status === 400);

r = await call('POST', `/api/admin/submissions/${id}`, { action: 'reject' }); ok('admin declines', r.status === 200);
r = await call('POST', `/api/admin/submissions/${id}`, { action: 'delete' }); ok('admin hard-deletes', r.status === 200);
r = await call('GET', '/api/admin/submissions?status=all'); ok('deleted row is gone (reports cascade)', !r.data.items.some((i) => i.id === id));
r = await call('POST', '/api/admin/submissions/' + id, { action: 'explode' }); ok('unknown admin action rejected', r.status === 400 || r.status === 404);

// --- member deletion with the one-time code
const dIp = newIp();
r = await submit({ title: 'Delete-me pending post' }, dIp);
const delCode = r.data.deleteCode;
const delId = r.data.id;
r = await call('POST', '/api/delete', { code: 'not-a-code' }, { 'CF-Connecting-IP': newIp() }); ok('delete: malformed code rejected (400)', r.status === 400);
r = await call('POST', '/api/delete', { code: 'ABCDE-FGHJK-LMNPQ-RSTUV' }, { 'CF-Connecting-IP': newIp() }); ok('delete: well-formed but wrong code is 404', r.status === 404);
r = await call('GET', '/api/admin/submissions?status=pending'); ok('delete: pending post exists before deletion', r.data.items.some((i) => i.id === delId));
r = await call('POST', '/api/delete', { code: delCode.toLowerCase().replace(/-/g, ' ') }, { 'CF-Connecting-IP': newIp() }); ok('delete: correct code (any case/spacing) deletes the post', r.status === 200, JSON.stringify(r.data));
r = await call('GET', '/api/admin/submissions?status=all'); ok('delete: post is really gone from the database', !r.data.items.some((i) => i.id === delId));
r = await call('POST', '/api/delete', { code: delCode }, { 'CF-Connecting-IP': newIp() }); ok('delete: code cannot be reused (404)', r.status === 404);
// approved post removed by its author
r = await submit({ title: 'Delete-me approved post' }, newIp()); const aId = r.data.id, aCode = r.data.deleteCode;
await call('POST', `/api/admin/submissions/${aId}`, { action: 'approve' });
r = await call('GET', '/api/experiences?q=Delete-me'); ok('delete: approved post is public before deletion', r.data.items.some((i) => i.id === aId));
await call('POST', '/api/delete', { code: aCode }, { 'CF-Connecting-IP': newIp() });
r = await call('GET', '/api/experiences?q=Delete-me'); ok('delete: approved post disappears from public list', !r.data.items.some((i) => i.id === aId));
const guessIp = newIp(); const gc = [];
for (let i = 0; i < 10; i++) gc.push((await call('POST', '/api/delete', { code: 'ABCDE-FGHJK-LMNPQ-RSTUV' }, { 'CF-Connecting-IP': guessIp })).status);
ok('delete: guessing is rate limited (8/hour then 429)', gc.slice(8).every((c) => c === 429) && gc.slice(0, 8).every((c) => c === 404), gc.join(','));
r = await call('POST', '/api/delete', { code: delCode }, { Origin: 'https://evil.example', 'CF-Connecting-IP': newIp() }); ok('delete: cross-origin blocked', r.status === 403);
r = await call('POST', '/api/submissions', good({ website: 'x' }), { 'CF-Connecting-IP': newIp() }); ok('honeypot response also carries a code (indistinguishable from real)', CODE_RE.test(r.data.deleteCode || ''));

// --- rate limiting
const rl = newIp();
const codes = [];
for (let i = 0; i < 5; i++) codes.push((await submit({ title: 'Rate limit probe ' + i }, rl)).status);
ok('rate limit: 3 per hour per visitor then 429', codes.join(',') === '201,201,201,429,429', codes.join(','));
// A validation typo must not eat the allowance
const rl2 = newIp();
for (let i = 0; i < 4; i++) await submit({ story: 'x' }, rl2);
r = await submit({}, rl2); ok('failed validations do not consume the rate limit', r.status === 201);

// --- admin gating (works when ADMIN_DEV_BYPASS is off / not localhost): static check of the header contract
r = await fetch(BASE + '/admin/'); ok('/admin page served (dev bypass) with no-store + noindex', r.status === 200 && /no-store/.test(r.headers.get('cache-control') || '') && /noindex/.test(r.headers.get('x-robots-tag') || ''), `${r.status} ${r.headers.get('cache-control')}`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
