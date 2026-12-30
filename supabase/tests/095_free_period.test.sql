-- Spec 095: free time (standard and founders), read-only families, subscriptions, free plans given
-- by app admins (SC-004, SC-006).
begin;
select plan(71);

create function pg_temp.login(uid uuid, extra jsonb default '{}') returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', (jsonb_build_object('sub', uid, 'role', 'authenticated') || extra)::text, true);
  set local role authenticated;
end;
$$;
grant execute on function pg_temp.login(uuid, jsonb) to public;
create function pg_temp.service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;
grant execute on function pg_temp.service() to public;
create temp table ids (name text primary key, id uuid);
grant all on ids to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
grant execute on function pg_temp.id(text) to public;
create function pg_temp.plan() returns jsonb language sql as $$ select public.my_plan() $$;
grant execute on function pg_temp.plan() to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000095a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000095b', 'alex@example.com'),
  ('00000000-0000-0000-0000-00000000095c', 'mother@example.com'),
  ('00000000-0000-0000-0000-00000000095d', 'admin@example.com');
insert into public.app_admins (user_id) values ('00000000-0000-0000-0000-00000000095d');

-- The Demanges: Gabriel (owner) and Alex. Les Demange: Gabriel's mother, on her own.
select pg_temp.login('00000000-0000-0000-0000-00000000095a');
insert into ids select 'demanges', public.create_family('The Demanges', 'Gabriel');
create temp table tokens (token text);
grant all on tokens to public;
insert into tokens select public.create_invite();
with r as (insert into public.recipes (name) values ('Leek soup') returning id) insert into ids select 'recipe', id from r;
with r as (insert into public.grocery_items (name) values ('Onions') returning id) insert into ids select 'grocery', id from r;
with r as (insert into public.reminders (title, due_at, has_time, rollover) values ('Water the plants', now() + interval '2 hours', true, 'hour') returning id)
  insert into ids select 'reminder', id from r;
select pg_temp.login('00000000-0000-0000-0000-00000000095b');
select public.accept_invite((select token from tokens), 'Alex');
select pg_temp.login('00000000-0000-0000-0000-00000000095c');
insert into ids select 'mother', public.create_family('Les Demange', 'Mamie');
with r as (insert into public.recipes (name) values ('Tarte') returning id) insert into ids select 'tarte', id from r;

-- FR-001: the standard free month.
select pg_temp.login('00000000-0000-0000-0000-00000000095a');
select is(pg_temp.plan() ->> 'state', 'free', 'a new family is on its free time');
select is(pg_temp.plan() ->> 'track', 'standard', 'on the standard track');
select pg_temp.service();
select is(public.family_free_until(pg_temp.id('demanges')),
  (select free_from + interval '30 days' from public.families where id = pg_temp.id('demanges')), 'free for 30 days from the start');

-- US4: founders earn a month per check-in answered, up to 6 in all, and keep them after leaving.
update public.families set founders_joined_at = now() where id = pg_temp.id('mother');
insert into public.survey_instances (family_id, sets, snapshot, status, first_completed_at)
  select pg_temp.id('mother'), '[{}]', '{}', 'completed', now() from generate_series(1, 3);
insert into public.survey_instances (family_id, sets, snapshot) values (pg_temp.id('mother'), '[{}]', '{}');
select is(public.family_free_until(pg_temp.id('mother')),
  (select free_from + interval '4 months' from public.families where id = pg_temp.id('mother')), 'founders: 1 + 3 answered = 4 months (unanswered ones don''t count)');
insert into public.survey_instances (family_id, sets, snapshot, status, first_completed_at)
  select pg_temp.id('mother'), '[{}]', '{}', 'completed', now() from generate_series(1, 5);
select is(public.family_free_until(pg_temp.id('mother')),
  (select free_from + interval '6 months' from public.families where id = pg_temp.id('mother')), 'never past 6 months');
update public.families set founders_left_at = now() where id = pg_temp.id('mother');
select is(public.family_free_until(pg_temp.id('mother')),
  (select free_from + interval '6 months' from public.families where id = pg_temp.id('mother')), 'months earned stay after leaving the circle');
