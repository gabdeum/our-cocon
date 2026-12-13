# OC-SettingsFamily — Family and your account

> **Account part replaced by spec 100** (2026-12-13): Your account and the Family page follow `OC-MenuSettings.md`; the member rows, invite and sheets here still apply.

Source `screens/OC-SettingsFamily.dc.html` · Route `/settings/family` · Specs 003, 033, 029, 080 · Sign-in pages: OC-Welcome.md

## Layout
1. TopBar (spec 050): back "Back to Menu", title "Family" (`titleMode="always"`); then the lead "Who's in the family, and your own account."
2. **Family name** (032-later L187, not drawn): a card with one row "Family name" and the name. The owner taps it → BottomSheet "Family name": TextField "Family name" (hint "Everyone in the family sees it, and it shows on invites.", up to 60), footer "Cancel" · "Save" (busy "Saving…"). Empty: warning "Give your family a name."; couldn't save: warning "Couldn't save. Try again." inside the sheet. Other members see the name without a chevron.
3. **Members**: rows — avatar in member color, name, sub-line "Has the app" or "Added by {name}", trailing "Owner" / "Can edit" / "No account". Then two dashed buttons side by side "+ Invite someone" · "+ Add without app", and hint "Add kids or anyone who won't use the app. They get a color in the calendar, and you choose who takes them to things."
4. **My color** / "Your events show in this color for everyone. Taken colors show who has them.": 4 × 2 ColorSwatch grid (60 tall, radius 18): Honey, Rose, Sky, Mint, Lilac, Peach, Pistachio, Clay. Mine has a double ring; taken ones show the initial and can't be picked. Tapping a free one saves at once. (Moved here from OC-CalSettings, spec 033; the canvas still shows it there.)
5. **Founders' circle** (spec 080, founders only; not drawn): a card with one row: icon tile `chat`, "Your family is a founder", sub-line "A 2-minute check-in every 2 weeks". Below the card, danger link "Leave the circle" → Dialog (warning icon) "Leave the Founders' circle?" · "Check-ins stop, and your place goes to nobody else. Free time you've already earned stays." · danger "Leave" · soft "Stay". Leaving hides the section. Disabled offline.
6. **Your account**: "Your name" row with the name and a chevron; "Sign out" (olive link row); below the card, the owner's danger link "Delete family", then everyone's danger link "Delete my account" → Dialog "Delete your account?" · "Your recipes and events stay with the family. You'll be signed out on every device." · danger "Delete my account" · soft "Keep it". For the owner (spec 092, `web-site.md` § 2) the body reads "{name} becomes the owner. Your family keeps the Cocon and everything in it. You'll be signed out on every device." ({name}: the member with the app who joined first), or, with nobody else with the app, "Delete your account and your Cocon?" · "Your account and your whole Cocon, with all its recipes, plans, reminders and lists, are deleted. This can't be undone."

## Add without app (sheet, not drawn)
Title "Add a family member"; lead "For kids or anyone who won't use the app."; "Name" input; "Color" swatches (free ones first, the first free one picked); ink "Add" (busy "Adding…"). Error: "Give them a name."

## A member without the app (sheet, not drawn)
Titled with their name: outline buttons "Rename" (sheet "Rename": "Name" input, "Cancel" · "Save", busy "Saving…"), "Change color" (sheet "Change color" with the swatch grid; the member's color reads "{Color}, picked"), "Invite {name}" (the same invite sheet, titled "Invite {name}", for them only: single use, 24 hours, with its own code; the share message is "Join {family} on Our Cocon as {name}: {link}"; opening it, they join as that member and keep their color and events), then danger link "Remove" → Dialog "Remove {name}?" · "Their name and color come off the family list." · "Remove" · "Keep {name}". When they have upcoming events (spec 035) the Dialog reads "Move {name}'s {n} upcoming events to Everyone?" ("…1 upcoming event…") · "Their past events stay on the calendar. Their name and color come off the family list." · "Remove" · "Keep {name}": events that were only theirs go to Everyone, they come off shared ones, and past events keep them in grey (`member-removed`).

## Behaviour
Every change saves instantly and applies to the whole family. Only the owner can change roles (tap a member → sheet "Make owner", "Remove from family") and sees "Delete family" (above "Delete my account", spec 092). Tapping a member without the app → sheet "Rename", "Change color", "Remove" (confirm "Move James's {n} upcoming events to Everyone?"). The owner's own row and, for other members, every row are not tappable. Every member can invite.

## Family and Account details (spec 003)
| Element | Result |
| --- | --- |
| "Invite someone" | Spec 086: opens the family's invite in a BottomSheet "Invite someone" (a centred card from 600): the Invite card from OC-Onboarding › Invite (QR code, code "482 917", "Works for 24 hours · {host}/join", soft "Copy link" → toast "Link copied") and its callout; footer ink "Send invite" (share icon; share sheet with "Join {family} on Our Cocon: {link}") with the danger text button "Stop this invite" under it (toast "Invite stopped. That code and link no longer work."). One invite per family, made when there's none (24 hours, anyone can use it until then); while it loads the sheet reads "Creating link…". |
| Member row (owner only) | BottomSheet titled with the member's name: outline button "Make owner", danger link "Remove from family". |
| "Make owner" | Dialog (warning icon): "Make {name} the owner?" / "You'll stay in the family and can still edit. Only the owner manages members." · "Make owner" · "Cancel" |
| "Remove from family" | Dialog: "Remove {name} from the family?" / "They'll lose access to the family's recipes and groceries right away. You can invite them again later." · "Remove" · "Keep {name}" |
| "Your name" | BottomSheet "Your name": TextField "Your name" (hint "Shown to your family"), footer "Cancel" · "Save" (busy "Saving…"). |
| "Delete family" | Dialog: "Delete “{family}”?" / "This removes the family and everything in it for all {n} members. This can't be undone." · "Delete family" · "Keep it" → Set up your family. |
| "Delete my account" | → Sign in. |
| "Sign out" | → Sign in (`/welcome`). |

## States
| State | Copy and behaviour |
| --- | --- |
| Share sheet not available (some browsers) | The message is copied; StatusBanner "Invite link copied. Send it to them by message." |
| Invite couldn't be created | in the invite sheet, warn line "Couldn't create an invite. Try again." |
| Too many invites | in the invite sheet, warn line "Too many tries. Wait a minute, then try again." |
| A change failed | warn toast "Couldn't save. Try again." |
| Name missing | TextField warning "Add your name so your family knows who you are." |
| Color just taken by someone else | StatusBanner "Someone else just took that color. Pick another." |
| A member added before you left | Sub-line "Added by a former member" |
| Name couldn't be saved | TextField warning "Couldn't save. Try again." inside the sheet (a StatusBanner would be hidden behind it). |
