-- Spec 081: check-ins for founder households. Members read their own family's check-ins and
-- nothing else; only the notifier (service role) creates, expires and covers them. Due: founders
-- only, from 09:00 home time, once a day, never with one open, 14 days apart, 3 days after joining.
-- A set expired unanswered twice counts as covered.
begin;
select plan(33);

create function pg_temp.login(uid uuid, r text default 'authenticated') returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', uid, 'role', r))::text, true);
  execute format('set local role %I', r);
end;
$$;
grant execute on function pg_temp.login(uuid, text) to public;
create temp table ids (name text primary key, id uuid);
create temp table tokens (name text primary key, token text);
grant all on ids, tokens to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
grant execute on function pg_temp.id(text) to public;
-- Is this family due at that moment?
create function pg_temp.due(n text, at timestamptz) returns boolean language sql as $$
  select exists (select 1 from public.checkin_due_families(at) d where d.family_id = pg_temp.id(n))
$$;
create function pg_temp.set(f text, s text, v int) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('feature', f, 'scenario', s, 'version', v))
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000081a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000081b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000081c', 'sam@example.com'),
  ('00000000-0000-0000-0000-00000000081d', 'lea@example.com'),
  ('00000000-0000-0000-0000-00000000081e', 'noor@example.com');

select pg_temp.login('00000000-0000-0000-0000-00000000081a');
select public.create_family('The Demanges', 'Gabriel');
insert into ids values ('demanges', public.my_family_id());
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000081b');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');
select pg_temp.login('00000000-0000-0000-0000-00000000081c');
select public.create_family('The Others', 'Sam');
insert into ids values ('others', public.my_family_id());
select pg_temp.login('00000000-0000-0000-0000-00000000081d');
select public.create_family('The Leavers', 'Léa');
insert into ids values ('leavers', public.my_family_id());
select pg_temp.login('00000000-0000-0000-0000-00000000081e');
select public.create_family('The New Yorkers', 'Noor');
select public.set_home_time_zone('America/New_York');
insert into ids values ('newyorkers', public.my_family_id());
reset role;

-- Founders since December 1st; the Others never joined; the Leavers left.
update public.families set founders_joined_at = '2026-12-01 12:00Z' where id in (pg_temp.id('demanges'), pg_temp.id('newyorkers'), pg_temp.id('leavers'));
update public.families set founders_left_at = '2026-12-05 12:00Z' where id = pg_temp.id('leavers');

-- FR-010: who is due.
select is(pg_temp.due('demanges', '2026-12-15 10:00Z'), true, 'a founder household is due (no home time zone: UTC)');
select is(pg_temp.due('demanges', '2026-12-15 08:59Z'), false, 'but not before 09:00 home time');
select is(pg_temp.due('demanges', '2026-12-04 09:30Z'), false, 'nor in its first 3 days in the circle');
select is(pg_temp.due('demanges', '2026-12-04 12:00Z'), true, '… which end 3 days after joining');
select is(pg_temp.due('others', '2026-12-15 10:00Z'), false, 'SC-005: a household outside the circle is never due');
select is(pg_temp.due('leavers', '2026-12-15 10:00Z'), false, 'nor one that left it');
select is(pg_temp.due('newyorkers', '2026-12-15 10:00Z'), false, '05:00 in New York: not yet');
select is(pg_temp.due('newyorkers', '2026-12-15 14:00Z'), true, '09:00 in New York: due');

-- Looked at once a day, whatever it found.
select public.mark_survey_checked(pg_temp.id('demanges'), '2026-12-15');
select is(pg_temp.due('demanges', '2026-12-15 20:00Z'), false, 'once looked at today, not again today');
select is(pg_temp.due('demanges', '2026-12-16 09:00Z'), true, 'the next day, again');
select public.mark_survey_checked(pg_temp.id('demanges'), '2026-12-14');
select is((select checked_on from public.survey_checks where family_id = pg_temp.id('demanges')), '2026-12-15'::date, 'an older day never moves it back');

