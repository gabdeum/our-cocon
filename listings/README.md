# Listings (spec 094)

Everything the App Store and the AI directories ask for, kept here so a resubmission is copy and paste.
Passwords, tokens and client secrets never go in this folder: type them only into the portals.

| File | For |
| --- | --- |
| `shared.md` | The words every listing starts from: name, one-liner, descriptions, capabilities, URLs |
| `reviewer-access.md` | The review accounts and the sign-in text for each portal (spec 093) |
| `test-prompts.md` | ChatGPT's 5 positive and 3 negative test cases, Gemini's example prompts, with the results of a run |
| `claude-directory.md` | Claude's connectors directory, section by section |
| `gemini.md` | Gemini's connected apps console, field by field |
| `chatgpt/` | The ChatGPT plugin package: `plugin.json` (listing, test cases, release notes, demo video), `mcp.json` (the connection with OAuth), `assets/` |
| `video-script.md` | The shot list for ChatGPT's review video |
| `app-store/` | App Store Connect: `metadata.md`, `review-notes.md`, `privacy.md` (App Privacy), `age-rating.md`, `screenshots.md` |
| `assets/` | The icon: SVG, 1024 and 512 PNG |

The Claude file isn't called `claude.md`: on a Mac that's the same file as `CLAUDE.md`, which Claude Code
reads as instructions.

## Commands

- `pnpm listings:check`: every length limit, every tool named in the test cases exists in `apps/mcp/contract.json`, the ChatGPT package's cases match `test-prompts.md`, the App Privacy answers match the app's privacy manifest, and nothing looks like a password or token. CI runs it.
- `pnpm listings:chatgpt`: runs the check, then zips `chatgpt/` (`plugin.json`, `mcp.json` and the icons it names, nothing else) into a temporary folder and prints the zip's path, ready to upload. It refuses until `demo_recording_url` is set.
- Before each submission, also check for the review password itself (it's chosen by hand, so the pattern checks may not spot it): `read -s REVIEW_PASSWORD && REVIEW_PASSWORD=$REVIEW_PASSWORD pnpm listings:check` (type it after the first line; it isn't shown or saved).

## When things change

- **A tool is renamed or removed:** the check names the test case; update `test-prompts.md` and `chatgpt/plugin.json` together, and rerun the case against a fresh review family.
- **The privacy manifest changes** (`apps/app/app.json`): update `app-store/privacy.md` and the App Privacy answers in App Store Connect.
- **A new app version:** rewrite What's New in `app-store/metadata.md`.
- **A new ChatGPT package:** raise `version` in `chatgpt/plugin.json` (OpenAI refuses the same version twice). Tool changes alone need no new package: OpenAI reads the tools from the server.
