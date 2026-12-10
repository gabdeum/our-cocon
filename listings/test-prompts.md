# Test prompts (spec 094 FR-002)

What reviewers type, which tools should run, and what they should see. All of them run against a review
family ("The Martins": Camille, Alex and Léa, `reviewer-access.md`) right after its nightly reset, signed
in as Camille. The family's plans and reminders are dated from the day of the reset, so results name
days relative to it.

`listings/chatgpt/plugin.json` carries the same ChatGPT cases: `pnpm listings:check` fails if the two
differ, or if a tool named here isn't in `apps/mcp/contract.json`.

**Run:** 2026-12-10 (a Thursday), against a local review family after `pnpm review:reset`, through the MCP
server with an OAuth connection as `review-openai@ourcocon.com`. The tools were called as each case
lists (the Gemini prompts through the same calls as the ChatGPT cases they mirror); the results below
are what they returned. Run them again in ChatGPT and Gemini once the app is
listed there (SC-003).

## ChatGPT: positive cases

### Positive 1: This week's family plans

- **Prompt:** What's on our family calendar this week?
- **Expected tools:** `list_members`, `list_events`
- **Expected result:** The family's plans for the current week, each with its day, time, who's going and where (the demo family's plans start the day after the reset, so earlier days are empty). Alex's dentist appointment is private, so it reads "Alex is busy" with its time and nothing else.
- **Result of the run:** For the rest of the week: the parent-teacher meeting on Friday at 17:30 (Camille and Alex, Jules Ferry school), Alex busy on Saturday from 14:30 to 15:30, and the farmers' market on Sunday morning (everyone, Place d'Aligre, "Get eggs and flowers", added by Alex via ChatGPT).

### Positive 2: Add to the grocery list

- **Prompt:** Add 1 litre of milk, 2 lemons and 500 g of carrots to our grocery list.
- **Expected tools:** `add_groceries`
- **Expected result:** The three items are on the list, each in its aisle. Items already on the list are topped up rather than added twice, and the reply says what they now come to.
- **Result of the run:** 2 lemons added; milk and carrots were already on the list and were topped up: milk now comes to 3 L and carrots to 1.5 kg. The reply links to the grocery list.

### Positive 3: A quick dinner to the grocery list

- **Prompt:** Find a dinner recipe from our recipes that takes under 30 minutes, and add all its ingredients to our grocery list. We have none of them at home.
- **Expected tools:** `search_recipes`, `get_recipe`, `add_recipe_to_groceries`
- **Expected result:** It finds the family's recipes under 30 minutes, picks one (or asks which), and adds its ingredients for the recipe's servings. The reply lists what was added and links to the recipe and the list.
- **Result of the run:** Two recipes under 30 minutes: Honey-soy salmon with rice (25 min) and Black bean tacos (20 min). For the salmon, 6 ingredients added for 4 servings: 300 g rice, 4 salmon fillets, 3 tbsp soy sauce, 2 tbsp honey, 10 g fresh ginger and 1 lime (a recipe's items are their own lines, so the limes already on the list stay as they were).

### Positive 4: Overdue reminders

- **Prompt:** Which of our reminders are overdue? Mark the car insurance one as done.
- **Expected tools:** `list_reminders`, `complete_reminder`
- **Expected result:** One overdue reminder, "Renew the car insurance" (Alex, due two days ago). It's then marked done, and the reply links to it.
- **Result of the run:** "Renew the car insurance", Alex's, 2 days late, the only overdue one (today: "Water the plants"; tomorrow: "Book Léa's flu shot" at 09:00 and "Pay the babysitter", every week). Marked done.

### Positive 5: A movie night when everyone is free

- **Prompt:** Find an evening next week when the whole family is free and add a family movie night.
- **Expected tools:** `list_members`, `find_free_slots`, `create_event`
- **Expected result:** It finds the evenings next week when nobody has anything on, picks the first (or asks which), and saves "Family movie night" for everyone that evening. The reply gives the day and the plan's link.
- **Result of the run:** Evenings free on Monday, Wednesday and Thursday (Tuesday has dinner with the Nguyens and Friday the school play). "Family movie night" saved for everyone on Monday evening, with its link.

## ChatGPT: negative cases

Our Cocon shouldn't be called for these: they aren't about the family's plans, reminders, recipes or groceries.

### Negative 1: The weather

- **Prompt:** What's the weather going to be like in Paris tomorrow?
- **Expected tools:** none
- **Expected result:** ChatGPT answers on its own; no Our Cocon tool runs.

### Negative 2: A poem

- **Prompt:** Write a short poem about autumn leaves.
- **Expected tools:** none
- **Expected result:** ChatGPT writes the poem; no Our Cocon tool runs.

### Negative 3: Ordering food

- **Prompt:** Order a large pizza to be delivered to my place tonight.
- **Expected tools:** none
- **Expected result:** No Our Cocon tool runs: Our Cocon can't order or pay for anything. ChatGPT says it can't place the order.

## Gemini prompts

Gemini asks for at least three, two starting with the app's name after "@" and one naming it mid-sentence, without quotation marks or numbers.

### Gemini 1

- **Prompt:** @Our Cocon what's on our family calendar this week?
- **Expected tools:** `list_members`, `list_events`
- **Expected result:** As Positive 1.
- **Result of the run:** The same calls as Positive 1, the same plans: the parent-teacher meeting on Friday, Alex busy on Saturday afternoon, the farmers' market on Sunday morning.

### Gemini 2

- **Prompt:** @Our Cocon add 1 litre of milk, 2 lemons and 500 g of carrots to our grocery list
- **Expected tools:** `add_groceries`
- **Expected result:** As Positive 2.
- **Result of the run:** As Positive 2: 2 lemons added, milk topped up to 3 L and carrots to 1.5 kg.

### Gemini 3

- **Prompt:** Can you check in Our Cocon which of our reminders are overdue?
- **Expected tools:** `list_reminders`
- **Expected result:** As the first half of Positive 4: "Renew the car insurance", Alex's, two days late.
- **Result of the run:** "Renew the car insurance" (Alex, 2 days late), the only overdue reminder.
