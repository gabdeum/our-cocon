import { z } from 'zod';
import { CalendarDate, ClockTime, SlotKey, TimeType } from './calendar';

const Name = z.string().regex(/^[a-z][a-z_]{0,39}$/);

/**
 * An activity entry (spec 026): what was done, to what, and the data to undo it. The database
 * sets the family, the person and the source.
 */
export const ActivityInput = z.strictObject({
  action: Name,
  target_kind: Name,
  target_id: z.uuid().nullish(),
  payload: z.record(z.string(), z.unknown()),
});
export type ActivityInput = z.infer<typeof ActivityInput>;

/**
 * What an entry did (`_activity_kind` in the database), for its title and the undo event. `recipe_restored`,
 * `reminder_restored` and `reminder_reopened` are the app's only (spec 028 FR-009, 032-later L144).
 */
export const ActivityKind = z.enum([
  'recipe_created',
  'recipe_edited',
  'recipe_deleted',
  'recipe_restored',
  'groceries_added',
  'groceries_ticked',
  'groceries_unticked',
  'groceries_removed',
  'groceries_cleared',
  'event_created',
  'event_edited',
  'event_deleted',
  'event_date_deleted',
  'reminder_created',
  'reminder_edited',
  'reminder_completed',
  'reminder_snoozed',
  'reminder_deleted',
  'reminder_restored',
  'reminder_reopened',
  'list_created',
  'list_edited',
  'gifts_added',
  'gift_edited',
  'gift_removed',
  'titles_added',
  'title_watched',
  'title_removed',
  'list_recipes_added',
  'list_recipes_removed',
  'other',
]);
export type ActivityKind = z.infer<typeof ActivityKind>;
/**
 * An AI delete that sent a recipe, an event (spec 044), a reminder (spec 060), a gift or a title
 * (spec 111) to Recently deleted: Restored for 30 days, not undone (FR-004).
 */
export const RestoreKind = ActivityKind.extract(['recipe_deleted', 'event_deleted', 'reminder_deleted', 'gift_removed', 'title_removed']);
export type RestoreKind = z.infer<typeof RestoreKind>;
/** The kinds Undo applies to, for 7 days. */
export const UndoKind = ActivityKind.exclude([...RestoreKind.options, 'recipe_restored', 'reminder_restored', 'reminder_reopened']);
export type UndoKind = z.infer<typeof UndoKind>;

/**
 * One entry as Home and the activity list show it (`activity_entries`): an AI tool call (spec 026
 * FR-001), or one action of the family's own in the app (`source` 'app', spec 028 FR-009).
 */
export const ActivityEntry = z.object({
  key: z.uuid(),
  actor_id: z.uuid().nullable(),
  source: z.string(),
  kind: ActivityKind,
  created_at: z.string(),
  count: z.int().min(0),
  /** Grocery items, or (specs 111, 114) the gifts, titles and recipes of a list an entry changed: the first three. */
  names: z.array(z.string()),
  recipe_id: z.uuid().nullable(),
  recipe_name: z.string().nullable(),
  /** The recipe grocery items were added from: "from Leek quiche". */
  from_recipe_name: z.string().nullable(),
  /** The event an entry changed (spec 044), and its title as the caller may see it. */
  event_id: z.uuid().nullable(),
  event_name: z.string().nullable(),
  /** When the event is, as the caller may see it: "Wed, 10:00". */
  event_when: z
    .object({ starts_on: CalendarDate, time_type: TimeType, slots: z.array(SlotKey), start_time: ClockTime.nullable(), end_time: ClockTime.nullable() })
    .nullable(),
  /** Private or a surprise when logged: with no title, it reads "a private event". */
  event_secret: z.boolean(),
  /** The reminder an entry changed (spec 060), and its title: as it is now, else as logged. */
  reminder_id: z.uuid().nullable(),
  reminder_name: z.string().nullable(),
  /** The list an entry changed (spec 111), and its name: as it is now, else as logged. */
  list_id: z.uuid().nullable(),
  list_name: z.string().nullable(),
  undone_by: z.uuid().nullable(),
  undone_at: z.string().nullable(),
  undo_action: z.enum(['undo', 'restore']).nullable(),
  can_undo: z.boolean(),
  can_restore: z.boolean(),
});
export type ActivityEntry = z.infer<typeof ActivityEntry>;

/**
 * Rows someone changed after the AI did, grouped by who and how ("Mia ticked 2 of these items").
 * `gone`: no longer there to put back (purged, or removed since); nobody to name.
 */
export const UndoConflict = z.object({ kind: z.enum(['ticked', 'cleared', 'edited', 'gone']), by: z.uuid().nullable(), count: z.int().min(1) });
export type UndoConflict = z.infer<typeof UndoConflict>;
/**
 * What `undo_ai_change` did: nothing (`applied` false) while there are conflicts and the rest wasn't
 * asked for; `left` is then what undoing the rest would still do.
 */
export const UndoResult = z.object({
  applied: z.boolean(),
  kind: ActivityKind,
  done: z.int().min(0),
  left: z.int().min(0).optional(),
  conflicts: z.array(UndoConflict),
});
export type UndoResult = z.infer<typeof UndoResult>;
