-- Spec 085: "Looks good" on the onboarding Settings step saves the person's settings and, for the
-- owner creating the family, where the family shops, in one write (FR-009), then moves them on.
begin;
select plan(18);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000085a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000085b', 'lea@example.com'),
  ('00000000-0000-0000-0000-00000000085c', 'nofamily@example.com'),
  ('00000000-0000-0000-0000-00000000085d', 'other@example.com');

create function pg_temp.as_user(id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true);
$$;
grant execute on function pg_temp.as_user(text) to authenticated;
set local role authenticated;

-- US1/US2: the creator keeps what the phone said, with 12-hour changed.
select pg_temp.as_user('00000000-0000-0000-0000-00000000085a');
select public.create_family('The Martin Cocon', 'Gabriel', 'sky');
select lives_ok($$ select public.save_onboarding_settings('12h', 'monday', 'metric', 'eu') $$, 'the creator saves the settings');
select results_eq($$ select time_format, week_start from public.member_calendar_settings where user_id = auth.uid() $$,
  $$ values ('12h', 'monday') $$, 'time format and week start are theirs');
select is((select units::text from public.member_recipe_settings where user_id = auth.uid()), 'metric', 'units are theirs');
select results_eq($$ select store_profile::text, units::text from public.family_settings $$,
  $$ values ('eu', 'metric') $$, 'where the family shops, with the family''s default units');
select is((select onboarding_step from public.members where user_id = auth.uid()), 'assistant', 'the creator goes on to the Assistant step');
select lives_ok($$ select public.save_onboarding_settings('24h', 'sunday', 'imperial', 'us') $$, 'saving again updates');
select is((select time_format from public.member_calendar_settings where user_id = auth.uid()), '24h', 'and changes the row');

-- US3: a joiner saves only their own settings.
create temp table t (token text);
grant all on t to authenticated;
insert into t select public.create_invite();
select pg_temp.as_user('00000000-0000-0000-0000-00000000085b');
select public.accept_invite((select token from t), 'Léa');
select throws_ok($$ select public.save_onboarding_settings('12h', 'sunday', 'imperial', 'eu') $$, '42501', 'not_owner',
  'a joiner cannot change where the family shops');
select lives_ok($$ select public.save_onboarding_settings('12h', 'sunday', 'metric') $$, 'a joiner saves their own settings');
select results_eq($$ select store_profile::text, units::text from public.family_settings $$,
  $$ values ('us', 'imperial') $$, 'the family''s settings are unchanged');
select is((select onboarding_step from public.members where user_id = auth.uid()), 'join-assistant', 'the joiner goes on to their Assistant step');

-- Bad values, and who can call it.
select throws_ok($$ select public.save_onboarding_settings('automatic', 'monday', 'metric') $$, '22023', 'invalid_time_format',
  'only an explicit time format');
select throws_ok($$ select public.save_onboarding_settings('24h', 'automatic', 'metric') $$, '22023', 'invalid_week_start',
  'only an explicit week start');

-- Finished: the step stays where it is.
select public.set_onboarding_step('join-done', true);
select public.save_onboarding_settings('24h', 'monday', 'metric');
select is((select onboarding_step from public.members where user_id = auth.uid()), 'join-done', 'someone who finished stays finished');

-- Nobody without a family, and another family's owner touches only their own rows.
select pg_temp.as_user('00000000-0000-0000-0000-00000000085c');
select throws_ok($$ select public.save_onboarding_settings('24h', 'monday', 'metric') $$, '42501', 'not_in_family', 'no family, nothing saved');
select pg_temp.as_user('00000000-0000-0000-0000-00000000085d');
select public.create_family('The Other Cocon', 'Sam');
select lives_ok($$ select public.save_onboarding_settings('12h', 'monday', 'metric', 'eu') $$, 'another family saves its own');
reset role;
select results_eq($$ select f.store_profile::text from public.family_settings f join public.families fa on fa.id = f.family_id where fa.name = 'The Martin Cocon' $$,
  $$ values ('us') $$, 'the first family''s settings are untouched');
reset role;
select ok(not has_function_privilege('anon', 'public.save_onboarding_settings(text, text, public.unit_system, public.store_profile)', 'execute'),
  'signed out cannot save');

select * from finish();
rollback;