select pg_temp.login('00000000-0000-0000-0000-00000000095c');
select is(pg_temp.plan() ->> 'track', 'founders', 'a family that joined the circle is on the founders'' track');

-- US1: day 30 passes.
select pg_temp.service();
update public.families set free_from = now() - interval '31 days' where id = pg_temp.id('demanges');
select pg_temp.login('00000000-0000-0000-0000-00000000095b');
select is(pg_temp.plan() ->> 'state', 'read_only', 'after the free time the family is read-only');
select is((select count(*)::int from public.recipes), 1, 'everyone still sees everything');
select throws_ok($$ insert into public.recipes (name) values ('Quiche') $$, '42501', 'read_only', 'recipes: adding is refused');
select throws_ok(format($$ update public.recipes set name = 'Soup' where id = %L $$, pg_temp.id('recipe')), '42501', 'read_only', 'recipes: changing is refused');
select throws_ok(format($$ update public.recipes set deleted_at = now() where id = %L $$, pg_temp.id('recipe')), '42501', 'read_only', 'recipes: deleting is refused');
select throws_ok($$ insert into public.grocery_items (name) values ('Leeks') $$, '42501', 'read_only', 'groceries: adding is refused');
select throws_ok(format($$ update public.grocery_items set checked = true where id = %L $$, pg_temp.id('grocery')), '42501', 'read_only', 'groceries: ticking is refused');
select throws_ok(format($$ update public.grocery_items set deleted_at = now() where id = %L $$, pg_temp.id('grocery')), '42501', 'read_only', 'groceries: clearing is refused');
select throws_ok($$ select public.save_event(jsonb_build_object('title', 'Dinner', 'starts_on', '2026-12-10', 'ends_on', '2026-12-10', 'time_type', 'all_day'), '[]'::jsonb, null, null) $$,
  '42501', 'read_only', 'calendar: adding an event is refused');
select throws_ok(format($$ update public.reminders set title = 'Water the garden' where id = %L $$, pg_temp.id('reminder')), '42501', 'read_only', 'reminders: changing is refused');
select throws_ok(format($$ update public.reminders set deleted_at = now() where id = %L $$, pg_temp.id('reminder')), '42501', 'read_only', 'reminders: deleting is refused');
select pg_temp.service();
update public.recipes set deleted_at = now() where id = pg_temp.id('recipe');
select pg_temp.login('00000000-0000-0000-0000-00000000095b');
select throws_ok(format($$ delete from public.recipes where id = %L $$, pg_temp.id('recipe')), '42501', 'read_only', 'Recently deleted: deleting for good is refused');
select pg_temp.service();
update public.recipes set deleted_at = null where id = pg_temp.id('recipe');
select pg_temp.login('00000000-0000-0000-0000-00000000095b');
select throws_ok($$ insert into public.family_ingredients (custom_name) values ('Sorrel') $$, '42501', null, 'the family''s own ingredients: refused');

-- Every family content table is guarded, for deletes too; only personal settings (pins included, spec 105) and cooking are not.
select is((
  select string_agg(c.relname, ',' order by c.relname)
  from pg_trigger g join pg_class c on c.oid = g.tgrelid
  where g.tgfoid = 'public._stamp_row()'::regprocedure
    and not exists (select 1 from pg_trigger d where d.tgrelid = g.tgrelid and d.tgname = c.relname || '_read_only')
), 'ai_permissions,cook_sessions,list_news_settings,list_pins,member_calendar_settings,member_list_settings,member_recipe_settings', 'every other stamped table refuses deletes too');

-- Read-only never blocks: your own settings, the language, the server.
select lives_ok($$ insert into public.member_recipe_settings (units) values ('metric') $$, 'your own units still save');
select lives_ok($$ select public.set_my_language('fr') $$, 'your language still saves');
select pg_temp.service();
select lives_ok(format($$ update public.recipes set name = 'Leek soup' where id = %L $$, pg_temp.id('recipe')), 'the server (no one signed in) still writes');

