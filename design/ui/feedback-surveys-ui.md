# Feedback check-ins · UI (binding)

Applies to specs 080 (Founders' circle), 082 (form and reminder) and 083 (email, admin). Uses the Our Cocon design system tokens only (Honey & Olive, Nunito). Values below are binding; the `.dc.html` files show them.

## What is new and what is a placeholder

| File | New (build it) | Placeholder (keep what the app has) |
| --- | --- | --- |
| `OC-CheckinReminderRow.dc.html` | The check-in row only | The white card around it = the existing Home reminders card |
| `OC-Checkin.dc.html` | Whole screen | none |
| `OC-CheckinDone.dc.html` | Whole screen | none |
| `OC-FoundersInvite.dc.html` | The bottom sheet content | The scrim and sheet container = the existing sheet component |
| `OC-CheckinEmail.dc.html` | The email body (inside the 600 px frame) | The "From / subject" header strip is only there to show the subject |
| `OC-AdminCheckins.dc.html` | Whole screen | Back button and header = the existing pushed-screen header |

Not mocked: the full Home, the reminders lists, the calendar. Keep them as they are; the check-in row just appears in them (082 FR-004).

## Check-in reminder row

- Height ≥ 72; padding 14; gap 12; background `surface-soft` to stand out from task rows; divider below = existing row divider.
- Icon disc 44, `honey`, speech-bubble icon 22 (`ink`, stroke 2.2).
- Title "2-minute check-in" `body` 16/900. Sub-line `caption` 13/600 `ink-muted`: "<Feature A> and <feature B> · N questions" (N = questions in the instance, closing question not counted).
- Tag "+1 month": `tag` 12/800, `sage` fill, `olive-deep` text, pill, on the title's line 8 after it (it wraps under a long title). Only for founders (always true today).
- No chevron (2026-12-04, Gabriel: a tighter row; `OC-CheckinReminderRow.dc.html` still draws the chevron and the tag at the end). Whole row is one tap target opening the form. No tick box.
- ⋮ button on the row (44 tap area; task rows have no swipe or ⋮ since spec 058), opening a menu sheet: "Later" (the drawer's snooze choices), "Skip" (no confirmation; toast "Skipped. See you next time." with Undo).

## Form (`/checkin/:instanceId`)

- Background `surface-page`. Padding 56 top (below the safe area), 20 sides, 28 bottom. Vertical gap 24.
- Top bar: close button 44 round `surface-card` with × (stroke 2.6, label "Close and finish later"); progress = one segment per question, 8 tall, gap 6: done `olive-muted`, current `olive`, upcoming `line-strong`; counter "2 of 5" `caption` 13/800 `ink-muted`.
- Context callout (first question of each set only): `sage` fill, radius 16, padding 12 × 14, icon 20 `olive-deep`, text `body-sm` 15/700 `olive-deep`.
- Overline: feature label (`overline` style). Question: `display-lg` 28/900, -0.5 letter-spacing. Optional hint under it: `body-sm` 15/600 `ink-muted`.
- Footer pinned to the bottom: "Next" (last question: "Send") ink pill 58, `label-lg` white; under it "Skip this question" link 15/700 `olive`, min height 44. Text questions show "Skip" only when empty.

### Question widgets

| Type | Widget |
| --- | --- |
| `rating_5` | 5 stacked pill rows, 52 tall, gap 8, border 2 `line-strong`, white; number badge 40 round `surface-soft` + label 16/800. Selected: fill and border `olive`, white text, badge white with `olive` number. `role="radiogroup"` / `radio`. Tapping selects; "Next" moves on. |
| `single_choice` | Same rows as rating, without the number badge (radio dot 22 instead). "Other…" row opens a text field (54 tall, radius 16, border 2) right under it. |
| `multi_choice` | Same rows with a checkbox 24 (radius 8, border 2 `line-dashed`; checked `olive` with white tick). Hint "Pick all that apply". |
| `top_n` | Same as multi_choice; hint "Pick up to 2". After N picks, the other rows dim to 0.4 and can't be selected until one is unpicked. |
| `yes_no` | Two equal pills side by side, 58 tall, gap 10: "Yes" / "No". Selected = `olive`. |
| `short_text` | One-line field, 54 tall, radius 16, border 2 `line-strong` (`olive` when focused), placeholder `ink-muted`. Counter "0 / 200" `caption` under it, right-aligned. |
| `long_text` | Multi-line field, min 140 tall, grows to 6 lines then scrolls; same styling; counter "0 / 1000". Keyboard opens on show. |

- Closing question (always last): overline "Last one", prompt "Anything you wish Cocon could do?", hint "Ideas, annoyances, anything. Optional.", `long_text`.

### Copy not drawn (spec 082)

- Row: screen-reader name "Open the 2-minute check-in"; ⋮ "More for the check-in". Snoozed: the "Snoozed" pill in the tag's place, sub-line "Snoozed until Thu, Nov 12".
- ⋮ menu sheet: title "2-minute check-in"; group "Later" with the drawer's snooze choices and "Pick a date…"; then "Skip".
- Form: progress "Question 2 of 5"; rating group "Rating from 1 to 5"; "Other…" field named "Your answer"; Send busy "Sending…".
- Expired or skipped link: the done screen's layout with a soft speech-bubble disc, "This check-in has closed. Your next one comes in about 2 weeks." and "Back to home". Couldn't load: "Couldn't open the check-in. Check your connection and try again."

## Done screen

- Centered column, top padding 120. Check disc 96 `sage` with check 44 `olive-deep`.
- "Thanks, that really helps" 28/900; line `body-lg` 17/600 `ink-muted`, max 310 wide.
- Reward card: `honey`, radius 22, padding 16; gift icon in a 48 `surface-page` disc; "+1 month free" 17/900 and "Your family is now free until <date>" 15/700. Hidden until the entitlements spec provides the date (082 FR-013).
- Footnote `caption`: "Next check-in in about 2 weeks."
- "Back to home" ink pill 58 at the bottom.

## Founders' circle invite (bottom sheet)

- Existing sheet: `surface-page`, top radius 32, handle 40 × 5 `line-handle`, padding 12 / 20 / 28, gap 18.
- Places tag: `honey` pill "[N] of 100 places left", `tag` style. Always shown.
- Title "Join the Founders' circle" 28/900. Body 16/600 `ink-muted`: "Help shape Cocon for families like yours, and stay free for longer."
- White card (radius 22) with 3 rows (icon disc 40 + title 16/800 + sub 13/600 `ink-muted`):
  1. sage disc, speech bubble: "A 2-minute check-in every 2 weeks" / "Right in the app, about what you use"
  2. honey disc, gift: "+1 month free for each one" / "On top of your first free month"
  3. soft disc, sun: "Your ideas, built first" / "Skip a check-in anytime, no penalty"
- "Join the circle" ink pill 58 (busy "Joining…"); "Not now" link 15/700 `olive`. Closing it with the scrim or a swipe counts as "Not now". Once is for good when it opened by itself; opened from Plan, it only closes.
- Full when joining: the sheet closes and a toast says "The Founders' circle just filled up. Thanks for your interest!". Any other failure: warn toast "We couldn't add you right now. Try again in a moment.", and the sheet stays open.
- Settings › Family's Founders' circle row and its leave dialog: see `OC-SettingsFamily.md` (not drawn).

## Email

- 600 px wide, `surface-page` around a white card (radius 28, padding 32, gap 18).
- Wordmark "Our Cocon" 18/900 `olive`. Title "Hi <first name>, your check-in is ready" 28/900.
- Body 17/600 `ink-muted`: "N quick questions about <feature A> and <feature B>, the things your family used most these past 2 weeks."
- Button "Answer in the app": ink pill 54, padding 0 28, white 17/900.
- Callout `surface-soft`, radius 16: gift icon + "Founders get +1 month free for each check-in."
- Line: "You'll also find it in your reminders on Home until <expiry date>."
- Footer 13/600 `ink-muted`: "You get this because your family is in the Founders' circle. Stop check-in emails (the reminder in the app stays)."
- Email clients: inline styles, Nunito with a system-font fallback, no SVG (use PNG icons hosted on ourcocon.com).

## Admin · Family check-ins

- Header: back button 44 + title "Family check-ins" 28/900 + sub "Admin · only you see this" 13/700 `ink-muted`.
- White card: two switch rows (title 16/800, hint 13/600) — "Pause check-ins" / "Nothing is sent to our family"; "Ask answered questions again" / "For testing the same forms twice" — then "How often" with −/+ round buttons 44 (`surface-soft`) and "14 days" 16/900 tabular.
- "Ask these next" overline; chips = `olive` pills 44 tall with × (36 tap area); "+ Add questions" dashed pill. Hint: "Empty means the usual pick from what your family used most."
- "Send by" overline; three equal pills 44: Reminder / Push / Email, on = `olive` white, off = `surface-soft` ink (`aria-pressed`).
- Sage callout: "Our family's answers stay out of the results."
- Bottom: "Send a check-in now" ink 58; "Preview a form" `surface-soft` 54; "Reset our check-in history" link `danger`.

## Starter questions

2–3 per set; one example each, to set the tone. Ask about the family's habits, not about Cocon's quality ("What made you stop…", not "Why don't you like…").

| Feature | heavy | light / lapsed | never_used |
| --- | --- | --- | --- |
| Recipes | What's the most annoying part of adding a recipe? (short_text) | What made you go back to your old way of keeping recipes? (single_choice + Other) | Where do your family's recipes live today? (single_choice + Other) |
| Groceries | Does the aisle order match your store? (rating_5) | Who in the family still uses another list app? (single_choice) | How does your family share the shopping list now? (single_choice + Other) |
| Cooking mode | How useful are the timers while you cook? (rating_5) | What made you leave cooking mode mid-recipe? (multi_choice + Other) | Did you know recipes have a step-by-step cooking mode? (yes_no) |
| Calendar | What's missing for planning your week? (long_text) | Is it because your events live in another calendar? (yes_no) | Which calendar does your family use today? (single_choice + Other) |
| Reminders | Are notifications too many, too few, or right? (single_choice) | What made you stop using reminders? (multi_choice + Other) | Which household tasks do you forget most? (short_text) |
| Assistant | What do you ask your assistant to do in Cocon most? (short_text) | What did the assistant get wrong? (long_text) | Do you use ChatGPT, Claude or Gemini at home? (multi_choice) |

Rating labels (low → high), default: "Not useful", "A little useful", "Useful", "Very useful", "Can't do without it".

## Accessibility

- Every icon-only button has a label (close, back, chip remove, −/+).
- Progress bar: `role="progressbar"` with "Question N of M".
- Answer groups use radio/checkbox semantics; selection is announced.
- Largest text size: question titles wrap, option rows grow in height, nothing truncates.
