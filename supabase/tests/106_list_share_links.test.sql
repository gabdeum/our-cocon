-- Spec 106: a list shared by link. One active link per list, made by the database (SC-004); Only
-- me lists can't be shared, and switching to Only me stops the link (FR-004); the endpoint's reads
-- never carry ids or emails (SC-002) and say nothing once the link is stopped or ended (SC-001);
-- a guest ticks one box and nothing else (FR-007), counted per guest (FR-003), at most 120 writes
-- an hour (FR-010).
begin;
select plan(53);

create function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  if uid is null then
    perform set_config('request.jwt.claims', '', true);
    set local role anon;
  else
    perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, true);
    set local role authenticated;
  end if;
end;
$$;
grant execute on function pg_temp.login(uuid) to public;
-- The endpoint: the service role, no one signed in.
create function pg_temp.server() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  set local role service_role;
end;
$$;
grant execute on function pg_temp.server() to public;
create temp table ids (name text primary key, id uuid);
create temp table tokens (name text primary key, token text);
grant all on ids, tokens to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
create function pg_temp.token(n text) returns text language sql as $$ select token from tokens where name = n $$;
grant execute on function pg_temp.id(text), pg_temp.token(text) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000106a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000106b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000106c', 'nina@example.com');

select pg_temp.login('00000000-0000-0000-0000-00000000106a');
select public.create_family('The Demanges', 'Gabriel Demange');
insert into tokens select 'invite', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000106b');
select public.accept_invite(pg_temp.token('invite'), 'Eva');
select pg_temp.login('00000000-0000-0000-0000-00000000106c');
select public.create_family('The Others', 'Nina');

select pg_temp.login('00000000-0000-0000-0000-00000000106a');
with x as (insert into public.lists (type, name, body) values ('classic', 'Weekend jobs', E'Jobs\n- [ ] Gutters\r\n- [x] Bulbs') returning id) insert into ids select 'jobs', id from x;
with x as (insert into public.lists (type, name, visibility) values ('classic', 'Packing', 'private') returning id) insert into ids select 'packing', id from x;

-- --- Making a link ------------------------------------------------------------------------------
insert into tokens select 'jobs', token from public.share_list(pg_temp.id('jobs'), 'none', null, true);
select ok(pg_temp.token('jobs') ~ '^[A-Za-z0-9_-]{43}$', 'the database makes a 256-bit token');
select is((select created from public.share_list(pg_temp.id('jobs'), '1h', now() + interval '1 hour', false)), false, 'creating again reuses the live link');
select pg_temp.login('00000000-0000-0000-0000-00000000106b');
select is((select token from public.share_list(pg_temp.id('jobs'), 'today', now() + interval '1 hour', true)), pg_temp.token('jobs'), 'SC-004: another member gets the same link');
select is((select count(*) from public.list_share_links), 1::bigint, 'one link for the list');
select pg_temp.login('00000000-0000-0000-0000-00000000106a');
select throws_ok($$ select * from public.share_list(pg_temp.id('packing'), 'none', null, true) $$, 'P0001', 'list_not_shareable', 'FR-004: an Only me list can''t be shared');
select throws_ok($$ insert into public.list_share_links (family_id, list_id, token, duration, expires_at, trip_id) values (public.my_family_id(), pg_temp.id('jobs'), 'x', 'none', null, gen_random_uuid()) $$,
  '42501', null, 'members can''t set a trip (spec 110 does)');
select throws_ok($$ update public.list_share_links set token = 'x' $$, '42501', null, 'the token can''t be changed');
select throws_ok($$ delete from public.list_share_links $$, '42501', null, 'members can''t delete a link');
select throws_ok($$ update public.list_share_links set duration = 'week', expires_at = now() + interval '9 days' $$, '22023', 'bad_expiry', 'an end at most 8 days away');
select lives_ok($$ update public.list_share_links set can_edit = false $$, 'a member switches editing off');
select pg_temp.login('00000000-0000-0000-0000-00000000106c');
select is((select count(*) from public.list_share_links), 0::bigint, 'another family sees no link');
select throws_ok($$ select * from public.share_list(pg_temp.id('jobs'), 'none', null, true) $$, '42501', null, 'another family can''t share the list');
select pg_temp.login(null);
select ok(not has_function_privilege('anon', 'public.share_list(uuid, text, timestamptz, boolean, text)', 'execute'), 'signed out can''t share');
select ok(not has_function_privilege('authenticated', 'public.shared_list(text, uuid)', 'execute'), 'members don''t call the endpoint''s read');
select ok(not has_function_privilege('anon', 'public.shared_list_tick(text, integer, boolean, text, uuid)', 'execute'), 'nor does anyone signed out');

