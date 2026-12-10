# App Privacy answers (spec 094 FR-005, 092 FR-004, 095 FR-018)

Where: App Store Connect › App Privacy › Get Started / Edit. These answers match the privacy manifest in
`apps/app/app.json` (`ios.privacyManifests` › `NSPrivacyCollectedDataTypes`) and the privacy policy
(https://ourcocon.com/privacy). `pnpm listings:check` fails if the table and the manifest list different
data types: change both together.

- **Do you or your third-party partners collect data from this app?** Yes.
- **Tracking:** No data is used to track people (no ads, no data brokers). `NSPrivacyTracking` is false.
- **Linked to the person:** every type below is linked to their account.

## Data types

| App Store Connect type | Manifest type | Used for | Linked | Tracking |
| --- | --- | --- | --- | --- |
| Contact Info › Name | NSPrivacyCollectedDataTypeName | App Functionality | Yes | No |
| Contact Info › Email Address | NSPrivacyCollectedDataTypeEmailAddress | App Functionality | Yes | No |
| User Content › Photos or Videos | NSPrivacyCollectedDataTypePhotosorVideos | App Functionality | Yes | No |
| User Content › Other User Content | NSPrivacyCollectedDataTypeOtherUserContent | App Functionality | Yes | No |
| Identifiers › User ID | NSPrivacyCollectedDataTypeUserID | App Functionality, Analytics | Yes | No |
| Usage Data › Product Interaction | NSPrivacyCollectedDataTypeProductInteraction | Analytics | Yes | No |
| Purchases › Purchase History | NSPrivacyCollectedDataTypePurchaseHistory | App Functionality | Yes | No |

What each covers:

- **Name, email address:** the account and the family's member list.
- **Photos:** photos added to recipes.
- **Other user content:** recipes, grocery items, family plans, reminders and notes.
- **User ID:** the account's id, used to run the app and to count feature use in PostHog (without names or anything people write).
- **Product interaction:** which features are used (PostHog, in the EU).
- **Purchase history:** whether and when someone in the family subscribed (Apple tells the server; Apple handles payment).

Not collected: location, contacts, health, financial info (card details stay with Apple), browsing or search history, sensitive info, diagnostics beyond the server's own logs, device IDs for advertising.
