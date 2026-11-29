-- Spec 079: which features each family uses, one row per member, feature and home day. Members
-- record their own app use and never read it; writes are recorded by triggers, an assistant's for
-- `assistant` too; the score counts active days, not uses; old days are purged, first and last
-- days kept.
begin;
select plan(30);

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
-- The family's recorded features, in enum order, one per member and day.
create function pg_temp.uses(fam uuid) returns text[] language sql security definer as $$
  select coalesce(array_agg(d.feature::text order by d.feature), '{}') from public.feature_usage_days d where d.family_id = fam
$$;
grant execute on function pg_temp.uses(uuid) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000079a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000079b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000079f', 'sam@example.com');
insert into public.oauth_client_sources (client_id, source) values ('c79', 'chatgpt');

select pg_temp.login('00000000-0000-0000-0000-00000000079a');
select public.create_family('The Demanges', 'Gabriel');
select public.set_home_time_zone('Pacific/Kiritimati');
insert into ids values ('demanges', public.my_family_id()), ('gabriel', public._my_member_id());
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000079b');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');
insert into ids values ('eva', public._my_member_id());
select pg_temp.login('00000000-0000-0000-0000-00000000079f');
select public.create_family('The Others', 'Sam');
insert into ids values ('others', public.my_family_id());

-- FR-003: a member records their own app use, once a day however often, on their home day.
select pg_temp.login('00000000-0000-0000-0000-00000000079a');
select lives_ok($$ select public.track_usage('cooking_mode') $$, 'a member records their own use');
select lives_ok($$ select public.track_usage('cooking_mode') $$, 'and again the same day, without an error');
reset role;
select results_eq($$ select member_id, day from public.feature_usage_days where family_id = pg_temp.id('demanges') $$,
  $$ values (pg_temp.id('gabriel'), (now() at time zone 'Pacific/Kiritimati')::date) $$, 'one row, on the family''s home day');
select pg_temp.login('00000000-0000-0000-0000-00000000079a');
select lives_ok($$ select public.track_usage('assistant') $$, 'the app can''t record an assistant''s use');
reset role;
select is(pg_temp.uses(pg_temp.id('demanges')), array['cooking_mode'], '… and nothing is recorded');

-- FR-002: nobody reads or writes the tables from the client.
select pg_temp.login('00000000-0000-0000-0000-00000000079a');
select throws_ok($$ select * from public.feature_usage_days $$, '42501', null, 'a member reads none of it');
select throws_ok(format($$ insert into public.feature_usage_days (family_id, member_id, feature, day) values (%L, %L, 'recipes', current_date) $$,
  pg_temp.id('others'), pg_temp.id('gabriel')), '42501', null, 'nor writes it');
select throws_ok($$ select * from public.feature_usage_features $$, '42501', null, 'nor the first and last days');
select is(has_function_privilege('authenticated', 'public.feature_usage_score(uuid, date, date)', 'execute'), false, 'nor the score');
select is(has_function_privilege('authenticated', 'public.purge_feature_usage()', 'execute'), false, 'and can''t purge');
select pg_temp.login(null, 'anon');
select throws_ok($$ select public.track_usage('recipes') $$, '42501', null, 'signed out, nothing is recorded');

-- FR-004: the family's writes are recorded, each feature once a day.
select pg_temp.login('00000000-0000-0000-0000-00000000079a');
with r as (insert into public.recipes (name) values ('Leek soup') returning id) insert into ids select 'soup', id from r;
update public.recipes set name = 'Leek and potato soup' where id = pg_temp.id('soup');
with g as (insert into public.grocery_items (name) values ('Onions') returning id) insert into ids select 'onions', id from g;
update public.grocery_items set checked = true where id = pg_temp.id('onions');
insert into public.events (title, starts_on, ends_on, time_type) values ('Walk', '2026-11-30', '2026-11-30', 'all_day');
with r as (insert into public.reminders (title, due_at, has_time, rollover) values ('Call the plumber', now(), false, 'day') returning id, due_at)
select public.reminder_apply(r.id, r.due_at, jsonb_build_array(jsonb_build_object('due_at', r.due_at, 'status', 'done')), r.due_at, true) from r;
reset role;
select is(pg_temp.uses(pg_temp.id('demanges')), array['recipes', 'groceries', 'cooking_mode', 'calendar', 'reminders'],
  'each feature written to is recorded once');
select is(pg_temp.uses(pg_temp.id('others')), '{}', 'another family gets nothing');

-- One record per statement: adding many groceries at once records groceries once, and an update
-- that changes no row records nothing.
delete from public.feature_usage_days;
select pg_temp.login('00000000-0000-0000-0000-00000000079a');
insert into public.grocery_items (name) select 'Item ' || n from generate_series(1, 50) n;
update public.events set title = 'Nothing' where false;
reset role;
select is(pg_temp.uses(pg_temp.id('demanges')), array['groceries'], 'a bulk write is one record; an empty update none');

