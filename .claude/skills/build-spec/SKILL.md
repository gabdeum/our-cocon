---
name: build-spec
description: Plan and build one Our Cocon spec. Use as /build-spec NNN, in plan mode.
---
Build spec $ARGUMENTS.

Plan (in plan mode):
1. Read `specs/constitution.md`, the decisions in `specs/README.md`, `specs/$ARGUMENTS-*/spec.md`, and the rows of `specs/032-later/spec.md` whose **Do with** names this spec.
2. For each screen the spec names, read `design/ui/<Screen>.md` and `design/screens/<Screen>.dc.html`, plus their routes in `design/flows.md` and the `design/system/components/<Name>/README.md` of the components used. Read nothing else unless the plan needs it.
3. Plan for this spec only: files to add or change, migrations and RLS, components (reuse `packages/ui` first; new ones go through the `add-component` skill), strings for `apps/app/strings/en.ts`, analytics events from the Tracking table, the test that proves each acceptance scenario, and the `032-later` tasks this build will do. List anything in the screens you can't match exactly. Stop and wait for approval.

Build (after approval):
4. Implement in small steps. Run `pnpm test <path>` for the files you touched (one or a few at a time); the edit hook handles lint and types. Never run `pnpm check` or `pnpm test:all` locally: this 8 GB Mac runs out of memory and CI runs both.
5. If the change touches auth, RLS, share links, MCP or user data, run the `security-reviewer` subagent and fix its findings. Run the `reviewer` subagent.
6. Add a dated line to the spec's Changelog (what shipped, any deviation). Update `specs/032-later/spec.md`: remove the tasks this build did, edit any it changed, and add each thing it leaves for later with a priority (P1 before launch, P2 soon, P3 when there's time), **From** this spec and **Do with** the spec that should do it (or none). Add a dated line to its Changelog.
7. Design and context follow the code (last step before the PR):
   - Update every `design/screens/*.dc.html` and `design/ui/*.md` this spec touched so it matches what was actually built: structure, order and copy (the copy in `strings/en.ts`).
   - Set the spec's `**Status**` line to `Built YYYY-MM-DD` (today).
   - In `design/flows.md`, mark any screen source this spec replaced as "(retired by NNN)".
   - In `docs/CONTEXT.md`, move the feature from "In progress" to "Built", clear the open items it settled, and update "Last updated" with today's date and the merge commit (the latest merge on `main` this branch builds on: `git log origin/main --merges -1 --format=%h`). Keep the file short.
8. Commit, push and open the PR titled `NNN <spec name>`, listing new events, deviations, `032-later` changes, the design and context updates from step 7 (each file and what changed), and anything for "Needs your attention".
8b. CI is the full check. Wait for it with `gh pr checks --watch` (in the background). If a job fails, read it with `gh run view <run-id> --log-failed`, fix it, rerun only the failing files locally with `pnpm test <path>`, push, and wait again. The spec is done when CI is green.
9. End with a short **How to test on dev** section, in the PR description and in your final message to Gabriel. Keep it to numbered steps and nothing else:
   - **Before you start:** any action needed first, or "Nothing, just reload." Covers: applying a new migration (`pnpm exec supabase migration up`), a reset (`pnpm exec supabase db reset`, which wipes local data), restarting `pnpm dev` (after `.env.local`, `app.json` or dependency changes), `pnpm install`, or new seed data.
   - **Server scripts:** if the change touches `infra/` outside `tests/`, `docker/` and `web/` (and so bumps `infra/VERSION`), add "After merging, from main: `infra/bootstrap-from-laptop.sh <server-ip>`, then re-run the staging deploy." CI deploys never install those files, and `cocon-deploy` refuses the commit until bootstrap has.
   - **Steps:** where to go (URL or tab), what to tap or do, and what you should see, one acceptance scenario per step.
   - **Data you need:** what to create first, if anything (e.g. "a recipe with no total time"), and where (the app or Supabase Studio).
   - **Scripts:** when a step needs data or a state the app can't make quickly (dates moved, a fake purchase, an admin, a reset), write the SQL for Studio's SQL Editor, keyed on the tester's sign-in email, with a script that puts everything back. Run each one on the local database inside a transaction you roll back, save them as `specs/NNN-*/dev.sql`, and paste them in the PR and the final message.
