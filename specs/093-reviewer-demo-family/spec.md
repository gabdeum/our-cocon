# Feature Specification: 093 — Reviewer demo families

**Status**: Ready · **Depends on**: 003 (sign-in), 023 (`password_attempt_hook`, `access_token_hook`), 033, 035, 056 (content to seed), 079–083 (analytics and check-ins to leave out), 080/088 (Founders' places)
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
- **FR-002 Password sign-in for review accounts only**: `password_attempt_hook` allows a password only for review accounts and keeps refusing everyone else. Passwords are set by the seed script from a sealed server secret (`review-password`), never committed or logged.
- **FR-003 Sign-in screen**: when the typed email matches the review list (`review-*@ourcocon.com`, checked in `apps/app/lib/auth.ts`), a password TextField appears under the email and the button reads "Sign in". Same on the OAuth consent page's sign-in. Nothing else changes for real users.
- **FR-004 Four demo families**, one per platform (Apple, OpenAI, Anthropic, Google), each "The Martins" with the same content: Camille (owner, the review login `review-<platform>@ourcocon.com`), Alex (an account, no login shared), Léa (without the app, taken by Camille). Past onboarding, in Europe/Paris, US store profile, English. Complimentary (095 FR-002), so they never go read-only.
- **FR-005 Content**, dates relative to the day of the reset, in the family's time zone. 8 recipes with catalog ingredients (2 with variants, 1 with step photos from `supabase/seed` assets). 15 grocery items across aisles (3 ticked). 12 family plans over the next 14 days (1 weekly repeating, 1 of Alex's private, 1 surprise for Léa). 6 reminders (1 overdue, 1 repeating on Fridays). A few activity entries "via ChatGPT" so the feed isn't empty.
- **FR-006 Nightly reset**: `scripts/review-families.ts` creates the accounts and families when missing and otherwise replaces their content (recipes, groceries, events, reminders, activity) without touching the accounts, their sessions or assistant grants. It runs at 04:00 UTC through a systemd timer `cocon-review@prod` (like `cocon-purge@`), with the alert on failure. It runs on staging too.
- **FR-007 Left out of everything else**: the app's and the MCP server's trackers send nothing for a `review` token. Review families never get check-ins or check-in emails, never take or count toward a Founders' place, and are left out of the admin results (083).
- **FR-008 Access text**: `listings/reviewer-access.md` (the folder starts here; 094 fills the rest): the step-by-step text pasted into each portal, with the email per platform and "Password: in the review notes field" (the password itself goes only into the portals).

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
- Seal the password once per environment: `sudo cocon-secrets ask review-password "Review password"` (docs/operations.md › Secrets gets the line).
- The four review emails don't need a mailbox; if you'd like replies from reviewers, point them at hello@ in Cloudflare Email Routing.
- Security review: the hook change, the sign-in path and the script's service-role use.

## Changelog
- 2026-12-03: Ready. From the launch handoff (draft R4). Decided with Gabriel: password sign-in only for flagged accounts. Default chosen here: one demo family per platform, so reviewers don't see each other's changes.
