-- Spec 083: only an app admin reaches the override (their own household's) and its functions; the
-- override pauses, spaces out, requests and tags check-ins and turns channels off; the email goes to
-- members who haven't opted out; the unsubscribe stops emails only; reset empties the household's
-- check-ins; the results views leave override households out and only the service role reads them.
begin;
select plan(39);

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

-- One cooking-mode set: a rating, a choice with "Other…", then the closing text question.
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
grant execute on function pg_temp.snapshot(), pg_temp.sets() to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000083a', 'admin@example.com'),
  ('00000000-0000-0000-0000-00000000083b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000083c', 'sam@example.com');

-- The admin's household (Gabriel and Eva) and a real one (Sam).
select pg_temp.login('00000000-0000-0000-0000-00000000083a');
select public.create_family('The Demanges', 'Gabriel');
insert into ids values ('demanges', public.my_family_id()), ('gabriel', public._my_member_id());
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000083b');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');
insert into ids values ('eva', public._my_member_id());
select pg_temp.login('00000000-0000-0000-0000-00000000083c');
select public.create_family('The Others', 'Sam');
insert into ids values ('others', public.my_family_id()), ('sam', public._my_member_id());
reset role;
update public.families set founders_joined_at = now() - interval '20 days' where id in (pg_temp.id('demanges'), pg_temp.id('others'));
insert into public.app_admins (user_id) values ('00000000-0000-0000-0000-00000000083a');

-- FR-005 / SC-005: not an admin, nothing.
select pg_temp.login('00000000-0000-0000-0000-00000000083b');
select is(public.is_app_admin(), false, 'Eva is not an app admin');
select throws_ok($$ insert into public.survey_overrides (family_id) values (pg_temp.id('demanges')) $$, '42501', null, 'a non-admin can''t make an override');
select throws_ok($$ select public.admin_send_checkin_now() $$, '42501', 'not_admin', 'nor send one now');
select throws_ok($$ select public.admin_reset_checkins() $$, '42501', 'not_admin', 'nor reset');
select throws_ok($$ select count(*) from public.app_admins $$, '42501', null, 'nor read who the admins are');

-- An assistant the admin connected is never the admin (security review).
select pg_temp.login('00000000-0000-0000-0000-00000000083a', 'cocon_assistant', 'c83');
select throws_ok($$ select public.is_app_admin() $$, '42501', null, 'an assistant can''t ask whether it''s admin');
select throws_ok($$ select public.admin_send_checkin_now() $$, '42501', null, 'nor send one now');
select throws_ok($$ select public.admin_reset_checkins() $$, '42501', null, 'nor reset');
select throws_ok($$ select count(*) from public.survey_overrides $$, '42501', null, 'nor read the override');
select throws_ok($$ select count(*) from public.survey_recipients $$, '42501', null, 'nor the unsubscribe tokens');
-- Even as `authenticated` with an assistant's token (if the token hook ever let one through).
select pg_temp.login('00000000-0000-0000-0000-00000000083a', 'authenticated', 'c83');
select is(public.is_app_admin(), false, 'an assistant''s token is never the admin');

-- An admin: their own household only.
select pg_temp.login('00000000-0000-0000-0000-00000000083a');
select is(public.is_app_admin(), true, 'Gabriel is the app admin');
select throws_ok($$ insert into public.survey_overrides (family_id) values (pg_temp.id('others')) $$, '42501', null, 'not for another household');
select lives_ok($$ insert into public.survey_overrides (family_id, paused) values (pg_temp.id('demanges'), true) $$, 'for their own');
select is((select updated_by from public.survey_overrides), pg_temp.id('gabriel'), 'stamped with who changed it');
select throws_ok($$ update public.survey_overrides set forced_sets = '["cooking_mode.often"]' $$, '23514', null, 'forced sets must be feature.scenario');
select throws_ok($$ update public.survey_overrides set channels = '{"push": true}' $$, '23514', null, 'channels are all three');
select throws_ok($$ update public.survey_overrides set cadence_days = 61 $$, '23514', null, 'every 1 to 60 days');
select pg_temp.login('00000000-0000-0000-0000-00000000083b');
select is((select count(*) from public.survey_overrides), 0::bigint, 'Eva doesn''t see it');

