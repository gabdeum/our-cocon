-- Spec 105: lists. Family lists for the family, an Only me list for its creator alone (SC-002);
-- a tick saves only over the body it was made on (FR-010); the editor's save says who edited
-- meanwhile (FR-012); pins are per member and survive a delete and restore (FR-002, SC-006); soft
-- delete, 30 days, then the purge (FR-009); a read-only family keeps its pins (spec 095).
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
-- The server: no signed-in person (the nightly purge, Studio).
create function pg_temp.server() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;
grant execute on function pg_temp.server() to public;
create temp table ids (name text primary key, id uuid);
create temp table tokens (name text primary key, token text);
grant all on ids, tokens to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
grant execute on function pg_temp.id(text) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000105a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000105b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000105c', 'nina@example.com');

-- Gabriel and Eva; Nina has a family of her own.
select pg_temp.login('00000000-0000-0000-0000-00000000105a');
select public.create_family('The Demanges', 'Gabriel');
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000105b');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');
select pg_temp.login('00000000-0000-0000-0000-00000000105c');
select public.create_family('The Others', 'Nina');
reset role;
insert into ids select 'gabriel', id from public.members where user_id = '00000000-0000-0000-0000-00000000105a';
insert into ids select 'eva', id from public.members where user_id = '00000000-0000-0000-0000-00000000105b';
insert into ids select 'demanges', family_id from public.members where user_id = '00000000-0000-0000-0000-00000000105a';

-- --- Making lists -------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000105a');
with x as (insert into public.lists (type, name, body) values ('classic', 'Weekend jobs', E'- [ ] Gutters\n- [ ] Bulbs') returning id) insert into ids select 'jobs', id from x;
with x as (insert into public.lists (type, name, visibility, body) values ('classic', 'Packing', 'private', '- [ ] Hats') returning id) insert into ids select 'packing', id from x;
select pg_temp.server();
select is((select family_id from public.lists where id = pg_temp.id('jobs')), pg_temp.id('demanges'), 'a list is stamped with the family');
select is((select edited_by from public.lists where id = pg_temp.id('jobs')), '00000000-0000-0000-0000-00000000105a'::uuid, 'the creator is its first editor');

select pg_temp.login('00000000-0000-0000-0000-00000000105a');
select throws_ok($$ insert into public.lists (type, name) values ('classic', '') $$, '23514', null, 'a name is needed');
select throws_ok($$ insert into public.lists (type, name) values ('shopping', 'Bad') $$, '23514', null, 'only the four types');
select throws_ok($$ insert into public.lists (type, name, body) values ('gift', 'Gifts', 'text') $$, '23514', null, 'only a classic list has a body');
select throws_ok(format($$ insert into public.lists (type, name, body) values ('classic', 'Long', %L) $$, repeat('a', 20001)), '23514', null, 'a body stops at 20 000 characters');
select throws_ok($$ insert into public.lists (type, name, edited_by) values ('classic', 'Mine', '00000000-0000-0000-0000-00000000105b') $$, '42501', null, 'who edited is the database''s');
select throws_ok(format($$ update public.lists set type = 'gift' where id = %L $$, pg_temp.id('jobs')), '42501', null, 'the type never changes');

