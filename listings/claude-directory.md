# Claude connectors directory (spec 094 FR-003)

Where: https://claude.ai/directory/manage › Submit new › MCP connector (a paid Claude plan is needed).
Sections in the portal's order, checked against https://claude.com/docs/connectors/building/submission on
2026-12-10. Copy each answer as is. Never put the review password here or in the portal's text fields.

## Connection

- **Server URL:** https://mcp.ourcocon.com/mcp
- **Users connect to different URLs:** No (one address for everyone).

## Tools

Synced from the server. Every tool has a title and its read-only or destructive annotation (`apps/mcp/src/tools.ts`), so nothing should be flagged. If the portal flags one, fix it on the server, not here.

## Listing

### Server name

Our Cocon

### One-liner

One shared place for your family's plans, reminders, recipes and grocery list, that you can use from the app or from your AI assistant.

### Description

Copy "Long description" from `shared.md` (it's within the portal's 2,000 characters).

### Categories

Productivity (add Lifestyle too if the portal offers it; one to five allowed).

### Documentation URL

https://ourcocon.com/support#connect

### Privacy policy URL

https://ourcocon.com/privacy

### Support contact

hello@ourcocon.com

### Icon

`listings/assets/icon-512.png` (or the SVG, `listings/assets/logo-mark.svg`).

### URL slug

our-cocon (permanent once published).

## Use cases

### Primary use cases

- Check what the family has on this week, and find when everyone is free.
- Add plans and reminders for anyone in the family by asking in plain words.
- Keep the shared grocery list up to date, including a recipe's ingredients.
- Search the family's own recipes and save new ones from a conversation.

### What users need first

An Our Cocon account and family (free to start, on the iPhone app or https://app.ourcocon.com). The person linking Claude must be 13 or over.

### Reads, writes or both

Both. Read tools list plans, reminders, recipes, groceries and members; write tools add, change, complete or delete them. Every change shows in the app as made through Claude, and the family can undo it from the app for 7 days.

## Company

- **Company name:** Our Cocon, operated by Gabriel Demange
- **Website:** https://ourcocon.com
- **Primary contact for review updates:** Gabriel Demange, hello@ourcocon.com

## Authentication

- **Authentication requirement:** Required.
- **Authentication methods:** OAuth 2.1 (authorization code with PKCE), with Dynamic Client Registration. Claude registers itself; there's no client ID or secret to enter. The authorization server is Our Cocon's own sign-in (Supabase Auth at https://api.ourcocon.com/auth/v1), advertised by the server's protected-resource metadata.
- The person signs in to Our Cocon, then taps "Allow" on "Let Claude use Our Cocon?". They can disconnect Claude at any time from Menu › AI assistants.

## Data handling

- **Whose API:** our own. The connector calls only Our Cocon's database, under the person's own access rules; no partner or third-party API.
- **Personal health data:** No. (Reminders and plans are free text, so a family could write "Dentist"; the connector doesn't ask for or process health data as such.)
- **Sponsored content:** No.
- Feature-use counts go to PostHog (in the EU): which tool ran, with the account and family ids, never names or what people write. Review accounts send none.
- Our Cocon never receives the conversation, only the requests Claude sends. Private plans reach Claude as "Busy" only. The family's things are never used to train AI models. Privacy policy: https://ourcocon.com/privacy.

## Test and launch

- Before ticking this, add Our Cocon as a custom connector in Claude (Settings › Connectors › Add custom connector, `https://mcp.ourcocon.com/mcp`) and try each tool once with the review account. The server's own integration tests run every tool too (`apps/mcp`).
- Don't enter credentials in the portal. If Anthropic asks for test access by email, reply with the "AI assistants" block in `reviewer-access.md` (platform `anthropic`), and send the password in that email only.

## Compliance

All seven acknowledgements apply and can be ticked: directory guidelines; first-party API (the server calls only Our Cocon's own API); no financial transactions (the connector can't buy or pay for anything; the subscription is sold only in the iPhone app); no AI media generation; prompt-injection safe (tool descriptions describe only what the tool does); no conversation data collected; public documentation (https://ourcocon.com/support#connect).
