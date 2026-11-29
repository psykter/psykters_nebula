// Small shared helpers for Pages Functions.

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...extra,
    },
  });
}

export function error(status, message, extra = {}) {
  return json({ ok: false, error: message, ...extra }, status);
}

// Reject cross-site form posts: require JSON content type and a same-origin Origin header.
// (Browsers always send Origin on cross-origin POSTs; a JSON content type cannot be sent by a
// plain cross-site <form>, so this blocks CSRF against the ambient Cloudflare Access cookie too.)
export function checkSameOrigin(request) {
  const ct = request.headers.get('Content-Type') || '';
  if (!ct.toLowerCase().startsWith('application/json')) return 'Content-Type must be application/json';
  const origin = request.headers.get('Origin');
  if (origin) {
    const here = new URL(request.url).origin;
    if (origin !== here) return 'Cross-origin request blocked';
  }
  return null;
}

export async function readJson(request, maxBytes = 32 * 1024) {
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, 'Request too large');
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v;
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra || {};
  }
}

// Wrap a handler so thrown HttpErrors become JSON responses and nothing else leaks.
export function handle(fn) {
  return async (ctx) => {
    try {
      return await fn(ctx);
    } catch (e) {
      if (e instanceof HttpError) return error(e.status, e.message, e.extra);
      console.error('unhandled', e && e.stack ? e.stack : e);
      return error(500, 'Something went wrong. Please try again later.');
    }
  };
}

export function requireDb(env) {
  if (!env.DB) throw new HttpError(503, 'The community database is not configured yet.');
  return env.DB;
}
