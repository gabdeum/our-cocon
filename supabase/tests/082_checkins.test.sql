-- Spec 082: each check-in becomes one reminder per member with the app, theirs only, first in
-- Today, never ticked, edited or deleted by hand (only snoozed), and kept out of nudges, the activity
-- log, usage, title suggestions and assistants. Answers are each member's own; the first real answer
-- in a set covers it; Send and Skip complete the member's reminder; the check-in completes when
-- everyone has; expiry and leaving the circle remove the reminders for good. Two pushes at most.
begin;
select plan(57);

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
-- Open check-in reminders of a check-in, whoever they're for.
create function pg_temp.open_reminders(n text) returns bigint language sql security definer as $$
  select count(*) from public.reminders where survey_instance_id = pg_temp.id(n) and completed_at is null
$$;
grant execute on function pg_temp.open_reminders(text) to public;

-- One cooking-mode set (a rating, a choice with "Other…") and the closing question.
create function pg_temp.snapshot() returns jsonb language sql as $$
  select jsonb_build_object(
    'sets', jsonb_build_array(jsonb_build_object(
      'feature', 'cooking_mode', 'scenario', 'heavy', 'version', 1,
      'label', jsonb_build_object('en', 'Cooking mode', 'fr', 'Mode cuisine', 'es', 'Modo cocina'),
      'intro', jsonb_build_object('en', 'x', 'fr', 'x', 'es', 'x'), 'activeDays', 6,
      'questions', jsonb_build_array(
        jsonb_build_object('id', 'cooking_mode.heavy.v1.timers', 'type', 'rating_5', 'prompt', jsonb_build_object('en', 'q', 'fr', 'q', 'es', 'q'),
          'options', (select jsonb_agg(jsonb_build_object('en', n, 'fr', n, 'es', n)) from generate_series(1, 5) n)),
        jsonb_build_object('id', 'cooking_mode.heavy.v1.where', 'type', 'single_choice', 'other', true, 'prompt', jsonb_build_object('en', 'q', 'fr', 'q', 'es', 'q'),
          'options', jsonb_build_array(
            jsonb_build_object('id', 'phone', 'label', jsonb_build_object('en', 'a', 'fr', 'a', 'es', 'a')),
            jsonb_build_object('id', 'paper', 'label', jsonb_build_object('en', 'b', 'fr', 'b', 'es', 'b'))))))),
    'closing', jsonb_build_object('id', 'closing.v1.wish', 'type', 'long_text', 'prompt', jsonb_build_object('en', 'q', 'fr', 'q', 'es', 'q')))
$$;
create function pg_temp.sets() returns jsonb language sql as $$
  select '[{"feature": "cooking_mode", "scenario": "heavy", "version": 1}]'::jsonb
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000082a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000082b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000082c', 'sam@example.com');
insert into public.oauth_client_sources (client_id, source) values ('c82', 'claude');

select pg_temp.login('00000000-0000-0000-0000-00000000082a');
select public.create_family('The Demanges', 'Gabriel');
select public.set_home_time_zone('Europe/Paris');
insert into ids values ('demanges', public.my_family_id()), ('gabriel', public._my_member_id());
insert into tokens select 'eva', public.create_invite();
-- Léo has no account: he gets nothing (FR-002).
select public.add_managed_member('Léo');
select pg_temp.login('00000000-0000-0000-0000-00000000082b');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');
insert into ids values ('eva', public._my_member_id());
select pg_temp.login('00000000-0000-0000-0000-00000000082c');
select public.create_family('The Others', 'Sam');
-- The notifier: the service role, nobody signed in.
select pg_temp.login(null, 'service_role');
reset role;
update public.families set founders_joined_at = now() - interval '20 days' where id = pg_temp.id('demanges');

-- FR-003: made by the notifier.
insert into ids select 'first', public.create_survey_instance(pg_temp.id('demanges'), pg_temp.sets(), pg_temp.snapshot(), 'auto', now());

