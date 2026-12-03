-- Spec 092 FR-002: the owner deletes their account (the member who joined first takes over), and
-- the last member deletes theirs with the Cocon.
begin;
select plan(20);

create function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;
grant execute on function pg_temp.login(uuid) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000092a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000092b', 'alex@example.com'),
  ('00000000-0000-0000-0000-00000000092c', 'mia@example.com'),
  ('00000000-0000-0000-0000-00000000092d', 'lea@example.com');
insert into auth.sessions (id, user_id) values
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000092a'),
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000092b');

create temp table ids (name text primary key, id uuid);
create temp table tokens (name text primary key, token text);
grant all on ids, tokens to authenticated;

-- Gabriel's Cocon: Alex and Mia have the app, James (taken by Gabriel) doesn't.
select pg_temp.login('00000000-0000-0000-0000-00000000092a');
insert into ids select 'family', public.create_family('The Demanges', 'Gabriel');
insert into ids select 'james', public.add_managed_member('James');
insert into tokens select 'alex', public.create_invite();
insert into tokens select 'mia', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000092b');
select public.accept_invite((select token from tokens where name = 'alex'), 'Alex');
select pg_temp.login('00000000-0000-0000-0000-00000000092c');
select public.accept_invite((select token from tokens where name = 'mia'), 'Mia');
-- One transaction gives everyone the same joined_at: Alex joined first, a day before Mia.
reset role;
update public.members set joined_at = now() - interval '2 days' where user_id = '00000000-0000-0000-0000-00000000092b';
update public.members set joined_at = now() - interval '1 day' where user_id = '00000000-0000-0000-0000-00000000092c';
insert into ids select 'mia', id from public.members where user_id = '00000000-0000-0000-0000-00000000092c';
insert into ids select 'alex', id from public.members where user_id = '00000000-0000-0000-0000-00000000092b';
insert into ids select 'gabriel', id from public.members where user_id = '00000000-0000-0000-0000-00000000092a';

-- Gabriel takes James to swimming, Mia takes him to football (who takes someone needs the app).
create function pg_temp.event(title text, taker text) returns uuid language sql as $$
  select public.save_event(jsonb_build_object('title', title, 'starts_on', '2026-12-10', 'ends_on', '2026-12-10', 'time_type', 'all_day',
    'responsible_member_id', (select id from ids where name = taker)), jsonb_build_array((select id from ids where name = 'james')), null, null)
$$;
grant execute on function pg_temp.event(text, text) to public;
select pg_temp.login('00000000-0000-0000-0000-00000000092a');
insert into ids select 'swim', pg_temp.event('Swimming', 'gabriel');
select pg_temp.login('00000000-0000-0000-0000-00000000092c');
insert into ids select 'football', pg_temp.event('Football', 'mia');

-- US1: the owner deletes their account; Alex, who joined first, becomes the owner.
select pg_temp.login('00000000-0000-0000-0000-00000000092a');
insert into tokens select 'unused', public.create_invite();
select lives_ok($$ select public.delete_my_account() $$, 'the owner deletes their account');
reset role;
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-00000000092a'), 0, 'Gabriel''s account is gone');
select is((select count(*)::int from auth.sessions where user_id = '00000000-0000-0000-0000-00000000092a'), 0, 'and he is signed out everywhere');
select is((select owner_id from public.families where id = (select id from ids where name = 'family')), '00000000-0000-0000-0000-00000000092b'::uuid, 'Alex owns the Cocon');
select is((select string_agg(display_name || ':' || role, ',' order by display_name) from public.members where family_id = (select id from ids where name = 'family')),
  'Alex:owner,James:editor,Mia:editor', 'Alex is the one owner; Mia and James stay');
select is((select managed_by from public.members where id = (select id from ids where name = 'james')), (select id from ids where name = 'alex'), 'James moves to Alex');
select is((select count(*)::int from auth.sessions where user_id = '00000000-0000-0000-0000-00000000092b'), 1, 'Alex stays signed in');
select is((select responsible_member_id from public.events where id = (select id from ids where name = 'swim')), (select id from ids where name = 'alex'), 'Alex now takes James to swimming');
select is((select count(*)::int from public.invites where created_by = '00000000-0000-0000-0000-00000000092a'), 0, 'Gabriel''s invites go with his account (the new owner makes their own)');

-- A member who isn't the owner leaves as before, events they're in included.
select pg_temp.login('00000000-0000-0000-0000-00000000092b');
insert into ids select 'dinner', public.save_event(jsonb_build_object('title', 'Dinner', 'starts_on', '2026-12-11', 'ends_on', '2026-12-11', 'time_type', 'all_day'),
  jsonb_build_array((select id from ids where name = 'mia')), null, null);
select pg_temp.login('00000000-0000-0000-0000-00000000092c');
select lives_ok($$ select public.delete_my_account() $$, 'Mia deletes her account');
reset role;
select is((select owner_id from public.families where id = (select id from ids where name = 'family')), '00000000-0000-0000-0000-00000000092b'::uuid, 'Alex is still the owner');
select is((select responsible_member_id from public.events where id = (select id from ids where name = 'football')), null, 'nobody is set to take James to football any more');
select is((select who from public.event_members where event_id = (select id from ids where name = 'dinner')), 'removed', 'Mia shows as a former member on Dinner');
select is((select count(*)::int from public.activity where actor_id = '00000000-0000-0000-0000-00000000092c'), 0, 'leaving logs nothing in her name');

-- US2: the last member with the app deletes their account, and the Cocon goes with them.
select pg_temp.login('00000000-0000-0000-0000-00000000092b');
insert into tokens select 'pending', public.create_invite();
select lives_ok($$ select public.delete_my_account() $$, 'Alex, the last with the app, deletes his account');
reset role;
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-00000000092b'), 0, 'Alex''s account is gone');
select is((select count(*)::int from public.families where id = (select id from ids where name = 'family')), 0, 'the Cocon is gone');
select is((select count(*)::int from public.members where family_id = (select id from ids where name = 'family'))
  + (select count(*)::int from public.invites where family_id = (select id from ids where name = 'family')), 0, 'with its members (James too) and its invite');

-- Someone signed in without a Cocon deletes their account too.
select pg_temp.login('00000000-0000-0000-0000-00000000092d');
select lives_ok($$ select public.delete_my_account() $$, 'Léa, with no Cocon, deletes her account');
reset role;
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-00000000092d'), 0, 'Léa''s account is gone');

select * from finish();
rollback;
