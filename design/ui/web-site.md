# UI doc — Website (ourcocon.com) and launch app changes

Binding for spec 090 (website) and spec 092 (account deletion for owners). Tokens, type and components come from the Our Cocon design system (`design/system/tokens.json`, `components/bundle.css`): never hard-code a value that has a token. From the launch handoff (2026-12-03); trimmed to what the code doesn't already have (`specs/LAUNCH-GAPS.md`).

## 1. Website (spec 090)

Source files in `design/screens/`:

| File | Page | Notes |
| --- | --- | --- |
| `OC-Web-Header.dc.html` | Shared header | Peapod mark (`design/brand/logo-mark.svg`, cream background removed, 44 px) + "Our Cocon" 18/900. Nav: AI assistants, Support, Contact, "Get the app" (olive pill) |
| `OC-Web-Footer.dc.html` | Shared footer | `surface-soft` band, 3 link columns (Product, Help, Legal), © line |
| `OC-Web-Home.dc.html` | `/` | Hero + phone mock, 4 feature cards, AI section (ink band), 3 steps, "Made for everyone", honey download band (`#download`) |
| `OC-Web-Support.dc.html` | `/support` | 4 guides (ChatGPT, Claude, Gemini, Any other assistant; the section's anchor is `#connect`), FAQ, data + contact cards |
| `OC-Web-Contact.dc.html` | `/contact` | Contact details + form |
| `OC-Web-Privacy.dc.html` | `/privacy` | Summary card + 9 sections. Body copy lives in Markdown (spec 090 FR-006) |
| `OC-Web-Terms.dc.html` | `/terms` | Summary card + 9 sections. Same |

Layout rules:
- Content max width 1160 px (legal pages 760 px), side padding 20 px.
- Everything wraps with flex-wrap / `repeat(auto-fit, minmax(…))`; no breakpoint-specific markup. Headline sizes use `clamp()` exactly as in the files.
- Section spacing 80 px desktop; cards radius 22, hero/CTA radius 28, pills 999.
- Touch targets ≥ 44 px on every link and button.
- One ink main button per section; the App Store button is ink, "Use it on the web" is `surface-soft`.

Copy rules: feature order and names are **Family plans → Reminders → Recipes and shopping → Lists to share (Coming soon)**. Say "family plans", "link your AI assistant", "your information"; never "events", "MCP", "data" in site copy (except "MCP server" once, in the "Any other assistant" guide). The app keeps its own words ("Connect", "Disconnect"); the site's "link" is fine next to them (decision D2 in `specs/LAUNCH-GAPS.md`).

Addresses (already filled in the design files): the web app is `https://app.ourcocon.com`; the connection address is `https://mcp.ourcocon.com/mcp`.

Placeholders Gabriel fills before the prod release (the build fails while any remain, spec 090 FR-007): `[DATE]`, `[COMPANY NAME]`, `[ADDRESS]`, `[REGION]`, `[MINIMUM AGE]`, `[FREE PERIOD]`, `[PRICE]`, `[FREE PERIOD AND PRICE]`, `[COUNTRY]`, `[30]`, `[COMPANY NAME AND ADDRESS]`. While publishing as an individual, "[COMPANY NAME]" reads "Our Cocon, operated by Gabriel Demange". App Store links in the files point to `https://apps.apple.com`: the real link comes from config (spec 090 FR-005).

States not drawn:
- **App Store link not set yet:** the App Store button reads "Coming soon to the App Store", not a link (`surface-soft`, no ink). "Use it on the web" stays.
- **Android:** a caption under the download buttons: "Android: coming soon."
- **Contact form:** missing email → "Add your email so we can reply."; missing message → "Write a short message first."; sending → the button reads "Sending…" and is disabled; sent → the form is replaced by "Thanks! We'll get back to you within two working days."; failed → warn callout "Your message didn't send. Try again, or email hello@ourcocon.com."
- **Copy button** next to the connection address: "Copy" → "Copied ✓" for 2 s.
- **Contact form, badly formed email:** "That email doesn't look right. Check it and try again." (spec 090 build).
- **Contact form without JavaScript:** the form is replaced by "To send us a message, email hello@ourcocon.com." (the address is a mailto link).
- **404 page** (not drawn; header and footer as the others): eyebrow "404", title "Page not found", line "This page doesn't exist, or it has moved.", ink button "Go to the home page".
- **Keyboard:** a "Skip to content" link appears at the top when tabbing in.
- **Privacy policy additions (spec 090 build, for Gabriel and the lawyer to check):** § 2 gains "**Feature use:** which parts of the app your family uses (recipes, groceries, the calendar, reminders, assistants), to improve the app and choose which questions to ask in surveys." (032-later L174); § 5 gains "PostHog, for counting how features are used (in the EU), without your name or what you write."

Demo content in the hero phone mock (Camille, Léa, Alex, quiche) is illustrative, not live.

## 2. App: Delete my account for owners (spec 092)

Settings › Family › Your account, built from the existing Dialog. Today the owner sees only "Delete family"; from 092 everyone sees "Delete my account" (danger text row, last in the section), and the owner also keeps "Delete family" above it.

| Who | Dialog title | Body |
| --- | --- | --- |
| Not the owner (unchanged) | "Delete your account?" | "Your recipes and events stay with the family. You'll be signed out on every device." |
| Owner, others with the app in the Cocon | "Delete your account?" | "{name} becomes the owner. Your family keeps the Cocon and everything in it. You'll be signed out on every device." |
| Owner, nobody else with the app | "Delete your account and your Cocon?" | "Your account and your whole Cocon, with all its recipes, plans, reminders and lists, are deleted. This can't be undone." |

Buttons: danger "Delete my account", soft "Keep it" (existing). Failure: the existing warn toast "Couldn't save. Try again." No typed confirmation.
