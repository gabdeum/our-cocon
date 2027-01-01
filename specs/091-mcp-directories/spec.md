# Feature Specification: 091 — MCP server ready for the AI directories

**Status**: Ready · **Depends on**: 001 (deploys, Caddy, alerts), 023/024/044/060 (the MCP server and its tools), 025 (AI assistants settings), 079 (`mcp_tool_called`)
**Input**: Listing Our Cocon in the ChatGPT, Claude and Gemini directories puts the existing `mcp.ourcocon.com` server in front of reviewers and many more families. It already has OAuth, the consent page, staging, tool titles and annotations, and per-member limits (`specs/LAUNCH-GAPS.md`, requirements 1–9). This spec adds what's missing: health, logs, error tracking, a daily cap, deploys without a gap, domain verification, pre-registered clients and a stable tool contract.
**Design**: none (no screens).

## User Scenarios & Testing

### User Story 1 — A reviewer mid-test during a deploy (P1)
**Given** a reviewer is calling tools from ChatGPT, **When** a new version deploys to prod, **Then** none of their calls fails.

### User Story 2 — Gabriel hears about a failure (P1)
**Given** the database stops answering, **When** UptimeRobot checks `https://mcp.ourcocon.com/health`, **Then** it gets 503 and Gabriel is emailed; a tool call that fails with an unexpected error shows in PostHog's error tracking with the tool name and error code, never the family's content.

### User Story 3 — A portal with pre-registered clients (P1)
**Given** the Gemini portal asks for a client ID and secret, **When** Gabriel runs the documented command for prod, **Then** he gets a client ID and secret for Gemini's redirect URI, the portal links the account, and changes show "via Gemini".

### User Story 4 — A breaking change is stopped (P1)
**Given** a PR renames `search_recipes`' `query` field, **Then** CI fails with "Breaking MCP change: search_recipes.query removed. Add a new optional field instead, or follow docs/mcp-release.md."

### Edge cases
- A member past 2,000 calls in a day gets "You've reached today's limit for AI assistants. It resets at midnight UTC." (MCP error, not an HTTP 429, so the assistant reads it). The per-minute limit stays as it is.
- The server restarts: in-memory counts start afresh (accepted, as today).
- A verification value isn't set: that path answers 404.
- An additive change (new tool, new optional field) passes CI but must update `contract.json` in the same PR (the check says so).
- A pre-registered client with a redirect URI that isn't on a known assistant's host is named by itself ("other"), as dynamic registrations are today.

## Requirements

