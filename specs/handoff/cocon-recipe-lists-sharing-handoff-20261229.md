# Hand-off: recipe lists and sharing (cocon-recipe-lists-sharing-handoff-20261229)

From the claude.ai canvas "Our Cocon — Share and find lists" (https://claude.ai/artifact/EzbftFfKYQyA1mVJK4o3Uq), drawn against main @ 07dd6b5 on 2026-12-29.

## What's inside

- **114 Recipe lists**: a fourth kind of list, choosing recipes, new ones added by themselves, the Lists pill on Recipes, "Notes" for the regular kind, link sharing, assistant tools.
- **115 Share a list, only with the link or public**: one share sheet for every kind, public recipe lists and wish lists, Lists to follow for every kind, followed recipes in Recipes, the language icon on public pages.
- **116 More recipes**: search other families' single recipes or whole lists.
- **117 Let people with the link edit**: Just look or Edit, for Notes and wish lists.
- **118 Notifications for lists you follow.**
- `design/ui/OC-RecipeLists.md` (binding UI doc with the design system check) and 36 screen sources in `design/screens/`.
- `specs/README.md` rows 111–115, `design/flows.md` routes, `docs/CONTEXT.md`.

## Why five specs

Each ships alone and has its own risk: 114 is family data only; 115 makes families' content public; 116 is a search across families; 117 lets people without an account write; 118 is a worker job. 115 is the largest (20 requirements): splitting it would ship a Public choice nobody can browse, or a page with nothing in it. 117 and 118 depend on 115 but not on each other or on 116.

## Decisions

In each spec's Decisions section, all confirmed by Gabriel in the project thread before this PR.

## Claude Code prompt

```
Build the recipe lists and sharing hand-off: specs 114–118 (see specs/handoff/cocon-recipe-lists-sharing-handoff-20261229.md).
Decisions in the specs are already confirmed; don't reopen them.

1. Read the hand-off note, the specs and design/ui/OC-RecipeLists.md.
2. Plan in plan mode against the code as it is now:
   - one PR per spec in build order (or say why you'd group or split differently), what each touches, what it depends on;
   - any new question, conflict, duplicate or unclear point against existing code, tables, routes or components, marked [NEEDS CLARIFICATION] with your proposed default;
   - write the plan to specs/BUILD-PLAN-recipe-lists.md with a PR checklist.
   Stop and wait for my answers and approval. No code before I accept.
3. Once I accept, update the plan with my answers, then build one PR at a time, in order:
   a. branch from main (or from the previous PR's branch if it depends on unmerged work; say so in the PR);
   b. build with /build-spec <number>; run the security-reviewer (all five touch RLS, share links, public data or the MCP server);
   c. push, open the PR with a summary, the spec number, the new events and "How to test on dev", and keep fixing until CI is green;
   d. update design/screens and design/ui/OC-RecipeLists.md ("As built") to match what shipped, set the spec's Status to Built, mark replaced sources as retired in design/flows.md, update docs/CONTEXT.md;
   e. tick it off in the build plan with the PR link and any decisions made;
   f. /compact before the next PR, then carry on from the build plan. If you can't run /compact yourself, stop, tell me the next PR, and I'll run it and say "continue".
4. Stop and ask if a PR needs a decision the plan didn't cover. Don't merge anything.
```
