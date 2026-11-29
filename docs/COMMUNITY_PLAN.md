# psykter.net community build: plan

Status: **local draft on branch `community-experiences`**. Nothing is pushed, deployed or created in Cloudflare yet.
Scope: **psykter.net only** (the `psykters-nebula` Pages project). Nothing here touches psykter.us or psykter.space.

Goal: followers can reach other like-minded people and share their accounts through a **private, moderated, Cloudflare-native** community on psykter.net, and the whole site is redesigned around it.

---

## 1. What was built

| Area | What |
|---|---|
| Public pages | `/` (new home), `/share`, `/experiences`, `/orbwatch`, `/stories`, `/gallery`, `/about`, `/guidelines`, `/privacy`, `/terms`, `404` |
| API (Pages Functions + D1) | `POST /api/submissions`, `GET /api/experiences`, `POST /api/reports`, `GET /api/config` |
| Moderation | `/admin` + `/api/admin/*` (approve, decline, unpublish, delete, reports queue), gated by **Cloudflare Access** (and re-verified in code) |
| Design system | `css/site.css`, shared nav/footer in `js/navbar.js` (cache version bumped `?v=3` → `?v=4` on every page) |
| Safety | Turnstile, honeypot, per-visitor rate limits, HTML stripping, PII rejection, fuzzed location, auto-hide on reports, CSP |

## 2. Architecture

```
Browser ──► Cloudflare Pages (static HTML/CSS/JS, free & unlimited)
   │
   └──► /api/* and /admin*  ──► Pages Functions (Workers runtime)
                                   ├─ Turnstile siteverify  (server-side bot check)
                                   ├─ D1 database  "psykter-community"  (binding DB)
                                   └─ Cloudflare Access JWT check (moderation routes only)
```

- `_routes.json` makes Functions run **only** for `/api/*` and `/admin*`; everything else is plain static hosting.
- No third-party services beyond Cloudflare. Fonts are self-hosted (Space Grotesk), Tailwind CDN is gone from every rebuilt page.
- Legacy story pages (`/templates/*`, `/play/aid.html`) keep their own markup (and Tailwind CDN) but now get the new nav/footer from `navbar.js`.

## 3. Data model (`migrations/0001_community.sql`)