-- --- The endpoint's read --------------------------------------------------------------------------
select pg_temp.server();
select is(public.shared_list(pg_temp.token('jobs')) ->> 'name', 'Weekend jobs', 'the page reads the list''s name');
select is((select array_agg(n order by n) from jsonb_array_elements_text(public.shared_list(pg_temp.token('jobs')) -> 'shared_by') n), array['Eva', 'Gabriel'], 'and the family''s first names');
select is((select array_agg(k order by k) from jsonb_object_keys(public.shared_list(pg_temp.token('jobs'))) k),
  array['access', 'body', 'can_edit', 'duration', 'expires_at', 'name', 'shared_by', 'type', 'version'], 'SC-002: nothing else (no ids, no emails, no who did what)');
select is(public.shared_list('nope'), null, 'a malformed token reads nothing');
select is(public.shared_list(repeat('a', 43)), null, 'an unknown token reads nothing');

-- --- Ticks ----------------------------------------------------------------------------------------
insert into tokens select 'v1', public.shared_list(pg_temp.token('jobs')) ->> 'version';
select throws_ok(format('select public.shared_list_tick(%L, 1, true, %L)', pg_temp.token('jobs'), pg_temp.token('v1')), 'P0001', 'read_only', 'FR-007: with editing off, a tick is refused');
select pg_temp.login('00000000-0000-0000-0000-00000000106a');
update public.list_share_links set can_edit = true;
select pg_temp.server();
select is(public.shared_list_tick(pg_temp.token('jobs'), 1, true, pg_temp.token('v1')), 'ok', 'a guest ticks a box');
select is((select body from public.lists where id = pg_temp.id('jobs')), E'Jobs\n- [x] Gutters\r\n- [x] Bulbs', 'only that box changed (the line keeps its \r)');
select ok((select edited_by is null and edited_via_link from public.lists where id = pg_temp.id('jobs')), 'NC-9: the list reads "Ticked via the shared link"');
select is((select updated_by from public.lists where id = pg_temp.id('jobs')), null, 'and the family''s live message names no member');
select is(public.shared_list_tick(pg_temp.token('jobs'), 2, false, pg_temp.token('v1')), 'moved', 'a tick made on an older body doesn''t land');
insert into tokens select 'v2', public.shared_list(pg_temp.token('jobs')) ->> 'version';
select is(public.shared_list_tick(pg_temp.token('jobs'), 2, false, pg_temp.token('v2')), 'ok', 'on the current body it does');
select is((select body from public.lists where id = pg_temp.id('jobs')), E'Jobs\n- [x] Gutters\r\n- [ ] Bulbs', 'unticking empties the box');
select is(public.shared_list_tick(pg_temp.token('jobs'), 0, true, public.shared_list(pg_temp.token('jobs')) ->> 'version'), 'invalid', 'a line that isn''t a checkbox can''t be changed');
select is(public.shared_list_tick(pg_temp.token('jobs'), 9, true, public.shared_list(pg_temp.token('jobs')) ->> 'version'), 'invalid', 'nor a line past the end');
select pg_temp.login('00000000-0000-0000-0000-00000000106b');
update public.lists set body = body || E'\n- [ ] Paint' where id = pg_temp.id('jobs');
select ok((select edited_by = '00000000-0000-0000-0000-00000000106b' and not edited_via_link from public.lists where id = pg_temp.id('jobs')), 'a member''s change is theirs again');

-- FR-010: 120 writes a link an hour (5 made above, so 115 more pass).
select pg_temp.server();
select lives_ok(format($$ do $d$ begin for i in 1..115 loop perform public.shared_list_tick(%L, 1, true, 'x'); end loop; end $d$ $$, pg_temp.token('jobs')), '120 writes pass');
select throws_ok(format('select public.shared_list_tick(%L, 1, true, %L)', pg_temp.token('jobs'), 'x'), 'P0001', 'too_many', 'the 121st is refused');
update public.list_share_writes set window_start = now() - interval '61 minutes';
select is(public.shared_list_tick(pg_temp.token('jobs'), 1, true, 'x'), 'moved', 'an hour later writes pass again');

