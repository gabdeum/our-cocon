-- Spec 117: people with the link edit a Notes list or a plain wish list. The access level holds in the
-- database whatever the page sends (SC-001), old links only tick (SC-002), nothing is overwritten (SC-003),
-- the family's Undo brings back what the list was (SC-004), and Gift list mode takes editing away (SC-005).
begin;
select no_plan();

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
create function pg_temp.save(t text, g uuid, b text, added boolean default false) returns jsonb language sql as
$$ select public.shared_list_save(pg_temp.token(t), g, b, public.shared_list(pg_temp.token(t)) ->> 'version', added) $$;
create function pg_temp.item(n text, note text default '', tags text[] default '{}', url text default null, shop text default null) returns jsonb language sql as
$$ select jsonb_build_object('name', n, 'price_cents', null, 'currency', null, 'shop_url', url, 'shop_name', shop, 'note', note, 'tags', to_jsonb(tags)) $$;
grant execute on function pg_temp.save(text, uuid, text, boolean), pg_temp.item(text, text, text[], text, text) to public;
insert into ids values ('mia', '11111111-1111-4111-8111-111111111111'), ('tom', '22222222-2222-4222-8222-222222222222');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000117a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000117b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000117c', 'nina@example.com');
select pg_temp.login('00000000-0000-0000-0000-00000000117a');
select public.create_family('The Demanges', 'Gabriel Demange');
insert into tokens select 'invite', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000117b');
select public.accept_invite(pg_temp.token('invite'), 'Eva');
select pg_temp.login('00000000-0000-0000-0000-00000000117c');
select public.create_family('The Others', 'Nina');
select pg_temp.login('00000000-0000-0000-0000-00000000117a');
with x as (insert into public.lists (type, name, body) values ('classic', 'Weekend jobs', E'- [ ] Gutters\n- [ ] Tap') returning id) insert into ids select 'jobs', id from x;
with x as (insert into public.lists (type, name, settings) values ('gift', 'Living room', '{"gift_mode": false}') returning id) insert into ids select 'room', id from x;
with x as (insert into public.lists (type, name, settings) values ('gift', 'Birthday', '{"gift_mode": true}') returning id) insert into ids select 'party', id from x;
with x as (insert into public.lists (type, name) values ('recipe', 'Dinners') returning id) insert into ids select 'dinners', id from x;
with x as (insert into public.gifts (list_id, name, shop_url, shop_name, note, tags) values (pg_temp.id('room'), 'Sofa', 'https://kavehome.com/sofa', 'Kave Home', 'Green', '{Salon}') returning id) insert into ids select 'sofa', id from x;
with x as (insert into public.gifts (list_id, name) values (pg_temp.id('room'), 'Lamp') returning id) insert into ids select 'lamp', id from x;
with x as (insert into public.gifts (list_id, name) values (pg_temp.id('party'), 'Drum') returning id) insert into ids select 'drum', id from x;

-- --- The choice (FR-001, FR-002) ----------------------------------------------------------------------------
insert into tokens select 'jobs', token from public.share_list(pg_temp.id('jobs'), 'none', null);
select is((select access from public.list_share_links where list_id = pg_temp.id('jobs')), 'look', 'a new link is Just look');
insert into tokens select 'room', token from public.share_list(pg_temp.id('room'), 'none', null, p_access => 'edit');
select results_eq($$ select access, can_edit from public.list_share_links where list_id = pg_temp.id('room') $$, $$ values ('edit', true) $$, 'a wish list can be edited by link');
insert into tokens select 'party', token from public.share_list(pg_temp.id('party'), 'none', null, p_access => 'tick');
select throws_ok($$ update public.list_share_links set access = 'edit' where list_id = pg_temp.id('party') $$, 'P0001', 'access_not_allowed', 'not in gift list mode');
select throws_ok($$ select * from public.share_list(pg_temp.id('dinners'), 'none', null, p_access => 'edit') $$, 'P0001', 'access_not_allowed', 'nor a recipe list');
select throws_ok($$ update public.list_share_links set access = 'all' where list_id = pg_temp.id('jobs') $$, '23514', null, 'only the three levels');
update public.list_share_links set access = 'tick' where list_id = pg_temp.id('room');
select is((select access from public.list_share_links where list_id = pg_temp.id('room')), 'look', 'nothing to tick on a plain wish list');
-- An app from before this spec.
update public.list_share_links set can_edit = true where list_id = pg_temp.id('jobs');
select is((select access from public.list_share_links where list_id = pg_temp.id('jobs')), 'tick', 'SC-002: the old switch on is ticking, never editing');
update public.list_share_links set can_edit = false where list_id = pg_temp.id('jobs');
select is((select access from public.list_share_links where list_id = pg_temp.id('jobs')), 'look', 'and off is Just look');

