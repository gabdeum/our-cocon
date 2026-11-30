-- Spec 080: the Founders' circle. A member joins for their own household only, from its 7th day,
-- up to 100 households; leaving or deleting the household keeps the place taken; "Not now" counts up
-- to 2; the columns change only through the functions; assistants can't call them. (101 joins at once: apps/app/lib/founders.integration.test.ts.)
begin;
select plan(32);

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
-- Founders already in this database (a developer's own), so the test holds whatever is there.
create temp table base as select count(*)::int as n from public.founders_places;
grant select on base to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000080a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000080b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000080c', 'sam@example.com');

select pg_temp.login('00000000-0000-0000-0000-00000000080a');
select public.create_family('The Demanges', 'Gabriel');
insert into ids values ('demanges', public.my_family_id());
select pg_temp.login('00000000-0000-0000-0000-00000000080b');
select public.create_family('The Martins', 'Eva');
insert into ids values ('martins', public.my_family_id());
select pg_temp.login('00000000-0000-0000-0000-00000000080c');
select public.create_family('The Others', 'Sam');
insert into ids values ('others', public.my_family_id());

-- FR-005: a household joins from its 7th day only (the app waits too; this stops a script).
select pg_temp.login('00000000-0000-0000-0000-00000000080a');
select throws_ok(format($$ select public.join_founders_circle(%L) $$, pg_temp.id('demanges')), 'founders_not_yet', 'not before the 7th day');
reset role;
update public.families set created_at = now() - interval '8 days';

-- FR-002: the cap TS uses (FOUNDERS_CAP) is the database's.
select is(public.founders_cap(), 100, 'the cap is 100');

-- FR-004: places left.
select pg_temp.login('00000000-0000-0000-0000-00000000080a');
select is(public.founders_places_left(), 100 - (select n from base), 'places left counts the founders');

-- FR-003: a member joins for their own household.
select is(public.join_founders_circle(pg_temp.id('demanges')), 99 - (select n from base), 'joining returns the places left');
select isnt((select founders_joined_at from public.families where id = pg_temp.id('demanges')), null, 'the household is a founder');
reset role;
update public.families set founders_joined_at = founders_joined_at - interval '3 days' where id = pg_temp.id('demanges');
select pg_temp.login('00000000-0000-0000-0000-00000000080a');
select is(public.join_founders_circle(pg_temp.id('demanges')), 99 - (select n from base), 'joining again returns the places left…');
select ok((select founders_joined_at < now() - interval '2 days' from public.families where id = pg_temp.id('demanges')), '… and changes nothing');
select throws_ok(format($$ select public.join_founders_circle(%L) $$, pg_temp.id('martins')), 'not_a_member', 'nobody joins for another household');
select is((select founders_joined_at from public.families where id = pg_temp.id('martins')), null, '… which stays out (RLS hides it anyway)');
select throws_ok($$ select public.join_founders_circle(null) $$, 'not_a_member', 'nor for no household');

-- Q8: the columns change only through the functions.
select throws_ok($$ update public.families set founders_joined_at = null $$, '42501', null, 'a member can''t clear the join date');
select throws_ok($$ update public.families set founders_invite_dismissals = 0 $$, '42501', null, 'nor the dismissals');
reset role;
set local role anon;
select throws_ok($$ select public.founders_places_left() $$, '42501', null, 'signed out: no places left');
select throws_ok(format($$ select public.join_founders_circle(%L) $$, pg_temp.id('martins')), '42501', null, 'and no join');
-- Constitution VI: an assistant (MCP) can't join, leave, dismiss or count.
reset role;
set local role cocon_assistant;
select throws_ok($$ select public.founders_places_left() $$, '42501', null, 'an assistant reads no places left');
select throws_ok(format($$ select public.join_founders_circle(%L) $$, pg_temp.id('martins')), '42501', null, 'an assistant can''t join');
select throws_ok($$ select public.dismiss_founders_invite() $$, '42501', null, 'nor dismiss the invite');
select throws_ok($$ select public.leave_founders_circle() $$, '42501', null, 'nor leave');
select throws_ok($$ select * from public.founders_places $$, '42501', null, 'nor read the places');
reset role;
set local role authenticated;
select throws_ok($$ select * from public.founders_places $$, '42501', null, 'members don''t read the places either');

-- FR-006: "Not now", twice at most.
select pg_temp.login('00000000-0000-0000-0000-00000000080b');
select is(public.dismiss_founders_invite(), 1, 'the first "Not now"');
select is(public.dismiss_founders_invite(), 2, 'the second');
select is(public.dismiss_founders_invite(), 2, 'and it stays at 2');

-- FR-008: leaving.
select pg_temp.login('00000000-0000-0000-0000-00000000080c');
select throws_ok($$ select public.leave_founders_circle() $$, 'not_a_founder', 'a household that never joined can''t leave');
select pg_temp.login('00000000-0000-0000-0000-00000000080a');
select is(public.leave_founders_circle(), 3, 'leaving returns the days in the circle');
select isnt((select founders_left_at from public.families where id = pg_temp.id('demanges')), null, 'the leaving date is kept');
select throws_ok($$ select public.leave_founders_circle() $$, 'not_a_founder', 'leaving twice is refused');
-- FR-002: the place isn't reopened.
select is(public.founders_places_left(), 99 - (select n from base), 'a household that left still counts');

-- FR-002: a founding household deleted keeps its place taken.
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000080d', 'lou@example.com');
select pg_temp.login('00000000-0000-0000-0000-00000000080d');
select public.create_family('The Leavers', 'Lou');
insert into ids values ('leavers', public.my_family_id());
reset role;
update public.families set created_at = now() - interval '8 days' where id = pg_temp.id('leavers');
select pg_temp.login('00000000-0000-0000-0000-00000000080d');
select public.join_founders_circle(pg_temp.id('leavers'));
select public.delete_family();
select is(public.founders_places_left(), 98 - (select n from base), 'a deleted household still counts');

-- FR-002 and FR-007: full at 100.
reset role;
insert into public.founders_places (family_id)
  select gen_random_uuid() from generate_series(1, 97 - (select n from base));
select pg_temp.login('00000000-0000-0000-0000-00000000080b');
select is(public.join_founders_circle(pg_temp.id('martins')), 0, 'the 100th household takes the last place');
select pg_temp.login('00000000-0000-0000-0000-00000000080c');
select throws_ok($$ select public.join_founders_circle(public.my_family_id()) $$, 'founders_full', 'the 101st is refused');
select is(public.founders_places_left(), 0, 'no places left');

select * from finish();
rollback;
