# Build plan: send Plans to other calendars (specs 097–099)

The single source of truth for building the calendar outbound hand-off. Read this first after a `/compact`, then carry on with the first unticked PR.

Approved by Gabriel on 2026-12-13, with every recommendation below accepted as written (Q1–Q12) and the 3-PR grouping. Nothing still open.

## Context
A member picks whose Plans to include and gets one secret link to add to Google Calendar, Outlook or Apple Calendar, plus "Add to calendar" on one Plan. Today the app has no `.ics` output at all: the only ways out are the event share page (`/e/[token]`, spec 042) and assistants.

Placeholders: R1 → 097, R2 → 098, R3 → 099. Hand-off PR: #176 "Calendar outbound: specs and design", branch `handoff/cocon-calendar-outbound-handoff-20261213`.

## Rules for every PR
- **3 PRs, one per spec, in order.** Each layer is reviewable alone (database rules, a public endpoint, screens), and each needs the one before it. 097 branches from the hand-off branch, 098 from 097, 099 from 098; each PR says so. Nothing is merged.
- **Build:** `/build-spec NNN`, `pnpm test <path>` while iterating, CI green on the PR (no local `pnpm check`). Then the `reviewer` subagent, and `security-reviewer` on all three (RLS, a public secret-link endpoint, user data).
- **Paperwork:** a Changelog line in the spec (including any change these answers make to it), `032-later` updates, new events listed in the PR, strings in en, fr and es through the `translate` skill. The PR and the final message end with "How to test on dev".
- **After each PR:** tick it here with the link and the decisions made, then `/compact` (or stop and tell Gabriel the next PR).
- **Releases:** no native packages (`expo-clipboard` and `expo-linking` are already in the app; the `.ics` libraries run on the server). 097 and 098 ship with the server deploy; 098 also needs DNS records and a server-scripts bootstrap (Q3). 099 is a JS update, sent only after 097–098 are on prod.

## Name check against the code (step 6)
| Name in the specs | In the repo today | Plan |
| --- | --- | --- |
| `outgoing_calendars` | Missing | New table (add-table skill) |
| `create_outgoing_calendar`, `reset_outgoing_calendar_link`, `get_outgoing_calendar_plans` | Missing | New functions |
| `source` on Plans | **Exists** on `events` and every family table: `public.write_source` text, `'app'` or the assistant's name (`claude`, `chatgpt`, `gemini`, `mcp` for an unknown client). Stamped once on insert by `_stamp_row` from the token's OAuth client (`oauth_client_sources`), never changed on edit | Reuse it (Q1) |
| `source_assistant` | Missing; would repeat what `source` already holds | Don't add (Q1) |
| `plan_created` event | Missing. `event_created` exists, with `source: app \| assistant` | Nothing to add (Q1) |
| Members "marked as children" | No such flag | "Kids" chip hidden, as the spec allows |
| Slot hours | `family_calendar_settings.slot_times`, else `DEFAULT_SLOT_TIMES`; `timeRange()` in `packages/calendar/slots.ts` | Reuse (no stop needed) |
| Notes Markdown | Parser in `packages/schemas/notes.ts` (spec 073) | Reuse for plain text (098 FR-008) |
| Recurrence | `events.recurrence`: `daily \| weekly \| biweekly \| monthly \| yearly`, weekdays, ends never / on / after; one-date changes in `event_exceptions` (`cancelled` or `override`) | Maps to `RRULE` (biweekly = `FREQ=WEEKLY;INTERVAL=2`), `EXDATE`, `RECURRENCE-ID` |
| Who a Plan is for | `event_members.who`: `member \| everyone \| others \| removed` | `include_people`: `member_ids uuid[]`, `everyone bool`, `others bool` (same shape) |
| Visibility | `_sees_event()` and `events_visible` work from `auth.uid()`, so they can't serve a signed-out request | `get_outgoing_calendar_plans` applies the same rules for the owner explicitly; tests cover each rule (Q2) |
| Secret-link readers | `shared_event`, `shared_recipe`, `shared_groceries`: service-role-only SQL functions called by Supabase Edge Functions (Deno) | Q2 |
| Tokens | Share links store the plain token (family can read it); `invites` store only `token_hash` | Q4 |
| Route `/settings/connected-calendars` | Missing (`/settings/calendar` is the calendar settings page: different name on purpose) | New, as in `design/flows.md` |
| Components (list rows, switches, chips, tabs, progress dots, dialogs, toasts, inline warning) | All exist: `ListRow`, `SettingRow`/`Switch`, `TogglePill`, `SegmentedControl`, `FormProgress`, `Dialog`, `Toast`, `Callout`, `ChoiceRow` | No new component |