-- --- Just look, ticking (SC-001, SC-002) -----------------------------------------------------------------------
select pg_temp.server();
select is(public.shared_list(pg_temp.token('jobs')) ->> 'access', 'look', 'the page knows');
select throws_ok($$ select pg_temp.save('jobs', pg_temp.id('mia'), 'x') $$, 'P0001', 'read_only', 'SC-001: Just look refuses the text');
select throws_ok($$ select pg_temp.save('jobs', pg_temp.id('mia'), 'x', true) $$, 'P0001', 'read_only', 'an added line');
select throws_ok($$ select public.shared_list_tick(pg_temp.token('jobs'), 0, true, public.shared_list(pg_temp.token('jobs')) ->> 'version', pg_temp.id('mia')) $$, 'P0001', 'read_only', 'a tick');
select throws_ok($$ select public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'add', null, pg_temp.item('Rug')) $$, 'P0001', 'read_only', 'and an item');
select pg_temp.login('00000000-0000-0000-0000-00000000117a');
update public.list_share_links set access = 'tick' where list_id = pg_temp.id('jobs');
select pg_temp.server();
select throws_ok($$ select pg_temp.save('jobs', pg_temp.id('mia'), 'x') $$, 'P0001', 'read_only', 'SC-002: a ticking link can''t change the text');
select is(public.shared_list_tick(pg_temp.token('jobs'), 0, true, public.shared_list(pg_temp.token('jobs')) ->> 'version', pg_temp.id('mia')), 'ok', 'it still ticks');
reset role;
select is((select count(*)::int from public.list_guest_edits), 0, 'a tick there is only a tick, as before');

-- --- Notes (FR-003, SC-003, SC-004) ---------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000117a');
update public.list_share_links set access = 'edit' where list_id = pg_temp.id('jobs');
insert into tokens select 'before', body from public.lists where id = pg_temp.id('jobs');
select pg_temp.server();
select public.shared_list_opened(pg_temp.token('jobs'), pg_temp.id('mia'));
insert into tokens select 'v1', public.shared_list(pg_temp.token('jobs')) ->> 'version';
select is(pg_temp.save('jobs', pg_temp.id('mia'), E'- [x] Gutters\n- [ ] Tap\n- [ ] Hooks', true), '{"status": "ok", "first": true}', 'a guest adds a line; their first change is counted');
select is(public.shared_list_save(pg_temp.token('jobs'), pg_temp.id('tom'), 'Mine', pg_temp.token('v1'), false) ->> 'status', 'moved', 'SC-003: the second to save is told');
select is((select body from public.lists where id = pg_temp.id('jobs')), E'- [x] Gutters\n- [ ] Tap\n- [ ] Hooks', 'and nothing is overwritten');
select is(pg_temp.save('jobs', pg_temp.id('mia'), ''), '{"status": "ok", "first": false}', 'then they empty the list');
select ok((select edited_by is null and updated_by is null and edited_via_link from public.lists where id = pg_temp.id('jobs')), 'the list says it came through the link');
select throws_ok($$ select pg_temp.save('jobs', pg_temp.id('mia'), repeat('x', 20001)) $$, '23514', null, 'a note keeps its limit');
select throws_ok($$ select public.shared_list_item(pg_temp.token('jobs'), pg_temp.id('mia'), 'add', null, pg_temp.item('Rug')) $$, 'P0001', 'read_only', 'no items on a Notes list');

select pg_temp.login('00000000-0000-0000-0000-00000000117c');
select is((select count(*)::int from public.list_guest_edit(pg_temp.id('jobs'))), 0, 'another family sees no change');
select throws_ok($$ select * from public.list_guest_edits $$, '42501', null, 'nobody reads the copies');
reset role;
insert into ids select 'run', id from public.list_guest_edits;
select is((select count(*)::int from public.list_guest_edits), 1, 'one run: the same guest, minutes apart');
select pg_temp.login('00000000-0000-0000-0000-00000000117c');
select is(public.undo_list_guest_edit(pg_temp.id('run'), true), 'gone', 'nor undoes it');
select pg_temp.login('00000000-0000-0000-0000-00000000117b');
select is((select id from public.list_guest_edit(pg_temp.id('jobs'))), pg_temp.id('run'), 'the family sees it');
select is(public.undo_list_guest_edit(pg_temp.id('run')), 'ok', 'and undoes it');
select is((select body from public.lists where id = pg_temp.id('jobs')), pg_temp.token('before'), 'SC-004: all of it is back');
select is((select count(*)::int from public.list_guest_edit(pg_temp.id('jobs'))), 0, 'nothing left to undo');
select is(public.undo_list_guest_edit(pg_temp.id('run')), 'gone', 'once');