-- FR-007: paused is never due; the real household still is. As the notifier.
select pg_temp.login(null, 'service_role');
reset role;
select is((select array_agg(family_id) from public.checkin_due_families(date_trunc('day', now()) + interval '1 day 10 hours') where family_id in (pg_temp.id('demanges'), pg_temp.id('others'))),
  array[pg_temp.id('others')], 'a paused household is never due');

-- Cadence: 3 days after the last one, due with cadence 3, not with the usual 14.
update public.survey_overrides set paused = false, cadence_days = 3;
insert into public.survey_instances (family_id, sets, snapshot, status, created_at, expires_at)
  values (pg_temp.id('demanges'), pg_temp.sets(), pg_temp.snapshot(), 'completed', now() - interval '4 days', now() + interval '3 days');
select ok(exists (select 1 from public.checkin_due_families(date_trunc('day', now()) + interval '10 hours') where family_id = pg_temp.id('demanges')), 'due after its own cadence');
update public.survey_overrides set cadence_days = null;
select ok(not exists (select 1 from public.checkin_due_families(date_trunc('day', now()) + interval '10 hours') where family_id = pg_temp.id('demanges')), 'and not before 14 days without one');

-- FR-009: "Send now", even paused and before 09:00, tagged override.
update public.survey_overrides set paused = true, forced_sets = '["calendar.never_used"]', ignore_coverage = true;
select pg_temp.login('00000000-0000-0000-0000-00000000083a');
select lives_ok($$ select public.admin_send_checkin_now() $$, 'the admin sends one now');
reset role;
select results_eq($$ select source, ignore_coverage, forced_sets, requested from public.checkin_due_families(date_trunc('day', now()) + interval '5 hours') where family_id = pg_temp.id('demanges') $$,
  $$ values ('override', true, '["calendar.never_used"]'::jsonb, true) $$, 'requested: due at once, with how to pick');

-- FR-012 and FR-007: made as override, without reminders when that channel is off.
update public.survey_overrides set channels = '{"reminder": false, "push": false, "email": true}';
insert into ids select 'override', public.create_survey_instance(pg_temp.id('demanges'), pg_temp.sets(), pg_temp.snapshot(), 'auto', now());
select public.survey_override_used(pg_temp.id('demanges'));
select results_eq($$ select source, (select count(*) from public.reminders where survey_instance_id = i.id), (select count(*) from public.survey_recipients where instance_id = i.id) from public.survey_instances i where id = pg_temp.id('override') $$,
  $$ values ('override', 0::bigint, 2::bigint) $$, 'override, both asked, no reminders');
select results_eq($$ select send_requested_at, forced_sets from public.survey_overrides $$, $$ values (null::timestamptz, '[]'::jsonb) $$, 'the request and forced sets are used up');
select is((select count(*) from public.checkin_push_candidates(now()) where instance_id = pg_temp.id('override')), 0::bigint, 'push channel off: no pushes');

-- FR-001, FR-004: emails to members who haven't opted out.
select is((select array_agg(email order by email) from public.checkin_email_candidates(now()) where instance_id = pg_temp.id('override')),
  array['admin@example.com', 'eva@example.com'], 'each member asked gets the email');
update public.survey_overrides set channels = '{"reminder": true, "push": true, "email": false}';
select is((select count(*) from public.checkin_email_candidates(now()) where instance_id = pg_temp.id('override')), 0::bigint, 'email channel off: none');
update public.survey_overrides set channels = '{"reminder": true, "push": true, "email": true}';

