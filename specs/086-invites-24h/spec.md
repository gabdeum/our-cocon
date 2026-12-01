# Feature Specification: 086 — Invite code and link, valid 24 hours

**Status**: Draft · **Depends on**: 003 (invites), 033 (managed members), 054 (links open the iPhone app), 084
**Input**: At the end of creating a Cocon, give the owner one way to bring the family in: a link to send, a QR code to scan and a 6-digit code to say out loud. Invites work for 24 hours.
**Design**: `OC-Onboarding-Invite.dc.html`, `OC-Onboarding-JoinCode.dc.html`; `design/ui/OC-Onboarding.md` § Invite and § Join.

## User Scenarios & Testing

### User Story 1 — Send the invite (P1)
**Given** the Invite step, **When** Gabriel taps "Send invite", **Then** the phone's share sheet opens with "Join the Martin Cocon on Our Cocon: ourcocon.com/join/<token>".

### User Story 2 — Say the code (P1)
**Given** Léa is in the kitchen, **When** Gabriel reads "482 917", **Then** she types it on the Join screen and the invite card appears.

### User Story 3 — The invite expired (P1)
**Given** a code older than 24 hours, **When** Léa types it, **Then** she sees "This invite has expired. Ask Gabriel for a new one." and no card.

### Edge cases
- Wrong code: "We can't find that code. Check the numbers or ask for the link."
- 5 wrong codes in 10 minutes from one account: "Too many tries. Wait a few minutes and try again."
- Owner opens Invite again after 24 hours (from Settings › Family): a new code is made automatically.
- Pasting the full link into the code boxes fills the code.

## Requirements

- **FR-001**: One active invite per family at a time: `family_invites` (or the existing invites table from spec 003) gains `code` (6 digits, unique among active invites), `token` (random, URL-safe, ≥ 128 bits), `expires_at` = created + 24 h, `created_by`, `managed_member_id?` (spec 033 FR-006).
- **FR-002**: An invite can be used by any number of people until it expires. Revoking it (Settings › Family) makes it fail at once.
- **FR-003**: The Invite screen shows a QR code of the link, the code in 32/900 tabular figures grouped "482 917", the line "Works for 24 hours · ourcocon.com/join", "Copy link" (soft), "Send invite" (ink, native share sheet) and "Done for now, open our Cocon".
- **FR-004**: The callout "Everyone joins as a full member. You can change roles later in Settings."
- **FR-005**: Code check is server-side (Supabase RPC `lookup_invite(code)`), rate-limited per account (5 failures / 10 min), and returns only family name, inviter name and member first names and colours.
- **FR-006**: Opening `/join/<token>` stores the token through sign-in and lands on Join with the code filled (084 US 3).
- **FR-007**: "Copy link" confirms with the toast "Link copied".

## Success Criteria
- **SC-001**: Codes stop working exactly 24 h after creation (test with a fake clock).
- **SC-002**: Brute force is impractical: 10⁶ codes, 5 tries per 10 minutes per account, only active codes valid.
- **SC-003**: Median time from family created to first member joined (PostHog), to watch whether 24 h is too short.

## Tracking (PostHog)
| Event | Properties |
| --- | --- |
| `invite_created` | `source` (onboarding, settings), `auto_renewed` |
| `invite_shared` | `method` (share_sheet, copy_link), `source` (onboarding, settings; build plan Q8) |
| `invite_lookup` | `result` (found, not_found, expired, rate_limited), `via` (code, link) |

## Warnings and errors
- Not found: "We can't find that code. Check the numbers or ask for the link."
- Expired: "This invite has expired. Ask {inviter} for a new one."
- Rate limited: "Too many tries. Wait a few minutes and try again."

## Needs your attention
- If spec 003 already has an invites table with a different lifetime, this replaces its lifetime with 24 h.
- One shared code per family (not one per person) keeps it simple to say out loud. Say if you want per-person invites.

## Changelog
- 2026-11-29: First draft, invites valid 24 hours.
- 2026-11-30: Filed as 086 from cocon-onboarding-handoff-20261130 (placeholders O1–O6 → 084–089); Depends on points at the repo's specs.
- 2026-11-30: Built (PR B, with 087 and 088). Migration `invite_codes`: `invites` gains `code`, the raw `token` (read only through `current_invite()`, build plan Q4), `shared` and `revoked_at`; new invites last 24 hours. `current_invite(for_member?)` returns the family's open shared invite or makes one (`renewed` when an earlier one existed); `create_invite` now returns that token. `revoke_invite` ("Stop this invite", any member). `lookup_invite(code)`: signed in only, 5 wrong codes in 10 minutes per account (`invite_lookup_failures`), returns the card plus the token. Managed members' invites stay single use, now 24 hours with a code; invites made before keep their 7 days. Screens: the Invite step, Join's code lookup, and Settings › Family's invite sheet. New component InviteQr (drawn from `qrcode` with `react-native-svg`; `react-native-qrcode-svg` ships JSX the tests can't load). Events `invite_created`, `invite_shared` (with `source`), `invite_lookup`; `invite_sent` and `invite_expired_seen` retired (Q8). Deviations: any member invites and stops the invite (Q4, not only the owner); the caption shows the real host ("app.ourcocon.com/join"); the code has no letter-spacing (no token); per-IP limits for the lookup are the proxy's job (032-later L2).
- 2026-11-30: Security review (no High). Wrong codes are counted against a hash of the account's email, so deleting the account and signing in again doesn't reset the 5 tries; more than 100 wrong codes a minute from everyone pauses all lookups briefly. The lookup returns first names only (inviter and managed member); "expired" is answered for 7 days, then "not found"; stopping an invite clears its code and records who stopped it (`revoked_by`).