- **FR-001 Health**: `GET /health` keeps its fields (`ok`, `env`, `commit`; `cocon-deploy` reads `commit`) and adds `db`: one request to Supabase (Auth's health and a cheap PostgREST call with the anon key), 2 s timeout. 200 when reachable, 503 with `ok: false` otherwise. No auth. docs/operations.md › Alerts: the UptimeRobot monitor on `https://mcp.ourcocon.com/health` (and `mcp-staging.`), alert after 2 failures.
- **FR-002 One log line per tool call**: JSON to stdout: time, env, user id, family id, assistant (`request_source`), tool, duration in ms, `ok` and the error code (Postgres code / error class) when not ok. Never arguments, results or error messages (they can quote family content). Also add `duration_ms` to `mcp_tool_called`.
- **FR-003 Error tracking**: unexpected errors in `callTool` and the HTTP handler go to PostHog error tracking (`posthog-node` `captureException`) with the tool name, error class and code only: a scrubbed error, never the original message or stack variables. No PostHog key → nothing sent (as today).
- **FR-004 Daily cap**: 2,000 tool calls per member per UTC day, beside the existing 120/min per member and 300/min per address (`rate-limit.ts`). Over the cap: the Edge cases message as a tool error, and `mcp_rate_limited`.
- **FR-005 Domain verification**: the MCP server answers `GET /.well-known/openai-apps-challenge` (text/plain) and `GET /.well-known/google-connected-apps` (application/json) from config values `OPENAI_APPS_CHALLENGE` and `GOOGLE_CONNECTED_APPS` (optional in `config.ts`, passed by `cocon-deploy` from the sealed config), 404 when unset. The website serves the same values (090 FR-004).
- **FR-006 Deploys without a gap**: a deploy never fails an MCP request. The way to get there: on SIGTERM the server stops taking new connections and finishes the ones in flight (up to 20 s) before exiting (`main.ts`). Caddy's `reverse_proxy` to `{env}-mcp` retries a failed dial for up to 30 s (`lb_try_duration`), so requests that arrive while the container is replaced wait instead of failing. Compose gives the container a 25 s stop grace period. If testing shows a gap anyway, run two MCP containers and replace them one after the other. Do the same for `web` if it costs no more.
- **FR-007 Pre-registered clients**: `scripts/oauth-client.ts` (run on the server through `cocon-stack`, documented in docs/operations.md) creates, lists and deletes confidential OAuth clients with a secret through Supabase's admin OAuth API, for a given environment, name and redirect URIs (exact URIs, https only). It prints the secret once, never logs it. Check our Supabase Auth version supports confidential clients; if it doesn't, say so in the Changelog and in `specs/LAUNCH-GAPS.md` (DCR alone then covers ChatGPT and Claude; Gemini's portal decides). Client ID Metadata Documents: turn on if our Supabase Auth supports them, otherwise note it in the Changelog. Naming by redirect host (`_assistant_for_redirects`) already covers these clients.
- **FR-008 Tool contract**: `pnpm --dir apps/mcp contract` writes `apps/mcp/contract.json` from `listing()` over every module: tool name, title, description, input JSON Schema, annotations, sorted by name. A CI step (`.github/workflows/ci.yml`) compares the PR's contract with `contract.json` **from `origin/main`** (so a PR can't hide a break by updating the snapshot). It fails on a removed tool, a removed or renamed field, a new required field, or a narrowed type or enum. It also fails when the PR's generated contract differs from its own committed `contract.json` (snapshot not updated). Message as in User Story 4.
- **FR-009 Release doc**: `docs/mcp-release.md`: what counts as breaking, how to add instead, and how each platform picks up a change (Claude reads tools live; ChatGPT rescans, or Rescan in its portal; Gemini needs a new version submitted for review).
- **FR-010 Description pass**: read every tool description and the server instructions once against the directories' rules (what it does, when to use it, what it never does). Fix only what's unclear; no renames.

## Success Criteria
- **SC-001**: Existing custom connections keep working; MCP Inspector lists all tools with titles and annotations on staging and prod.
- **SC-002**: A 60-second load (one call every 200 ms) running through a staging deploy has no failed request.
- **SC-003**: `/health` answers 503 within 3 s with the database stopped (local test).
- **SC-004**: The CI check fails on a test PR that renames a field, naming the tool and field.
- **SC-005**: No log line or PostHog error contains a tool argument (test with a recipe name as a canary string).

## Tracking (PostHog)
| Event | Properties | When |
| --- | --- | --- |
| `mcp_tool_called` | existing + `duration_ms` | Every tool call |
| `mcp_rate_limited` | `assistant`, `scope` (minute / day) | A call is refused by a member limit |

## Warnings and errors
- Daily cap: "You've reached today's limit for AI assistants. It resets at midnight UTC."
- The per-minute and per-address messages stay as they are.

## Needs your attention
- **OpenAI mTLS**: not built. Cloudflare terminates TLS, so OpenAI's client certificate can't reach our server; accepting it already works. Verifying it would need Cloudflare's mutual TLS with OpenAI's certificate authority, or taking `mcp.` off Cloudflare. Only if OpenAI's review requires it (decision D7).
- **Google's IP ranges**: nothing on our side filters them. Check Cloudflare's Bot Fight Mode doesn't challenge `mcp.` (Security › Bots), and add the rate-limit rule (032-later L2).
- Add the UptimeRobot monitors (FR-001).
- Security review: the MCP server, the client script and the logs.
- **After merging** (server scripts v15, Caddy 2.11.9): run `infra/bootstrap-from-laptop.sh` from main, re-run the staging deploy, then check on staging: `pnpm --dir apps/mcp load https://mcp-staging.ourcocon.com` running through a second staging deploy reports 0 failed (SC-002); MCP Inspector lists every tool with titles and hints (SC-001); `sudo cocon-oauth-client staging create Test https://example.com/cb`, then `delete` it.
- **Gemini's portal**: create its client with `sudo cocon-oauth-client prod create Gemini <redirect URI>` when the portal shows its redirect URI.

## Changelog
- 2026-12-03: Ready. From the launch handoff (drafts R1, R2, R3), cut to what the repo lacks (`specs/LAUNCH-GAPS.md`). Decided with Gabriel: keep the app's assistant wording and consent page as they are; keep 120/min and add 2,000/day; refresh tokens keep no time limit; `/health` stays its name; error tracking in PostHog.
- 2026-12-03: Built. `/health` checks Supabase Auth and PostgREST (2 s each, 503 when either fails, `commit` kept); one JSON log line per tool call; `captureError` sends a new error built from tool, class and code only; 2,000/day cap counted per tool call after the member's context is read; `/.well-known/openai-apps-challenge` and `google-connected-apps`; graceful stop (20 s drain) and Caddy retries (`lb_try_duration 30s`); `scripts/oauth-client.ts`; `contract.json`, its CI step and `docs/mcp-release.md`; one description reworded (`find_free_slots`). Deviations: (1) the OAuth client command is `cocon-oauth-client <env>` (the `cocon-purge` pattern: the migrate image with the service key), not `cocon-stack`, which only drives Supabase's compose and the server has no Node; (2) the edge moves to **Caddy 2.11.9**: a local test replacing the MCP container under load gave 502s on 2.10.2 (it lost a POST's body when retrying the dial) and none on 2.11.9, so one container is enough; (3) Caddy dials the MCP server afresh for every request (`keepalive off`); (4) `web` stops with SIGQUIT (nginx's graceful stop) and gets the same retries; (5) `mcp_rate_limited` is sent at most once a minute per member for each limit, not on every refused call; (6) the Docker health check of the MCP container accepts 503 (the process is up; a database outage alerts through the Supabase containers and UptimeRobot); (7) an intended break passes CI with the PR label `mcp-breaking` (CI also runs on label changes, so the label takes effect); (8) from the security review: `/health` shares one Supabase check for 5 s, the daily cap is checked before any database call (so its log line names the assistant `mcp`), and a failed `touch_assistant` logs its code only. Also added: `pnpm --dir apps/mcp load <url>` for SC-002. Confidential clients: supported (servers run Auth v2.196; tested end to end on v2.197). Client ID Metadata Documents: no sign Supabase Auth supports them, so not turned on (`specs/LAUNCH-GAPS.md`). SC-003 checked locally (503 in 2.0 s with the database paused).
- 2026-12-03: `/health` also answers `HEAD` (same status, no body): UptimeRobot's free monitors only send `HEAD`, and got 404. The `api.` monitors are dropped from `docs/operations.md` (401 without the key, 405 to `HEAD`); the MCP monitors cover Supabase.
- 2026-12-31: ChatGPT's review refused nine tools marked `openWorldHint: false`. The tools that read outside pages (`create_recipe`, `update_recipe`, `add_gifts`, `update_gift`, `add_titles`) and every tool that changes a list (people outside the family can see it by link, or when public) now say `true`; a tool sets it with `openWorld`.
