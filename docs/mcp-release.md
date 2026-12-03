# Changing the MCP tools

Our Cocon's tools are listed in the ChatGPT, Claude and Gemini directories. Assistants, and the directories' reviewers, rely on each tool's name and input staying as they were. This page says what may change freely, what counts as breaking, and how each platform picks up a change (spec 091).

## The contract

`apps/mcp/contract.json` is every tool as assistants see it: name, title, description, input (JSON Schema) and hints, sorted by name. After changing a tool:

```sh
pnpm --dir apps/mcp contract
```

and commit `contract.json` with the change. CI's **MCP tool contract** step fails when:

- `contract.json` doesn't match the tools (you forgot the command above), or
- on a pull request, the tools break **main's** `contract.json` (so updating the file can't hide a break):

> Breaking MCP change: search_recipes.query removed. Add a new optional field instead, or follow docs/mcp-release.md.

## Free to change (additive)

- A new tool.
- A new **optional** field.
- A field accepting more: a new enum value, a wider type (integer → number), a longer maximum.
- Titles, descriptions, the server's instructions, results (add fields; keep the ones there).

## Breaking

- Removing or renaming a tool.
- Removing or renaming a field (assistants keep sending the old name and get "Remove …: it isn't something Our Cocon stores").
- Making a field required, or adding a new required one.
- Accepting less: a removed enum value, a narrower type.

CI catches these. It doesn't catch: a tighter limit (shorter maximum, fewer items), a field whose meaning changes, or a result field removed. Treat them as breaking too.

## Instead of breaking

- **Rename a field:** add the new name as optional, accept both, keep the old one (describe it as "same as X, kept for older assistants").
- **Change what a tool does:** add a new tool (`search_recipes_v2` only as a last resort; better a clear new verb), keep the old one working.
- **Required field:** make it optional with a sensible default.

## When a break is truly needed

1. Check who uses the tool in PostHog (`mcp_tool_called` by `tool`).
2. Add the pull request label **`mcp-breaking`**: CI starts a new run that skips the break check (the "up to date" check still runs). Re-running an old run doesn't see the label.
3. Say why in the pull request, and plan each platform below.

## How each platform picks up a change

| Platform | When it sees a change | What to do |
| --- | --- | --- |
| Claude | Live: it lists the tools on every connection. | Nothing. |
| ChatGPT | When it rescans the server, or at once with **Rescan** in its portal (the app's page in OpenAI's developer platform). | For a listed app, a changed tool can need a new review: submit it. |
| Gemini | Only with a new version submitted in its portal, reviewed by Google. | Submit a new version; until it's approved, Gemini uses the old tool list against the new server, so the old tools must keep working. |

Deploy to staging and check with MCP Inspector (`npx @modelcontextprotocol/inspector`, URL `https://mcp-staging.ourcocon.com/mcp`) that every tool lists with its title and hints before releasing to prod.
