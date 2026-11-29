// Public, non-secret client config (Turnstile site key) so the key is not hard-coded in HTML.
import { json } from '../_lib/http.js';

export const onRequestGet = ({ env }) =>
  json(
    { turnstileSiteKey: env.TURNSTILE_SITE_KEY || null, consentVersion: env.CONSENT_VERSION || 'draft' },
    200,
    { 'Cache-Control': 'public, max-age=300' }
  );