-- SC-002: an onion added through ChatGPT by Eva counts for groceries and for the assistant.
select pg_temp.login('00000000-0000-0000-0000-00000000079b', 'cocon_assistant', 'c79');
insert into public.grocery_items (family_id, name) values (public.my_family_id(), 'Onions');
select throws_ok($$ select public.track_usage('assistant') $$, '42501', null, 'an assistant records nothing itself');
select throws_ok($$ select * from public.feature_usage_days $$, '42501', null, 'and reads none of it');
reset role;
select is((select array_agg(d.feature::text order by d.feature) from public.feature_usage_days d where d.member_id = pg_temp.id('eva')),
  array['groceries', 'assistant'], 'an assistant''s write counts for the feature and for assistant');
select is(has_function_privilege('cocon_assistant', 'public.feature_usage_score(uuid, date, date)', 'execute'), false, 'an assistant can''t read the score');
select is(has_function_privilege('cocon_assistant', 'public.track_usage(public.usage_feature)', 'execute')
  or has_function_privilege('anon', 'public.track_usage(public.usage_feature)', 'execute'), false, 'only members can record');
select is(has_function_privilege('authenticated', 'public._record_usage(public.usage_feature)', 'execute')
  or has_function_privilege('cocon_assistant', 'public._record_usage(public.usage_feature)', 'execute'), false, 'nobody calls the internal record');
select is(has_function_privilege('authenticated', 'public.feature_usage_seen(uuid)', 'execute'), false, 'nor reads the first and last days');

-- Writes without a member (the notifier) aren't anyone's use.
delete from public.feature_usage_days;
select pg_temp.login(null, 'service_role');
insert into public.reminders (family_id, title, due_at, has_time, rollover) values (pg_temp.id('demanges'), 'Not a member''s', now(), false, 'day');
reset role;
select is(pg_temp.uses(pg_temp.id('demanges')), '{}', 'writes without a member aren''t recorded');

-- FR-003: recording never fails the write it records.
alter table public.feature_usage_days add constraint broken check (false);
select pg_temp.login('00000000-0000-0000-0000-00000000079a');
select lives_ok($$ insert into public.grocery_items (name) values ('Leeks') $$, 'a write still works when recording fails');
select lives_ok($$ select public.track_usage('calendar') $$, 'and so does the app''s record');
reset role;
alter table public.feature_usage_days drop constraint broken;

-- FR-007, SC-001: cooking mode on 3 days in the last 14, Gabriel and Eva the same day.
delete from public.feature_usage_days;
delete from public.feature_usage_features;
insert into public.feature_usage_days (family_id, member_id, feature, day) values
  (pg_temp.id('demanges'), pg_temp.id('gabriel'), 'cooking_mode', '2026-11-20'),
  (pg_temp.id('demanges'), pg_temp.id('eva'), 'cooking_mode', '2026-11-20'),
  (pg_temp.id('demanges'), pg_temp.id('gabriel'), 'cooking_mode', '2026-11-24'),
  (pg_temp.id('demanges'), pg_temp.id('gabriel'), 'cooking_mode', '2026-11-27'),
  (pg_temp.id('demanges'), pg_temp.id('gabriel'), 'recipes', current_date - 121),
  (pg_temp.id('demanges'), pg_temp.id('gabriel'), 'calendar', current_date - 119);
select results_eq($$ select feature::text, active_days, last_used_day from public.feature_usage_score(pg_temp.id('demanges'), '2026-11-15', '2026-11-28') order by 1 $$,
  $$ values ('cooking_mode', 3, '2026-11-27'::date) $$, 'SC-001: 3 active days, however many people');
select results_eq($$ select feature::text, first_day, last_day from public.feature_usage_seen(pg_temp.id('demanges')) order by 1 $$,
  $$ values ('calendar', current_date - 119, current_date - 119), ('cooking_mode', '2026-11-20'::date, '2026-11-27'::date),
    ('recipes', current_date - 121, current_date - 121) $$,
  'FR-005: each feature''s first and last day');

-- FR-006: days over 120 days old go; the first and last days stay.
select is(public.purge_feature_usage() >= 1, true, 'the purge removes old days');
select results_eq($$ select feature::text from public.feature_usage_days where family_id = pg_temp.id('demanges') and day < current_date - 100 $$,
  $$ values ('calendar') $$, 'only days over 120 days old go');
select results_eq($$ select feature::text, first_day, last_day from public.feature_usage_seen(pg_temp.id('demanges')) order by 1 $$,
  $$ values ('calendar', current_date - 119, current_date - 119), ('cooking_mode', '2026-11-20'::date, '2026-11-27'::date),
    ('recipes', current_date - 121, current_date - 121) $$,
  'every feature''s first and last day stays');

-- FR-008: a member who leaves takes their rows.
select pg_temp.login('00000000-0000-0000-0000-00000000079a');
select public.remove_member('00000000-0000-0000-0000-00000000079b');
reset role;
select is((select count(*)::int from public.feature_usage_days where member_id = pg_temp.id('eva')), 0, 'a member removed takes their rows');

select * from finish();
rollback;
