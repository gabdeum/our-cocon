-- Spec 079: which features each family uses. Members record their own app use and never read it;
-- writes are recorded by triggers, an assistant's twice; the nightly roll-up gives the same rows
-- however often it runs, and the score counts active days, not events.
begin;
select plan(28);

create function pg_temp.login(uid uuid, r text default 'authenticated', client text default null) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', uid, 'role', r, 'client_id', client))::text, true);
  execute format('set local role %I', r);
end;
$$;
grant execute on function pg_temp.login(uuid, text, text) to public;
grant usage on schema extensions to cocon_assistant;
grant execute on all functions in schema extensions to cocon_assistant;
create temp table ids (name text primary key, id uuid);
create temp table tokens (name text primary key, token text);
grant all on ids, tokens to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
grant execute on function pg_temp.id(text) to public;
-- The family's recorded uses, as `feature.action/via`, A to Z.
create function pg_temp.uses(fam uuid) returns text[] language sql security definer as $$
  select coalesce(array_agg(e.feature || '.' || e.action || '/' || e.via order by e.feature || '.' || e.action || '/' || e.via), '{}') from public.feature_usage_events e where e.family_id = fam
$$;
grant execute on function pg_temp.uses(uuid) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000079a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000079b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000079f', 'sam@example.com');
insert into public.oauth_client_sources (client_id, source) values ('c79', 'chatgpt');

select pg_temp.login('00000000-0000-0000-0000-00000000079a');
select public.create_family('The Demanges', 'Gabriel');
select public.set_home_time_zone('Europe/Paris');
insert into ids values ('demanges', public.my_family_id()), ('gabriel', public._my_member_id());
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000079b');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');
insert into ids values ('eva', public._my_member_id());
select pg_temp.login('00000000-0000-0000-0000-00000000079f');
select public.create_family('The Others', 'Sam');
insert into ids values ('others', public.my_family_id());

-- FR-002: a member records their own app use, for their own family only, and reads none of it.
select pg_temp.login('00000000-0000-0000-0000-00000000079a');
select lives_ok($$ insert into public.feature_usage_events (feature, action) values ('cooking_mode', 'timer_started') $$, 'a member records their own use');
select throws_ok(format($$ insert into public.feature_usage_events (family_id, feature, action) values (%L, 'recipes', 'viewed') $$, pg_temp.id('others')),
  '42501', null, 'not for another family');
select throws_ok(format($$ insert into public.feature_usage_events (member_id, feature, action) values (%L, 'recipes', 'viewed') $$, pg_temp.id('eva')),
  '42501', null, 'not as someone else');
select throws_ok($$ insert into public.feature_usage_events (feature, action, via) values ('recipes', 'viewed', 'assistant') $$,
  '42501', null, 'not as an assistant');
select throws_ok($$ insert into public.feature_usage_events (feature, action, occurred_at) values ('recipes', 'viewed', now() - interval '1 year') $$,
  '42501', null, 'not on another day');
select throws_ok($$ insert into public.feature_usage_events (feature, action) values ('recipes', 'Viewed a recipe!') $$,
  '23514', null, 'an action is a short key');
select lives_ok($$ insert into public.feature_usage_events (feature, action) values ('cooking_mode', 'timer_started') $$, 'the same use again soon is no error');
reset role;
select is((select count(*)::int from public.feature_usage_events where action = 'timer_started'), 1, '… but is recorded once');
select pg_temp.login('00000000-0000-0000-0000-00000000079a');
select throws_ok($$ select * from public.feature_usage_events $$, '42501', null, 'a member reads none of it');
select throws_ok($$ select * from public.feature_usage_daily $$, '42501', null, 'nor the roll-up');
select is(has_function_privilege('authenticated', 'public.feature_usage_score(uuid, date, date)', 'execute'), false, 'nor the score');
select is(has_function_privilege('authenticated', 'public.feature_usage_rollup(timestamptz, uuid)', 'execute'), false, 'and can''t run the roll-up');
select pg_temp.login(null, 'anon');
select throws_ok($$ insert into public.feature_usage_events (feature, action) values ('recipes', 'viewed') $$, '42501', null, 'signed out, nothing is recorded');

-- FR-004: the family's writes are recorded as they happen.
select pg_temp.login('00000000-0000-0000-0000-00000000079a');
with r as (insert into public.recipes (name) values ('Leek soup') returning id) insert into ids select 'soup', id from r;
update public.recipes set name = 'Leek and potato soup' where id = pg_temp.id('soup');
update public.recipes set deleted_at = now() where id = pg_temp.id('soup');
with g as (insert into public.grocery_items (name) values ('Onions') returning id) insert into ids select 'onions', id from g;
update public.grocery_items set checked = true where id = pg_temp.id('onions');
insert into public.events (title, starts_on, ends_on, time_type) values ('Walk', '2026-11-30', '2026-11-30', 'all_day');
with r as (insert into public.reminders (title, due_at, has_time, rollover) values ('Call the plumber', now(), false, 'day') returning id, due_at)
select public.reminder_apply(r.id, r.due_at, jsonb_build_array(jsonb_build_object('due_at', r.due_at, 'status', 'done')), r.due_at, true) from r;
select is(pg_temp.uses(pg_temp.id('demanges')), array[
  'calendar.event_created/app', 'cooking_mode.timer_started/app', 'groceries.added/app', 'groceries.checked/app',
  'recipes.created/app', 'recipes.edited/app', 'reminders.completed/app', 'reminders.created/app'],
  'each write is recorded once; deleting a recipe isn''t an edit');

