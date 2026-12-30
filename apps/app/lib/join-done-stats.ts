import { expand, todayIn, weekRange, type WeekStartsOn } from '@cocon/calendar';
import { loadEvents } from '@cocon/data';
import type { Client } from './supabase';

export interface FamilyStats {
  recipes: number;
  toBuy: number;
  thisWeek: number;
}

/**
 * What the family already shares, for You're in (OC-Onboarding-JoinDone, spec 084): its recipes, the
 * grocery items still to buy, and the events this week (repeating ones counted once per day they fall on).
 */
export async function loadFamilyStats(client: Pick<Client, 'from'>, timeZone: string, weekStartsOn: WeekStartsOn): Promise<FamilyStats> {
  const week = weekRange(todayIn(timeZone), weekStartsOn);
  const [recipes, toBuy, events] = await Promise.all([
    client.from('recipes').select('id', { count: 'exact', head: true }).is('deleted_at', null).is('followed_from', null),
    client.from('grocery_items').select('id', { count: 'exact', head: true }).eq('checked', false),
    loadEvents(client, week.start, week.end),
  ]);
  if (recipes.error) throw recipes.error;
  if (toBuy.error) throw toBuy.error;
  return {
    recipes: recipes.count ?? 0,
    toBuy: toBuy.count ?? 0,
    thisWeek: events.reduce((n, e) => n + expand(e, week.start, week.end).length, 0),
  };
}
