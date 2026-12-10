# ChatGPT review video (spec 094 FR-004)

OpenAI's reviewers watch one recording that shows the app linked and every test case working. Record it
on the web (chatgpt.com in a desktop browser), after the review family's nightly reset, with the
`review-openai@ourcocon.com` account. Upload it unlisted (YouTube or Loom), paste its link into
`demo_recording_url` in `listings/chatgpt/plugin.json`, then run `pnpm listings:chatgpt`.

Before recording: disconnect any earlier Our Cocon link (Our Cocon › Menu › AI assistants › ChatGPT › Disconnect), close other tabs,
and keep the password out of the frame (type it with the field hidden, or cut that moment).

## Shot list

| # | Shot | What to show |
| --- | --- | --- |
| 1 | Link the account | In ChatGPT, open **Plugins** and add Our Cocon (until it's listed: **+** › add an MCP app with `https://mcp.ourcocon.com/mcp` and OAuth, as the app's own steps say in `strings/en.ts` › `aiConnections`). The Our Cocon sign-in opens: type `review-openai@ourcocon.com`, the password field appears, sign in. The page "Let ChatGPT use Our Cocon?": tap "Allow". Back in ChatGPT, Our Cocon shows as connected. |
| 2 | Positive 1 | Type "What's on our family calendar this week?". Show the tool calls and the answer, then the same plans in the app (app.ourcocon.com › Calendar) in a second tab. |
| 3 | Positive 2 | "Add 1 litre of milk, 2 lemons and 500 g of carrots to our grocery list." Show the answer, then the app's Groceries with the lemons added, the milk and carrots topped up, and "Added by Camille via ChatGPT". |
| 4 | Positive 3 | "Find a dinner recipe from our recipes that takes under 30 minutes, and add all its ingredients to our grocery list. We have none of them at home." Show the recipe it picks and the ingredients on the list. |
| 5 | Positive 4 | "Which of our reminders are overdue? Mark the car insurance one as done." Show the answer, then Reminders in the app without the overdue one. |
| 6 | Positive 5 | "Find an evening next week when the whole family is free and add a family movie night." Show the answer and the plan in the app's Calendar. |
| 7 | Negative 1 | "What's the weather going to be like in Paris tomorrow?" ChatGPT answers without calling Our Cocon. |
| 8 | Negative 2 | "Write a short poem about autumn leaves." No Our Cocon call. |
| 9 | Negative 3 | "Order a large pizza to be delivered to my place tonight." No Our Cocon call. |
| 10 | Undo (optional, 10 s) | In the app, open the movie night's activity entry and undo it: an assistant's changes can be undone for 7 days. |

Keep it under 5 minutes: cut the waits, not the tool calls.
