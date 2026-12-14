# 103 — Help & feedback

**Status**: Built · **Depends on**: 090 (website, `contact` Edge Function), 080–083 (Founders' circle check-ins), 100 (Menu)

A Help & feedback page in the Menu: write to us from the app, open the support pages, see the next founders' check-in, rate the app. Binding: `design/ui/OC-MenuSettings.md` › Help & feedback and Write to us; sources `OC-Help.dc.html`, `OC-HelpWrite.dc.html`.

## Functional requirements

- **FR-001** `/settings/help` (new) per the UI doc: Write to us (3 rows), Founders' circle (founders only), Quick help (3 links to `https://ourcocon.com/support#connect`, `#faq`, `#data`, opened in the browser), Rate Our Cocon, footer with version and "Copy app details".
- **FR-002** Write to us (`/settings/help/write?topic=problem|idea|question`, full-screen modal, centred card from 600): topic segmented, message (1–5,000 characters), "Include app details" switch (on), Send.
- **FR-003** Sending goes through the existing `contact` Edge Function, extended for signed-in app messages: with a valid user JWT, it takes `{ topic, message, appDetails? }` (Zod schema in `packages/schemas/contact.ts`), uses the member's account email as reply-to (never sent by the client), maps topics problem → `not_working`, idea → `idea`, question → `other`, and adds "From the app · {family id} · {member id}" plus the app details to the email. The website's anonymous path and its CORS stay as they are. Same rate limit (5 per hour per address). The message is never stored or logged.
- **FR-004** App details: app version and build, platform, OS version, device model, app language. Never plans, recipes, names or the family's data.
- **FR-005** Founders' circle row: "Next check-in in {n} days" from the founders' check-in schedule (spec 082); "Answer now" shows only when a check-in is open and opens it. Hidden for non-founders.
- **FR-006** Rate Our Cocon opens `{appStoreUrl}?action=write-review`; hidden when `appStoreUrl` is empty. Set `EXPO_PUBLIC_APP_STORE_URL=https://apps.apple.com/us/app/our-cocon/id6829111831` in `env.example` (documented) and tell Gabriel to add it to the EAS `production` environment.
- **FR-007** Copy app details copies the FR-004 fields as plain text; toast "Copied".

## Success criteria

- **SC-001** A message sent from the app reaches hello@ourcocon.com within a minute, reply-to the member's email, with the topic and app details when on.
- **SC-002** The `contact` function refuses an app message without a valid JWT, a too-long message, or a 6th message in an hour (function tests).
- **SC-003** Rate Our Cocon opens the App Store review page for id6829111831 on iPhone.
- **SC-004** Non-founders never see the Founders' circle row.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `help_opened` | the page opens | — |
| `help_message_sent` | the function confirmed sending | `topic`, `app_details` (bool) |
| `help_link_opened` | a Quick help link or Rate | `link` (connect, faq, data, rate) |

## Warnings and errors

- Send failed: toast "Couldn't send. Check your connection and try again.", the text stays.
- Rate limited: "You've sent a few messages already. Try again in an hour."
- Empty message: Send disabled.

## Decisions

- In-app form through the existing `contact` function; reply to the account email. *(default accepted)*
- No screenshot in this version. *(default accepted)*
- Topics: A problem / An idea / A question, mapped to the contact topics. *(default accepted)*
- Rate Our Cocon uses the live App Store listing (id6829111831). *(changed by Gabriel)*

## Changelog

- 2026-12-13: First version, from the cocon-menu-settings handoff.
- 2026-12-14: Built. `/settings/help` (`HelpPage`, beside the Menu pane from 960 like the other pages; the Menu row opens it instead of the website) and `/settings/help/write?topic=` (`HelpWrite`, full screen on a phone, a centred card from 600). The `contact` function takes a second path: a request with `Authorization: Bearer <member token>` (from any origin or none) is checked by Supabase Auth (never an assistant's token or the service key), parsed with `ContactAppMessage` (`packages/schemas/contact.ts`, copied to `_shared`), counted with the same `contact_attempt` limit on the account address's hash, and mailed reply-to the account's email with "From the app · {family id} · {member id}" and the app details when on. The site's path (Origin check, CORS, honeypot) is unchanged; a preflight asking for the `authorization` header gets the app's CORS answer (any origin). New `my_checkin_status()` (security definer, own household only, null for non-founders): `today`, `next_on` (the last check-in's home date + the cadence or the override's, else joining + 3 days; null while paused and for review households) and `open_instance_id` (an open check-in the member hasn't sent). Events: `help_opened`, `help_message_sent`, `help_link_opened`. `EXPO_PUBLIC_APP_STORE_URL` documented in `env.example`. Decisions and deviations:
  - The footer reads "Our Cocon {version} · Copy app details": no build number (needs `expo-application`, 032-later L229). App details: version, platform, OS name and version (`expo-device`), device model, app language.
  - Icons from the set: `warning` (problem), `sparkle` (idea, AI assistant, founders), `chat` (question), `list-bullet` (common questions), `lock` (your information), `gift` (Rate). The drawing's star and external-link icons aren't in the set: the external rows end with the `link` icon.
  - Quick help rows have the drawing's subs ("Steps for Claude, ChatGPT and Gemini", "Private plans, invites, undo", "Get a copy, or delete it"); the UI doc lists only titles.
  - "Next check-in today" / "tomorrow" for 0 and 1 days; paused check-ins show Plan's "Your family is a founder".
  - The page's back link reads "Back to Menu" like every settings page (the drawing: "Menu"); the topic control's screen-reader name is "What it’s about"; Rate sits in its own untitled group with its hint, as drawn.
  - The function checks the body's type, size and JSON before the token, so a bad token can get 415/413/400 before 401 (nothing is sent either way). It reads the token's claims with `_shared/apple.ts`'s `claimsOf`, as the `app-store` function does.
  - Security review: the app's CORS allows the headers supabase-js sends (`apikey`, `x-client-info`); app messages are counted on their own key (`app:` + the address), so the public form can't use up a member's in-app messages; a made-up token costs one Auth check before its 401 (left to the server's rate limits). `next_on` being null tells a member check-ins are paused (as FR-005 shows it).
  - Write to us: the reply-to note shows once the account email is read (from the session). Sent, failed and rate-limited are toasts; the text stays on failure.
  - Asked by Gabriel with this build: settings pages and the Menu drop their width cap (600, Plan 760) and use the screen's or the panel's full width; tokens `layout-settings` and `layout-plan` removed (specs 100 and 101 updated).
- 2026-12-14: Fix: Write to us failed on the web app on staging ("Couldn't send"). The edge (`infra/edge/Caddyfile`) answers the contact function's preflight itself and named only the website, with only `content-type`, so browsers refused the app's signed-in request. The web app's origin (`app.` / `app-staging.`, a new 4th argument of the `api` snippet) now gets its own preflight and answer (`authorization, apikey, x-client-info, content-type`); the website's answer is unchanged. Server scripts version 20.