-- FR-003 / SC-002: Eva's unsubscribe stops her emails, nothing else.
select is(public.checkin_unsubscribe((select unsubscribe_token from public.survey_recipients where instance_id = pg_temp.id('override') and member_id = pg_temp.id('eva'))), 'automatic', 'the link works');
select is(public.checkin_unsubscribe(gen_random_uuid()), null, 'a made-up token does nothing');
select is((select array_agg(email) from public.checkin_email_candidates(now()) where instance_id = pg_temp.id('override')), array['admin@example.com'], 'Eva gets no more emails');
select is((select count(*) from public.checkin_push_candidates(now()) where instance_id = pg_temp.id('override')), 2::bigint, 'but still the pushes');
select pg_temp.login('00000000-0000-0000-0000-00000000083b');
select is((select count(*) from public.survey_recipients where unsubscribe_token is not null), 1::bigint, 'each member reads only their own token');

-- SC-004: a real household's answers are in the results, the override's aren't. As the notifier.
select pg_temp.login(null, 'service_role');
reset role;
insert into ids select 'real', public.create_survey_instance(pg_temp.id('others'), pg_temp.sets(), pg_temp.snapshot(), 'auto', now());
insert into public.survey_responses (instance_id, member_id, family_id, question_id, value) values
  (pg_temp.id('real'), pg_temp.id('sam'), pg_temp.id('others'), 'cooking_mode.heavy.v1.timers', '4'),
  (pg_temp.id('real'), pg_temp.id('sam'), pg_temp.id('others'), 'cooking_mode.heavy.v1.where', '{"other": "tablet"}'),
  (pg_temp.id('real'), pg_temp.id('sam'), pg_temp.id('others'), 'closing.v1.wish', '"Shopping by aisle"'),
  (pg_temp.id('override'), pg_temp.id('gabriel'), pg_temp.id('demanges'), 'cooking_mode.heavy.v1.timers', '1'),
  (pg_temp.id('override'), pg_temp.id('gabriel'), pg_temp.id('demanges'), 'closing.v1.wish', '"Admin test"');
update public.survey_recipients set status = 'done' where instance_id = pg_temp.id('real');
set local role service_role;
select results_eq($$ select question_id, feature, answers, average, option_counts from public.checkin_results_by_question order by question_id $$,
  $$ values ('closing.v1.wish', null::text, 1::bigint, null::numeric, null::jsonb),
            ('cooking_mode.heavy.v1.timers', 'cooking_mode', 1::bigint, 4.00::numeric, null::jsonb),
            ('cooking_mode.heavy.v1.where', 'cooking_mode', 1::bigint, null::numeric, '{"other": 1}'::jsonb) $$,
  'results by question: real answers only');
select results_eq($$ select value from public.checkin_text_answers order by value $$, $$ values ('Shopping by aisle'), ('tablet') $$, 'text answers: real ones only, no who');
select results_eq($$ select sent, opened, done, skipped from public.checkin_response_rate $$, $$ values (1::bigint, 1::bigint, 1::bigint, 0::bigint) $$, 'response rate: real check-ins only');

-- FR-014: never through the client API.
reset role;
select ok(not has_table_privilege('authenticated', 'public.checkin_results_by_question', 'select')
  and not has_table_privilege('anon', 'public.checkin_text_answers', 'select')
  and not has_table_privilege('authenticated', 'public.checkin_response_rate', 'select')
  and not has_table_privilege('authenticated', 'public._checkin_answers', 'select'), 'the views are service role only');

-- FR-011: reset empties the admin's household, not the real one.
select pg_temp.login('00000000-0000-0000-0000-00000000083a');
select public.admin_reset_checkins();
reset role;
select results_eq($$ select (select count(*) from public.survey_instances where family_id = pg_temp.id('demanges')), (select count(*) from public.survey_responses where family_id = pg_temp.id('demanges')),
  (select count(*) from public.reminders where family_id = pg_temp.id('demanges') and kind = 'checkin'), (select count(*) from public.survey_instances where family_id = pg_temp.id('others')) $$,
  $$ values (0::bigint, 0::bigint, 0::bigint, 1::bigint) $$, 'reset removes our check-ins, answers and reminders only');

select * from finish();
rollback;
