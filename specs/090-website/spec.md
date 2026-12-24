# Feature Specification: 090 — Website (ourcocon.com)

**Status**: Ready · **Depends on**: 001 (servers, deploys, Caddy), 045/054 (the `apple-app-site-association` file stays on `app.`), 083 (Resend on the server)
**Input**: Every AI directory and the App Store need public home, support, contact, privacy and terms pages, and two directories check files under `/.well-known/` (`specs/LAUNCH-GAPS.md`, requirements 18–21).
**Design**: `design/screens/OC-Web-*.dc.html` (7 files); `design/ui/web-site.md` § 1.

## User Scenarios & Testing

### User Story 1 — A family finds out what Our Cocon is (P1)
**Given** someone opens `https://ourcocon.com` on a phone, **Then** they see the home page from `OC-Web-Home`, laid out for 320 px without sideways scrolling, and "Use it on the web" opens `https://app.ourcocon.com`.

### User Story 2 — Link an assistant from the support page (P1)
**Given** `/support#connect`, **When** Alex taps "Copy" in "Any other assistant", **Then** `https://mcp.ourcocon.com/mcp` is copied and the button reads "Copied ✓".

### User Story 3 — Write to us (P1)
**Given** `/contact`, **When** Eva fills in her email and a message and sends, **Then** the form is replaced by "Thanks! We'll get back to you within two working days." and hello@ourcocon.com receives the message with Eva's address as reply-to.

### User Story 4 — A directory verifies the domain (P1)
**Given** the OpenAI and Google tokens are set, **When** each portal fetches its `/.well-known/` file, **Then** it gets 200, no redirect, the right content type.

### Edge cases
- `https://www.ourcocon.com/…` redirects (301) to `https://ourcocon.com/…`. The `.well-known` files are only checked on the apex, so the redirect doesn't matter to them.
- No App Store link set yet: the App Store button reads "Coming soon to the App Store" and isn't a link (UI doc).
- A bot fills the hidden honeypot field: the endpoint answers as if it sent and sends nothing.
- More than 5 messages an hour from one address: "Your message didn't send. Try again, or email hello@ourcocon.com." (no hint that it's a limit).
- A verification token isn't set: that file answers 404, not an empty 200.
- JavaScript off: every page reads fine; the contact form shows the mailto address instead of sending.

## Requirements

- **FR-001 Pages**: `/`, `/support`, `/contact`, `/privacy`, `/terms` and a 404 page, built from the design files with the shared header and footer. Static HTML and CSS, no client framework: `apps/site` with a small Node build script that assembles the pages from partials and renders the Markdown legal pages. CSS uses the design system tokens (the CSS variables `pnpm theme` can generate, or a generated stylesheet from `tokens.json`); no hard-coded values that have a token. Fonts self-hosted (Nunito, as the app).
- **FR-002 Responsive**: 320 px to wide desktop with the UI doc's layout rules. Lighthouse mobile ≥ 95 for performance and accessibility.
- **FR-003 Hosting**: a `site` image (nginx, like `web`) built in CI and deployed by `cocon-deploy` with the others, for staging and prod. Caddy: `ourcocon.com` → `prod-site`, `www.ourcocon.com` → 301 to the apex, staging at `www-staging.ourcocon.com`. Gabriel adds the Cloudflare DNS records (proxied) and checks the origin certificate covers the apex and `www` (docs/operations.md gets the steps). Staging pages carry `noindex`.
- **FR-004 `.well-known`**: `openai-apps-challenge` (text/plain) and `google-connected-apps` (application/json) on the apex, from env values set per environment (`OPENAI_APPS_CHALLENGE`, `GOOGLE_CONNECTED_APPS`, written into the container like `web`'s `config.js`). 200, no redirect, no Cloudflare challenge. The MCP server serves the same two (spec 091 FR-005), so either host the portal checks passes. `apple-app-site-association` stays on `app.ourcocon.com` only: the app's associated domain is `app.` (no change).
- **FR-005 Links**: the App Store URL comes from config (`APP_STORE_URL`, empty until the app is live; UI doc state). "Use it on the web" → `https://app.ourcocon.com`. "Get the app" scrolls to `#download`. Support shows the connection address with a Copy button.
- **FR-006 Legal pages in Markdown**: `apps/site/content/privacy.md` and `terms.md` hold the body; the page frame and summary card come from the design. Privacy includes the feature-use line (032-later L174).
- **FR-007 Placeholder check**: `pnpm --dir apps/site check` lists every `[UPPER CASE]` placeholder left in the built pages. CI prints them as a warning; the Release workflow (prod) fails while any remain.
- **FR-008 Contact form**: posts JSON to a new public Edge Function `contact` (`supabase/functions/contact`), opened in Caddy's `(api)` list. It checks the input with a shared Zod schema (`packages/schemas`: email, topic from the form's list, message 1–5,000 characters), the honeypot, and a limit of 5 per hour per address. The limit uses a new service-role-only table holding a salted hash of the address and the time, purged after a day: use the `add-table` skill. Sends through Resend from `hello@ourcocon.com` to `hello@ourcocon.com`, subject "Contact: {topic}", reply-to the sender. CORS allows only `https://ourcocon.com` (and the staging host on staging). The function gets `RESEND_API_KEY` the way the Apple key reaches functions (provision.sh). The message is never stored or logged.
- **FR-009 Analytics**: PostHog in cookieless mode (memory persistence, no cookies or local storage), so no cookie banner. Events below, added to `packages/schemas/analytics.ts`; a test checks the site's event names exist there.
- **FR-010 Favicon and share image** from `design/brand/logo-mark.svg`; Open Graph title, description and image on every page.
- **FR-011 Language**: English only at launch.

## Success Criteria
- **SC-001**: The five pages return 200 over HTTPS on prod; `www` redirects; both `.well-known` files return 200 with no redirect (`curl -I`).
- **SC-002**: A contact message reaches hello@ourcocon.com within a minute, with reply-to set.
- **SC-003**: The prod release fails while a placeholder remains (test with one left in).
- **SC-004**: Lighthouse mobile ≥ 95 performance and accessibility on `/` and `/support`.

## Tracking (PostHog, cookieless)
| Event | Properties | When |
| --- | --- | --- |
| `site_cta_clicked` | `cta` (app_store / web / connect_assistant / get_the_app), `page` | A main button is clicked |
| `site_contact_sent` | `topic` | The endpoint confirmed sending |

## Warnings and errors
- Missing email: "Add your email so we can reply." Missing message: "Write a short message first."
- Send failed, or limited: "Your message didn't send. Try again, or email hello@ourcocon.com."

## Needs your attention
- Placeholders filled on 2026-12-03 (Gabriel: operator name and Brooklyn address, 1 month free then $3, last updated December 7, 2026, minimum age 13, 30 days, New York law, servers in Germany). Have Privacy and Terms reviewed by a lawyer before the prod release, and move the "Last updated" date if they go live later.
- Set `APP_STORE_URL` once the app is live (a config change and a redeploy, no code).
- Paste the OpenAI and Google tokens when each portal gives them (docs/operations.md › Secrets gets the steps).
- Security review: the public `contact` endpoint.
- **Set up the hello@ mailbox before the prod release** (docs/operations.md › After the first deploy, step 8: Cloudflare Email Routing to your inbox, Gmail "Send mail as" through Resend). Until then contact messages and server alerts are sent to hello@ourcocon.com but nobody receives them.
- **Check the two privacy policy additions** (design/ui/web-site.md § 1): the feature-use line (L174) and PostHog in "Who we share it with". The app and the site send events to PostHog, which the designed policy didn't name.
- **PostHog keeps visitors' IP addresses** unless told not to. For the site to be truly anonymous, turn on PostHog → the prod and staging projects → Settings → "Discard client IP data" (it applies to the app's events too).
- After merging, create a second Resend API key for the contact form (docs/operations.md › Run the setup), then run `infra/bootstrap-from-laptop.sh <server-ip>` (server scripts v15; it asks for that key), add the DNS records and the Cloudflare skip (docs/operations.md › After the first deploy, step 7) and make the `our-cocon-site` package public.