insert into ids select 'gabriel_checkin', id from public.reminders where survey_instance_id = pg_temp.id('first') and assignee_id = pg_temp.id('gabriel');
select is((select count(*) from public.survey_recipients where instance_id = pg_temp.id('first')), 2::bigint, 'one recipient per member with the app');
select results_eq(
  $$ select assignee_id, title, kind, rollover, has_time, created_by, notes from public.reminders where survey_instance_id = pg_temp.id('first') order by assignee_id = pg_temp.id('eva') $$,
  $$ values (pg_temp.id('gabriel'), '2-minute check-in', 'checkin', 'none', false, null::uuid, null::text),
            (pg_temp.id('eva'), '2-minute check-in', 'checkin', 'none', false, null::uuid, null::text) $$,
  'one check-in reminder each, untimed, no nudges, made by nobody');
select is((select status from public.survey_recipients where member_id = pg_temp.id('gabriel')), 'pending', 'everyone starts pending');

-- FR-004: theirs only, first.
select pg_temp.login('00000000-0000-0000-0000-00000000082a');
insert into public.reminders (title, due_at, has_time, rollover) values ('Water the plants', now() - interval '1 hour', true, 'none');
select is((public.reminders_home() -> 'rows' -> 0 ->> 'kind'), 'checkin', 'the check-in comes first on Home');
select is((select count(*) from public.reminders_section('today', false, 20) s where s ->> 'kind' = 'checkin'), 1::bigint, 'I see my check-in only, not Eva''s');
select is((select s ->> 'survey_instance_id' from public.reminders_section('today', false, 20) s where s ->> 'kind' = 'checkin'), pg_temp.id('first')::text, 'it says which check-in');
select is((select (s ->> 'late_days')::int from public.reminders_section('today', false, 20) s where s ->> 'kind' = 'checkin'), 0, 'never late');

-- FR-005 / SC-001: only "Later".
select throws_ok($$ update public.reminders set completed_at = now() where kind = 'checkin' $$, '42501', 'checkin_reminder', 'a check-in can''t be ticked from the list');
select throws_ok($$ update public.reminders set title = 'Mine' where kind = 'checkin' $$, '42501', 'checkin_reminder', 'nor edited');
select throws_ok($$ update public.reminders set deleted_at = now() where kind = 'checkin' $$, '42501', 'checkin_reminder', 'nor deleted');
select throws_ok($$ update public.reminders set kind = 'checkin', survey_instance_id = pg_temp.id('first') where kind = 'task' $$, '42501', 'checkin_reminder', 'a task can''t become one');
select throws_ok($$ insert into public.reminders (title, due_at, has_time, rollover, kind, survey_instance_id) values ('x', now(), false, 'none', 'checkin', pg_temp.id('first')) $$,
  '42501', 'checkin_reminder', 'nor can one be made by hand');
select lives_ok($$ update public.reminders set snoozed_until = now() + interval '1 day' where kind = 'checkin' $$, 'Later snoozes it');
select lives_ok($$ update public.reminders set snoozed_until = null where kind = 'checkin' $$, '… and its Undo brings it back');
select throws_ok($$ insert into public.reminder_occurrences (family_id, reminder_id, due_at, status) values (pg_temp.id('demanges'), pg_temp.id('gabriel_checkin'), now(), 'done') $$,
  '42501', 'checkin_reminder', 'a check-in gets no dates of its own');

