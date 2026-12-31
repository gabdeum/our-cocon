# Launch gaps: what exists, what's missing

Audit of the code on `main` (f050554, 2026-12-03) against the 22 launch requirements. The draft specs in `~/Downloads/cocon-launch-handoff-20261203/` (R1–R10) were read as a checklist; where they disagree with the code, the code wins and the clash is listed in section 2.

## 1. Requirement by requirement

### A. MCP server and sign-in

| # | Status | Notes |
| --- | --- | --- |
| 1 | **Done** | Prod `mcp.ourcocon.com` and staging `mcp-staging.ourcocon.com`, each against its own Supabase (`infra/edge/Caddyfile`, `infra/app/compose.yml`, `apps/mcp/src/config.ts`). |
| 2 | **Done (091)** | `GET /health` exists (env + commit) but doesn't check the database (`apps/mcp/src/server.ts`). UptimeRobot is documented but set up by hand (`docs/operations.md` › Alerts); check that a monitor covers mcp. Container and disk alerts by email (`infra/bin/cocon-healthcheck`). **Missing:** error monitoring (no Sentry or similar; failures go only to `console.error`), and one structured log line per tool call. Today's logs already leave out family content: error codes only (`apps/mcp/src/tools.ts` `callTool`). **091:** `/health` checks Supabase Auth and PostgREST (503 when down); one JSON log line per tool call; unexpected errors in PostHog error tracking; UptimeRobot monitors with 2-failure alerts documented (Gabriel adds them). |
| 3 | **Done (091)** | 120 calls/min per member + 300/min per address, in memory (`apps/mcp/src/rate-limit.ts`, `server.ts`). No daily cap; the message doesn't match the draft. **091:** 2,000 tool calls per member per UTC day, as a tool error ("You've reached today's limit for AI assistants. It resets at midnight UTC."), tracked as `mcp_rate_limited`. |
| 4 | **Partly** | **Network:** Cloudflare sits in front and Caddy accepts only Cloudflare's IP addresses, so nothing filters Google's ranges at our end; Cloudflare's bot settings could still challenge them (Gabriel checks). **mTLS:** Cloudflare terminates TLS (the encrypted connection), so OpenAI's client certificate never reaches our server. Accepting it works already; *verifying* it needs a decision (section 2, D7). **Missing: zero-downtime deploys.** `cocon-deploy` runs `docker compose up -d`, which stops the old container before the new one answers, so there is a gap of a few seconds (`infra/bin/cocon-deploy`). |
| 5 | **Done (091)** | Supabase's own OAuth 2.1 server: authorization code + PKCE, Dynamic Client Registration on (`supabase/config.toml` `[auth.oauth_server]`, `infra/supabase/cocon.override.yml`). Protected-resource metadata on the MCP server (`apps/mcp/src/auth.ts`); authorization-server metadata through a Caddy rewrite. Supabase matches redirect URIs exactly. **Missing:** pre-registered clients with a secret for the ChatGPT and Gemini portals (none created, no script or doc). Client ID Metadata Documents aren't set up, and our Supabase Auth version may not support them: check. DCR already covers Claude and ChatGPT. **091:** `cocon-oauth-client <env> create|list|delete` makes confidential clients with a secret (Supabase Auth v2.196 on the servers supports them; tested end to end locally on v2.197). Client ID Metadata Documents: no sign Supabase Auth supports them (nothing in its changelog up to v2.199), so not turned on; DCR covers Claude and ChatGPT. |
| 6 | **Done, different words** | `/oauth/consent` (`apps/app/app/oauth/consent.tsx`, `components/account/OAuthConsent`) in the design system: "Let ChatGPT use Our Cocon?", Allow / "Don't allow", and it names an app whose return address doesn't match its name. The brief asks for "ChatGPT wants to use your Cocon" + Cancel: see D2. |
| 7 | **Done, different words** | Menu › AI assistants (`apps/app/app/settings/ai.tsx`, spec 025): lists the assistants with "Connected · used …", has a Manage sheet with **Disconnect**, and per-person "What AI can do" permissions. Disconnecting stops the assistant on its next call, because the MCP server checks the token with Supabase on every request (`auth.ts`). Every change is marked "Added by X via ChatGPT" (`packages/schemas/sources.ts`, `_assistant_for_redirects` in the migrations, `strings/en.ts`). |
| 8 | **Done** | Every tool has `title` and `annotations` (readOnly / destructive / idempotent / openWorld, true only for the tools that read shop pages, pictures or the film database, or change a list), set in one place from its `access` and `openWorld` (`apps/mcp/src/tools.ts` `listing`). All 5 deletes and removals are marked destructive. Descriptions are long and specific (spec 055). |
| 9 | **Done (091)** | No contract snapshot and no CI check (`.github/workflows/ci.yml`). **091:** `apps/mcp/contract.json`, CI step "MCP tool contract" against main's, `docs/mcp-release.md`. |