-- SC-002: an onion added through ChatGPT counts for groceries and for the assistant.
select pg_temp.login('00000000-0000-0000-0000-00000000079a', 'cocon_assistant', 'c79');
insert into public.grocery_items (family_id, name) values (public.my_family_id(), 'Onions');
select throws_ok($$ insert into public.feature_usage_events (feature, action) values ('assistant', 'added') $$, '42501', null, 'an assistant records nothing itself');
select throws_ok($$ select * from public.feature_usage_events $$, '42501', null, 'and reads none of it');
reset role;
select is(has_function_privilege('cocon_assistant', 'public.feature_usage_score(uuid, date, date)', 'execute')
  or has_function_privilege('cocon_assistant', 'public.feature_usage_rollup(timestamptz, uuid)', 'execute'), false, 'nor runs the roll-up or the score');
select is((select array_agg(e.feature || '/' || e.via order by e.feature || '/' || e.via) from public.feature_usage_events e
  where e.family_id = pg_temp.id('demanges') and e.action = 'added' and e.via = 'assistant'),
  array['assistant/assistant', 'groceries/assistant'], 'an assistant''s write counts for the feature and for assistant');

-- The notifier's writes, without a member, aren't anyone's use.
delete from public.feature_usage_events;
select pg_temp.login(null, 'service_role');
insert into public.reminders (family_id, title, due_at, has_time, rollover) values (pg_temp.id('demanges'), 'Not a member''s', now(), false, 'day');
reset role;
select is(pg_temp.uses(pg_temp.id('demanges')), '{}', 'writes without a member aren''t recorded');

-- FR-003: recording never fails the write it records.
alter table public.feature_usage_events add constraint broken check (false);
select pg_temp.login('00000000-0000-0000-0000-00000000079a');
select lives_ok($$ insert into public.grocery_items (name) values ('Leeks') $$, 'a write still works when recording fails');
reset role;
alter table public.feature_usage_events drop constraint broken;

-- FR-005, SC-001: cooking mode on 3 days in the last 14 (Paris), several timers each, and Eva once.
insert into public.feature_usage_events (family_id, member_id, feature, action, occurred_at) values
  (pg_temp.id('demanges'), pg_temp.id('gabriel'), 'cooking_mode', 'timer_started', '2026-11-20 18:00+01'),
  (pg_temp.id('demanges'), pg_temp.id('gabriel'), 'cooking_mode', 'timer_started', '2026-11-20 18:10+01'),
  (pg_temp.id('demanges'), pg_temp.id('eva'), 'cooking_mode', 'session_started', '2026-11-20 18:20+01'),
  (pg_temp.id('demanges'), pg_temp.id('gabriel'), 'cooking_mode', 'timer_started', '2026-11-24 23:30+01'),
  (pg_temp.id('demanges'), pg_temp.id('gabriel'), 'cooking_mode', 'timer_started', '2026-11-27 12:00+01'),
  (pg_temp.id('demanges'), pg_temp.id('gabriel'), 'recipes', 'viewed', '2026-08-01 12:00+02'),
  (pg_temp.id('others'), (select id from public.members where user_id = '00000000-0000-0000-0000-00000000079f'), 'calendar', 'opened', '2026-11-27 12:00+01');

-- (Every family in the database is rolled up; only these two are checked.)
select public.feature_usage_rollup('2026-11-29 01:59+00');
select is((select last_day from public.feature_usage_rollups where family_id = pg_temp.id('demanges')), '2026-11-27'::date,
  'before 03:00 at home, the day before yesterday is the last rolled up');
select public.feature_usage_rollup('2026-11-29 02:00+00');
select is((select last_day from public.feature_usage_rollups where family_id = pg_temp.id('demanges')), '2026-11-28'::date, 'at 03:00 in Paris, yesterday is');
select results_eq($$ select day, active_members, events from public.feature_usage_daily where family_id = pg_temp.id('demanges') and feature = 'cooking_mode' order by day $$,
  $$ values ('2026-11-20'::date, 2, 3), ('2026-11-24'::date, 1, 1), ('2026-11-27'::date, 1, 1) $$,
  'one row per day in Paris: members and events');
select results_eq($$ select feature::text, active_days, last_used_day from public.feature_usage_score(pg_temp.id('demanges'), '2026-11-15', '2026-11-28') order by 1 $$,
  $$ values ('cooking_mode', 3, '2026-11-27'::date) $$, 'SC-001: 3 active days, however many timers');
select is((select count(*)::int from public.feature_usage_events where family_id = pg_temp.id('demanges') and occurred_at < '2026-09-01'), 0,
  'FR-006: events over 90 days old are deleted');
select is((select last_day from public.feature_usage_rollups where family_id = pg_temp.id('others')), '2026-11-27'::date,
  'the Others (UTC) aren''t at 03:00 yet');

-- SC-004: running a day again gives the same rows.
create temp table before as select * from public.feature_usage_daily;
delete from public.feature_usage_rollups;
select public.feature_usage_rollup('2026-11-29 02:00+00');
select set_eq($$ select * from public.feature_usage_daily $$, $$ select * from before $$, 'running it twice gives the same rows');

-- FR-008: a member who leaves takes their rows.
select pg_temp.login('00000000-0000-0000-0000-00000000079a');
select public.remove_member('00000000-0000-0000-0000-00000000079b');
reset role;
select is((select count(*)::int from public.feature_usage_events where member_id = pg_temp.id('eva')), 0, 'a member removed takes their rows');

select * from finish();
rollback;
