# Feature Specification: 094 — App Store and AI directory listings

**Status**: Ready · **Depends on**: 090 (URLs), 091 (`contract.json`), 092 (privacy answers match the manifest), 093 (review accounts, demo content for prompts and screenshots), 095 (the subscription's metadata and review notes)
**Input**: The App Store and each AI directory ask for the same material in a different shape. Keeping it in the repo makes resubmissions quick and keeps listings in step with the tools (`specs/LAUNCH-GAPS.md`, requirements 17 and 22).
**Design**: none. Copy follows the website's plain words (`design/ui/web-site.md` § 1 copy rules).

## User Scenarios & Testing

### User Story 1 — Fill a portal without rewriting (P1)
**Given** Gabriel submits to Claude's directory, **Then** every field the portal asks for can be copied from `listings/claude.md` as is.

### User Story 2 — The ChatGPT package (P1)
**Given** the demo video URL is set, **When** Gabriel runs `pnpm listings:chatgpt`, **Then** he gets a zip that passes the ChatGPT portal's validation on first upload.

### User Story 3 — A tool is renamed later (P2)
**Given** a test prompt names a tool that no longer exists in `apps/mcp/contract.json`, **Then** `pnpm listings:check` fails naming the prompt and the tool.

### Edge cases
- A description over a platform's limit: the check names the field, the limit and how much it's over.
- No demo video URL yet: the zip script refuses with "Set demo_recording_url in listings/chatgpt/plugin.json first."

## Requirements

- **FR-001 `listings/shared.md`**: name "Our Cocon"; one-liner (≤ 200 characters); short description (< 30 words, for Gemini); long description (≤ 2,000 characters, for Claude); at least 3 capabilities; categories; website, support, privacy and terms URLs; support email hello@ourcocon.com; publisher "Gabriel Demange".
- **FR-002 `listings/test-prompts.md`**: 5 positive and 3 negative test cases for ChatGPT (prompt, expected tools, expected result), and at least 3 Gemini prompts (two starting with "@Our Cocon", one with the name mid-sentence). All run against a review family (093) after its reset, and their results written from that run.
- **FR-003 Per-platform answers**: `listings/claude.md` (connection, listing, use cases, company, authentication, data handling, test and launch, compliance). `listings/gemini.md` (app details, category, capabilities, prompts, availability: countries and languages, tool choices; it notes that Gemini's custom apps are US-only with a personal Google account for now). `listings/chatgpt/` with `plugin.json`: manifest, the connection `https://mcp.ourcocon.com/mcp` with OAuth, review test cases from FR-002, release notes, `demo_recording_url`. Check OpenAI's current package format while building and follow it if it differs.
- **FR-004 `listings/video-script.md`**: shot list for the ChatGPT review video: link the account, then the 8 test cases in order.
- **FR-005 `listings/app-store/`**: name, subtitle (≤ 30), keywords (≤ 100), description (≤ 4,000), promotional text (≤ 170), What's New, support URL, privacy URL, category, age-rating answers, App Privacy answers matching 092 FR-004 and 095 FR-018, and review notes. Review notes: the review login (093), how to link an assistant, and where to test the subscription (Settings › Plan › Subscribe; the review family is free, so nothing is blocked while testing). The subscription's own metadata: display name, description, review screenshot (the paywall). Terms of Use and Privacy Policy URLs in the description, as Apple requires for subscriptions.
- **FR-006 Screenshots**: `listings/app-store/screenshots.md` gives the steps: the simulator sizes App Store Connect currently requires, for iPhone (6.9-inch) and iPad (13-inch, since the app supports iPad), signed in as a review family. Screens: Home, Calendar, Reminders, a recipe or cooking mode, Groceries. Add a script only if it's cheap (simulator + `xcrun simctl io screenshot`). The images themselves aren't committed.
- **FR-007 Icons**: `listings/assets/`: 512×512 and 1024×1024 PNG exports of `design/brand/logo-mark.svg`, and the SVG.
- **FR-008 Check script**: `pnpm listings:check` (`scripts/listings-check.mjs`) checks every length limit above, that every tool named in `test-prompts.md` and `plugin.json` exists in `apps/mcp/contract.json`, and that no file holds a password or token. It runs in CI.
- **FR-009 Zip script**: `pnpm listings:chatgpt` zips `listings/chatgpt/` (no secrets: the check runs first) into a file in a temporary folder and prints its path.

## Success Criteria
- **SC-001**: `pnpm listings:check` passes in CI.
- **SC-002**: The ChatGPT zip uploads without validation errors.
- **SC-003**: Every test prompt gives its expected result against a freshly reset review family.

## Tracking (PostHog)
None.

## Warnings and errors
- Check script: "<file> › <field>: 2,145 characters, limit 2,000 (145 over)."

## Needs your attention
- Record the demo video and paste its URL into `plugin.json`.
- Take the screenshots once the TestFlight build with 092 is installed.
- Re-check each assistant's connection steps in the app before launch (032-later L68).

## Changelog
- 2026-12-03: Ready. From the launch handoff (drafts R8's metadata part and R10).
