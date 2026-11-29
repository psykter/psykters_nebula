// Location fuzzing and one-way hashing helpers. Raw coordinates and raw IPs are never stored.

// Snap to a ~25 km grid: round to the nearest 0.25 degree (0.25 deg latitude ~ 27.8 km).
// Idempotent, so a value the browser already rounded stays in the same cell. Longitude cells get
// narrower toward the poles, which only makes them tighter, still well above city level.
// Keep GRID_STEPS in sync with js/share.js (client rounds first so exact position never leaves the device).
export const GRID_DEG = 0.25;
const GRID_STEPS = 4; // 1 / GRID_DEG

export function fuzzCoordinates(lat, lon) {
  const la = Number(lat);
  const lo = Number(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
  if (la < -90 || la > 90 || lo < -180 || lo > 180) return null;
  const snap = (v) => Math.round(v * GRID_STEPS) / GRID_STEPS;
  return { lat_cell: snap(la), lon_cell: snap(lo) };
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Salted, daily-rotating hash: enough to rate limit and de-duplicate within a day, not enough to
// follow anyone across days or to recover the IP (the salt is a secret).
export async function ipHash(request, env, scope) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const day = new Date().toISOString().slice(0, 10);
  const salt = env.HASH_SALT || '';
  if (!salt && env.ENVIRONMENT === 'production') throw new Error('HASH_SALT is not configured');
  return (await sha256Hex(`${scope}|${day}|${salt}|${ip}`)).slice(0, 32);
}

export async function sha256(text) {
  return sha256Hex(text);
}

// One-time member delete code: 20 chars from a 32-letter alphabet = 100 bits, shown as XXXXX-XXXXX-XXXXX-XXXXX.
// Only SHA-256(code) is stored. High entropy, so no salt is needed and rotating HASH_SALT never breaks it.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newDeleteCode() {
  const b = new Uint8Array(20);
  crypto.getRandomValues(b);
  const raw = [...b].map((x) => CODE_ALPHABET[x % 32]).join(''); // 256 % 32 == 0, so unbiased
  return raw.match(/.{5}/g).join('-');
}
export function normalizeDeleteCode(input) {
  const raw = String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length !== 20 || [...raw].some((c) => !CODE_ALPHABET.includes(c))) return null;
  return raw;
}
export const hashDeleteCode = (raw) => sha256Hex('psykter-delete|' + raw);

export function randomId() {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// Fixed-window counters in D1 (keys are salted hashes, never raw IPs).
// Pattern: `await assertUnderLimit(...)` up front, then `await countHit(...)` only after the action
// succeeded, so a typo in the form does not eat a visitor's allowance.
function windowKey(key, windowSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const bucket = Math.floor(now / windowSeconds);
  return { k: `${key}:${bucket}`, expires: (bucket + 1) * windowSeconds + 3600, now };
}

export async function isOverLimit(db, key, limit, windowSeconds) {
  const { k, now } = windowKey(key, windowSeconds);
  const row = await db.prepare('SELECT count FROM rate_limits WHERE key = ?1 AND expires_at >= ?2').bind(k, now).first();
  return !!row && row.count >= limit;
}

export async function countHit(db, key, windowSeconds) {
  const { k, expires, now } = windowKey(key, windowSeconds);
  await db
    .prepare(
      `INSERT INTO rate_limits (key, count, expires_at) VALUES (?1, 1, ?2)
       ON CONFLICT(key) DO UPDATE SET count = count + 1`
    )
    .bind(k, expires)
    .run();
  // Opportunistic cleanup (cheap, indexed).
  if (Math.random() < 0.05) await db.prepare('DELETE FROM rate_limits WHERE expires_at < ?1').bind(now).run();
}
