# Screenshots (spec 094 FR-006)

App Store Connect needs one set per device family. The images aren't committed: take them, upload them,
keep them where you keep other release files.

| Device | Simulator | Size (portrait) |
| --- | --- | --- |
| iPhone 6.9-inch (required; Apple scales it down for smaller iPhones) | iPhone 17 Pro Max (or 16 Pro Max) | 1320 × 2868 |
| iPad 13-inch (required: the app supports iPad) | iPad Pro 13-inch (M4 or later) | 2064 × 2752 |

Check the sizes App Store Connect asks for on the version page before you start: Apple adds sizes with
new devices.

## Screens, in this order

1. **Home**: the day's plans and reminders.
2. **Calendar**: the week, with plans for several people.
3. **Reminders**: with the overdue one and a repeating one.
4. **A recipe**: Leek & bacon quiche, or cooking mode on a step with a timer.
5. **Groceries**: the list in aisles, with a few items ticked.
6. **The paywall** (Menu › Plan › Subscribe), iPhone only: the subscription's review screenshot, not shown on the App Store.

## Steps

The local review family has the same content as prod's (the same `reset_review_family`), so the shots
are taken locally, from the same code as the TestFlight build, without the prod password.

1. Check out the commit the TestFlight build was made from, run `pnpm dev`, then `pnpm review:reset` (fresh content dated from today).
2. Build a Release version onto the simulator (no development menu or overlay; close everything heavy first, 8 GB Mac): `TMPDIR=$(mktemp -d) pnpm --dir apps/app exec expo run:ios --configuration Release --device "iPhone 17 Pro Max"`. Afterwards, restart `pnpm dev` with `--clear` (a Release bundle can leave Metro's cache stale).
3. Sign in as `review-apple@ourcocon.com` with the local password `review-local-password` (Mailpit isn't needed).
4. Set the status bar to a clean time and full battery:
   `xcrun simctl status_bar booted override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3`
5. Open each screen above, then take its shot:
   `xcrun simctl io booted screenshot ~/Desktop/cocon-iphone-1-home.png` (change the number and name each time).
6. Repeat on the iPad simulator (`--device "iPad Pro 13-inch (M4)"`), in portrait.
7. Upload in App Store Connect › the version › Previews and Screenshots, in the order above.
