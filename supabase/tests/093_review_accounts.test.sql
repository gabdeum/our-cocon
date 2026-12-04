-- Spec 093: review accounts sign in with a password and nobody else does (SC-002); their tokens say
-- `review`; the demo family is reset in full and the same each time (FR-006, SC-003); review families
-- get no check-in and take no Founders' place (FR-007). And every family's creator finds the example
-- recipe when they finish onboarding, with nothing logged for it.
begin;
select plan(30);

create function pg_temp.login(uid uuid, extra jsonb default '{}') returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', (jsonb_build_object('sub', uid, 'role', 'authenticated') || extra)::text, true);
  set local role authenticated;
end;
$$;
grant execute on function pg_temp.login(uuid, jsonb) to public;
-- The service role, as the nightly script calls: no one signed in.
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

insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-0000-0000-00000000093a', 'review-test@ourcocon.com', '{"provider":"email","review":true}'),
  ('00000000-0000-0000-0000-00000000093b', 'review-test-alex@ourcocon.com', '{"review":true}'),
  ('00000000-0000-0000-0000-00000000093c', 'gabriel@example.com', '{"provider":"email"}'),
  ('00000000-0000-0000-0000-00000000093d', 'sam@example.com', '{"provider":"email","review":"yes"}'),
  ('00000000-0000-0000-0000-00000000093e', 'review-other@ourcocon.com', '{"review":true}');

-- SC-002: the password hook.
select is(public.password_attempt_hook('{"user_id":"00000000-0000-0000-0000-00000000093a","valid":true}') ->> 'decision', 'continue',
  'a review account signs in with its password');
select is(public.password_attempt_hook('{"user_id":"00000000-0000-0000-0000-00000000093a","valid":false}') ->> 'decision', 'continue',
  'a wrong password is left to GoTrue (invalid credentials)');
select is(public.password_attempt_hook('{"user_id":"00000000-0000-0000-0000-00000000093c","valid":true}') ->> 'decision', 'reject',
  'a normal account is refused, even with the right password');
select is(public.password_attempt_hook('{"user_id":"00000000-0000-0000-0000-00000000093d","valid":true}') ->> 'decision', 'reject',
  'only `review: true` counts');

-- FR-001: the token claim.
select is(public.access_token_hook('{"user_id":"00000000-0000-0000-0000-00000000093a","claims":{"role":"authenticated"}}') -> 'claims' -> 'review', 'true'::jsonb,
  'a review account''s app token says review');
select is(public.access_token_hook('{"user_id":"00000000-0000-0000-0000-00000000093a","claims":{"role":"authenticated","client_id":"c1"}}') -> 'claims',
  '{"role":"cocon_assistant","client_id":"c1","review":true}'::jsonb, 'and its assistant token too, still as cocon_assistant');
select ok(not (public.access_token_hook('{"user_id":"00000000-0000-0000-0000-00000000093c","claims":{"role":"authenticated"}}') -> 'claims' ? 'review'),
  'a normal account''s token has no review claim');

-- Only the service role resets, and only for review accounts.
select pg_temp.login('00000000-0000-0000-0000-00000000093a');
select throws_ok($$ select public.reset_review_family('test', '00000000-0000-0000-0000-00000000093a', '00000000-0000-0000-0000-00000000093b') $$,
  '42501', null, 'a signed-in person can''t reset');
select pg_temp.service();
select throws_ok($$ select public.reset_review_family('test', '00000000-0000-0000-0000-00000000093c', '00000000-0000-0000-0000-00000000093b') $$,
  'not_review_accounts', 'never with a normal account');

-- FR-004 – FR-006: the family and its content, around today in Paris.
insert into ids values ('fam', public.reset_review_family('test', '00000000-0000-0000-0000-00000000093a', '00000000-0000-0000-0000-00000000093b'));
create temp table d as select (now() at time zone 'Europe/Paris')::date as today;
select is((select string_agg(display_name || ':' || role || ':' || coalesce(language, '') || ':' || (user_id is null)::text, ',' order by display_name)
  from public.members where family_id = pg_temp.id('fam')), 'Alex:editor:en:false,Camille:owner:en:false,Léa:editor:en:true', 'Camille, Alex and Léa (no app)');
