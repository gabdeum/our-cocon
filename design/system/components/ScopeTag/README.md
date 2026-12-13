# ScopeTag

Says who a settings page changes, under the page's title (spec 100, `design/ui/OC-MenuSettings.md`).

## Specs

| Variant | Spec | Use |
| --- | --- | --- |
| `scope="you"` | sage `#D9E3A8`, olive-deep text, person icon | "Just for you": Notifications, Language & display, AI assistants, Connected calendars, Your account |
| `scope="family"` | honey `#FFCF5C`, ink text, people icon | "Whole family": Family, Times of day, Kitchen & shopping, Plan |

Pill: radius 999, padding 6 12, 13/800 text, 16 px icon, gap 6. Never shrinks.

## Rules

- One per settings page, first thing under the top bar. Help & feedback has none.
- Never tappable: it describes the page.
- Screen readers hear it with the page title ("Notifications, just for you") through the TopBar's `titleLabel`; the pill itself is hidden from them.
- The words come from the app's strings (`strings.settings.scope`), so they are translated.
