// Cloudflare Access gate for moderation routes.
//
// Layer 1 is the Access *application* (policy: only the moderator's email). Layer 2 is this module:
// the Functions independently verify the signed Cf-Access-Jwt-Assertion header, so a mis-scoped
// Access app or a request that bypasses it still gets a 403 (fail closed).

import { error } from './http.js';

let jwksCache = { at: 0, keys: null, team: '' };

function b64urlToBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function getKeys(team) {
  const now = Date.now();
  if (jwksCache.keys && jwksCache.team === team && now - jwksCache.at < 10 * 60 * 1000) return jwksCache.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('Could not fetch Access certs');
  const { keys } = await res.json();
  jwksCache = { at: now, keys, team };
  return keys;
}

export async function verifyAccessJwt(token, env) {
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return null;
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(h)));
  if (header.alg !== 'RS256') return null;
  const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(p)));
  const keys = await getKeys(env.ACCESS_TEAM_DOMAIN);
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp < now) return null;
  if (typeof payload.nbf === 'number' && payload.nbf > now + 60) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD)) return null;
  if (payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
  return payload;
}

// Used by functions/admin/_middleware.js and functions/api/admin/_middleware.js.
export async function requireAccess({ request, env, next }) {
  // Explicit local-dev escape hatch. Never set ADMIN_DEV_BYPASS in production.
  if (env.ADMIN_DEV_BYPASS === '1' && new URL(request.url).hostname === 'localhost') {
    request.admin = { email: 'local-dev' };
    return withPrivateHeaders(await next());
  }
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || env.ACCESS_AUD.startsWith('REPLACE_') || env.ACCESS_TEAM_DOMAIN.startsWith('REPLACE_')) {
    return error(503, 'Moderation is not configured (Cloudflare Access values missing).');
  }
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return error(403, 'Forbidden');
  try {
    const payload = await verifyAccessJwt(token, env);
    if (!payload) return error(403, 'Forbidden');
    request.admin = { email: payload.email || payload.sub || 'unknown' };
  } catch (e) {
    console.error('access verify failed', e && e.message);
    return error(403, 'Forbidden');
  }
  return withPrivateHeaders(await next());
}

// Never let a CDN or browser cache moderation pages/data, and keep them out of search engines.
function withPrivateHeaders(res) {
  const out = new Response(res.body, res);
  out.headers.set('Cache-Control', 'no-store');
  out.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return out;
}