-- FR-011, FR-012: answers.
select throws_ok($$ select public.save_checkin_answer(pg_temp.id('first'), 'cooking_mode.heavy.v1.nope', '3') $$, '22023', 'unknown_question', 'only the check-in''s questions');
select throws_ok($$ select public.save_checkin_answer(pg_temp.id('first'), 'cooking_mode.heavy.v1.timers', '7') $$, '22023', 'bad_answer', 'a rating is 1 to 5');
select throws_ok($$ select public.save_checkin_answer(pg_temp.id('first'), 'cooking_mode.heavy.v1.where', '"car"') $$, '22023', 'bad_answer', 'a choice is one of its options');
select throws_ok($$ select public.save_checkin_answer(pg_temp.id('first'), 'cooking_mode.heavy.v1.where', '{"other": "  "}') $$, '22023', 'bad_answer', '"Other…" needs some text');
select throws_ok($$ select public.save_checkin_answer(pg_temp.id('first'), 'cooking_mode.heavy.v1.where', '{"ids": ["phone"], "other": "x"}') $$, '22023', 'bad_answer', 'and is only `{other}` for one answer');
select lives_ok($$ select public.save_checkin_answer(pg_temp.id('first'), 'cooking_mode.heavy.v1.timers', null) $$, 'Skip this question saves a skip');
select is((select status from public.survey_recipients where instance_id = pg_temp.id('first')), 'in_progress', 'I''ve started');
reset role;
select is((select count(*) from public.survey_coverage where family_id = pg_temp.id('demanges')), 0::bigint, 'a skip covers nothing');
select pg_temp.login('00000000-0000-0000-0000-00000000082a');
select lives_ok($$ select public.save_checkin_answer(pg_temp.id('first'), 'cooking_mode.heavy.v1.timers', '4') $$, 'a rating');
select lives_ok($$ select public.save_checkin_answer(pg_temp.id('first'), 'cooking_mode.heavy.v1.where', '{"other": "On the fridge"}') $$, '"Other…" with its text');
select lives_ok($$ select public.save_checkin_answer(pg_temp.id('first'), 'closing.v1.wish', '""') $$, 'an empty wish is fine (SC-006)');
reset role;
select results_eq($$ select feature::text, scenario, version, instance_id from public.survey_coverage where family_id = pg_temp.id('demanges') $$,
  $$ values ('cooking_mode', 'heavy', 1, pg_temp.id('first')) $$, 'the first real answer covers the set');

-- My answers are mine.
select pg_temp.login('00000000-0000-0000-0000-00000000082a');
select is((select count(*) from public.survey_responses), 3::bigint, 'I read my answers');
select pg_temp.login('00000000-0000-0000-0000-00000000082b');
select is((select count(*) from public.survey_responses), 0::bigint, 'Eva doesn''t read mine');
select is((select count(*) from public.survey_recipients), 1::bigint, 'and sees only her own part');
select is((select count(*) from public.reminders where kind = 'checkin'), 1::bigint, 'and only her own check-in reminder');
update public.reminders set snoozed_until = now() + interval '1 day' where id = pg_temp.id('gabriel_checkin');
reset role;
select is((select snoozed_until from public.reminders where id = pg_temp.id('gabriel_checkin')), null, 'she can''t snooze mine');
select pg_temp.login('00000000-0000-0000-0000-00000000082b');
select pg_temp.login('00000000-0000-0000-0000-00000000082c');
select throws_ok($$ select public.save_checkin_answer(pg_temp.id('first'), 'cooking_mode.heavy.v1.timers', '4') $$, 'P0002', 'checkin_closed', 'another household can''t answer it');
select throws_ok($$ select public.submit_checkin(pg_temp.id('first')) $$, 'P0002', 'checkin_closed', '… send it');
select throws_ok($$ select public.skip_checkin(pg_temp.id('first')) $$, 'P0002', 'checkin_closed', '… skip it');
select throws_ok($$ select public.unskip_checkin(pg_temp.id('first')) $$, 'P0002', 'checkin_closed', '… or undo a skip');
select results_eq($$ select (select count(*) from public.survey_recipients), (select count(*) from public.survey_responses), (select count(*) from public.reminders where kind = 'checkin') $$,
  $$ values (0::bigint, 0::bigint, 0::bigint) $$, 'nor read any of it');

-- FR-006, FR-014 / SC-003: Send.
select pg_temp.login('00000000-0000-0000-0000-00000000082a');
select is(public.submit_checkin(pg_temp.id('first')), true, 'the first to send it is counted');
select is(pg_temp.open_reminders('first'), 1::bigint, 'my reminder is done; Eva''s stays');
select throws_ok($$ select public.save_checkin_answer(pg_temp.id('first'), 'closing.v1.wish', '"more"') $$, 'P0002', 'checkin_closed', 'no changes after sending');

-- FR-005, FR-009: Eva skips, then undoes it.
select pg_temp.login('00000000-0000-0000-0000-00000000082b');
select lives_ok($$ select public.skip_checkin(pg_temp.id('first')) $$, 'Skip');
select is((select status from public.survey_instances where id = pg_temp.id('first')), 'completed', 'everyone sent or skipped: completed');
select lives_ok($$ select public.unskip_checkin(pg_temp.id('first')) $$, 'Undo');
select results_eq($$ select (select status from public.survey_instances where id = pg_temp.id('first')), (select status from public.survey_recipients), pg_temp.open_reminders('first') $$,
  $$ values ('open', 'pending', 1::bigint) $$, 'open again, her reminder back');