- **experiences**: `id`, `status` (`pending` default → `approved` / `rejected` / `flagged`), `title`, `story`, `event_date`, `category` (`lights|craft|encounter|other`), `location_label` (free text, city level), `lat_cell`/`lon_cell` (0.25° grid, about 25-28 km, never raw), `display_name` (optional handle), `contact_email` (optional, **private**), `delete_code_hash` (SHA-256 of the member's one-time delete code; the code itself is never stored), `consent_version`, `published_at`, `moderated_at`, `moderator_note`.
- **reports**: `experience_id`, `reason`, `details`, `reporter_hash` (daily-rotating salted hash, used only to de-duplicate; set to NULL after 30 days), `status` (`open|actioned|dismissed`). Unique per (experience, reporter_hash).
- **rate_limits**: salted-hash counters with expiry (hours to a day), purged opportunistically. **maintenance**: remembers when the purge last ran.
- No IP addresses, user agents or exact coordinates are stored anywhere.

## 4. Privacy and safety choices

| Risk | Choice |
|---|---|
| Bots / spam | Turnstile verified server-side before any DB work; hidden honeypot field; ≤3 submissions/hour and ≤6/day per visitor hash; ≤1 link, no emails/phones in text |
| Doxxing / precise location | Text is scanned: emails, phone numbers, street addresses and 3-decimal coordinates are **rejected**. Optional "use my approximate location" rounds to 0.25° (about 25 km) **on the device**, and the server snaps again, then discards the raw value. Only a place label + a grid cell are kept |
| IP privacy | Raw IP is never stored. `sha256(scope + UTC-date + HASH_SALT + ip)`: changes every day, can't be reversed without the secret. Visitor IP is not forwarded to Turnstile |
| XSS / injection | HTML tags stripped server-side; every page renders user text with `textContent` (no `innerHTML` with data); strict CSP (no inline scripts/styles) on all rebuilt pages; D1 queries are parameterised; LIKE wildcards escaped |
| CSRF on moderation | JSON-only + same-origin `Origin` check on all POSTs; Access cookie alone can't be abused by a cross-site form |
| Moderation bypass | Access app **and** in-code verification of the `Cf-Access-Jwt-Assertion` (RS256 signature, `aud`, `iss`, `exp`). Fails **closed** (503 if Access isn't configured). Local-only bypass requires `ADMIN_DEV_BYPASS=1` **and** hostname `localhost` |
| Harmful posts that slip through | Public "Report" button. `personal_info`/`illegal` reports hide the post immediately; any 3 distinct reports hide it; moderator restores or removes |
| Minors | 18+ checkbox required (server-enforced) and stated in the guidelines/terms/privacy |
| Consent | Three required checkboxes: 18+, guidelines/terms/privacy, "I understand it will be public". Stored `consent_version` ties each post to the wording it accepted |
| Contact email | Optional, never returned by any public endpoint (tested), visible only in `/admin` |

## 5. Moderation workflow

1. Submission arrives as **pending** (nothing public).
2. The owner opens `https://psykter.net/admin` (Cloudflare Access login), reviews **Pending**.
3. **Approve** → appears in `/experiences` (cached ≤60 s in browsers). **Decline** keeps it privately (delete after ~90 days per the draft privacy policy, or **Delete forever** now).
4. Reader reports show under **Open reports** / **Flagged**. **Restore (approve)** or **Unpublish**.
5. Takedown requests by email (`findme@psykter.net`): find the post in Approved → Unpublish or Delete forever.
Daily effort estimate at low volume: a few minutes. Optional later: an email/Telegram ping via a Worker when something is pending.

### Privacy defaults (compliance pass)
- **Pre-moderation and 18+** stay on: every post is `pending` until approved; the 18+ checkbox is server-enforced.
- **Location**: 0.25° grid (about 25-28 km, tighter at high latitudes). Constants: `functions/_lib/privacy.js` (`GRID_DEG`/`GRID_STEPS`) and the `* 4` rounding in `js/share.js`. Existing 0.1° data does not exist yet (nothing deployed).
- **IPs**: raw IPs are never written to the database or logs by our code. The only things derived from an IP are `sha256(scope | UTC-date | HASH_SALT | ip)` keys in `rate_limits` (expire within about a day, deleted by the purge) and `reports.reporter_hash` (set to NULL after 30 days). Because the date is in the hash, values can't be linked across days. The visitor IP is not forwarded to Turnstile. (Cloudflare itself still sees IPs as the host; that is covered in `/privacy`.) `scripts/test-purge.mjs` asserts no dotted-quad IP exists in any table.
- **Retention**: declined/unpublished posts are deleted 90 days after the decision; resolved reports 90 days after resolution; visitor hashes 30 days (report hashes) or about 1 day (rate limits). Posts a member deletes (delete code) or the moderator deletes are removed **immediately** (hard delete; stricter than 90 days). Approved posts stay until deleted. Pending posts are not auto-deleted (decision below).
- **How the purge runs** (Pages Functions have no cron): `functions/_lib/purge.js` runs (a) every time the moderator loads `/admin` (forced), and (b) on about 10% of submissions, at most once an hour (`maintenance.last_purge`). If nobody visits, nothing is purged, which is acceptable at low volume but means deletion can lag.
- **Optional Cron Worker alternative**: `docs/cron-purge/` contains a ready-made daily Worker (same SQL, `crons = ["17 3 * * *"]`, same D1 binding). Deploying it creates a new Worker (`wrangler deploy` from that folder), so it needs approval. If you adopt it you can remove the opportunistic calls.
- **Member deletion**: after a successful submission the browser shows a one-time code (`XXXXX-XXXXX-XXXXX-XXXXX`, 100 bits). Only its SHA-256 hash is stored. `/delete` calls `POST /api/delete {code}`, which hard-deletes the post and its reports (8 attempts per hour per visitor hash). **Email-based requests**: anyone who lost the code emails `findme@psykter.net` with the title/handle/date; the moderator confirms a detail only the author would know, then uses `/admin` → Approved/Pending/Declined → **Delete forever**.
- **Personal identifiers of the site owner were removed** site-wide: real-name bylines → "By Psykter"; the story that named a real city was renamed *The Buried Craft, 1890* (file `templates/the-buried-craft-1890.html`, old URL redirects); city/state references and local file paths removed; a fictional character that shared the owner's surname was renamed. Git history still contains the old author names/emails (see decisions).

## 6. Cloudflare setup (what the owner has to approve and do)

Nothing below has been done. Each step creates/changes something in the owner's Cloudflare account, so each needs a go-ahead. All of it is **free tier** and only touches the **psykters-nebula** Pages project / psykter.net.

1. **Create the D1 database**
   ```bash
   npx wrangler d1 create psykter-community        # copy the printed database_id
   ```
   Put the id in `wrangler.toml` (`database_id`). Apply the schema:
   ```bash
   npx wrangler d1 migrations apply psykter-community --remote
   ```
2. **Create a Turnstile widget** (Dashboard → Turnstile → Add widget): name `psykter.net`, hostname `psykter.net` (add `www.psykter.net` if you fix the 522), mode *Managed*. Copy the **site key** into `wrangler.toml` (`TURNSTILE_SITE_KEY`) and keep the **secret key** for step 4.
3. **Create a Zero Trust (Access) application**: Zero Trust → Access → Applications → *Self-hosted*. Domain `psykter.net`, paths `admin` (and `/admin/*`) and `api/admin/*`. Policy *Allow*, include **only the owner's email** (one-time PIN login is fine and free for ≤50 users). Copy the **Application Audience (AUD) tag** and the **team domain** (`<team>.cloudflareaccess.com`) into `wrangler.toml` (`ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`).
4. **Set secrets** on the Pages project (Dashboard → Pages → psykters-nebula → Settings → Variables and Secrets, *Production*, type *Secret*), or `npx wrangler pages secret put NAME --project-name psykters-nebula`:
   - `TURNSTILE_SECRET_KEY` = the Turnstile secret
   - `HASH_SALT` = `openssl rand -hex 32` (never reuse the local one)
5. **Bindings**: with `wrangler.toml` in the repo, the D1 binding `DB` is read from the file on the next deploy. (If you prefer dashboard-managed settings instead, delete `wrangler.toml` and add the D1 binding `DB` plus the plain variables by hand.)
6. **Review and merge** the branch (`community-experiences` → `main`). Pages Git integration deploys automatically. Build command stays empty, output dir stays the repo root.
7. **Smoke test on production**: submit a test post from your phone → see it in `/admin` → approve → see it on `/experiences` → delete it.
8. **Before announcing**: have a lawyer review `/terms`, `/privacy`, `/guidelines` (marked *Draft, not legal advice*), fill the `[placeholders]`, decide the DMCA contact. Consider registering a DMCA agent with the US Copyright Office if you want the safe harbour.

Also decide: set a **Cloudflare WAF rate-limiting rule** on `/api/submissions` as a second layer (free plan allows 1 rule).

### Separate item needing approval: `www.psykter.net` returns 522
`www` has no working origin. Fix options (either is a Cloudflare change, so it needs approval):
- **Preferred**: Pages project → Custom domains → add `www.psykter.net` (Cloudflare creates/updates the CNAME to `psykters-nebula.pages.dev`), and then add a **Redirect Rule** `www.psykter.net/*` → `https://psykter.net/${1}` (301) so there is one canonical host.
- Or only a Redirect Rule (needs the `www` DNS record to exist and be proxied: a dummy proxied `A 192.0.2.1` works).
Not applied, not part of the branch.

## 7. Cost (free tier is enough)

| Piece | Free allowance | Expected use |
|---|---|---|
| Pages static hosting | unlimited requests/bandwidth | all pages |
| Pages Functions (Workers Free) | 100,000 requests/day, 10 ms CPU each | home page does 1 small API call per visit; `/experiences`, `/share`, admin add a few |
| D1 | 5 M rows read/day, 100 k rows written/day, 5 GB | thousands of posts ≈ KBs; indexed queries |
| Turnstile | free | per form view |
| Access | free ≤ 50 users | 1 user |
| Domain | already paid (Cloudflare Registrar, renews Apr 29, 2027) | n/a |

So **$0/month** until roughly 50k+ page views/day. If the Workers 100k/day cap is ever exceeded, Workers Paid is $5/month and removes it. (Source: Cloudflare pricing/limits docs, checked Nov 2026.)

## 8. Redesign: what changed

- **New look**: dark deep-space theme with a CSS starfield and drifting "orbs", Space Grotesk (self-hosted), gradient cyan→violet accent, big readable type, cards, mobile-first nav with a persistent **"Share yours"** button.
- **New structure**: Home · Experiences · Orbwatch · Stories · Gallery · About (+ Share button). Footer carries Guidelines, Privacy, Terms, YouTube **PSYKTER'S SPACE**, X **@AlienPsykter**, `findme@psykter.net`.
- **Removed**: `/missions` (fake "mission activity" stats and role-play) and `/crew` (a link hub) → both 301 to `/experiences` and `/stories`. The Alien Invasion Defense game moved onto Stories. The YouTube-clone profile header on the old home page, the animated JS starfield, the Tailwind CDN dependency on rebuilt pages, the old About "journey/Zentials/Ask Psykter/Nebula Project" interactive sections (condensed to a short About).
- **Kept as-is**: all 7 story pages, Orbwatch text, the gallery images, Eko7 (rebuilt without Tailwind; user text is now rendered safely), the arcade game.
- **Privacy/brand**: the old About page named a city and a human alias; the new About keeps the faceless "being, not a person" framing and omits them (**please confirm**).

## 9. Roadmap (phase 2 ideas)

1. **Notifications**: email/Telegram ping when a submission is pending (Worker + Email Routing/MailChannels or a webhook).
2. **Skywatch events**: scheduled community watch nights (date, region, a "going" counter, no accounts needed).
3. **Map**: a blurred heat-map of the grid cells (Leaflet + OSM tiles, or a static SVG) with category filters.
4. **Comments / "I saw it too" corroboration** (moderated, same safety stack): a lightweight "me too" counter first.
5. **Optional member profiles** via Cloudflare Access (Google/GitHub/OTP) or passkeys, only if members ask. Keep anonymous posting as the default.
6. **Media**: image/video attachments via R2 with EXIF stripping + moderation (adds cost/risk, so last).
7. **Newsletter/RSS** of newly approved accounts; "share" cards for X.
8. **Language**: Spanish version of the share form and guidelines.

## 10. Open decisions for the owner

1. **Age limit**: set to **18+** (safest). 13+ would need COPPA/GDPR-K work: parental-consent rules, different moderation. Not recommended.
2. **Location fuzz size**: now 0.25° (about 25-28 km), per the owner's request. Single constant in `functions/_lib/privacy.js` (+ the `* 4` rounding in `js/share.js`).
3. **Auto-publish vs pre-moderation**: built as pre-moderation for everything (recommended).
4. **Git history**: commits in the public repo carry the owner's real name and a personal email address (54 commits). Removing that needs a history rewrite + force-push (destructive; changes every commit id) and still would not remove forks/caches, so it was **not done**. A cheaper step is to switch GitHub's "Keep my email private" and set a new commit identity going forward. Also the fiction still contains the ship name "Lone Star Voyager" (not a place; left).
5. **About page**: confirm dropping the old lore sections and the city/alias.
6. **Contact address** for DMCA/removal: `findme@psykter.net` (placeholder per brief).
7. **Retention of pending posts**: declined posts are purged after 90 days automatically, but posts left *pending* forever are not. Suggest auto-deleting unreviewed posts after e.g. 180 days; say the word and it's one SQL line.
8. **Moving static files into `public/`** (then Pages output dir = `public`) would stop dev files (`migrations/`, `wrangler.toml`) being served; the repo is public anyway so there are no secrets, and this needs a Pages setting change, so it was not done.
9. Whether to keep **Eko7** (it still works; it calls Wikipedia from the visitor's browser).
