// Unit test for the Cloudflare Access JWT verifier (no network: JWKS is stubbed).  node scripts/test-access.mjs
import { verifyAccessJwt } from '../functions/_lib/access.js';

const { publicKey, privateKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1' };
const other = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const TEAM = 'psykter.cloudflareaccess.com', AUD = 'aud-tag-123';
globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }));

const b64 = (b) => Buffer.from(b).toString('base64url');
async function mint(payload, { key = privateKey, alg = 'RS256', kid = 'k1' } = {}) {
  const h = b64(JSON.stringify({ alg, kid, typ: 'JWT' })), p = b64(JSON.stringify(payload));
  const sig = alg === 'none' ? '' : b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${h}.${p}`)));
  return `${h}.${p}.${sig}`;
}
const now = Math.floor(Date.now() / 1000);
const base = { aud: [AUD], iss: `https://${TEAM}`, exp: now + 300, email: 'moderator@example.com' };
const env = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD };
let fail = 0;
const t = async (name, token, expectOk) => {
  let res = null; try { res = await verifyAccessJwt(token, env); } catch { res = null; }
  const good = expectOk ? !!res : !res; if (!good) fail++;
  console.log(`${good ? 'PASS' : 'FAIL'}  ${name}`);
};
await t('valid token accepted', await mint(base), true);
await t('wrong audience rejected', await mint({ ...base, aud: ['other'] }), false);
await t('wrong issuer rejected', await mint({ ...base, iss: 'https://evil.cloudflareaccess.com' }), false);
await t('expired token rejected', await mint({ ...base, exp: now - 10 }), false);
await t('signature from a different key rejected', await mint(base, { key: other.privateKey }), false);
await t('alg=none rejected', await mint(base, { alg: 'none' }), false);
await t('unknown kid rejected', await mint(base, { kid: 'zzz' }), false);
await t('tampered payload rejected', (await mint(base)).replace(/\.[^.]+\./, '.' + b64(JSON.stringify({ ...base, email: 'evil@x.com' })) + '.'), false);
await t('garbage rejected', 'a.b.c', false);
process.exit(fail ? 1 : 0);