select is(public.submit_checkin(pg_temp.id('first')), false, 'a second sender doesn''t count again');

-- Kept out of the activity log, usage and title suggestions.
select pg_temp.login('00000000-0000-0000-0000-00000000082a');
select is((select count(*) from public.suggest_reminder_titles('2-minute')), 0::bigint, 'never a title suggestion');
reset role;
select is((select count(*) from public.activity where family_id = pg_temp.id('demanges') and target_kind = 'reminders' and target_id in (select id from public.reminders where kind = 'checkin')), 0::bigint, 'never in the activity log');

-- FR-008 / SC-005: expiry.
insert into ids select 'second', public.create_survey_instance(pg_temp.id('demanges'), pg_temp.sets(), pg_temp.snapshot(), 'auto', now() - interval '8 days')
  where (select status from public.survey_instances where id = pg_temp.id('first')) = 'completed';
select is(public.expire_survey_instances(now()), 1, 'the old one expires');
select results_eq($$ select (select count(*) from public.reminders where survey_instance_id = pg_temp.id('second')), (select array_agg(distinct status) from public.survey_recipients where instance_id = pg_temp.id('second')) $$,
  $$ values (0::bigint, array['skipped']) $$, 'its reminders are gone for good and nobody is waiting on it');

-- FR-007, FR-015, FR-016: no nudges; one push, then one on day 3.
insert into ids select 'third', public.create_survey_instance(pg_temp.id('demanges'), pg_temp.sets(), pg_temp.snapshot(), 'auto', now());
select is((select count(*) from public.todo_candidates(now() + interval '2 days') c where c.reminder ->> 'kind' = 'checkin'), 0::bigint, 'no reminder nudges');
select is((select array_agg(kind) from public.checkin_push_candidates(now()) where instance_id = pg_temp.id('third')), array['created', 'created'], 'each recipient is pushed once it''s made');
select is((select array_agg(kind) from public.checkin_push_candidates(now() + interval '4 days') where instance_id = pg_temp.id('third')), array['follow_up', 'follow_up'], 'and once more on day 3');

-- Assistants never see or touch one, even with "Add & change reminders" on.
insert into public.ai_permissions (family_id, user_id, reminders) values (pg_temp.id('demanges'), '00000000-0000-0000-0000-00000000082a', true)
  on conflict (user_id) do update set reminders = true;
select pg_temp.login('00000000-0000-0000-0000-00000000082a', 'cocon_assistant', 'c82');
select is((select count(*) from public.reminders_section('today', false, 20) s where s ->> 'kind' = 'checkin'), 0::bigint, 'assistants don''t list check-ins');
select is((select count(*) from public.reminders where kind = 'checkin'), 0::bigint, 'nor read them from the table');
update public.reminders set snoozed_until = now() + interval '1 day' where kind = 'checkin';
reset role;
select is((select count(*) from public.reminders where kind = 'checkin' and snoozed_until is not null), 0::bigint, 'nor snooze one');

reset role;
select ok(not has_table_privilege('cocon_assistant', 'public.survey_responses', 'select') and not has_table_privilege('cocon_assistant', 'public.survey_recipients', 'select')
  and not has_function_privilege('cocon_assistant', 'public.save_checkin_answer(uuid, text, jsonb)', 'execute')
  and not has_function_privilege('cocon_assistant', 'public.submit_checkin(uuid)', 'execute'), 'assistants can''t reach answers or the form''s functions');

-- FR-008: leaving the circle closes the open one.
select pg_temp.login('00000000-0000-0000-0000-00000000082a');
select public.leave_founders_circle();
reset role;
select results_eq($$ select status, (select count(*) from public.reminders r where r.survey_instance_id = i.id) from public.survey_instances i where i.id = pg_temp.id('third') $$,
  $$ values ('expired', 0::bigint) $$, 'leaving expires it and removes its reminders');

select * from finish();
rollback;
