import { FoundFamily, FreePlan, MyPlan } from '@cocon/schemas';
import { z } from 'zod';
import type { Db } from './client';

// Spec 095: the family's plan (FR-004) and the app admins' free plans (FR-019). The database
// decides who may write (`family_access`); these only read it and call the admin functions, which
// refuse anyone but an app admin in the app.

/** The plan as Settings › Plan, the banners and the paywall show it. */
export async function loadMyPlan(client: Pick<Db, 'rpc'>): Promise<MyPlan> {
  const { data, error } = await client.rpc('my_plan');
  if (error) throw error;
  return MyPlan.parse(data);
}

/** The family of the person with this email, or null when there's none. */
export async function adminFindFamily(client: Pick<Db, 'rpc'>, email: string): Promise<FoundFamily | null> {
  const { data, error } = await client.rpc('admin_find_family', { p_email: z.string().trim().min(1).max(320).parse(email) });
  if (error) throw error;
  return data === null ? null : FoundFamily.parse(data);
}

/** Gives a free plan until a date, for good (`'infinity'`), or removes it (null). */
export async function adminSetFreePlan(client: Pick<Db, 'rpc'>, familyId: string, until: Date | 'infinity' | null): Promise<void> {
  const p_until = until === null ? null : until === 'infinity' ? 'infinity' : until.toISOString();
  // `p_until` is nullable in SQL (null removes the plan); the generated type can't say so.
  const { error } = await client.rpc('admin_set_free_plan', { p_family: z.uuid().parse(familyId), p_until: p_until as string });
  if (error) throw error;
}

/** The families on a free plan now. */
export async function adminFreePlans(client: Pick<Db, 'rpc'>): Promise<FreePlan[]> {
  const { data, error } = await client.rpc('admin_free_plans');
  if (error) throw error;
  return z.array(FreePlan).parse(data);
}