-- --- Guests (FR-003) ------------------------------------------------------------------------------
select is(public.shared_list_opened(pg_temp.token('jobs'), '11111111-1111-4111-8111-111111111111') ->> 'first', 'true', 'a guest''s first open counts');
select is(public.shared_list_opened(pg_temp.token('jobs'), '11111111-1111-4111-8111-111111111111') ->> 'first', 'false', 'their next one doesn''t');
select is(public.shared_list_opened(pg_temp.token('jobs'), '22222222-2222-4222-8222-222222222222') ->> 'type', 'classic', 'it says the type, for list_shared_opened');
select pg_temp.login('00000000-0000-0000-0000-00000000106b');
select is((select count(*) from public.list_share_guests), 2::bigint, 'members count who opened it');
select throws_ok($$ insert into public.list_share_guests (family_id, link_id, list_id, guest) select family_id, id, list_id, gen_random_uuid() from public.list_share_links $$, '42501', null, 'members can''t add guests');
select pg_temp.login('00000000-0000-0000-0000-00000000106c');
select is((select count(*) from public.list_share_guests), 0::bigint, 'another family sees no guests');

-- --- Only me stops it (FR-004, SC-001) --------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000106a');
update public.lists set visibility = 'private' where id = pg_temp.id('jobs');
select ok((select stopped_at is not null and stopped_by = '00000000-0000-0000-0000-00000000106a' from public.list_share_links), 'switching to Only me stops the link');
select pg_temp.server();
select is(public.shared_list(pg_temp.token('jobs')), null, 'SC-001: the page reads "no longer shared"');
select throws_ok(format('select public.shared_list_tick(%L, 1, true, %L)', pg_temp.token('jobs'), 'x'), 'P0001', 'not_shared', 'and a write is refused');
select pg_temp.login('00000000-0000-0000-0000-00000000106a');
select throws_ok($$ update public.list_share_links set stopped_at = null $$, 'P0001', 'link_stopped', 'a stopped link stays stopped');

-- --- Who can do what ---------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000106a');
with x as (insert into public.lists (type, name, body) values ('classic', 'Tools', '- [ ] Drill') returning id) insert into ids select 'tools', id from x;
insert into tokens select 'tools', token from public.share_list(pg_temp.id('tools'), 'none', null, true);
select throws_ok($$ update public.lists set edited_via_link = true $$, '42501', null, 'members can''t say a change came through the link');
select throws_ok($$ select * from public.list_share_writes $$, '42501', null, 'members can''t read the write counts');
select pg_temp.login('00000000-0000-0000-0000-00000000106c');
update public.list_share_links set can_edit = false;
select is(public.stop_list_share(pg_temp.token('tools')), false, 'another family can''t stop the link');
select pg_temp.login('00000000-0000-0000-0000-00000000106a');
select ok((select can_edit and stopped_at is null from public.list_share_links where token = pg_temp.token('tools')), 'nor change it');

-- --- Read-only (spec 095): guests can't tick, members can still stop the link ------------------------
reset role;
update public.families set free_from = now() - interval '31 days' where id = (select family_id from public.lists where id = pg_temp.id('tools'));
select pg_temp.server();
select throws_ok(format('select public.shared_list_tick(%L, 0, true, %L)', pg_temp.token('tools'), md5('- [ ] Drill')), 'P0001', 'read_only', 'a read-only family''s list refuses guest ticks');
select pg_temp.login('00000000-0000-0000-0000-00000000106b');
select throws_ok($$ update public.list_share_links set can_edit = false $$, '42501', null, 'a read-only family can''t change a link');
select is(public.stop_list_share(pg_temp.token('tools')), true, 'but can stop it');
select ok((select stopped_at is not null and stopped_by = '00000000-0000-0000-0000-00000000106b' from public.list_share_links where token = pg_temp.token('tools')), 'stopped, by who did it');
reset role;
update public.families set free_from = now() where id = (select family_id from public.lists where id = pg_temp.id('tools'));

-- --- Deleting a list stops its link (FR-004) ----------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000106a');
insert into tokens select 'tools2', token from public.share_list(pg_temp.id('tools'), 'none', null, true);
update public.lists set deleted_at = now() where id = pg_temp.id('tools');
select ok((select stopped_at is not null from public.list_share_links where token = pg_temp.token('tools2')), 'deleting the list stops its link');

select * from finish();
rollback;