-- Someone changed it since: the app asks first (NC-36).
select pg_temp.server();
select pg_temp.save('jobs', pg_temp.id('mia'), 'Guest');
select pg_temp.login('00000000-0000-0000-0000-00000000117b');
update public.lists set body = 'Family' where id = pg_temp.id('jobs');
select is((select public.undo_list_guest_edit(e.id) from public.list_guest_edit(pg_temp.id('jobs')) e), 'changed', 'the family changed it since');
select is((select body from public.lists where id = pg_temp.id('jobs')), 'Family', 'so nothing moved yet');
select is((select public.undo_list_guest_edit(e.id, true) from public.list_guest_edit(pg_temp.id('jobs')) e), 'ok', 'they go on');
select is((select body from public.lists where id = pg_temp.id('jobs')), pg_temp.token('before'), 'and get the list from before the guest');

-- Two guests, and a pause: separate runs, undone last first.
select pg_temp.server();
select pg_temp.save('jobs', pg_temp.id('mia'), 'One');
reset role;
update public.list_guest_edits set started_at = now() - interval '20 minutes', last_at = now() - interval '11 minutes';
select pg_temp.server();
select pg_temp.save('jobs', pg_temp.id('mia'), 'Two');
reset role;
select is((select count(*)::int from public.list_guest_edits), 2, 'more than 10 minutes later is another run');
select pg_temp.login('00000000-0000-0000-0000-00000000117a');
select is((select public.undo_list_guest_edit(e.id) from public.list_guest_edit(pg_temp.id('jobs')) e), 'ok', 'the last run first');
select is((select body from public.lists where id = pg_temp.id('jobs')), 'One', 'back to before it');
reset role;
update public.list_guest_edits set last_at = now() - interval '8 days';
select pg_temp.login('00000000-0000-0000-0000-00000000117a');
select is((select count(*)::int from public.list_guest_edit(pg_temp.id('jobs'))), 0, 'offered for 7 days');
reset role;
select public.purge_deleted_lists();
select is((select count(*)::int from public.list_guest_edits), 0, 'then the copy goes');

-- A script with many ids can't push out what the list was.
select pg_temp.server();
do $$ begin for i in 1..60 loop perform public.shared_list_save(x.t, gen_random_uuid(), 'n' || i, public.shared_list(x.t) ->> 'version', true) from (select token t from tokens where name = 'jobs') x; end loop; end $$;
reset role;
select is((select count(*)::int from public.list_guest_edits), 50, 'at most 50 runs');
select ok(exists (select 1 from public.list_guest_edits where before ->> 'body' = 'One'), 'the first copy is still there');
select is((select jsonb_build_array(e.before ->> 'body', e.after ->> 'version', e.mixed) from public.list_guest_edits e order by e.last_at desc limit 1),
  jsonb_build_array('n49', md5('n60'), false), 'changes past that join the newest run, in order');
delete from public.list_guest_edits;

-- A tick with no guest named, on a link people can edit, can still be undone.
update public.lists set body = '- [ ] Tap' where id = pg_temp.id('jobs');
select pg_temp.server();
select is(public.shared_list_tick(pg_temp.token('jobs'), 0, true, md5('- [ ] Tap')), 'ok', 'a page from before ticks');
reset role;
select is((select before ->> 'body' from public.list_guest_edits where list_id = pg_temp.id('jobs')), '- [ ] Tap', 'and the family has its Undo');
delete from public.list_guest_edits;

-- Limits (FR-006).
update public.list_share_writes set saves = 30, saves_start = now();
select pg_temp.server();
select throws_ok($$ select pg_temp.save('jobs', pg_temp.id('mia'), 'x') $$, 'P0001', 'too_many', '30 saves an hour');
select is(pg_temp.save('jobs', pg_temp.id('mia'), 'x', true) ->> 'status', 'ok', 'adding a line counts apart');
reset role;
update public.list_share_writes set saves_start = now() - interval '61 minutes';
update public.list_share_writes set writes = 120, window_start = now();
select pg_temp.server();
select is(pg_temp.save('jobs', pg_temp.id('mia'), 'y') ->> 'status', 'ok', 'an hour later saves pass again');
select throws_ok($$ select pg_temp.save('jobs', pg_temp.id('mia'), 'z', true) $$, 'P0001', 'too_many', '120 other writes an hour');