-- --- Who sees what (SC-002) ----------------------------------------------------------------------
select is((select count(*)::int from public.lists where id in (pg_temp.id('jobs'), pg_temp.id('packing'))), 2, 'Gabriel sees his family list and his Only me list');
select pg_temp.login('00000000-0000-0000-0000-00000000105b');
select is((select count(*)::int from public.lists where id = pg_temp.id('jobs')), 1, 'Eva sees the family list');
select is((select count(*)::int from public.lists where id = pg_temp.id('packing')), 0, 'Eva doesn''t see Gabriel''s Only me list');
select is(public._sees_list(pg_temp.id('packing')), false, '_sees_list agrees');
update public.lists set name = 'Mine now' where id = pg_temp.id('packing');
select is((select name from public.lists where id = pg_temp.id('packing')), null, 'Eva can''t change it either');
select is(public.set_list_body(pg_temp.id('packing'), '- [ ] Hats', '- [x] Hats'), false, 'nor tick it');
update public.lists set deleted_at = now() where id = pg_temp.id('packing');
select throws_ok(format($$ select public.save_list(%L, 'Mine', '', now()) $$, pg_temp.id('packing')), 'P0002', null, 'nor save over it');
select pg_temp.server();
select is((select deleted_at from public.lists where id = pg_temp.id('packing')), null, 'nor delete it');
update public.lists set deleted_at = now() where id = pg_temp.id('packing');
select pg_temp.login('00000000-0000-0000-0000-00000000105b');
select is((select count(*)::int from public.lists where id = pg_temp.id('packing') and deleted_at is not null), 0, 'and it isn''t in her Recently deleted');
delete from public.lists where id = pg_temp.id('packing');
select pg_temp.server();
select is((select count(*)::int from public.lists where id = pg_temp.id('packing')), 1, 'nor can she delete it for good');
update public.lists set deleted_at = null where id = pg_temp.id('packing');
select pg_temp.login('00000000-0000-0000-0000-00000000105b');
select throws_ok(format($$ update public.lists set visibility = 'private' where id = %L $$, pg_temp.id('jobs')), '42501', null, 'only the creator can make a list Only me');
update public.lists set name = 'Weekend jobs!' where id = pg_temp.id('jobs');
select is((select name from public.lists where id = pg_temp.id('jobs')), 'Weekend jobs!', 'anyone in the family changes a family list (FR-008)');
select pg_temp.login('00000000-0000-0000-0000-00000000105c');
select is((select count(*)::int from public.lists), 0, 'another family sees no list');
update public.lists set name = 'x' where id = pg_temp.id('jobs');
select pg_temp.login(null);
select throws_ok($$ select * from public.lists $$, '42501', null, 'signed out: no list');
select pg_temp.server();
select is((select name from public.lists where id = pg_temp.id('jobs')), 'Weekend jobs!', 'nobody outside the family changed it');
select is((select edited_by from public.lists where id = pg_temp.id('jobs')), '00000000-0000-0000-0000-00000000105b'::uuid, 'a rename makes Eva the last editor');

-- --- Ticks (FR-010) -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000105a');
select is(public.set_list_body(pg_temp.id('jobs'), E'- [ ] Gutters\n- [ ] Bulbs', E'- [x] Gutters\n- [ ] Bulbs'), true, 'a tick on the current body saves');
select is(public.set_list_body(pg_temp.id('jobs'), E'- [ ] Gutters\n- [ ] Bulbs', E'- [ ] Gutters\n- [x] Bulbs'), false, 'a tick on a body that moved on doesn''t');
select is((select body from public.lists where id = pg_temp.id('jobs')), E'- [x] Gutters\n- [ ] Bulbs', 'so the first tick is kept');
select is((select edited_by from public.lists where id = pg_temp.id('jobs')), '00000000-0000-0000-0000-00000000105a'::uuid, 'a tick is an edit');
update public.lists set settings = '{"x": 1}' where id = pg_temp.id('jobs');
select is((select edited_by from public.lists where id = pg_temp.id('jobs')), '00000000-0000-0000-0000-00000000105a'::uuid, 'settings aren''t an edit');

-- --- The editor's save (FR-012) -----------------------------------------------------------------
select pg_temp.server();
create temp table seen as select edited_at from public.lists where id = pg_temp.id('jobs');
grant all on seen to public;
select pg_temp.login('00000000-0000-0000-0000-00000000105a');
select is(public.save_list(pg_temp.id('jobs'), 'Weekend jobs', '- [x] Gutters', (select edited_at from seen)), null, 'nobody edited meanwhile: no warning');
select pg_temp.server();
update public.lists set edited_at = now() - interval '1 hour' where id = pg_temp.id('jobs');
truncate seen;
insert into seen select edited_at from public.lists where id = pg_temp.id('jobs');
select pg_temp.login('00000000-0000-0000-0000-00000000105b');
select is(public.save_list(pg_temp.id('jobs'), 'Weekend jobs', '- [x] Gutters (Eva)', (select edited_at from seen)), null, 'Eva''s save');
select pg_temp.login('00000000-0000-0000-0000-00000000105a');
select is(public.save_list(pg_temp.id('jobs'), 'Weekend jobs', '- [x] Gutters\n- [ ] Tap', (select edited_at from seen) - interval '1 second'),
  '00000000-0000-0000-0000-00000000105b'::uuid, 'Gabriel''s save over Eva''s newer edit names her');
select is((select body from public.lists where id = pg_temp.id('jobs')), '- [x] Gutters\n- [ ] Tap', 'and is saved (last save wins)');
select pg_temp.login('00000000-0000-0000-0000-00000000105b');
select throws_ok(format($$ select public.save_list(%L, 'x', '', now()) $$, pg_temp.id('packing')), 'P0002', null, 'saving a list you don''t see: not found');

