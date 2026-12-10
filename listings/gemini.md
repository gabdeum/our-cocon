# Gemini connected apps (spec 094 FR-003)

Where: Google Connected Console, https://connected.google.com/console (developer preview: apply first at
https://connected.google.com/console/help/?apply). Fields in the console's order, checked against
https://developers.google.com/connected-apps on 2026-12-10.

**For now, people can use custom apps in Gemini only in the US, aged 18 or over, with a personal Google
Account (not work or school), Gemini Apps history on, and in English.** Listing Our Cocon there doesn't
reach families elsewhere until Google widens it.

## Create app

### Connected app name

Our Cocon

(People type it after "@", so keep it exactly this.)

### Category

Productivity (fixed once chosen).

### Connection type

MCP server (fixed once chosen).

## App details

### Icon

`listings/assets/icon-512.png` (512 × 512 PNG, under 1 MB).

### Description

Keep your family's plans, reminders, recipes and grocery list in one shared place, and ask your AI assistant to check or change them.

(Under 30 words, one sentence: the "Short description" in `shared.md`.)

### Capabilities

One per entry, no numbers in front:

- Read and add family plans, find when everyone is free, and move or cancel a plan
- Add, check off and remove items on the shared grocery list, each in its aisle
- Search the family's recipes, save new ones, and add a recipe's ingredients to the grocery list
- Create reminders for anyone in the family, snooze them and mark them done
- Say who's in the family, so plans and reminders go to the right person

### Example prompts

No quotation marks or numbers (from `test-prompts.md` › Gemini prompts):

- @Our Cocon what's on our family calendar this week?
- @Our Cocon add 1 litre of milk, 2 lemons and 500 g of carrots to our grocery list
- Can you check in Our Cocon which of our reminders are overdue?

### Languages

English only for now (`<en-US>` tags if the console asks for them). The app itself also speaks French and Spanish, but the server's tool text is English (constitution: MCP tool text stays English).

### Terms of Service URL

https://ourcocon.com/terms

### Policy URL

https://ourcocon.com/privacy

### Website URL

https://ourcocon.com

## MCP endpoint and domain

- **MCP server endpoint:** https://mcp.ourcocon.com/mcp
- **Verify your domain:** the console gives a `google-connected-apps.json` token. Put its one-line JSON in `GOOGLE_CONNECTED_APPS` (`docs/operations.md` › Secrets, spec 091), redeploy, then check `https://mcp.ourcocon.com/.well-known/google-connected-apps` answers it before pressing Verify.

## Access credentials

- **Does your server require authorization?** Yes.
- **Type:** User-delegated (Authorization Code), OAuth 2.1 with PKCE.
- **Client:** a pre-registered client with a secret, made with `cocon-oauth-client prod create` (spec 091; `docs/operations.md`). Its redirect URI is the one the console shows. Enter the client ID and secret in the console only.
- **Endpoints:** authorization `https://api.ourcocon.com/auth/v1/oauth/authorize`, token `https://api.ourcocon.com/auth/v1/oauth/token`.
- **Test credentials:** the "AI assistants" block of `reviewer-access.md` with `google` (no two-factor). The password goes only in the console's credentials field.

## Sync tools

Press "Sync tools", and "Re-sync tools" after every release that changes the tool list (`docs/mcp-release.md`).

## Availability

- **Countries / regions:** United States (the only place custom apps work for now; add more as Google opens them).
- **Languages:** English.
- **Products:** Gemini app (web and mobile).

## Tool choices

For each tool, in "Manage tool":

- **Enable tool:** all on.
- **Additional context:** none. Our Cocon doesn't need the person's locale or location: the family's time zone is stored in the app.
- **User confirmation required:** on for the tools marked destructive (`delete_event`, `delete_recipe`, `delete_reminder`, `remove_grocery`, `clear_done_groceries`; the console ticks them itself). Off for the rest: they only read, add or change the family's things, each change shows in the app as made through Gemini, and an assistant's changes can be undone from the app for 7 days.

## Test

Add testers by their `@gmail.com` address. Try the three example prompts with the review account above.
