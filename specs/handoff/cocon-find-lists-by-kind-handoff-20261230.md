# Hand-off: find lists to follow, one kind at a time (cocon-find-lists-by-kind-handoff-20261230)

From the claude.ai canvas "Our Cocon — Share and find lists" (https://claude.ai/artifact/EzbftFfKYQyA1mVJK4o3Uq), page "Find lists, one kind at a time", drawn against main @ c555698d and checked against main @ 1e194fa on 2026-12-30.

## What's inside

- **119 Find lists to follow, one kind at a time** (`specs/119-find-lists-by-kind/spec.md`).
- `design/ui/OC-FindLists.md` (binding UI doc with the copy and the design system check) and 9 screen sources in `design/screens/`.
- `specs/README.md` row 116, `design/flows.md` routes, `docs/CONTEXT.md`.

## Why one spec

One page and its two ways in, front-end only, with existing data and components. No database, server or assistant change, so no security review is needed unless the build touches them.

## Decisions

In the spec's Decisions section, confirmed by Gabriel in the project thread before this PR.

## Claude Code prompt

```
Plan spec 119 with /build-spec 119 in plan mode (see specs/handoff/cocon-find-lists-by-kind-handoff-20261230.md and design/ui/OC-FindLists.md).
Decisions in the spec are confirmed; don't reopen them. List any new question as [NEEDS CLARIFICATION] with your proposed default, and stop for my approval before coding.
Once I approve: build it, open the PR with the changed event and "How to test on dev", and fix until CI is green. In the same PR:
- update design/screens and design/ui/OC-FindLists.md ("As built") to match what shipped;
- set the spec's Status to Built;
- mark OC-ListsFollow, OC-ListsFollow-Medium and OC-ListsFollow-Wide as retired by 119 in design/flows.md;
- update docs/CONTEXT.md.
Don't merge anything.
```