-- --- Pins (FR-002) ------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000105a');
insert into public.list_pins (member_id, list_key, pinned_at) values (pg_temp.id('gabriel'), pg_temp.id('jobs')::text, now());
insert into public.list_pins (member_id, list_key, pinned_at) values (pg_temp.id('gabriel'), 'groceries', null);
select is((select count(*)::int from public.list_pins), 2, 'Gabriel reads his pins');
select throws_ok(format($$ insert into public.list_pins (member_id, list_key) values (%L, 'groceries') $$, pg_temp.id('eva')), '42501', null, 'nobody pins for someone else');
select throws_ok(format($$ insert into public.list_pins (member_id, list_key) values (%L, 'recipes') $$, pg_temp.id('gabriel')), '23514', null, 'a pin is a list or Groceries');
select pg_temp.login('00000000-0000-0000-0000-00000000105b');
select is((select count(*)::int from public.list_pins), 0, 'Eva doesn''t see Gabriel''s pins');
insert into public.member_list_settings (member_id, edit_hint_done_at) values (pg_temp.id('eva'), now());
select is((select count(*)::int from public.member_list_settings), 1, 'Eva keeps her own hint setting');
select pg_temp.login('00000000-0000-0000-0000-00000000105a');
select is((select count(*)::int from public.member_list_settings), 0, 'and Gabriel doesn''t see it');

-- --- Delete, restore, purge (FR-009, SC-006) ------------------------------------------------------
update public.lists set deleted_at = now() where id = pg_temp.id('jobs');
select is((select deleted_by from public.lists where id = pg_temp.id('jobs')), '00000000-0000-0000-0000-00000000105a'::uuid, 'a delete records who');
select is(public.set_list_body(pg_temp.id('jobs'), '- [x] Gutters\n- [ ] Tap', 'x'), false, 'a deleted list can''t be ticked');
update public.lists set deleted_at = null where id = pg_temp.id('jobs');
select is((select count(*)::int from public.list_pins where list_key = pg_temp.id('jobs')::text and pinned_at is not null), 1, 'restored with its pin');
select pg_temp.login('00000000-0000-0000-0000-00000000105b');
delete from public.lists where id = pg_temp.id('jobs');
select is((select count(*)::int from public.lists where id = pg_temp.id('jobs')), 1, 'a list that isn''t deleted can''t be removed for good');
select pg_temp.server();
update public.lists set deleted_at = now() - interval '31 days' where id = pg_temp.id('jobs');
select pg_temp.login('00000000-0000-0000-0000-00000000105a');
select throws_ok(format($$ update public.lists set deleted_at = null where id = %L $$, pg_temp.id('jobs')), '22023', null, 'no restore after 30 days');
select is(has_function_privilege('authenticated', 'public.purge_deleted_lists()', 'execute'), false, 'members can''t run the purge');
select pg_temp.server();
select is(public.purge_deleted_lists(), 1, 'the purge removes lists deleted over 30 days ago');
select is((select count(*)::int from public.list_pins where list_key = pg_temp.id('jobs')::text), 0, 'with their pins');

-- --- Leaving, and a read-only family -------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000105b');
with x as (insert into public.lists (type, name, visibility) values ('classic', 'Eva''s', 'private') returning id) insert into ids select 'evas', id from x;
select pg_temp.server();
update public.families set free_from = now() - interval '31 days' where id = pg_temp.id('demanges');
select pg_temp.login('00000000-0000-0000-0000-00000000105a');
select throws_ok($$ insert into public.lists (type, name) values ('classic', 'More') $$, '42501', 'read_only', 'a read-only family can''t add a list');
update public.list_pins set pinned_at = now() where list_key = 'groceries';
select is((select count(*)::int from public.list_pins where list_key = 'groceries' and pinned_at is not null), 1, 'but pins still change: they''re a member''s own');

-- Deleting an account turns the read-only check off for the rest of the transaction: last. The
-- account's cascades (the member row, then lists.created_by set null) run in either order.
select pg_temp.login('00000000-0000-0000-0000-00000000105b');
select lives_ok($$ select public.delete_my_account() $$, 'Eva deletes her account');
select pg_temp.server();
select is((select count(*)::int from public.lists where id = pg_temp.id('evas')), 0, 'a member who leaves takes their Only me lists');
select is((select count(*)::int from public.lists where id = pg_temp.id('packing')), 1, 'and nobody else''s');

select * from finish();
rollback;