-- Decided after the security review: a sandbox purchase (a TestFlight tester) unlocks nothing,
-- unless an app admin made it or it's for a review family.
select is(public.app_store_record('00000000-0000-0000-0000-00000000095a', 'sbx-1', 'cocon_family_monthly', 'sandbox', 'active', now() + interval '30 days', now()) ->> 'counts',
  'false', 'a tester''s sandbox purchase is saved but doesn''t count');
select pg_temp.login('00000000-0000-0000-0000-00000000095b');
select is(pg_temp.plan() ->> 'state', 'read_only', 'the family stays read-only');
select is(pg_temp.plan() -> 'subscriptions', '[]'::jsonb, 'and Settings › Plan shows no subscription');
select pg_temp.service();
insert into public.app_admins (user_id) values ('00000000-0000-0000-0000-00000000095a');
select pg_temp.login('00000000-0000-0000-0000-00000000095b');
select is(pg_temp.plan() ->> 'state', 'subscribed', 'an app admin''s sandbox purchase counts');
select pg_temp.service();
delete from public.app_admins where user_id = '00000000-0000-0000-0000-00000000095a';
insert into public.review_families (family_id, platform) select family_id, 'test' from public.family_subscriptions where original_transaction_id = 'sbx-1';
select is((select public._subscription_counts(s) from public.family_subscriptions s where s.original_transaction_id = 'sbx-1'), true, 'so does one for a review family');
delete from public.review_families where family_id = (select family_id from public.family_subscriptions where original_transaction_id = 'sbx-1');
update public.families set complimentary_until = null where id = (select family_id from public.family_subscriptions where original_transaction_id = 'sbx-1');
delete from public.family_subscriptions where original_transaction_id = 'sbx-1';

-- US2: Gabriel subscribes for the family.
select is(public.app_store_record('00000000-0000-0000-0000-00000000095a', 'otx-1', 'cocon_family_monthly', 'production', 'active', now() + interval '30 days', now() - interval '99 minutes') ->> 'new',
  'true', 'a new purchase is recorded');
select is(public.app_store_record('00000000-0000-0000-0000-00000000095a', 'otx-1', 'cocon_family_monthly', 'production', 'active', now() + interval '30 days', now() - interval '98 minutes') ->> 'new',
  'false', 'the same purchase again is not new');
select pg_temp.login('00000000-0000-0000-0000-00000000095b');
select is(pg_temp.plan() ->> 'state', 'subscribed', 'the whole family is subscribed');
select is(pg_temp.plan() -> 'subscriptions' -> 0 ->> 'member_name', 'Gabriel', 'Settings › Plan names who subscribed');
select is(pg_temp.plan() ->> 'can_buy', 'true', 'Alex may still buy');
select lives_ok($$ insert into public.recipes (name) values ('Quiche') $$, 'adding works again');
select is((select count(*)::int from public.family_subscriptions), 1, 'members read their family''s subscription');
select throws_ok($$ insert into public.family_subscriptions (family_id, original_transaction_id, product_id, environment, status) values (public.my_family_id(), 'forged', 'x', 'production', 'active') $$,
  '42501', null, 'members can''t write a subscription');
select throws_ok($$ update public.families set complimentary_until = 'infinity' $$, '42501', null, 'members can''t give themselves a free plan');
select pg_temp.login('00000000-0000-0000-0000-00000000095a');
select is(pg_temp.plan() ->> 'can_buy', 'false', 'the subscriber can''t buy twice');
select is(pg_temp.plan() -> 'subscriptions' -> 0 ->> 'mine', 'true', 'and sees it is theirs');
select pg_temp.login('00000000-0000-0000-0000-00000000095c');
select is((select count(*)::int from public.family_subscriptions), 0, 'another family sees nothing');
select is(has_function_privilege('authenticated', 'public.app_store_record(uuid, text, text, text, text, timestamptz, timestamptz)', 'execute'), false, 'only the server records purchases');
select is(has_function_privilege('anon', 'public.my_plan()', 'execute'), false, 'signed out: no plan');

