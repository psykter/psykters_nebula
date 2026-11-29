// Server-side Cloudflare Turnstile verification.
export async function verifyTurnstile(env, token) {
  if (!env.TURNSTILE_SECRET_KEY) return { ok: false, reason: 'not-configured' };
  if (!token || typeof token !== 'string' || token.length > 2048) return { ok: false, reason: 'missing-token' };
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  // The visitor IP is deliberately NOT forwarded to Turnstile (it is optional).
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
    });
    const data = await res.json();
    return { ok: !!data.success, reason: (data['error-codes'] || []).join(',') };
  } catch {
    return { ok: false, reason: 'verify-unreachable' };
  }
}
