# OC-AdminCheckins

Route: `/settings/admin-checkins`, from Menu › Settings › "Family check-ins" (a row of its own under Recently deleted, sub "Admin", `chat` icon). Spec 083. **App admins only**: anyone else is sent back to the Menu, and the row isn't shown.

Source: `design/screens/OC-AdminCheckins.dc.html`. Its copy is binding; the copy below in *italics* isn't drawn and was written for spec 083.

## Structure

1. TopBar: back ("Back to Menu"), title "Family check-ins" once scrolled. Then the heading "Family check-ins" and "Admin · only you see this". (The drawing puts back, title and subtitle on one row.)
2. White card:
   - SettingRow "Pause check-ins" · "Nothing is sent to our family"
   - SettingRow "Ask answered questions again" · "For testing the same forms twice"
   - "How often" · "Default is every 14 days", Stepper 1–60 ("Fewer days" / "More days"), value "N days" (14 is the default and saves as none).
3. Overline "Ask these next": a RemovablePill per set, in order ("Cooking mode · used a lot", × "Remove Cooking mode, used a lot"), then AddPill "+ Add questions". Hint "Empty means the usual pick from what your family used most."
4. Overline "Send by": three Choices "Reminder", "Push", "Email" (olive when on).
5. Callout (context): "Our family's answers stay out of the results." (The drawing has an info icon; the design system has none, so no icon.)
6. Buttons: "Send a check-in now" (ink, lg), "Preview a form" (soft), "Reset our check-in history" (warn link).

Scenario words in set labels: heavy *"used a lot"*, light *"used a little"*, lapsed *"not used lately"*, never_used *"never used"*.

## Behaviour

- Every change saves at once. *"Couldn't do that. Check your connection and try again."* (toast) if it couldn't, and the control goes back.
- "+ Add questions" opens a sheet titled "Ask these next" listing every module's sets as checkboxes; ticking adds at the end, unticking removes. Close: *"Close"*.
- "Send a check-in now": expires the open check-in and asks for a new one; toast *"Check-in on its way. It'll be in your reminders within a minute."* Not in the Founders' circle: *"Your family isn't in the Founders' circle yet. Join it in Menu › Family."*
- "Preview a form": the same sheet titled "Preview a form", one set per row; tapping one opens OC-Checkin at `/checkin/preview?preview=<feature.scenario>` with the banner *"Preview, answers aren't saved"*. Nothing is saved or tracked; Send shows the done screen, which goes back here.
- "Reset our check-in history": Dialog "Reset our check-ins?" · "This deletes your family's check-in answers and history. Real families aren't affected." · "Reset" (danger) / "Cancel". Then toast *"Check-in history reset."*

## Events

`settings_row_opened { row: 'admin' }`, `admin_checkin_sent_now { forced_sets }`, `admin_checkin_reset`.
