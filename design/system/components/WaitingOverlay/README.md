# WaitingOverlay

Covers the whole screen while something that mustn't be interrupted runs and takes a few seconds: the App Store purchase and our server's check of it (spec 095, 5–15 s). Not drawn; built from the Dialog's parts.

## Specs

| Part | Spec |
| --- | --- |
| Backdrop | `scrim` over everything (a full-screen modal, like Dialog), padding 20 on the sides |
| Card | the Dialog card: `surface-page`, radius 30, padding 24 20 24, gap 14, max the frame width, centred |
| Spinner | the platform's large activity indicator in `olive`, hidden from screen readers |
| Title | 22/900 ink, centred: what is happening ("Setting up your subscription…") |
| Body | optional, 16/600 `ink-muted`, line-height 1.45, centred: how long, and what not to do ("This can take a few seconds. Keep the app open.") |

## Variants and states

- One look. Shown while `visible`; fades in and out (no motion with Reduce Motion).
- No buttons and no way to close it: the screen hides it when the work ends, then says how it went with a toast.
- Screen readers: `role="progressbar"`, busy, labelled by the title, read politely when it appears.

## Rules

- Only for work the person started and must wait for, that can't be undone or run in the background (a purchase, a restore). Content that loads uses skeletons (Patterns.md › Loading): never this, never a spinner on a card.
- Keep it short: if the work can take more than about 30 s, end it with a failure toast instead of leaving the overlay up.
- Built in `packages/ui`: `<WaitingOverlay visible title body />`.
