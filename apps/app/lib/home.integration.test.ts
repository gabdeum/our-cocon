// @vitest-environment node
// Spec 096 (Home v2, was 028 SC-001) against local Supabase: Home's numbers and plans are the ones
// the Groceries and Calendar screens show. The recipe card skips a deleted recipe (032 L42) and
// says who added it, Eva's private plan reaches Gabriel's Today's plans only as "Busy", and a cook
// Eva starts is one Gabriel's Home reads (SC-003; live sync is spec 051's).
// Skipped with a notice when local Supabase isn't running (CI starts it).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@cocon/schemas';
import { DEFAULT_SLOT_TIMES } from '@cocon/calendar';
import { loadEvents, loadHomeHero, loadOpenCooks, saveEvent, startCook } from '@cocon/data';
import { clientOptions as options, localSupabase, signInPerson, type Client } from '../test/local-supabase';
import { memberLook } from './calendar-month';
import { addItem, combineRows, loadGroceryList, toBuyCount } from './groceries';
import { cardWindow, layoutTodaysPlans } from './home';
import { loadRecipeList } from './recipes';
import type { Member } from './session';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the Home integration test');
if (!local) console.warn('home.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

describe.skipIf(!local)('Home against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, options);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  let gabriel: Client;
  let eva: Client;
  let familyId: string;
  let members: Member[];

  const person = (name: string) => signInPerson(admin, url, anonKey, `home-${name}-${run}@example.com`, userIds);
  const member = (name: string) => members.find((m) => m.display_name === name) as Member;

  beforeAll(async () => {
    [gabriel, eva] = await Promise.all([person('gabriel'), person('eva')]);
    const fam = await gabriel.rpc('create_family', { family_name: 'Home test', display_name: 'Gabriel' });
    if (fam.error) throw fam.error;
    familyId = fam.data;
    const invite = await gabriel.rpc('create_invite');
    if (invite.error) throw invite.error;
    const joined = await eva.rpc('accept_invite', { token: invite.data, display_name: 'Eva' });
    if (joined.error) throw joined.error;
    const all = await gabriel.from('members').select('*').order('joined_at');
    if (all.error) throw all.error;
    members = all.data;
  }, 30_000);

  afterAll(async () => {
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it('the recipe card and To buy match the Recipes and Groceries screens', async () => {
    const g = member('Gabriel');
    const insert = async (client: Client, name: string, created_at: string) => {
      const r = await client.from('recipes').insert({ family_id: familyId, name, serves: 6, total_minutes: 70, created_at }).select('id').single();
      if (r.error) throw r.error;
      return r.data.id;
    };
    const quiche = await insert(eva, 'Leek quiche', '2026-10-20T10:00:00Z');
    const newest = await insert(gabriel, 'Old soup', '2026-10-24T10:00:00Z');
    // As Delete does (spec 018): into Recently deleted.
    const gone = await gabriel.from('recipes').update({ deleted_at: new Date().toISOString() }).eq('id', newest);
    expect(gone.error).toBeNull();

    expect(await addItem(gabriel, familyId, g.user_id ?? '', [], '2 leeks')).toMatchObject({ status: 'added' });
    expect(await addItem(gabriel, familyId, g.user_id ?? '', await loadGroceryList(gabriel), 'milk')).toMatchObject({ status: 'added' });

    const hero = await loadHomeHero(gabriel);
    const recipes = await loadRecipeList(gabriel);
    // The deleted soup is newer, but neither the card nor the list sees it; who added it is Eva (FR-011).
    expect(hero).toMatchObject({ id: quiche, name: 'Leek quiche', created_by: member('Eva').user_id });
    expect(recipes.map((r) => r.id)).toEqual([quiche]);
    expect(toBuyCount(combineRows(await loadGroceryList(eva)))).toBe(2);
  });

  it('SC-002: Eva’s private plan reaches Gabriel’s Today’s plans as "Busy", with nothing of it; "Next up" sees the next one', async () => {
    const e = member('Eva');
    const today = '2026-10-25';
    await saveEvent(eva, { starts_on: today, ends_on: today, title: 'Therapist', time_type: 'slot', slots: ['morning'], location: 'Dr. Kay', members: [e.id], visibility: 'private' });
    await saveEvent(gabriel, { starts_on: '2026-10-27', ends_on: '2026-10-27', title: 'Yoga', time_type: 'slot', slots: ['evening'], members: [e.id] });
    const { from, to } = cardWindow(today);
    const ctx = { today, now: '08:00', look: memberLook(members), slotTimes: DEFAULT_SLOT_TIMES, members, me: member('Gabriel') };
    const plans = layoutTodaysPlans(await loadEvents(gabriel, from, to), ctx);
    expect(plans.rows.map((r) => [r.title, r.colors[0]])).toEqual([['Busy', e.color]]);
    expect(JSON.stringify(plans)).not.toContain('Dr. Kay');
    expect(JSON.stringify(plans)).not.toContain('Therapist');
    expect(layoutTodaysPlans(await loadEvents(gabriel, from, to), { ...ctx, today: '2026-10-26' }).next).toBe('Next up: Yoga, Tuesday evening.');
  });

  it('SC-003: a cook Eva starts is one Gabriel’s Home reads, with who started it', async () => {
    const soup = await eva.from('recipes').insert({ family_id: familyId, name: 'Pumpkin soup', serves: 4 }).select('id').single();
    if (soup.error) throw soup.error;
    const session = await startCook(eva, familyId, soup.data.id, { current_step: 0, variant_id: null, servings: 4 });
    const open = await loadOpenCooks(gabriel);
    expect(open.map((c) => [c.id, c.recipe_id, c.started_by])).toContainEqual([session.id, soup.data.id, member('Eva').user_id]);
  });
});