-- US6: the paid period ends (no notification needed), or a refund ends it at once.
select pg_temp.service();
update public.family_subscriptions set expires_at = now() - interval '1 minute' where original_transaction_id = 'otx-1';
select pg_temp.login('00000000-0000-0000-0000-00000000095b');
select is(pg_temp.plan() ->> 'state', 'read_only', 'read-only once the paid period ends');
select pg_temp.service();
select public.app_store_record('00000000-0000-0000-0000-00000000095a', 'otx-1', 'cocon_family_monthly', 'production', 'refunded', now() + interval '20 days', now() - interval '97 minutes');
select pg_temp.login('00000000-0000-0000-0000-00000000095b');
select is(pg_temp.plan() ->> 'state', 'read_only', 'a refund ends it at once');
select pg_temp.service();
select public.app_store_record('00000000-0000-0000-0000-00000000095a', 'otx-1', 'cocon_family_monthly', 'production', 'grace', now() + interval '6 days', now() - interval '96 minutes');
select pg_temp.login('00000000-0000-0000-0000-00000000095b');
select is(pg_temp.plan() ->> 'state', 'subscribed', 'Apple''s billing grace period keeps access');
-- Security review: a notification Apple signed before the saved one (a retry) changes nothing.
select pg_temp.service();
select is(public.app_store_record('00000000-0000-0000-0000-00000000095a', 'otx-1', 'cocon_family_monthly', 'production', 'active', now() + interval '30 days', now() - interval '1 day')
  - 'days_into_free_time' - 'family_id' - 'expires_at',
  '{"counts": true, "new": false, "stale": true, "status": "grace"}'::jsonb, 'an older notification is ignored, and says what is saved');
select is((select status from public.family_subscriptions where original_transaction_id = 'otx-1'), 'grace', 'and the newer state stays');
update public.family_subscriptions set status = 'expired' where original_transaction_id = 'otx-1';

-- SC-006: only app admins give free plans, never through an assistant's token.
select pg_temp.login('00000000-0000-0000-0000-00000000095a');
select throws_ok($$ select public.admin_find_family('mother@example.com') $$, '42501', 'not_admin', 'a member can''t look families up');
select throws_ok(format($$ select public.admin_set_free_plan(%L, 'infinity') $$, pg_temp.id('demanges')), '42501', 'not_admin', 'nor give a free plan');
select throws_ok($$ select public.admin_free_plans() $$, '42501', 'not_admin', 'nor list them');
select pg_temp.login('00000000-0000-0000-0000-00000000095d', '{"client_id": "c95"}');
select throws_ok($$ select public.admin_free_plans() $$, '42501', 'not_admin', 'an admin''s assistant is refused');

-- US5: the admin gives Gabriel's mother's Cocon a free plan for good.
select pg_temp.login('00000000-0000-0000-0000-00000000095d');
select is(public.admin_find_family('Mother@Example.com ') ->> 'name', 'Les Demange', 'the admin finds the family by a member''s email');
select is(public.admin_find_family('nobody@example.com'), null, 'no Cocon for an unknown email');
select lives_ok(format($$ select public.admin_set_free_plan(%L, 'infinity') $$, pg_temp.id('mother')), 'the admin gives a free plan for good');
select lives_ok(format($$ select public.admin_set_free_plan(%L, now() + interval '30 days') $$, pg_temp.id('demanges')), 'and one until a date');
select is((select string_agg(e ->> 'name' || ':' || (e ->> 'until' = 'infinity')::text, ',') from jsonb_array_elements(public.admin_free_plans()) e),
  'Les Demange:true,The Demanges:false', 'both are listed');
select is((select count(*)::int from public.free_plan_changes where created_at = now()), 2, 'each change is logged for admins');
select pg_temp.login('00000000-0000-0000-0000-00000000095c');
select is(pg_temp.plan() ->> 'state', 'complimentary', 'their Cocon is on a free plan');
select is((select count(*)::int from public.free_plan_changes), 0, 'members don''t read the log');
-- The dated plan ends early: back to read-only (the free time is over).
select pg_temp.login('00000000-0000-0000-0000-00000000095d');
select public.admin_set_free_plan(pg_temp.id('demanges'), null);
select pg_temp.login('00000000-0000-0000-0000-00000000095b');
select is(pg_temp.plan() ->> 'state', 'read_only', 'a removed free plan goes back to read-only');