-- --- Wish lists (FR-004) ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000117a');
update public.list_share_links set access = 'edit' where list_id = pg_temp.id('room');
select pg_temp.server();
insert into ids select 'rug', (public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'add', null, pg_temp.item('Rug', 'Wool', '{Salon,Laine}')) ->> 'gift')::uuid;
select results_eq($$ select name, note, tags, source::text, created_by from public.gifts where id = pg_temp.id('rug') $$, $$ values ('Rug', 'Wool', '{Salon,Laine}'::text[], 'link', null::uuid) $$, 'a guest adds an item');
select lives_ok($$ select public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'edit', pg_temp.id('sofa'), pg_temp.item('Sofa bed', 'Blue', '{Salon}', 'https://kavehome.com/sofa', 'Wrong')) $$, 'changes one');
select results_eq($$ select name, note, shop_name from public.gifts where id = pg_temp.id('sofa') $$, $$ values ('Sofa bed', 'Blue', 'Kave Home') $$, 'the same link keeps its shop');
select public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'edit', pg_temp.id('sofa'), pg_temp.item('Sofa bed', '', '{}', 'https://evil.example/x', 'evil.example'));
select is((select shop_name from public.gifts where id = pg_temp.id('sofa')), 'evil.example', 'a new link never keeps the old shop''s name');
select lives_ok($$ select public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'delete', pg_temp.id('lamp')) $$, 'and deletes one');
select ok((select deleted_at is not null and deleted_by is null from public.gifts where id = pg_temp.id('lamp')), 'softly, by nobody in the family');
select is((public.shared_list_item(pg_temp.token('room'), pg_temp.id('tom'), 'restore', pg_temp.id('lamp'))) ->> 'status', 'gone', 'another guest can''t bring it back');
select lives_ok($$ select public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'restore', pg_temp.id('lamp')) $$, 'whoever deleted it can');
select is((public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'edit', pg_temp.id('drum'), pg_temp.item('Mine'))) ->> 'status', 'gone', 'never an item of another list');
select throws_ok($$ select public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'edit', pg_temp.id('lamp'), pg_temp.item(repeat('x', 121))) $$, '23514', null, 'the family''s own limits hold');
reset role;
select is((select array_agg(k order by k) from public.list_guest_edits e, jsonb_object_keys(e.before) k where e.list_id = pg_temp.id('room')),
  (select array_agg(x::text order by x::text) from unnest(array[pg_temp.id('sofa'), pg_temp.id('rug')]) x), 'the run holds only what is still changed');

-- Undo leaves the family's own changes alone.
select pg_temp.login('00000000-0000-0000-0000-00000000117b');
with x as (insert into public.gifts (list_id, name) values (pg_temp.id('room'), 'Shelf') returning id) insert into ids select 'shelf', id from x;
select is((select public.undo_list_guest_edit(e.id) from public.list_guest_edit(pg_temp.id('room')) e), 'ok', 'an item the family added is no reason to ask');
select results_eq($$ select name, note, shop_url, shop_name, tags from public.gifts where id = pg_temp.id('sofa') $$, $$ values ('Sofa', 'Green', 'https://kavehome.com/sofa', 'Kave Home', '{Salon}'::text[]) $$, 'the item is as it was');
select results_eq($$ select name from public.gifts where list_id = pg_temp.id('room') and deleted_at is null order by name $$, $$ values ('Lamp'), ('Shelf'), ('Sofa') $$, 'the guest''s item is gone, the family''s stays');
select pg_temp.server();
select public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'delete', g.id) from public.gifts g where g.list_id = pg_temp.id('room') and g.deleted_at is null;
select pg_temp.login('00000000-0000-0000-0000-00000000117a');
select is((select public.undo_list_guest_edit(e.id) from public.list_guest_edit(pg_temp.id('room')) e), 'ok', 'a guest emptied the wish list');
select is((select count(*)::int from public.gifts where list_id = pg_temp.id('room') and deleted_at is null), 3, 'SC-004: all of it is back');
select pg_temp.server();
select public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'edit', pg_temp.id('sofa'), pg_temp.item('Couch'));
select pg_temp.login('00000000-0000-0000-0000-00000000117a');
update public.gifts set name = 'Our sofa' where id = pg_temp.id('sofa');
select is((select public.undo_list_guest_edit(e.id) from public.list_guest_edit(pg_temp.id('room')) e), 'changed', 'the family changed that item since: the app asks');

