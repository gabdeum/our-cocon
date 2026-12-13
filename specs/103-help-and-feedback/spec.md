# 103 — Help & feedback

**Status**: Ready to build · **Depends on**: 090 (website, `contact` Edge Function), 080–083 (Founders' circle check-ins), 100 (Menu)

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