select is((select name from public.families where id = pg_temp.id('fam')), 'The Martins', 'the Martins');
select is((select count(*)::int from public.members where family_id = pg_temp.id('fam') and onboarding_completed_at is null), 0, 'past onboarding');
select is((select home_time_zone from public.family_calendar_settings where family_id = pg_temp.id('fam')), 'Europe/Paris', 'in Paris');
select is((select store_profile::text from public.family_settings where family_id = pg_temp.id('fam')), 'us', 'with the US store profile');
select is((select count(*)::int from public.recipes where family_id = pg_temp.id('fam')), 8, '8 recipes');
select is((select count(distinct recipe_id)::int from public.recipe_variants where family_id = pg_temp.id('fam')), 2, '2 with variants');
select is((select count(*)::int from public.grocery_items where family_id = pg_temp.id('fam') and checked), 3, '15 groceries, 3 ticked');
select is((select count(*)::int from public.events, d where family_id = pg_temp.id('fam') and starts_on between d.today and d.today + 13), 12,
  '12 plans in the next 14 days');
select is((select string_agg(visibility, ',' order by visibility) from public.events where family_id = pg_temp.id('fam') and visibility <> 'family'
  or (family_id = pg_temp.id('fam') and recurrence ->> 'freq' = 'weekly')), 'family,private,surprise', 'one weekly, one private, one surprise');
select is((select count(*)::int from public.reminders, d where family_id = pg_temp.id('fam') and (due_at at time zone 'Europe/Paris')::date < d.today), 1,
  '6 reminders, one overdue');
select ok((select count(*) from public.activity where family_id = pg_temp.id('fam') and source = 'chatgpt') >= 3, 'the feed has entries via ChatGPT');

-- A reviewer's changes are undone; the ids (links) stay.
create temp table before as select id from public.recipes where family_id = pg_temp.id('fam');
update public.recipes set deleted_at = now() where family_id = pg_temp.id('fam');
update public.grocery_items set checked = true where family_id = pg_temp.id('fam');
update public.members set language = 'fr' where family_id = pg_temp.id('fam');
select public.reset_review_family('test', '00000000-0000-0000-0000-00000000093a', '00000000-0000-0000-0000-00000000093b');
select set_eq($$ select id from public.recipes where family_id = pg_temp.id('fam') and deleted_at is null $$, $$ select id from before $$,
  'after a reset the same recipes are back, with the same ids');
select is((select count(*)::int from public.grocery_items where family_id = pg_temp.id('fam') and checked), 3, 'and the groceries as they were');
select is((select count(*)::int from public.members where family_id = pg_temp.id('fam') and language <> 'en'), 0, 'and everyone in English');

-- FR-007: no check-in, no Founders' place.
update public.families set founders_joined_at = now() - interval '30 days' where id = pg_temp.id('fam');
select is((select count(*)::int from public.checkin_due_families(now() + interval '12 hours') where family_id = pg_temp.id('fam')), 0,
  'a review family never gets a check-in');
create temp table places as select public.founders_places_left() as n;
select public._take_founders_place(pg_temp.id('fam'));
select is(public.founders_places_left(), (select n from places), 'and joining the circle takes no place');

-- Every creator's family starts with the example recipe when onboarding ends; nothing logged for it.
select pg_temp.login('00000000-0000-0000-0000-00000000093c');
select public.create_family('The Demanges', 'Gabriel');
select public.set_onboarding_step('invite', true);
select is((select name from public.recipes where family_id = public.my_family_id()), 'Creamy Gochujang Pasta with Fennel Sausage',
  'the creator finds the example recipe');
select is((select count(*)::int from public.activity where family_id = public.my_family_id()), 0, 'with nothing in the activity feed');

-- Review families are the reset's own: a real family a review account joins isn't one.
select pg_temp.service();
insert into public.members (user_id, family_id, role, display_name, color)
  select '00000000-0000-0000-0000-00000000093e', m.family_id, 'editor', 'Reviewer', 'rose' from public.members m where m.user_id = '00000000-0000-0000-0000-00000000093c';
select ok(not public._is_review_family((select family_id from public.members where user_id = '00000000-0000-0000-0000-00000000093c')),
  'a real family a review account joins is still a real family');
select ok(public._is_review_family(pg_temp.id('fam')), 'the demo family is one');

select * from finish();
rollback;
