# 081 — Feedback modules and question selector

**Status:** Ready to build
**Depends on:** 079, 080

Each feature owns its check-in questions in a small module next to its code. Every 14 days a job builds one check-in per founder household from the features the family used most, never repeating a question set the household already answered, and falling back to features they don't use.

## Functional requirements

### Feedback modules

- **FR-001 One module per feature.** `src/features/<feature>/feedback.ts` default-exports `defineFeedback({...})`:
  - `feature` (key from 079 `FEATURES`), `label` (shown in the form, e.g. "Cooking mode"), `releasedAt` (ISO date)
  - `scenarios`: any of `heavy`, `light`, `lapsed`, `never_used`, each `{ version: number, intro: string, questions: Question[] }`. `intro` is the context line above the first question, e.g. "You've used cooking mode on {activeDays} days lately".
  - Languages (spec 076): `label`, `intro`, `prompt`, `hint` and option labels are given in en, fr and es. Option ids and question ids never change with the language, so answers combine across languages.
- **FR-002 Question shape.** `{ id, type, prompt, hint?, options?, max?, showIf? }`:
  - `id`: stable, `<feature>.<scenario>.v<version>.<slug>`, e.g. `cooking_mode.heavy.v1.timers`
  - `type`, one of:

    | Type | Answer stored | Notes |
    | --- | --- | --- |
    | `rating_5` | 1–5 | `options` = 5 labels, low to high |
    | `single_choice` | option id | `options` list; optional `other: true` adds "Other…" with a text box |
    | `multi_choice` | option ids | `options`; optional `other: true` |
    | `top_n` | option ids, max `max` (default 2) | Pick up to N, for priorities. No drag-to-rank |
    | `yes_no` | boolean | |
    | `short_text` | string ≤ 200 | One line |
    | `long_text` | string ≤ 1000 | Multi-line, for ideas |

  - `showIf`: `{ questionId, equals | in }` against an earlier answer in the same set.
  - Text questions (`short_text`, `long_text`) are always optional and must come last in a set (enforced by the test in FR-005).
- **FR-003 Registry.** `src/feedback/registry.ts` imports every module and exports `FEEDBACK_MODULES`. `defineFeedback` is typed so a wrong feature key or question type fails to compile.
- **FR-004 Closing question.** `src/feedback/closing.ts` defines one global question, `closing.v1.wish`, `long_text`, "Anything you wish Cocon could do?". It is added at the end of every check-in and is the only question exempt from the no-repeat rule. It does not count towards the 5-question limit.
- **FR-005 Registry test.** A unit test fails if: a text (label, intro, prompt, hint, option label) is missing in en, fr or es; a key in `FEATURES` has no module; question ids are duplicated or don't match their feature/scenario/version; a text question is not last in its set; a `showIf` points to a later or missing question; a set has more than 3 questions; a module's feature has no `track()` call in the code base (grep for `track('<feature>'`).
- **FR-006 Re-asking after a change.** Bumping a scenario's `version` makes it a new set: households that answered v1 can be asked v2.
- **FR-007 Starter modules.** Write modules for the 6 features in 079 using the starter questions in `design/ui/feedback-surveys-ui.md` § Starter questions. 2–3 questions per set.

### Selector

- **FR-008 Table `survey_coverage`.** `family_id`, `feature`, `scenario`, `version`, `covered_at`, `instance_id`. Unique (`family_id`, `feature`, `scenario`, `version`).
- **FR-009 Table `survey_instances`.** `id`, `family_id`, `sets` (jsonb: list of `{feature, scenario, version}`), `status` (`open` | `completed` | `expired`), `source` (`auto` | `override`), `created_at`, `expires_at` (created + 7 days).
- **FR-010 Who is due.** A daily job (in the notifier, 09:00 family home time zone) picks households where: `founders_joined_at` not null, `founders_left_at` null, no `open` instance, and the last instance was created ≥ 14 days ago (or none, and joined ≥ 3 days ago). 083's override can change the cadence or pause.
- **FR-011 Pick the sets.** For each due household, using 079 `feature_usage_score` over the last 14 days and the previous 14:
  1. Rank features by `active_days` (last 14), highest first; ties by `last_used_day`.
  2. For each used feature in order: scenario = `heavy` if `active_days ≥ 4`, else `light`. Take it if the module has that scenario and it's not in `survey_coverage`. If it's covered, skip the feature (don't fall back to its other scenario).
  3. Then `lapsed`: features with 0 days in the last 14 but ≥ 1 in the 14 before.
  4. Then `never_used`: features with no usage ever (no row in 079's `feature_usage_features`), `releasedAt` ≥ 14 days ago, oldest `releasedAt` first.
  5. Stop at 2 sets or 5 questions (counting all questions, before `showIf`), whichever comes first.
  6. Nothing found: create nothing; try again next day.
- **FR-012 Frozen content.** The instance stores the chosen sets with versions; the form renders from those versions even if a module changes later. Keep old versions in the module (`versions` history) until no open instance uses them.
- **FR-013 Coverage.** A set is covered when any member of the household submits at least one answer in it (082). A set from an instance that expired with no answers from anyone can be picked once more; the second time, it is marked covered anyway.

## Success criteria

- **SC-001** A household whose top feature is cooking mode gets cooking-mode questions once; in the next check-in it gets the next feature, even if cooking mode is still the most used.
- **SC-002** A household that used nothing in 14 days gets `lapsed` or `never_used` sets.
- **SC-003** Adding a new feature module with no other code change makes its questions eligible on the next run (after its `releasedAt` + 14 days for `never_used`).
- **SC-004** No check-in has more than 5 questions plus the closing question.
- **SC-005** Non-founder households never get an instance.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `checkin_created` | Instance created | `sets` (feature.scenario list), `question_count`, `source` |
| `checkin_skipped_nothing_left` | Due household, no set available | |

## Warnings and errors

- Selector errors for one household are logged and don't stop the run for others.

## Needs your attention

- **Question types:** `top_n`, `long_text`, "Other…" options and the closing question are defaults I added (recommended in our discussion, not confirmed). Remove FR-004 or types from FR-002 if you don't want them.
- **Heavy threshold:** 4+ active days in 14. Tune after the first round.
- **First check-in:** 3 days after joining (FR-010), so the first one can use the usage tracked before joining.

## Changelog

- 2026-11-29 · First version.
- 2026-11-29 · Filed from the hand-off: numbered (R1–R5 → 079–083), names matched to the code (`families`, `family_id`, `assignee_id`, `source`), "Depends on" pointed at real specs, check-ins translated (spec 076), no `menu` feature key, Later and Skip behind a ⋮ on the check-in row.
- 2026-11-30 · Built. The 6 modules, the closing question, the registry and the selector are in `packages/feedback` (Q2); the job is `checkins` in the notifier. Deviations: each instance stores its questions in `survey_instances.snapshot` (Q5) instead of modules keeping a `versions` history (FR-012); FR-005's usage check accepts a `trackUsage` call in the app or a database trigger (Q3); added `survey_checks` (a household is looked at once per home day, so a day with nothing to ask isn't retried every minute and a missed 09:00 is caught up) and `expire_survey_instances` (FR-013); a household without a home time zone uses UTC; a set that would take a check-in past 5 questions is passed over for the next one. Starter questions: the "light / lapsed" cell became separate light and lapsed sets; two ratings use labels that fit their question instead of the default "Not useful" … "Can't do without it": aisle order ("Not at all" … "Exactly") and trust in the assistant ("Not at all" … "Completely"). Also made 079's nightly purge lock the families it rolls up, so a family deleted mid-purge can't fail it.
