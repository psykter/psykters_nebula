// POST /api/submissions — public "share your experience" form. Everything lands as 'pending'.
import { handle, json, error, readJson, checkSameOrigin, requireDb, HttpError } from '../_lib/http.js';
import { cleanLine, cleanBlock, privacyProblem, looksLikeStreetAddress, CATEGORIES, validDate, validEmail } from '../_lib/text.js';
import { fuzzCoordinates, ipHash, isOverLimit, countHit, randomId, newDeleteCode, normalizeDeleteCode, hashDeleteCode } from '../_lib/privacy.js';
import { maybeRun } from '../_lib/purge.js';
import { verifyTurnstile } from '../_lib/turnstile.js';

const LIMITS = { title: 120, story: 5000, storyMin: 80, location: 80, name: 40 };

export const onRequestPost = handle(async ({ request, env }) => {
  const csrf = checkSameOrigin(request);
  if (csrf) throw new HttpError(403, csrf);
  const db = requireDb(env);
  const body = await readJson(request);

  // Honeypot: real people never fill this hidden field. Pretend success to waste bots' time.
  if (body.website) return json({ ok: true, id: randomId(), status: 'pending', deleteCode: newDeleteCode() }, 201);

  // 1. Bot check (server-side, before touching the DB).
  const ts = await verifyTurnstile(env, body.turnstileToken);
  if (!ts.ok) {
    throw new HttpError(
      ts.reason === 'not-configured' ? 503 : 400,
      ts.reason === 'not-configured'
        ? 'Submissions are not switched on yet.'
        : 'Bot check failed. Please reload the check and try again.'
    );
  }

  // 2. Rate limit per salted IP hash: 3 per hour, 6 per day.
  const h = await ipHash(request, env, 'sub');
  if ((await isOverLimit(db, `sub-h:${h}`, 3, 3600)) || (await isOverLimit(db, `sub-d:${h}`, 6, 86400))) {
    throw new HttpError(429, 'You have shared a few accounts already. Please try again later.');
  }

  // 3. Consent + age gate. Required, explicit.
  if (body.confirm18 !== true) throw new HttpError(400, 'You must confirm that you are 18 or older.');
  if (body.agreeGuidelines !== true) throw new HttpError(400, 'Please agree to the community guidelines and terms.');
  if (body.agreePublic !== true) throw new HttpError(400, 'Please confirm you understand your account will be public if approved.');

  // 4. Validate + sanitise.
  const title = cleanLine(body.title, LIMITS.title);
  const story = cleanBlock(body.story, LIMITS.story);
  if (title.length < 4) throw new HttpError(400, 'Please add a title (at least 4 characters).');
  if (story.length < LIMITS.storyMin) throw new HttpError(400, `Please tell a little more (at least ${LIMITS.storyMin} characters).`);
  if (!CATEGORIES.includes(body.category)) throw new HttpError(400, 'Please choose a category.');

  let eventDate = null;
  if (body.eventDate) {
    eventDate = String(body.eventDate).trim();
    if (!validDate(eventDate)) throw new HttpError(400, 'That date does not look right (use a past date).');
  }

  const locationLabel = cleanLine(body.locationLabel, LIMITS.location) || null;
  if (locationLabel && looksLikeStreetAddress(locationLabel)) {
    throw new HttpError(400, 'Please use a city or region, not a street address or exact coordinates.');
  }
  const displayName = cleanLine(body.displayName, LIMITS.name).replace(/^@+/, '') || null;
  if (displayName && privacyProblem(displayName)) throw new HttpError(400, 'Please choose a handle without contact details.');

  for (const [field, value] of [['title', title], ['story', story]]) {
    const problem = privacyProblem(value);
    if (problem) throw new HttpError(400, problem, { field });
  }

  let contactEmail = null;
  if (body.contactEmail) {
    contactEmail = String(body.contactEmail).trim();
    if (!validEmail(contactEmail)) throw new HttpError(400, 'That contact email does not look valid.');
  }

  // 5. Fuzz coordinates (if the browser shared any) to a 0.25° (~25-28 km) grid cell; the raw values are
  //    dropped here and never written anywhere.
  let cell = { lat_cell: null, lon_cell: null };
  if (body.lat != null && body.lon != null && body.lat !== '' && body.lon !== '') {
    const f = fuzzCoordinates(body.lat, body.lon);
    if (!f) throw new HttpError(400, 'Location is not valid.');
    cell = f;
  }

  const id = randomId();
  // One-time member delete code. Only its hash is stored; the code is shown once in the response.
  const deleteCode = newDeleteCode();
  const deleteHash = await hashDeleteCode(normalizeDeleteCode(deleteCode));
  await db
    .prepare(
      `INSERT INTO experiences
        (id, status, title, story, event_date, category, location_label, lat_cell, lon_cell,
         display_name, contact_email, consent_version, delete_code_hash)
       VALUES (?1, 'pending', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`
    )
    .bind(id, title, story, eventDate, body.category, locationLabel, cell.lat_cell, cell.lon_cell, displayName, contactEmail, env.CONSENT_VERSION || 'draft', deleteHash)
    .run();

  await countHit(db, `sub-h:${h}`, 3600);
  await countHit(db, `sub-d:${h}`, 86400);
  // Retention housekeeping on a small fraction of submissions (no cron on Pages Functions).
  try { await maybeRun(db, 0.1); } catch (e) { console.error('purge failed', e && e.message); }
  return json({ ok: true, id, status: 'pending', deleteCode }, 201);
});

export const onRequest = () => error(405, 'Method not allowed', {});
