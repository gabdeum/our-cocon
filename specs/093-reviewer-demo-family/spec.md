# Feature Specification: 093 — Reviewer demo families

**Status**: Built · **Depends on**: 003 (sign-in), 023 (`password_attempt_hook`, `access_token_hook`), 033, 035, 056 (content to seed), 079–083 (analytics and check-ins to leave out), 080/088 (Founders' places)
**Input**: Apple, OpenAI, Anthropic and Google reviewers need an account full of realistic content that they can sign in to without reading an inbox (magic links don't work for them) and without two-factor (`specs/LAUNCH-GAPS.md`, requirements 10–11).
**Design**: `design/ui/OC-Welcome.md` (Sign in); no new screen. The password field is described here.

## User Scenarios & Testing

### User Story 1 — A reviewer signs in (P1)
**Given** the Apple reviewer opens the app, **When** they type `review-apple@ourcocon.com`, **Then** a password field appears under the email; with the password from the review notes they're signed in to "The Martins" in under 30 seconds.

### User Story 2 — Fresh content every day (P1)
**Given** a reviewer deleted recipes and ticked groceries yesterday, **When** they sign in today, **Then** the family is back to its full content, with plans and reminders around today's date.

### User Story 3 — A reviewer links their assistant (P1)
**Given** the OpenAI reviewer adds the connection in ChatGPT, **When** the consent page asks them to sign in, **Then** the same email + password works there, and after the nightly reset the link still works.

### Edge cases
- A real person types their email: no password field ever appears; the email link flow is unchanged.
- Someone forces a password sign-in for a real account through the API: refused, like today (`password_attempt_hook`).
- Wrong password: "That password doesn't match. Check it and try again."
- Two reviewers from the same platform at once: they share that platform's family (accepted). Different platforms never see each other's changes.
- A reviewer's assistant links survive the reset (grants aren't touched).

## Requirements

- **FR-001 Review accounts**: an account is a review account when its `raw_app_meta_data.review` is `true` (only the service role can set it). `access_token_hook` adds a `review: true` claim to its tokens (app and assistant).
- **FR-002 Password sign-in for review accounts only**: `password_attempt_hook` allows a password only for review accounts and keeps refusing everyone else. Passwords are set by the seed script from a sealed server secret (`<env>-review-password`), never committed or logged.
- **FR-003 Sign-in screen**: when the typed email matches the review list (`review-*@ourcocon.com`, checked in `apps/app/lib/auth.ts`), a password TextField appears under the email and the button reads "Sign in". Same on the OAuth consent page's sign-in. Nothing else changes for real users.
- **FR-004 Four demo families**, one per platform (Apple, OpenAI, Anthropic, Google), each "The Martins" with the same content: Camille (owner, the review login `review-<platform>@ourcocon.com`), Alex (an account, no login shared), Léa (without the app, taken by Camille). Past onboarding, in Europe/Paris, US store profile, English. Complimentary (095 FR-002), so they never go read-only.
- **FR-005 Content**, dates relative to the day of the reset, in the family's time zone. 8 recipes with catalog ingredients (2 with variants, 1 with step photos from `supabase/seed` assets). 15 grocery items across aisles (3 ticked). 12 family plans over the next 14 days (1 weekly repeating, 1 of Alex's private, 1 surprise (kept from Alex: only someone with the app can have one kept from them)). 6 reminders (1 overdue, 1 repeating on Fridays). A few activity entries "via ChatGPT" so the feed isn't empty.
- **FR-006 Nightly reset**: `scripts/review-families.ts` creates the accounts and families when missing and otherwise replaces their content (recipes, groceries, events, reminders, activity) without touching the accounts, their sessions or assistant grants. It runs at 04:00 UTC through a systemd timer `cocon-review@prod` (like `cocon-purge@`), with the alert on failure. It runs on staging too.
- **FR-007 Left out of everything else**: the app's and the MCP server's trackers send nothing for a `review` token. Review families never get check-ins or check-in emails, never take or count toward a Founders' place, and are left out of the admin results (083).
- **FR-008 Access text**: `listings/reviewer-access.md` (the folder starts here; 094 fills the rest): the step-by-step text pasted into each portal, with the email per platform and "Password: in the review notes field" (the password itself goes only into the portals).
- **FR-009 Example recipe** (added with Gabriel while planning): when the person who made a family finishes onboarding for the first time, the family gets Gabriel's "Creamy Gochujang Pasta with Fennel Sausage" (`_example_recipe()`), with nothing in the activity feed or usage. The review families have it too.

## Success Criteria
- **SC-001**: A fresh browser signs in as a reviewer in under 30 seconds with no email access.
- **SC-002**: Database tests: password sign-in refused for a normal account that has a password set; allowed for a review account.
- **SC-003**: After a reset, `list_events` for the next 14 days returns 12 plans and `list_reminders` shows one overdue.
- **SC-004**: No PostHog event carries a review user id (test with the tracker).

## Tracking (PostHog)
None: review accounts are left out (FR-007).

## Warnings and errors
- Wrong password: "That password doesn't match. Check it and try again." (3 languages).

## Needs your attention
- Seal the password once per environment: `sudo cocon-secrets ask staging-review-password "Review password"`, and the same with `prod-` (docs/operations.md › Secrets has the line; 032-later L204).
- The example recipe's description says "Gabriel’s favorite pasta" in every new family: change `_example_recipe()` if you'd rather it didn't name you.
- The four review emails don't need a mailbox; if you'd like replies from reviewers, point them at hello@ in Cloudflare Email Routing.
- Security review (done 2026-12-03): fixed the guessable demo ids (now salted with a secret seed), made review families explicit (`review_families`, so a real family a review account joins never counts), and the reset now also clears share links, invites and the family's settings. Accepted, for you to confirm: one password serves all four accounts (an Apple reviewer could sign in to the OpenAI demo, which holds only demo data; 032-later L206), and someone holding a review account can change its password, which the next nightly reset puts back.

## Changelog
- 2026-12-03: Ready. From the launch handoff (draft R4). Decided with Gabriel: password sign-in only for flagged accounts. Default chosen here: one demo family per platform, so reviewers don't see each other's changes.
- 2026-12-03: Built. Password sign-in for review accounts only (`password_attempt_hook`, `review` claim from `access_token_hook`), the password field on Sign in and Approve access, four demo families reset nightly by `cocon-review@<env>` (04:00 UTC) through `reset_review_family`, review accounts left out of PostHog (app tracker `pause`, MCP `analyticsFor`), usage, check-ins, Founders' places and the check-in results. Deviations: the surprise is kept from Alex, not Léa (only someone with the app can have a surprise kept from them, spec 043); "12 plans" are 12 events (the weekly one shows twice in 14 days); Alex logs in as `review-<platform>-alex@ourcocon.com` with no password; the password is sealed per environment (`<env>-review-password`); the reset sets the password only when it changed, since setting one signs the person out everywhere; no step photos yet (none in the repo, 032-later L205); "complimentary" waits for 095 (L203). Added with Gabriel while planning: every new family's creator finds Gabriel's "Creamy Gochujang Pasta with Fennel Sausage" when they finish onboarding (`set_onboarding_step`), with nothing in the activity feed; the review families have it too.
- 2026-12-03: Security review fixes: demo ids salted with a secret seed (`review_seed`), review families recorded explicitly (`review_families`), and the reset also clears share links, invites, family ingredient corrections and members' recipe and calendar settings.