## Open questions (recommendation first)

**Q1. Plan source (097 FR-001–FR-005).** `events.source` already records `app` or the assistant's name, set once from the token and never changed on edit, and the app already shows "Added via Claude". **Recommend:** no new columns, no backfill, no MCP change. `include_sources` stores `app` and/or `assistant`, where `assistant` means any source other than `app` (including `mcp`, an unknown client). `integration` gets added when import exists. 097 shrinks to the table, the functions and the rules.

**Q2. Where the feed runs and how it reads the data (098).** The specs say "the existing TypeScript server", which is the MCP server (Node). That server has `@cocon/calendar` (recurrence, slot hours), the notes parser, server-side PostHog and a rate limiter, but deliberately no service-role key (spec 023). The repo's other secret-link readers are Edge Functions (Deno), which can't share those packages without copying rules.
- **Recommend (a):** serve the feed from the MCP server's process. `get_outgoing_calendar_plans(token)` is a `security definer` function that anon may call: the 256-bit token is the only credential (as it is for the URL itself), and it returns only feed-shaped data (no member ids or emails).
- (b) Add the service-role key to the MCP container. This widens what an internet-facing process can do.
- (c) An Edge Function. This would duplicate recurrence, slot and notes rules in Deno, which breaks "no business rule written twice".

**Q3. Hostname and path (098 FR-001).** **Recommend** `https://cal.ourcocon.com/{token}.ics` (staging: `cal-staging.ourcocon.com`), a new Caddy site that passes only the feed paths to the MCP container (everything else 404s, so the MCP endpoints aren't exposed there).
- **Not `app.ourcocon.com`:** since spec 054 every path there is a Universal Link, so on an iPhone the link would open Cocon instead of Calendar.
- **Not `mcp.ourcocon.com`:** people see this URL in their Google or Outlook settings, and "mcp" means nothing to them.
- **Your part:**
  - Two proxied DNS records (`cal`, `cal-staging`). The origin certificate already covers `*.ourcocon.com`.
  - A Cloudflare check that Bot Fight Mode or challenges don't block `cal.*`: Google's and Microsoft's servers fetch the feed and can't solve a challenge.
  - `infra/bootstrap-from-laptop.sh` after merging, because `infra/VERSION` goes up.
- **Rate limit:** in the server (`apps/mcp/src/rate-limit.ts`). The free Cloudflare plan's one rule is already used.
- **Logs:** Caddy keeps no access log today; the feed's own logs carry the calendar id only.

**Q4. Keeping the link so "Copy link" works later (099 FR-007, 097 FR-006/FR-009).**
- **Recommend:** store the token itself in a column only the owner can read (owner-only RLS; no family member, assistant or anon), and drop `token_hash`. A database leak exposes the Plans themselves anyway, so a hash protects nothing extra, and this matches the event and recipe share links. Reset still replaces it at once.
- Alternative, keeping the spec's hash: the hash for lookup, plus a Supabase Vault-encrypted copy that only an owner RPC decrypts. It's safe but adds the most moving parts.

**Q5. "Add to calendar" for one Plan (098 FR-013, 099 FR-010).** Generating the file in the app would need `expo-sharing` (a native package, so a new App Store build), and the iPhone would show a share sheet, not Calendar.
- **Recommend:** the app asks for a short-lived ticket (RPC `event_ics_ticket(event_id, date)`; a new small table, 5 minutes, single use, hashed) and opens `https://cal.ourcocon.com/p/{ticket}.ics`. iPhone Safari shows Calendar's "Add" sheet; the web downloads the file.
- The ticket is made from the member's own session, so it exports what they see (a surprise hidden from them exports its cover).

**Q6. One Plan from a repeating series: that date or the whole series?** **Recommend:** the whole series (`RRULE`, with its cancelled and changed dates), opened on the date you tapped. A weekly class added once is what people expect. The alternative is only the opened date.

**Q7. One date whose people were changed (an `event_exceptions` override of `members`).** **Recommend** deciding per date:
- The series is included but that date's people no longer match: the date becomes an `EXDATE`.
- The series isn't included but that date's people match: a standalone event, UID `{plan_id}-{date}@ourcocon.com`.

**Q8. What the ticks match (099 FR-004).** **Recommend**, as the spec reads literally: a tick matches the Plan's own people. "Me" matches Plans with me in them; "Everyone" matches Plans for Everyone; "Other" matches Plans for Others. So "My plans" (me only) leaves out Everyone's Plans, and "Whole family" ticks every member + Everyone + Other.

**Q9. Language of the feed's own words** ("Plans from Our Cocon", "Open in Cocon:"). **Recommend:** the owner's `members.language`, with English when it's "automatic" (the server can't see the device). Plan titles and notes are never translated.

