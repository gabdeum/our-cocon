# Reviewer access (spec 093)

The text to paste into each review portal's sign-in or "notes for the reviewer" field. Each platform has
its own account and its own demo family, so reviewers never see each other's changes. The password is
the one sealed on the server as `prod-review-password`: type it only into the portals' password or
review-notes field, never into this file or anywhere else in the repo.

Every night at 04:00 UTC the demo family goes back to its full content, with plans and reminders around
that day. Reviewers stay signed in, and assistant connections keep working.

| Platform | Portal field | Email |
| --- | --- | --- |
| Apple (App Store Connect › App Review Information › Sign-in required) | User name / Password | `review-apple@ourcocon.com` |
| OpenAI (ChatGPT apps directory) | Test account | `review-openai@ourcocon.com` |
| Anthropic (Claude connectors directory) | Test account | `review-anthropic@ourcocon.com` |
| Google (Gemini connected apps) | Test account | `review-google@ourcocon.com` |

## Apple (App Review Information › Notes)

```
Sign in without email access:
1. Open Our Cocon and type review-apple@ourcocon.com in "Your email".
2. A Password field appears under it. Password: in the review notes field.
3. Tap "Sign in". You're in "The Martins", a demo family (Camille, Alex and Léa) with recipes, a grocery list, a shared calendar and reminders.

The demo family is reset every night, so feel free to add, change or delete anything.
To delete the account: Menu › Family › Your account › Delete my account.
```

## AI assistants (OpenAI, Anthropic, Google)

Replace `<platform>` with `openai`, `anthropic` or `google`.

```
Test account (no email access or two-factor needed):
1. Add the Our Cocon connection (https://mcp.ourcocon.com/mcp).
2. When the page asks you to sign in, type review-<platform>@ourcocon.com in "Your email".
3. A Password field appears under it. Password: in the review notes field. Tap "Sign in".
4. Tap "Allow". You're connected to "The Martins", a demo family with recipes, a grocery list, a shared calendar and reminders.

Try: "What's on our calendar this week?", "Add milk and eggs to the grocery list", "Find a quick dinner recipe".
The demo family is reset every night; your connection keeps working.
```