-- FR-015: the reminder goes to owners 5 days before the end, not to free plans.
select pg_temp.service();
update public.families set free_from = now() - interval '26 days', founders_joined_at = null, founders_left_at = null, complimentary_until = null where id = pg_temp.id('mother');
select is((select string_agg(email, ',') from public.trial_reminder_candidates(now()) where family_id in (pg_temp.id('mother'), pg_temp.id('demanges'))),
  'mother@example.com', 'the owner of a family 26 days in is reminded');
update public.families set trial_reminder_sent_at = now() where id = pg_temp.id('mother');
select is((select count(*)::int from public.trial_reminder_candidates(now()) where family_id = pg_temp.id('mother')), 0, 'once');

-- L203: review families are free for good.
insert into public.review_families (family_id, platform) values (pg_temp.id('mother'), 'test');
select is((select complimentary_until from public.families where id = pg_temp.id('mother')), 'infinity'::timestamptz, 'a review family is on a free plan for good');
delete from public.review_families where family_id = pg_temp.id('mother');
update public.families set complimentary_until = null, free_from = now() - interval '40 days' where id = pg_temp.id('mother');

-- Security review: a shared grocery list (written by the server) and photos are read-only too.
select pg_temp.login('00000000-0000-0000-0000-00000000095a');
select is(public.my_family_writable(), false, 'photos: the family can''t upload while read-only');
select pg_temp.service();
insert into public.grocery_share_links (family_id, token, duration, can_edit, created_by)
  values (pg_temp.id('demanges'), repeat('a', 43), 'none', true, '00000000-0000-0000-0000-00000000095a');
select throws_ok($$ select public.shared_grocery_add(repeat('a', 43), 'Onions', null, null, null, null) $$, '42501', 'read_only', 'a shared list can''t add to a read-only family''s groceries');

-- Removing a member without the app who is in upcoming events still works while read-only.
select pg_temp.login('00000000-0000-0000-0000-00000000095a');
select pg_temp.service();
update public.families set free_from = now() where id = pg_temp.id('demanges');
select pg_temp.login('00000000-0000-0000-0000-00000000095a');
insert into ids select 'james', public.add_managed_member('James');
select public.save_event(jsonb_build_object('title', 'Swimming', 'starts_on', (current_date + 7)::text, 'ends_on', (current_date + 7)::text, 'time_type', 'all_day'),
  jsonb_build_array(pg_temp.id('james')), null, null);
select pg_temp.service();
update public.families set free_from = now() - interval '40 days' where id = pg_temp.id('demanges');
select pg_temp.login('00000000-0000-0000-0000-00000000095a');
select lives_ok(format($$ select public.remove_managed_member(%L) $$, pg_temp.id('james')), 'removing a member without the app (and their events) still works');

-- Security review: the subscriber deletes their account; Apple's later refund is still saved.
select pg_temp.service();
select public.app_store_record('00000000-0000-0000-0000-00000000095c', 'otx-2', 'cocon_family_monthly', 'production', 'active', now() + interval '30 days', now() - interval '2 days');
select pg_temp.login('00000000-0000-0000-0000-00000000095c');
select public.delete_my_account();
select pg_temp.service();
select lives_ok($$ select public.app_store_record('00000000-0000-0000-0000-00000000095c', 'otx-2', 'cocon_family_monthly', 'production', 'refunded', now(), now()) $$,
  'a refund after the subscriber''s account is gone is saved');

-- Leaving and deleting still work while read-only, the family's content going with them.
select pg_temp.login('00000000-0000-0000-0000-00000000095a');
select lives_ok($$ select public.remove_member('00000000-0000-0000-0000-00000000095b') $$, 'the owner can still remove a member');
select lives_ok($$ select public.delete_family() $$, 'and delete the family');
select pg_temp.service();
select is((select count(*)::int from public.recipes where family_id in (pg_temp.id('demanges'), pg_temp.id('mother'))), 0, 'their content went with them');

select * from finish();
rollback;