**Q10. Read-only families (spec 095).** **Recommend:**
- Feeds and "Copy link" keep working, because reading is allowed.
- Creating, editing, resetting or deleting a calendar is refused like every other write, with the existing read-only message. "Free for everyone" is still true.

**Q11. Event names.** Code keeps "event" (spec 097's own naming note, and `event_created`). **Recommend:**
- `event_ics_downloaded { event_id, source }` instead of `plan_ics_downloaded`.
- `event_add_to_calendar_tapped { platform }` instead of `plan_add_to_calendar_tapped`.
- The `outgoing_*` names stay as written.

**Q12. Spec details I'll settle unless you object:**
- **Constant-time comparison (098 FR-002):** meaningless with an indexed lookup. Tokens are found by an index on the hash (Q4 alternative) or on the token.
- **Feed contents:**
  - `SEQUENCE` = `updated_at` in seconds since a fixed epoch.
  - The 2,000-Plan cap counts series once.
  - `end_time = 24:00` becomes midnight the next day.
  - Each feed carries a `VTIMEZONE` for the family's time zone.
- **Server libraries:** `ical-generator` plus a `VTIMEZONE` source; `ical.js` only in tests, to parse the output (SC-005).
- **Feed sampling:** the "1 fetch event per calendar per hour" limit is kept in memory, so it starts again on a server restart.
- **Plan links:** `https://app.ourcocon.com/calendar/{id}?date={date}` (staging: `app-staging`); with the app installed, it opens the app (spec 054).
- **Screens:**
  - The Menu row goes under Settings, after "Calendar".
  - Step 4 has no Back, only Done or close, since the calendar is already saved.

## PRs

- [x] **PR 1 — 097 Outgoing calendars: data and selection rules.** https://github.com/gabdeum/our-cocon/pull/177, branch `097-outgoing-calendars-data` (base moved to `main` once #176 merged). CI green.
  - **Decisions made:** Q1, Q2, Q4 and Q7–Q10 built as recommended. No `revoked_at` (a reset replaces the token, a delete removes the row). Deleting a calendar is permanent and not in the activity log, like `ai_permissions`.
  - **Window:** "after N times" series use an upper bound; 098 expands the exact dates.
  - **Security review** (no High; both Mediums fixed):
    - A changed date sends only its shown fields (allowlist).
    - A date for people who aren't ticked goes out as cancelled.
    - A series that isn't ticked sends only its ticked dates, with `recurrence` null.
    - The data module checks ids and tokens with Zod.
  - **For 098:** a plan with `matches: false` is not a series to emit: emit only its `exceptions` (each a standalone event, UID `{plan_id}-{date}@ourcocon.com`). Test the 2,000 cap end to end.
  - **Open for Gabriel:** should a read-only family still be allowed to reset or delete a calendar (097 "Needs your attention")?
  - **Adds:**
    - A migration (add-table skill): `outgoing_calendars`, owner-only RLS, the token column (Q4), FK to `members` on delete cascade (FR-012), name 1–60.
    - `create_outgoing_calendar`, `update_outgoing_calendar` (or RLS updates), `reset_outgoing_calendar_link`, delete.
    - `get_outgoing_calendar_plans(token)`: events + exceptions + people + slot times + home time zone + the owner's language, filtered by every FR-011 rule and Q7/Q8.
    - Read-only refusal (Q10); `pnpm db:types`.
    - `packages/schemas/outgoing-calendars.ts` (Zod, defaults, name message) and `packages/data/outgoing-calendars.ts`.
  - **Tests:** RLS (SC-002), one per FR-011 rule (SC-003), reset (SC-004), member removal.
  - **Spec edits:** FR-001–FR-005 and FR-008/FR-009 per Q1, Q2 and Q4.
  - **Depends on:** 004, 033–035, 043.
- [x] **PR 2 — 098 Calendar feed endpoint.** https://github.com/gabdeum/our-cocon/pull/178, branch `098-calendar-feed-endpoint` from `main` (after #177 merged).
  - **Decisions made:** Q2, Q3, Q5, Q6, Q9, Q11 and Q12 built as recommended. Someone else's private ("Busy") Plan can't be exported. Ticket: at most 20 live tickets per member, and expired tickets are cleared whenever anyone makes one. Nothing about a review account goes to PostHog (`get_outgoing_calendar_plans` gained a `review` flag).
  - **Libraries:** `ical-generator`, luxon, and `timezones-ical-library` (not `@touch4it/ical-timezones`: that one reads files at runtime, and the server ships as one bundled file).
  - **Security review:** one Medium, fixed. Caddy `handle` blocks skipped the Cloudflare-only abort, so the cal sites now use plain directives. Four Lows fixed.
  - **For 099:** `createEventIcsTicket(client, eventId, date, 'event_page')` in `@cocon/data`, then open `{feed host}/p/{ticket}.ics`. The app needs the feed host (`cal.` / `cal-staging.` / `http://localhost:8787`) for both "Copy link" and this. Hide the action on Busy Plans. 032-later L225 (real subscriptions) and L226 (an iPhone fetching once) are Do with 099.
  - **Adds:**
    - `apps/mcp/src/calendar-feed/`: the route, the builder (`ical-generator`), the recurrence → `RRULE`/`EXDATE`/`RECURRENCE-ID` mapping, slot hours, notes → plain text from `packages/schemas/notes.ts`, ETag/304, cache headers, rate limit, redacted logs, the 2,000 cap, server events.
    - The `event_ics_ticket` table and RPC, and `/p/{ticket}.ics` (Q5).
    - A Caddy `cal.` / `cal-staging.` site and an `infra/VERSION` bump.
    - `docs/operations.md`: DNS records and the Cloudflare check (Q3).
  - **Tests:**
    - Parse every feed with `ical.js` (SC-005).
    - Weekly series with one moved and one cancelled date (SC-002); all-day and slot Plans across a DST change (SC-003); link back (SC-004); 404 after reset or delete (SC-006).
    - Nothing private leaks.
  - **Depends on:** PR 1, 034, 054, 073, 079, 091.
- [x] **PR 3 — 099 Connected calendars screens and "Add to calendar".** Branch `claude/dreamy-newton-nu2qfq` from `main` (after #178 merged).
  - **Decisions made:** Q8, Q11, Q12 built as recommended. FR-007 needs nothing new (Q4). The feed host comes from the app's environment (no new setting). Only existing `@cocon/ui` components. 032-later L225/L226 can't be done in CI: Do with none, for after staging.
  - **Adds:**
    - Routes `apps/app/app/settings/connected-calendars/{index,new,[id]}.tsx`.
    - Self-contained components in `apps/app/components/connected-calendars/`.
    - The Menu row (029).
    - The "Add to calendar" action on the event page (042) and its wide layout.
    - Strings in en/fr/es; the six events in `packages/schemas/analytics.ts` (Q11).
  - **Tests:** each screen state (empty, list, the 4 steps, Next disabled, the surprises warning, manage saves with "Saved", reset and delete dialogs, copy failure toast, network-error toast), the provider tab default (Apple on iOS, else Google), and the action on the event page.
  - **Depends on:** PRs 1–2, 029, 042, 050, 065, 076, 096.
