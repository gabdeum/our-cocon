-- Spec 088 (build plan Q7): the onboarding Plan step's choice. "Up to 6 months free" joins the
-- Founders' circle at once (no 7-day wait); "1 month free" is one "Not now"; the owner only, while
-- onboarding; full → the standard month with `full`, never past the cap.
begin;
select plan(23);

create function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;
grant execute on function pg_temp.login(uuid) to public;
create temp table ids (name text primary key, id uuid);
grant all on ids to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
grant execute on function pg_temp.id(text) to public;
create temp table t (token text);
grant all on t to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000088a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000088b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000088c', 'lea@example.com'),
  ('00000000-0000-0000-0000-00000000088d', 'sam@example.com');

select pg_temp.login('00000000-0000-0000-0000-00000000088a');
select public.create_family('The Martin Cocon', 'Gabriel', 'sky');
insert into ids values ('martin', public.my_family_id());
insert into t select public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000088b');
select public.create_family('The Dupont Cocon', 'Eva', 'honey');
insert into ids values ('dupont', public.my_family_id());
select pg_temp.login('00000000-0000-0000-0000-00000000088d');
select public.create_family('The Other Cocon', 'Sam', 'rose');
insert into ids values ('other', public.my_family_id());

-- US2: on day 0 the owner joins from onboarding; 080's sheet still waits for day 7.
select pg_temp.login('00000000-0000-0000-0000-00000000088a');
select throws_ok(format($$ select public.join_founders_circle(%L) $$, pg_temp.id('martin')), 'founders_not_yet', 'the invite sheet''s join still waits 7 days');
select is((public.choose_plan('founders') ->> 'track'), 'founders', 'the Plan step joins on day 0');
select isnt((select founders_joined_at from public.families where id = pg_temp.id('martin')), null, 'the family is a founder');
select is((public.choose_plan('founders') ->> 'track'), 'founders', 'choosing it again keeps the place');
reset role;
select is((select count(*)::int from public.founders_places where family_id = pg_temp.id('martin')), 1, '… only one');
select pg_temp.login('00000000-0000-0000-0000-00000000088a');
select is((public.choose_plan('standard') ->> 'track'), 'founders', 'back on the step, "1 month free" doesn''t leave the circle');
select is(public.join_founders_circle(pg_temp.id('martin')), public.founders_places_left(), 'the sheet''s join sees it is in');

-- US1: "1 month free" is one "Not now", however often it's chosen.
select pg_temp.login('00000000-0000-0000-0000-00000000088b');
select is(public.choose_plan('standard'), '{"track": "standard", "places_left": null, "full": false}'::jsonb, 'the standard month');
select is((select founders_invite_dismissals::int from public.families where id = pg_temp.id('dupont')), 1, 'one "Not now"');
select public.choose_plan('standard');
select is((select founders_invite_dismissals::int from public.families where id = pg_temp.id('dupont')), 1, 'still one after choosing it again');
select is((select founders_joined_at from public.families where id = pg_temp.id('dupont')), null, 'and not a founder');
select throws_ok($$ select public.choose_plan('feedback') $$, '22023', 'invalid_track', 'an unknown track is refused');

-- FR-004: the owner only, while onboarding.
select pg_temp.login('00000000-0000-0000-0000-00000000088c');
select public.accept_invite((select token from t), 'Léa');
select throws_ok($$ select public.choose_plan('founders') $$, '42501', 'not_onboarding', 'a joiner can''t choose');
select pg_temp.login('00000000-0000-0000-0000-00000000088b');
select public.set_onboarding_step('invite', true);
select throws_ok($$ select public.choose_plan('founders') $$, '42501', 'not_onboarding', 'nor an owner who finished onboarding');
reset role;
set local role anon;
select throws_ok($$ select public.choose_plan('founders') $$, '42501', null, 'signed out: refused');
reset role;
set local role cocon_assistant;
select throws_ok($$ select public.choose_plan('founders') $$, '42501', null, 'an assistant can''t choose');
select pg_temp.login('00000000-0000-0000-0000-00000000088a');
select throws_ok($$ select public._take_founders_place(public.my_family_id()) $$, '42501', null, 'nobody calls the helper directly');

-- Security review: one place per person. Deleting the family and making a new one gives the free month.
select pg_temp.login('00000000-0000-0000-0000-00000000088d');
select public.choose_plan('founders');
select public.delete_family();
select public.create_family('The Again Cocon', 'Sam', 'rose');
select is(public.choose_plan('founders'), '{"track": "standard", "places_left": null, "full": false}'::jsonb, 'a second family by the same person gets the free month');
reset role;
select is((select count(*)::int from public.founders_places where taken_by = '00000000-0000-0000-0000-00000000088d'), 1, '… one place taken by them');
-- An owner made by make_owner while still onboarding after joining isn't on the create path.
select pg_temp.login('00000000-0000-0000-0000-00000000088a');
select public.make_owner('00000000-0000-0000-0000-00000000088c');
select pg_temp.login('00000000-0000-0000-0000-00000000088c');
select is((select role::text from public.members where user_id = auth.uid()), 'owner', 'Léa is the owner now');
select throws_ok($$ select public.choose_plan('founders') $$, '42501', 'not_onboarding', '… but didn''t make the family, so can''t choose');

-- Edge case: the last place went to someone else first. The standard month, never past the cap.
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000088e', 'max@example.com');
insert into public.founders_places (family_id)
  select gen_random_uuid() from generate_series(1, greatest(0, public.founders_cap() - (select count(*)::int from public.founders_places)));
select pg_temp.login('00000000-0000-0000-0000-00000000088e');
select public.create_family('The Late Cocon', 'Max', 'mint');
select is(public.choose_plan('founders'), '{"track": "standard", "places_left": 0, "full": true}'::jsonb, 'full: the standard month, with full');
reset role;
select is((select count(*)::int from public.founders_places), public.founders_cap(), 'the cap holds');

select * from finish();
rollback;
