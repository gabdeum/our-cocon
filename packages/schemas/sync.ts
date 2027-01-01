import { z } from 'zod';
import { WriteSource } from './sources';

/** Tables that send their changes live (spec 004 FR-002; the calendar's, spec 035 FR-003; reminders, spec 056 FR-011; the family's plan, spec 095 FR-010; lists, spec 105 SC-004; gifts, spec 107; claims and chip-ins, spec 108; titles and watches, spec 109; recipe lists, spec 114: one per list, whose id it gives). */
export const LiveTable = z.enum(['recipes', 'recipe_steps', 'cook_sessions', 'grocery_items', 'activity', 'events', 'event_members', 'event_exceptions', 'reminders', 'family_subscriptions', 'lists', 'gifts', 'gift_claims', 'gift_chip_ins', 'list_titles', 'title_watches', 'list_recipes', 'joined_lists']);
export type LiveTable = z.infer<typeof LiveTable>;

/**
 * What the database sends on a family's channel `family:<id>` after a write (`_broadcast_change`):
 * which row changed and who changed it, never its content. Clients refetch through RLS.
 */
export const ChangeEvent = z.object({
  table: LiveTable,
  op: z.enum(['insert', 'update', 'delete']),
  id: z.uuid(),
  recipe_id: z.uuid().optional(),
  by: z.uuid().optional(),
  source: WriteSource.optional(),
});
export type ChangeEvent = z.infer<typeof ChangeEvent>;

export const familyChannel = (familyId: string) => `family:${familyId}`;
