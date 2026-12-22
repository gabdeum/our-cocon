# App Store metadata (spec 094 FR-005)

Where: App Store Connect › Apps › Our Cocon. Copy each field as is; `pnpm listings:check` keeps them
within Apple's limits. The price isn't written here: App Store Connect sets it (`PLAN_PRICE_USD`,
`docs/operations.md` › iPhone app › Changing the price).

## App Information

### Name

Our Cocon

### Subtitle

Family plans, meals and lists

### Primary category

Lifestyle

### Secondary category

Productivity

### Content rights

No: the app doesn't show third-party content (families add their own).

## Version page

### Promotional text

Your family's plans, reminders, recipes and grocery list in one shared place. Link ChatGPT, Claude or Gemini and just ask.

### Description

Our Cocon is one shared place for your family: plans, reminders, recipes and the grocery list, the same for everyone, on every iPhone and on the web.

FAMILY PLANS
See who's doing what, when. Add school runs, appointments and weekends away for one person or for everyone, keep a plan private, or keep a surprise from the person it's for.

REMINDERS
Give a reminder to anyone in the family, with a time if it needs one. Repeat it every week, snooze it, tick it off.

RECIPES AND SHOPPING
Keep your family's recipes together, cook step by step with timers, and add a recipe's ingredients to the grocery list in one tap. Items land in their aisle, and what's already on the list is topped up, not added twice.

EVERYONE, TOGETHER
Invite your partner and your kids. Add someone who doesn't use the app, like a grandparent or a toddler, and plan for them too. Every change shows who made it.

YOUR AI ASSISTANT, LINKED
Link ChatGPT, Claude or Gemini and ask: "What's on this week?", "Remind Alex to call Grandma on Tuesday", "Add what we need for the lasagna". You choose what each assistant may do, and can disconnect it at any time.

ONE SUBSCRIPTION FOR THE WHOLE FAMILY
Start free. After that, one monthly subscription covers everyone in your family, on every device. Payment is charged to your Apple Account when you confirm. The subscription renews every month unless you cancel at least 24 hours before the end of the period. Manage or cancel it in your Apple Account settings.

Our Cocon uses Trakt but is not endorsed or certified by Trakt.

Terms of Use: https://ourcocon.com/terms
Privacy Policy: https://ourcocon.com/privacy

### Keywords

family,calendar,grocery,shopping list,recipes,meal planner,reminders,household,organizer,chores

### Support URL

https://ourcocon.com/support

### Marketing URL

https://ourcocon.com

### Privacy Policy URL

https://ourcocon.com/privacy

### What's New

First release: family plans, reminders, recipes and the grocery list, shared with your whole family, and your AI assistant linked.

(Apple doesn't show What's New for an app's first version; use this from the second release on, rewritten each time.)

### Copyright

2026 Gabriel Demange

## Subscription (Monetization › Subscriptions › Our Cocon › cocon_family_monthly)

### Subscription display name

Our Cocon for the family

### Subscription description

Everyone in your family, on every device

### Review screenshot

The paywall (Menu › Plan › Subscribe) on an iPhone 6.9-inch simulator, signed in as the Apple review family: take it with the other screenshots (`screenshots.md`). Apple only uses it for review; it isn't shown on the App Store.

## After release

- Set `APP_STORE_URL` to the app's App Store page in `prod-app.env` and redeploy: the website's and the web app's "Get the iPhone app" links appear (`docs/operations.md` › Secrets).
- Raise `version` in `apps/app/app.json` before each later release (CLAUDE.md › Releasing).