-- Undo asks before taking away an item someone has since, or the family worked on.
select is((select public.undo_list_guest_edit(e.id, true) from public.list_guest_edit(pg_temp.id('room')) e), 'ok', 'told to, it goes on');
select pg_temp.server();
insert into ids select 'vase', (public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'add', null, pg_temp.item('Vase')) ->> 'gift')::uuid;
select pg_temp.login('00000000-0000-0000-0000-00000000117a');
update public.gifts set most_wanted = true where id = pg_temp.id('vase');
select is((select public.undo_list_guest_edit(e.id) from public.list_guest_edit(pg_temp.id('room')) e), 'changed', 'the family marked it Most wanted');
update public.gifts set most_wanted = false where id = pg_temp.id('vase');
reset role;
insert into public.gift_claims (family_id, list_id, gift_id, guest_key, status) select family_id, list_id, id, pg_temp.id('tom'), 'ordered' from public.gifts where id = pg_temp.id('vase');
select pg_temp.login('00000000-0000-0000-0000-00000000117a');
select is((select public.undo_list_guest_edit(e.id) from public.list_guest_edit(pg_temp.id('room')) e), 'changed', 'or someone is getting it');
select is((select public.undo_list_guest_edit(e.id, true) from public.list_guest_edit(pg_temp.id('room')) e), 'ok', 'and goes on when told to');

-- A refused try counts too.
reset role;
update public.list_share_writes set writes = 0, window_start = now();
select pg_temp.server();
select public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'delete', gen_random_uuid()) from generate_series(1, 3);
reset role;
select is((select max(writes) from public.list_share_writes), 3, 'trying items that don''t exist uses up the limit');
select pg_temp.login('00000000-0000-0000-0000-00000000117a');

-- --- Gift list mode, Public, Stop sharing (FR-002, SC-005) ----------------------------------------------------------------
select is(public.set_list_settings(pg_temp.id('room'), '{"gift_mode": true}'), true, 'gift list mode on');
select is((select access from public.list_share_links where list_id = pg_temp.id('room')), 'look', 'SC-005: the link is Just look at once');
select pg_temp.server();
select throws_ok($$ select public.shared_list_item(pg_temp.token('room'), pg_temp.id('mia'), 'delete', pg_temp.id('sofa')) $$, 'P0001', 'read_only', 'and items can''t be changed');
select pg_temp.login('00000000-0000-0000-0000-00000000117a');
select public.set_list_settings(pg_temp.id('room'), '{"gift_mode": false}');
update public.list_share_links set access = 'edit' where list_id = pg_temp.id('room');
select lives_ok($$ select public.set_list_public(pg_temp.id('room'), true, 'The Demanges') $$, 'made public');
select is((select access from public.list_share_links where list_id = pg_temp.id('room')), 'look', 'the link is Just look');
select throws_ok($$ update public.list_share_links set access = 'edit' where list_id = pg_temp.id('room') $$, 'P0001', 'access_not_allowed', 'and stays so');
select public.set_list_public(pg_temp.id('room'), false);
select throws_ok($$ update public.list_share_links set access = 'edit' where list_id = pg_temp.id('room') $$, 'P0001', 'access_not_allowed', 'also once private again: others still have that link');
select public.stop_list_share(pg_temp.token('jobs'));
select pg_temp.server();
select throws_ok($$ select pg_temp.save('jobs', pg_temp.id('mia'), 'x') $$, 'P0001', 'not_shared', 'a stopped link takes nothing');

-- --- Who can call what --------------------------------------------------------------------------------------------------------
reset role;
select ok(not has_function_privilege(r, f, 'execute'), r || ' can''t call ' || f)
from unnest(array['anon', 'authenticated', 'cocon_assistant']) r, unnest(array['public.shared_list_save(text, uuid, text, text, boolean)', 'public.shared_list_item(text, uuid, text, uuid, jsonb)',
  'public.shared_list_tick(text, integer, boolean, text, uuid)', 'public._list_for_guest_edit(text, text)', 'public._guest_changed_note(public.lists, uuid, text)']) f;
select ok(not has_function_privilege(r, 'public.undo_list_guest_edit(uuid, boolean)', 'execute'), r || ' can''t undo') from unnest(array['anon', 'cocon_assistant']) r;
select ok(not has_table_privilege(r, 'public.list_guest_edits', 'select'), r || ' can''t read the copies') from unnest(array['anon', 'authenticated', 'cocon_assistant']) r;

select * from finish();
rollback;