## Changelog
- 2026-12-24: The footer carries Trakt's credit line (spec 112 FR-013).
- 2026-12-03: Shipped. `apps/site` (static pages from partials and Markdown, tokens.css generated by `pnpm theme`, self-hosted Nunito, two small scripts), the `site` image (nginx) deployed by `cocon-deploy`, Caddy hosts (apex, www → 301, www-staging), the `contact` function with the `contact_attempts` limit table and the nightly purge, the placeholder check in CI and the Release. Deviations: the contact schema is written with `zod/mini` (the contact page bundles it: 20 KB instead of 456 KB with full zod), and copied into `supabase/functions/_shared` by `scripts/function-schemas.mjs` (functions can't import packages; a test keeps the copy in step). The function's origin variable is `CONTACT_SITE_ORIGIN`, not `SITE_URL` (Supabase's own setting for Auth). The gateway (Kong) answers CORS with `*`, so on the servers Caddy answers the contact preflight and names only the website; locally CORS stays open, and the function itself refuses any other Origin (403). The App Store button lines are kept or dropped when the container starts (`<!--store:…-->`), so pages read right without JavaScript. Share image: the square app icon until a 1200×630 one is drawn. Lighthouse (SC-004) is checked by hand on staging. Did 032-later L174. After the security review: beyond FR-008's 5 an hour per address, the form also allows 10 an hour per visitor IP (Caddy passes Cloudflare's client IP; stored hashed) and 50 an hour in all, has its own sending-only Resend key (`contact-resend-api-key`, asked by the setup) so a flood can't stop sign-in emails, bodies stop at 16 KB in Caddy, and the site's CSP names only Supabase and PostHog. `contact_attempts` has no `family_id` on purpose: it holds a signed-out visitor's hashes, not family data. The footer's text links send no `site_cta_clicked` (only the main buttons do).
- 2026-12-03: Ready. From the launch handoff (draft R5), cut to what the repo lacks (`specs/LAUNCH-GAPS.md`). Decided with Gabriel: web app stays at `app.ourcocon.com`; site at `ourcocon.com`.
