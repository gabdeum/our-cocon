# InviteQr

The family's invite link as a QR code, for someone in the same room to scan (spec 086).

Reference: `design/screens/OC-Onboarding-Invite.dc.html` (the mockup draws a placeholder; render a real code of the link). Needed because nothing in the system draws a QR code. It draws the code from `qrcode` (plain JavaScript) as one `react-native-svg` path, so it needs no new iPhone build.

## Specs

| Part | Spec |
| --- | --- |
| Code | 148 square by default (`size`), `ink` modules on `surface-card`, error correction M |
| Frame | `surface-card`, radius `md` 14, padding 8 (a margin phones need to read it), centred in its card |

## Variants and states

One. `size` grows it on larger screens (spec 089).

## Rules

- The value is the full link (`https://app.ourcocon.com/join/<token>`), never the 6-digit code alone.
- It is an image to a screen reader with a label ("QR code to scan in person"); the code and Copy link next to it give the same thing in words.
