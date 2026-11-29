// Text sanitising + validation for community submissions.

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

// Remove HTML tags/entities-as-markup and control/bidi characters; keep plain text only.
// The front end also renders everything with textContent, so this is defence in depth.
export function stripHtml(input) {
  let s = String(input ?? '');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<\s*(script|style)[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ');
  s = s.replace(/<\/?[a-zA-Z!?][^>]*>?/g, ' ');
  s = s.replace(/&lt;|&#0*60;|&#x0*3c;/gi, '<').replace(/&gt;|&#0*62;|&#x0*3e;/gi, '>');
  s = s.replace(/<\/?[a-zA-Z!?][^>]*>?/g, ' ');
  s = s.replace(CONTROL, '');
  return s;
}

export function cleanLine(input, max) {
  return stripHtml(input).replace(/\s+/g, ' ').trim().slice(0, max);
}

export function cleanBlock(input, max) {
  return stripHtml(input)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

const URL_RE = /(https?:\/\/|www\.)\S+/gi;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
// North-American style phone numbers and long digit runs.
const PHONE_RE = /(?<!\d)(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/;
// "123 Main St", "4500 Oak Ridge Blvd"
const STREET_RE = /\b\d{1,6}\s+(?:[A-Za-z0-9.'-]+\s+){0,4}(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|ct|court|way|pl|place|pkwy|parkway|hwy|highway|cir|circle|trl|trail)\b\.?/i;
// Coordinates with 3+ decimals (precise to ~100 m).
const PRECISE_COORD_RE = /-?\d{1,3}\.\d{3,}\s*[,;]?\s*-?\d{1,3}\.\d{3,}/;

export function looksLikeStreetAddress(s) {
  return STREET_RE.test(s) || PRECISE_COORD_RE.test(s);
}

// Returns an error string if the text contains private contact details or too many links.
export function privacyProblem(s) {
  if (EMAIL_RE.test(s)) return 'Please remove email addresses from your story. Use the private contact field instead.';
  if (PHONE_RE.test(s)) return 'Please remove phone numbers from your story.';
  if (looksLikeStreetAddress(s)) return 'Please remove street addresses or exact coordinates. City level is enough.';
  const links = s.match(URL_RE);
  if (links && links.length > 1) return 'Please include at most one link.';
  return null;
}

export const CATEGORIES = ['lights', 'craft', 'encounter', 'other'];
export const REPORT_REASONS = ['personal_info', 'harassment', 'spam', 'illegal', 'hoax_or_fake', 'other'];

// Strict YYYY-MM-DD, not in the future, not before 1900.
export function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return false;
  const y = d.getUTCFullYear();
  if (y < 1900) return false;
  return d.getTime() <= Date.now() + 24 * 3600 * 1000;
}

export function validEmail(s) {
  return s.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(s);
}
