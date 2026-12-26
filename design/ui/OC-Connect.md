# OC-Connect — AI assistants

Source `screens/OC-Connect.dc.html` · Route `/settings/ai` · Specs 025, 024, 044, 060

## Layout
1. TopBar (spec 050): back "Back to Menu", title "AI assistants" (`titleMode="always"`); the lead is the first line of content.
2. Title "AI assistants"; lead "Let your AI save recipes, fill the grocery list and add events for you. Each person connects their own." (spec 044; the canvas still shows the earlier lead)
3. One row per assistant: initial tile, name, status ("Connected · used {timeAgo}" in olive-deep, or "Not connected"), action "Manage" (muted link) or olive sm "Connect".
4. "What AI can do": caption "For the AI assistants you connect. Everyone in your family chooses for their own.", then a SettingRow with a switch per permission: "Create & edit recipes", "Change the grocery list", "Add & change plans" (spec 044, not drawn: a row like the others), "Add & change to-dos" (spec 060, not drawn: a row like the others), "Lists: read and change" (spec 111, not drawn: a row like the others; off also stops reading lists), "Delete recipes" (on = allowed). One tap changes it (changed 2026-10-26 from the drawn "Allowed" values, which opened a choice). Settings are per person (apply to this member's assistants only).
5. Sage card "Try saying": “Save my mum's ratatouille to Our Cocon. It serves 4.”, “Add what I need for the quiche to our groceries.” and “Add James’s pediatrician on Wednesday morning.” (spec 044, a third line like the others)

## Connect sheet (not drawn; BottomSheet)
Title "Connect {assistant}" · numbered steps (from spec 025) · read-only field with the Our Cocon address + "Copy" · ink "I've done this — check connection" · results "Connected!" (sage) or warn "Not connected yet. Check step 2 and try again."

Steps (checked against each assistant's help pages on 2026-10-26, spec 025 FR-005). Menu and button names (below in bold) are highlighted like amounts in recipe steps (StepCard › amount highlight). The address is `https://mcp.ourcocon.com/mcp` (LinkField, screen-reader name "Our Cocon address"; "Copied ✓" for 2 s).
- **Claude** (from its directory, no address field): see `OC-MenuSettings.md` › AI assistants.
- **ChatGPT** (from its plugin page, no address field): 1. "Open Our Cocon’s page in ChatGPT." Button (olive) **Open Our Cocon in ChatGPT** → `https://chatgpt.com/plugins/plugin_asdk_app_6b1d8e5118848191b4921f1c49ddd07f?open_in_app`. 2. "Sign in to ChatGPT if asked, then tap **Connect**." 3. "When ChatGPT asks, sign in to Our Cocon and tap **Allow**." Under the steps, caption ink-muted: "ChatGPT sometimes stops a request for a safety check. If that happens, just ask again." Then the note (surface-soft): "Once connected, Our Cocon works everywhere you use ChatGPT with the same account."
- **Gemini:** 1. "Copy the Our Cocon address below." 2. "On gemini.google.com, open **Settings › Connected Apps**. Under **Custom apps**, choose **Add a custom app**, paste the address and tap **Next**." 3. "When Gemini asks, sign in to Our Cocon and tap **Allow**." Under the steps, caption ink-muted: "For now, Gemini only offers this in the US, with a personal Google account."
- After "Connected!", the footer button reads "Close".

## Manage sheet (not drawn)
Title "{assistant}" · "Last used {timeAgo}" · the "What AI can do" rows (read-only; changed on the screen) · danger "Disconnect" → Dialog "Disconnect {assistant}?" · "It won't be able to see or change your recipes, groceries and calendar." · "Disconnect" / "Cancel".

## States
| State | Shows |
| --- | --- |
| Loading | The three rows with their tiles and names, no status or action |
| Couldn't load | warn Callout "Couldn't load your AI assistants. Check your connection and try again." + soft "Try again" |
| Used | "Connected · used just now" (under a minute) / "{n} min ago" / "{n} h ago" / "{n} day(s) ago"; before its first call, the time it was allowed |
| Not available yet | Status "Not available yet" (muted), no action; under the list, caption ink-muted "{assistant} can't connect to apps like Our Cocon yet. We'll add it here as soon as it can." |
| Another app | An app connected that isn't Claude, ChatGPT or Gemini (it can't be told apart by its return address): an extra row titled with the name it gave itself in quotes (“Claude Code”), or "Another AI app", honey tile with its first letter, "Connected · used {timeAgo}" and "Manage" |
| Permission not saved | the switch goes back; warn Callout above the rows "Couldn't save. Check your connection and try again." |
| Disconnect fails | warn Callout in the Manage sheet "Couldn't disconnect. Check your connection and try again." |
| Offline | OfflineBanner; "Connect", "Disconnect" and the permission switches are off |
| Menu › Settings | "AI assistants" row with "{n} connected" in olive-deep, or "Not connected" (OC-Menu, spec 029) |

## Approve access (not drawn; page, spec 023)
Route `/oauth/consent?authorization_id=…`. Supabase's OAuth server sends the member here when an assistant connects. Built from WelcomeHeader (logo, title, lead), Text, Callout and Button.
- Title "Let {assistant} use Our Cocon?" ({assistant} is the name the assistant registered with, or "Your AI assistant"); lead "It will see and change your family's things in Our Cocon, like recipes and the grocery list, as you. You can disconnect it any time in Menu › AI assistants." (spec 029 FR-012: there's no Settings screen any more)
- The title names the assistant only when its return address proves it (claude.ai → Claude, the same rule that names its writes). Otherwise it quotes the name the app gave itself: "Let “{name}” use Our Cocon?". When that name claims to be a known assistant, a warn Callout above the line: "This app calls itself {name}, but it would send you back to {host}. Only allow it if you trust {host}."
- Line in ink-muted: "After this you'll go back to {host}." (where the code goes: what tells a real assistant from one using its name).
- Ink block "Allow" (busy "Connecting…"), then soft block "Don't allow".
- After: info Callout "All set. You can go back to {assistant}." or "{assistant} wasn't given access.", while the page sends the member back.
- Already allowed before: straight back to the assistant, nothing shown.
- Signed out: Sign in (OC-Welcome) with title "Sign in to connect your AI assistant", lead "Then you'll choose whether it can use Our Cocon.", coming back here. A reviewer's email (`review-…@ourcocon.com`, spec 093) shows the password field there too.
- Old, used or malformed request: warn Callout "This request has expired. Go back to your AI assistant and connect again."
- Allow or Don't allow fails: warn Callout "Couldn't connect. Check your connection and try again."
