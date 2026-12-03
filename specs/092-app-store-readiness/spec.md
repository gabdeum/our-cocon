# Feature Specification: 092 — App Store readiness

**Status**: Ready · **Depends on**: 003 and 029 (Your account, Delete family, `delete_my_account`), 033 (members without the app), 045 (Sign in with Apple, the `delete-account` function), 046 (push)
**Input**: What App Review checks that the app doesn't meet yet (`specs/LAUNCH-GAPS.md`, requirements 12–15): an owner can't delete their account from the app, there's no privacy manifest, Apple's private relay addresses don't get our emails, and there's no documented fallback if EAS's free builds run out.
**Design**: `design/ui/web-site.md` § 2 (the owner's Delete my account dialog); existing Dialog, ListRow.

## User Scenarios & Testing

### User Story 1 — The owner deletes their account, others stay (P1)
**Given** Gabriel owns "The Demanges" with Alex and Mia (both with the app; Alex joined first), **When** he taps "Delete my account" in Settings › Family › Your account and confirms, **Then** Alex becomes the owner, the Cocon and everything in it stay, Gabriel is signed out on every device, and his assistants stop working at once.

### User Story 2 — The last member deletes their account (P1)
**Given** Eva is alone in her Cocon (maybe with members without the app), **When** she taps "Delete my account", **Then** the dialog reads "Delete your account and your Cocon?" and, on confirm, the Cocon with all its content and Eva's account are deleted, and she lands on the sign-in screen.

### User Story 3 — An Apple relay address gets our emails (P1)
**Given** Léa signed up with Apple's "Hide my email", **When** someone invites her or a check-in email goes out, **Then** it reaches her real inbox.

### Edge cases
- The owner had members without the app they take (`managed_by`): they move to the new owner. With no new owner, they go with the Cocon.
- Two members delete at the same time, leaving nobody: the database locks the family row; the second deletion sees itself as the last member.
- An owner whose Cocon still has a pending invite: the invite is deleted with the family, or stays valid under the new owner (as `delete_family` and `make_owner` already do).
- Someone signed in but without a Cocon (left onboarding half-way): they can delete their account too. Check the onboarding's first screen offers it (or Sign out, then the account row on the sign-in screen); add a "Delete my account" link there if neither reaches it.
- Deleting an Apple account still revokes it at Apple (045 FR-009): no change.

## Requirements

- **FR-001 Delete my account for everyone**: Settings › Family › Your account shows "Delete my account" to every member, owner included; the owner keeps "Delete family" above it. Dialog copy per the UI doc, picked from the member list the screen already has.
- **FR-002 Database**: `delete_my_account()` stops refusing owners (`owner_must_delete_family` goes away). In one transaction, with the family row locked: if other members have an account, ownership goes to the one who joined first (as `make_owner` does it), then the person is deleted as today (`cocon.leaving`). Otherwise the family is deleted (`delete_family`'s path) and then the person. The `delete-account` Edge Function keeps calling it; nothing changes for Apple revokes.
- **FR-003 Assistant access ends**: deleting the user removes their OAuth grants and sessions with them; an assistant's next call fails (the MCP server checks the token with Supabase on every call). Add an integration test that proves it.
- **FR-004 Privacy manifest**: `ios.privacyManifests` in `apps/app/app.json`: `NSPrivacyTracking` false, no tracking domains. `NSPrivacyCollectedDataTypes`: name, email address, user content (recipes, events, reminders, photos), product interaction (PostHog), user ID, all linked to the person, none for tracking. `NSPrivacyAccessedAPITypes`: the required-reason APIs the app and its libraries use (at least UserDefaults, file timestamp, system boot time, disk space), with reasons. Check them against what a prebuild collects from the pods' own manifests (`npx expo prebuild` in a temporary copy, never committed).
- **FR-005 Private Email Relay**: docs/operations.md › First-time setup gains the steps for Gabriel: Apple Developer › Certificates, Identifiers & Profiles › Services › Sign in with Apple for Email Communication: register `ourcocon.com` and the senders `no-reply@ourcocon.com` and `hello@ourcocon.com`, with SPF and DKIM passing (Resend's DNS records). Then send a test email to a relay address.
- **FR-006 Build fallback**: docs/operations.md › iPhone app adds "If EAS's free builds run out": `eas build --platform ios --profile production --local`, then upload with Transporter (or `eas submit`). It needs Xcode; close everything else first (8 GB Mac). Also how to check EAS Update's free plan limits on expo.dev before launch.
- **FR-007 Release**: this spec needs a new iPhone build (app.json changes). The database change ships with the backend release first.

## Success Criteria
- **SC-001**: Database tests: an owner with others → the earliest member is owner and the person is gone; the last member → no row references the family afterwards; the race of two last members leaves no orphan family.
- **SC-002**: An assistant token of the deleted person gets 401 from the MCP server right after deletion (integration test).
- **SC-003**: The TestFlight build uploads without missing-privacy-manifest warnings (ITMS-91053 and similar) in App Store Connect's email.
- **SC-004**: An email to a relay address arrives (Gabriel, once).

## Tracking (PostHog)
| Event | Properties | When |
| --- | --- | --- |
| `account_deleted` | `was_owner` (bool), `family_deleted` (bool) | Deletion confirmed by the server (check the existing event names first; add properties to an existing one rather than a second event) |

## Warnings and errors
- Failure: the existing warn toast "Couldn't save. Try again."

## Needs your attention
- New copy in English, French and Spanish (the `translate` skill).
- Security review: account deletion and ownership hand-over.
- The subscription (095) ships before the App Store submission; it adds "Purchases" to this spec's privacy manifest and the subscription line to this dialog.

## Changelog
- 2026-12-03: Ready. From the launch handoff (drafts R6, R8), cut to what the repo lacks (`specs/LAUNCH-GAPS.md`). Decided with Gabriel: deletion stays immediate (no grace period, no typed confirmation); only the owner and last-member path changes; Apple sign-in stays iPhone only; builds stay on EAS's free plan, with a local build as fallback.
- 2026-12-03: Built. `delete_my_account()` locks the family row, hands the Cocon to the member with an account who joined first (role, `owner_id` and the members without the app they took), or deletes the Cocon with the last member; someone without a Cocon just goes. An owner's pending invites go with their account (`invites.created_by` cascades); the new owner makes their own. Events the person takes someone to (`responsible_member_id`) go to the new owner, or are let go of first; left to the cascade, the "whoever takes someone has the app" check refused the deletion (found testing on dev; it also hit members who weren't the owner). Likewise the activity log skips what the deletion changes on its way (`_leaving()`): a member leaving their events was logged in the name of an account already gone, which refused the deletion. From the security review: `remove_member`, `make_owner` and `delete_family` now take the same family lock and check again that the caller is still the owner, so none of them can run beside a hand-over and leave a Cocon with no owner or two. Settings › Family shows Delete my account to everyone (the owner keeps Delete family above it), with the UI doc's three dialogs. New event `account_deleted` (no earlier event covered it); its two properties come from the member list the dialog uses. Deviation: the Welcome screen (signed in, no Cocon) gains a "Delete my account" link and dialog, not drawn (design/ui/OC-SettingsFamily.md now describes the owner's dialogs), since Sign in there only signs out and leads back to Welcome. `ios.privacyManifests` checked against a prebuild in a throwaway copy (required-reason APIs from react-native, async-storage, expo-application, -constants, -device, -eas-client, -file-system, -notifications). docs/operations.md: Apple's hidden addresses (After the first deploy, step 9), If EAS's free builds run out, and EAS Update's limit. SC-003 and SC-004 are Gabriel's (032-later L200, L201).