-- FR-009: a check-in, open for 7 days, made by the notifier (the service role, nobody signed in).
select pg_temp.login(null, 'service_role');
reset role;
insert into ids select 'first', public.create_survey_instance(pg_temp.id('demanges'), pg_temp.set('recipes', 'heavy', 1), '{"sets": []}', 'auto', '2026-12-16 09:00Z');
select results_eq($$ select status, source, expires_at from public.survey_instances where id = pg_temp.id('first') $$,
  $$ values ('open', 'auto', '2026-12-23 09:00Z'::timestamptz) $$, 'open, from the selector, for 7 days');
select throws_ok($$ select public.create_survey_instance(pg_temp.id('demanges'), pg_temp.set('groceries', 'light', 1), '{}', 'auto', '2026-12-16 09:01Z') $$,
  '23505', null, 'one open check-in per household');
select throws_ok($$ select public.create_survey_instance(pg_temp.id('demanges'), '[]', '{}', 'auto', '2026-12-16 09:01Z') $$,
  '23514', null, 'a check-in asks at least one set');
select is(pg_temp.due('demanges', '2026-12-20 10:00Z'), false, 'not due while one is open');

-- Members read their own family's check-ins and change none of them.
select pg_temp.login('00000000-0000-0000-0000-00000000081b');
select results_eq($$ select id from public.survey_instances $$, $$ values (pg_temp.id('first')) $$, 'a member reads their family''s check-in');
select throws_ok($$ update public.survey_instances set status = 'completed' $$, '42501', null, 'but can''t change it');
select throws_ok(format($$ insert into public.survey_instances (family_id, sets, snapshot) values (%L, '[{}]', '{}') $$, pg_temp.id('demanges')), '42501', null, 'or add one');
select throws_ok($$ delete from public.survey_instances $$, '42501', null, 'or delete one');
select throws_ok($$ select * from public.survey_coverage $$, '42501', null, 'and never reads what was covered');
select throws_ok($$ select * from public.survey_checks $$, '42501', null, 'or when it was checked');
select is(has_function_privilege('authenticated', 'public.create_survey_instance(uuid, jsonb, jsonb, text, timestamptz)', 'execute')
  or has_function_privilege('authenticated', 'public.checkin_due_families(timestamptz)', 'execute')
  or has_function_privilege('authenticated', 'public.expire_survey_instances(timestamptz)', 'execute')
  or has_function_privilege('authenticated', 'public.mark_survey_checked(uuid, date)', 'execute'), false, 'nor runs the selector''s functions');
select pg_temp.login('00000000-0000-0000-0000-00000000081c');
select is_empty($$ select * from public.survey_instances $$, 'another family sees none of it');
select pg_temp.login(null, 'anon');
select throws_ok($$ select * from public.survey_instances $$, '42501', null, 'signed out, nothing');
reset role;
select is(has_function_privilege('cocon_assistant', 'public.checkin_due_families(timestamptz)', 'execute')
  or has_table_privilege('cocon_assistant', 'public.survey_instances', 'select'), false, 'an assistant gets nothing');

-- FR-013: expiry. The first time a set expires unanswered, it can be asked again.
select is(public.expire_survey_instances('2026-12-23 08:59Z'), 0, 'nothing expires before its 7 days');
select is(public.expire_survey_instances('2026-12-23 09:00Z'), 1, 'then it expires');
select is((select status from public.survey_instances where id = pg_temp.id('first')), 'expired', '… as expired');
select is_empty($$ select * from public.survey_coverage where family_id = pg_temp.id('demanges') $$, 'its set isn''t covered yet');
select is(pg_temp.due('demanges', '2026-12-29 10:00Z'), false, 'the next check-in still waits for 14 days');
select is(pg_temp.due('demanges', '2026-12-30 09:00Z'), true, '14 days after the last one, due again');

-- The same set expires unanswered a second time: covered anyway.
insert into ids select 'second', public.create_survey_instance(pg_temp.id('demanges'),
  pg_temp.set('recipes', 'heavy', 1) || pg_temp.set('groceries', 'light', 1), '{"sets": []}', 'auto', '2026-12-30 09:00Z');
select is(public.expire_survey_instances('2027-01-07 00:00Z'), 1, 'the second one expires');
select results_eq($$ select feature::text, scenario, version, instance_id from public.survey_coverage where family_id = pg_temp.id('demanges') $$,
  $$ values ('recipes', 'heavy', 1, pg_temp.id('second')) $$, 'the set asked twice is covered; the one asked once isn''t');

select * from finish();
rollback;