### B. Reviewers

| # | Status | Notes |
| --- | --- | --- |
| 10 | **Missing** | `supabase/seed.sql` ("The Demanges") is local only, with fixed content. Nothing seeds or resets a demo family on prod. |
| 11 | **Missing** | Sign-in is email link, Google and Apple only. No password sign-in, review-account flag, or exclusion from PostHog, check-ins or Founders' places. (There is no two-factor step, so nothing to remove there.) |

### C. App Store

| # | Status | Notes |
| --- | --- | --- |
| 12 | **Partly** | "Delete my account" exists in Settings › Family › Your account: an Edge Function `delete-account` → `delete_my_account()`. It signs out everywhere, revokes Sign in with Apple at Apple (spec 045 FR-009), and removes assistant grants with the user. **Gap:** the owner never sees "Delete my account", only "Delete family" (`components/settings/FamilySettings.tsx:375`), and the database refuses with `owner_must_delete_family`. An owner with other members has to make someone else owner first, and a last member has to delete the family, then find the account option. Apple's reviewers will likely be owners. |
| 13 | **Done on iPhone; relay mail missing** | Native Sign in with Apple (`expo-apple-authentication`, `usesAppleSignIn`, Edge Function `apple-sign-in`, spec 045). It is deliberately iPhone-only (045 FR-010; Apple only requires it in the app). **Missing:** our sending addresses (`no-reply@` and `hello@ourcocon.com`) are not registered with Apple's Private Email Relay. That's a portal step (Gabriel), plus a line in `docs/operations.md`. |
| 14 | **Partly** | Done: `ITSAppUsesNonExemptEncryption: false`, Sign in with Apple, `applinks:app.ourcocon.com`, Time Sensitive and push (expo-notifications) (`apps/app/app.json`). The icon comes from the Peapod logo already (`design/brand/logo-mark.svg` = the handoff's `peapod-logo.svg`). **Missing:** the privacy manifest. There's no `ios.privacyManifests` in app.json and no `PrivacyInfo.xcprivacy`. |
| 15 | **Done another way** | `pnpm release:ios` = EAS cloud build on the **free** plan + auto-submit to TestFlight (`package.json`, `docs/operations.md` › iPhone app). It costs nothing; the limit is a monthly build quota and queue waits. No `eas build --local` / Xcode fallback is documented. See D9. |
| 16 | **Missing** | No StoreKit, paywall, receipt checks or App Store notifications. The free period itself isn't enforced either: 088 saves the plan choice, and the "entitlements spec" (032-later **L175**) was never written. Numbers already decided are in `packages/schemas/plan.ts` (30 days, $3/month, founders up to 6 months). |
| 17 | **Missing** | Nothing in the repo. `docs/operations.md` describes the App Store Connect steps but holds no metadata, screenshots, privacy answers or review notes. |

### D. Website

| # | Status | Notes |
| --- | --- | --- |
| 18 | **Missing** | No site in the repo. `ourcocon.com` (the root domain) and `www` have no Caddy block. The Resend key is already sealed on the server (used by alerts and check-in emails), so the contact form can reuse it. |
| 19 | **Partly** | `apple-app-site-association` is served on **app.ourcocon.com**, as JSON with no redirect, and tested (`infra/web/nginx.conf`, `infra/tests/apple-app-site-association.test.ts`). Missing: `openai-apps-challenge` and `google-connected-apps`. Find out which host each platform checks: probably the MCP server's (see D8). |
| 20 | **Missing** | Comes with the site. Note that the web app is `app.ourcocon.com`, not `my.` (D1). The connection address is `https://mcp.ourcocon.com/mcp`. |
| 21 | **Missing** | Comes with the site. |

### E. Listing material

| # | Status | Notes |
| --- | --- | --- |
| 22 | **Missing** | No `listings/` folder. Existing material to reuse: the connection steps per assistant (`strings/en.ts` › `aiConnections.steps`, checked 2026-10-26; 032-later L68 says to re-check them before launch) and the server instructions (`apps/mcp/src/server.ts`). |

**Summary:** the MCP server, OAuth, consent, AI assistants settings, tool annotations, Apple sign-in, account deletion and most iOS config exist. The big missing pieces are subscriptions (with the free-period rules under them), the website, the reviewer demo family, the listing kit, and the contract check. The rest is small hardening.

## 2. Conflicts and decisions I need from you

| # | Topic | Code today | Brief / drafts | My recommendation |
| --- | --- | --- | --- | --- |
| D1 | Web app address | `app.ourcocon.com` everywhere: sign-in emails, Universal Links, OAuth consent, `eas.json`, the AASA file | `my.ourcocon.com` | **Keep `app.`** Moving it would break sign-in links, links that open the iPhone app, and the consent page address. |
| D2 | Wording for assistants | "Connect", "Disconnect", "Let X use Our Cocon?", "Don't allow", "Menu › AI assistants" | "Link", "Unlink", "X wants to use your Cocon", "Cancel"; the website must never say "connect" | Pick one set for the app, site and listings. The brief's words are friendlier, but changing the app means new copy in 3 languages plus a new build of the screens (an update is enough). **Your call.** |
| D3 | Rate limits | 120/min per member, 300/min per address, no daily cap | 60/min, 2,000/day | Keep 120/min (assistants chain calls); add 2,000/day if you want a ceiling. |
| D4 | Refresh tokens | 1 h access tokens with rotation; no time limit on refresh tokens | Refresh tokens last 60 days | **Skip.** Supabase's session limit applies to app sign-ins too, so families would be signed out of the app. |
| D5 | Account deletion | Deletes at once; no typed confirmation | 7-day grace, type DELETE, `pending_deletion`, 2 emails | Keep immediate deletion (Apple accepts it, and it's simpler). **Only fix the owner path:** the owner sees "Delete my account". If others are in the Cocon, it hands ownership to the member who joined first (or asks who); if they're the last member, it deletes the Cocon too, with the draft's copy. |
| D6 | Apple on the web, account linking, Apple's server notifications | iPhone only (decided in 045) | Web too, Settings linking, consent-revoked handling | **Keep iPhone only**; register the relay addresses (requirement 13). |
| D7 | OpenAI mTLS | Cloudflare terminates TLS | "Accept and verify" the client certificate | Accepting already works. Verifying would need Cloudflare's mutual TLS with OpenAI's certificate authority (likely a paid plan), or taking `mcp.` off Cloudflare. **Do nothing unless OpenAI's review requires it**; I'll confirm in their docs when building. |
| D8 | Domain verification files | — | On the website (`ourcocon.com/.well-known/…`) | Serve them on **both** `ourcocon.com` and `mcp.ourcocon.com`; a few lines in the MCP server, set from env. |
| D9 | iPhone builds | EAS cloud, free plan | Xcode archive or `eas build --local` | Keep EAS free as the main path; document `eas build --local` as the fallback (it needs Xcode, and this Mac has 8 GB). Also check the **EAS Update** free plan's monthly-user limit before launch. |
| D10 | After the free period | Nothing enforced | Read-only; no web payments; StoreKit only | Needs your yes on three points: (a) read-only rather than locked; (b) web-only families can only subscribe from an iPhone at launch, so an Android/web-only family stays read-only; (c) self-built receipt checks vs RevenueCat. I'd pick **(a) read-only, (b) accept for launch, (c) self-built** (App Store Server API + notifications in one Edge Function). |
| D11 | Reviewer sign-in | — | Password, only for flagged accounts | Agree. It uses Supabase's own password sign-in, refused for every account not flagged as a review account. The field shows only after a review email is typed. The demo family must not take a Founders' place or count in the 100. |
| D12 | Draft file paths | — | `mcp/contract.json`, `scripts/seed-review-family.ts` | `apps/mcp/contract.json`; the reset runs nightly on the server with a systemd timer, like `cocon-purge`. |
| D13 | Error monitoring | — | "Error monitoring" | **PostHog error tracking** (already used, no new service), with messages stripped of family content. Sentry's free plan is the alternative. |
| D14 | Spec numbers | Highest is 089 | R1–R10 | New specs take 090 onward (mapping in section 3). The drafts are merged where the code already covers part of them. |

**Steps only you can do (no code), some with long lead times:**
- **App Store Connect (before building 095):** sign the Paid Applications agreement and fill in banking and tax details. In-app purchase can't be tested before this, and it can take days. Join the Small Business Program (15% fee).
- **Apple Developer:** register `ourcocon.com` and its sending addresses with the Private Email Relay.
- **Cloudflare:** make sure Bot Fight Mode / Super Bot Fight Mode doesn't challenge `mcp.` (ChatGPT, Claude and Google's agents), and add the rate-limit rule (032-later L2).
- **UptimeRobot:** add a monitor on `https://mcp.ourcocon.com/health`.
- **Privacy policy:** add the feature-use line (032-later L174) and get the lawyer's review. Fill in the site's placeholders: legal name, address, region, minimum age, country.

## 3. Decided (Gabriel, 2026-12-03)

- **D1:** the web app stays at `app.ourcocon.com`; the website is `ourcocon.com` (and `www.` redirects to it).
- **D2:** keep the app's wording ("Connect", "Disconnect", "Let X use Our Cocon?"). The directories don't care about the wording; they only need the consent page to name the app and offer a way to refuse, which it does. The website and listings may say "link your AI assistant"; that's fine next to "Connect" in the app.
- **D5:** delete at once; fix only the owner and last-member path.
- **D10:** the subscription (095) ships **before the App Store submission**, so the app launches with it. Purchase only in the iPhone app (web and Android point to it); read-only after the free time; self-built checks. The Plan step's copy stays.
- **D3, D4, D6–D9, D11–D14:** as recommended in section 2.

## 4. Specs, bundled

Ten drafts become **six launch specs**. Bundling rule: same area of the code, same reviewer, one PR each.

| Order | Spec | Scope | Depends on | Merges |
| --- | --- | --- | --- | --- |
| 1 | **090 Website** | `apps/site`: static pages from `OC-Web-*.dc.html` in a small nginx image, deployed with the others. Caddy blocks for `ourcocon.com` + `www`. Contact form → new public Edge Function `contact` (Resend to hello@, reply-to, honeypot, a limit per address). Privacy and Terms in Markdown. Build check that fails on `[PLACEHOLDER]` text. Cookieless PostHog. Links to the App Store (once it exists), `app.ourcocon.com` and `https://mcp.ourcocon.com/mcp`. | — | R5 |
| 2 | **091 MCP server ready for directories** | All in `apps/mcp` and `infra`, each part small. **Running:** `/health` also checks the database; one JSON log line per tool call (never arguments); PostHog error tracking; 2,000/day cap; deploys without a gap (new container up and healthy before the old one stops). **Verification:** OpenAI and Google files on `mcp.` (and on the site through 090). **Sign-in:** script + doc to create pre-registered clients with a secret for the ChatGPT and Gemini portals; Client ID Metadata Documents if our Supabase supports them. **Contract:** `apps/mcp/contract.json`, a CI step that blocks breaking changes, `docs/mcp-release.md`. | — | R1, R2, R3 |
| 3 | **092 App Store readiness** | All in `apps/app`, released in one iPhone build. **Owner account deletion** (D5): hand ownership over, or delete the Cocon with the last member. **Privacy manifest** (`ios.privacyManifests`). **Docs:** Apple's Private Email Relay registration and the `eas build --local` fallback. | — | R6, R8 (technical part) |
| 4 | **093 Reviewer demo family** | Review-account flag; password sign-in only for flagged accounts (field shown only after a review email). Demo family seed/reset with relative dates, nightly on prod by a systemd timer. Review accounts left out of PostHog, check-ins and Founders' places. Separate from 092 because it touches sign-in and prod data (its own security review). | — | R4 |
| 5 | **095 Free period and subscription** | 032-later L175 (free time computed from the Cocon's start, founders' earned months, the 5-day reminder, read-only after the free time, enforced in the database) **and** in-app purchase (StoreKit, server checks, App Store notifications, Settings › Plan, paywall, Restore). One spec, since one is useless without the other. Needs the Paid Applications agreement and a new build. | 090, 092, 093 | R9 |
| 6 | **094 Store and directory listings** | `listings/` for every store, mostly text: `app-store/` (metadata within limits, privacy answers, age rating, review notes, screenshots taken from the demo family), shared copy, ChatGPT prompts (5 positive, 3 negative), ≥3 Gemini `@Our Cocon` prompts, Claude and Gemini portal answers, `reviewer-access.md`, the ChatGPT plugin package and its zip script, icons, and a check script (lengths, tools exist in `contract.json`). | 090, 091, 093, 095 | R8 (metadata part), R10 |

Parallel tracks: 090, 091, 092 and 093 don't depend on each other; 095 needs 090 (Terms URL), 092 and 093; 094 comes last because it quotes all of them. The App Store submission waits for 095. Security review (CLAUDE.md) for 090 (public contact endpoint), 091, 092 (account deletion) and 093.

Written 2026-12-03: `specs/090-website` to `specs/095-free-period-subscription`, rows 88–93 in `specs/README.md`.
