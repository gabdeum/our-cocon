-- Spec 111: assistants read and change lists as their member, within "Lists: read and change"
-- (FR-001), checked by the database on any API: off, they read nothing and write nothing. They see
-- what the member sees (Only me lists: their own only), never a list's settings (payment handles,
-- delivery address) nor who took or chipped in on a gift (FR-002). Their writes are logged with
-- the list's privacy (FR-008), and Undo works on lists, gifts and watches. The tools themselves are
-- tested in apps/mcp/tools/lists.
begin;
select plan(48);

create function pg_temp.login(uid uuid, r text default 'authenticated', client text default null) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', uid, 'role', r, 'client_id', client))::text, true);
  execute format('set local role %I', r);
end;
$$;
grant execute on function pg_temp.login(uuid, text, text) to public;
-- The MCP server's labels for one tool call.
create function pg_temp.call(id uuid, tool text) returns void language sql as $$
  select set_config('request.headers', jsonb_build_object('x-cocon-call', id, 'x-cocon-tool', tool)::text, true);
$$;
grant execute on function pg_temp.call(uuid, text) to public;
grant usage on schema extensions to cocon_assistant;
grant execute on all functions in schema extensions to cocon_assistant;
create temp table ids (name text primary key, id uuid);
create temp table tokens (name text primary key, token text);
grant all on ids, tokens to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
grant execute on function pg_temp.id(text) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000111a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000111b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000111c', 'nina@example.com');
insert into public.oauth_client_sources (client_id, source) values ('c111', 'claude');

select pg_temp.login('00000000-0000-0000-0000-00000000111a');
select public.create_family('The Demanges', 'Gabriel');
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000111b');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');
with x as (insert into public.lists (family_id, type, name, visibility, settings)
  values (public.my_family_id(), 'gift', 'For Gabriel', 'private', '{"ways": [{"app": "paypal", "value": "eva-pays"}]}') returning id)
insert into ids select 'evas', id from x;
with x as (insert into public.lists (family_id, type, name, settings)
  values (public.my_family_id(), 'gift', 'Mamie', '{"event_date": "2026-12-24", "chip_in": false, "delivery": {"address": "1 rue de la Paix"}}') returning id)
insert into ids select 'mamie', id from x;
with x as (insert into public.gifts (family_id, list_id, name, price_cents, currency) values (public.my_family_id(), pg_temp.id('mamie'), 'Teapot', 5000, 'EUR') returning id)
insert into ids select 'teapot', id from x;
with x as (insert into public.gifts (family_id, list_id, name, price_cents, currency) values (public.my_family_id(), pg_temp.id('mamie'), 'Kettle', 8000, 'EUR') returning id)
insert into ids select 'kettle', id from x;
select pg_temp.login('00000000-0000-0000-0000-00000000111c');
select public.create_family('The Others', 'Nina');
with x as (insert into public.lists (family_id, type, name) values (public.my_family_id(), 'classic', 'Nina''s list') returning id) insert into ids select 'ninas', id from x;
reset role;
select set_config('request.jwt.claims', '', true);
insert into ids select 'family', family_id from public.members where user_id = '00000000-0000-0000-0000-00000000111a';
-- A guest took the teapot and chipped in on the kettle (spec 108).
insert into public.gift_claims (family_id, list_id, gift_id, guest_key, status, guest_name, tracking)
  values (pg_temp.id('family'), pg_temp.id('mamie'), pg_temp.id('teapot'), gen_random_uuid(), 'ordered', 'Mamie Claire', 'TRACK-1');
insert into public.gift_chip_ins (family_id, list_id, gift_id, guest_key, amount_cents, currency, way_app, guest_name)
  values (pg_temp.id('family'), pg_temp.id('mamie'), pg_temp.id('kettle'), gen_random_uuid(), 2500, 'EUR', 'paypal', 'Mamie Claire');
-- Another guest is chipping in on the kettle right now: a held chip-in doesn't take the gift.
insert into public.gift_claims (family_id, list_id, gift_id, guest_key, kind, status, held_until, guest_name)
  values (pg_temp.id('family'), pg_temp.id('mamie'), pg_temp.id('kettle'), gen_random_uuid(), 'chip', 'held', now() + interval '1 hour', 'Oncle Paul');

-- --- FR-001, FR-002: what Gabriel's Claude reads ------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000111a', 'cocon_assistant', 'c111');
select is(public.ai_allowed('lists'), true, 'Lists is allowed until changed');
select pg_temp.call('11111111-1111-4111-8111-000000000001', 'create_list');
with x as (insert into public.lists (family_id, type, name, body) values (public.my_family_id(), 'classic', 'Packing', '- [ ] Passports') returning id, source)
insert into ids select 'packing', id from x;
with x as (insert into public.lists (family_id, type, name, visibility) values (public.my_family_id(), 'gift', 'For Eva', 'private') returning id)
insert into ids select 'mine', id from x;
select is((select source::text from public.lists where id = pg_temp.id('packing')), 'claude', 'an assistant adds a list, as Gabriel via Claude');
select is((select count(*)::int from public.lists where id = pg_temp.id('mine')), 1, 'it reads its member''s own Only me list');
select is((select count(*)::int from public.lists where id = pg_temp.id('evas')), 0, 'never another member''s Only me list');
select is((select count(*)::int from public.lists where id = pg_temp.id('ninas')), 0, 'nor another family''s');
select throws_ok($$ select settings from public.lists where id = pg_temp.id('mamie') $$, '42501', null, 'a list''s settings (payment handles, address) aren''t readable');
select throws_ok($$ update public.lists set visibility = 'private' where id = pg_temp.id('packing') $$, '42501', null, 'nor can it make a list private');
select throws_ok($$ select guest_name from public.gift_claims $$, '42501', null, 'who took a gift isn''t readable');
select throws_ok($$ select guest_name from public.gift_chip_ins $$, '42501', null, 'nor who chipped in');
select throws_ok($$ select * from public.gift_claims_visible $$, '42501', null, 'not even through the family''s view');
select results_eq(
  $$ select gift_id, taken, raised_cents from public.gift_statuses(pg_temp.id('mamie')) order by taken desc $$,
  $$ values (pg_temp.id('teapot'), true, 0::bigint), (pg_temp.id('kettle'), false, 2500::bigint) $$,
  'each gift''s status and what was raised, no names');
select is((select count(*)::int from public.gift_statuses(pg_temp.id('evas'))), 0, 'no statuses for a list it doesn''t see');
select results_eq(
  $$ select event_date, chip_in from public.gift_list_dates() where list_id = pg_temp.id('mamie') $$,
  $$ values ('2026-12-24'::text, false) $$,
  'a gift list''s date and whether it takes chip-ins, and nothing else of its settings');
select is((select count(*)::int from public.gift_list_dates() where list_id = pg_temp.id('evas')), 0, 'nor another member''s Only me list''s date');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('gift-photos', pg_temp.id('family') || '/' || pg_temp.id('mamie') || '/' || gen_random_uuid() || '.jpg') $$,
  'it stores a gift''s photo in the list''s folder');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('gift-photos', pg_temp.id('family') || '/' || pg_temp.id('evas') || '/' || gen_random_uuid() || '.jpg') $$,
  '42501', null, 'not in another member''s Only me list''s');
select is(public.set_gift_list_date(pg_temp.id('evas'), '2027-01-01'), false, 'it can''t date another member''s Only me list');
select throws_ok($$ insert into public.gifts (family_id, list_id, name) values (public.my_family_id(), pg_temp.id('evas'), 'Watch') $$,
  '42501', null, 'nor add gifts to it');

-- --- FR-008: logged, with the list's privacy ----------------------------------------------------------
select pg_temp.call('11111111-1111-4111-8111-000000000002', 'add_gifts');
insert into public.gifts (family_id, list_id, name) values (public.my_family_id(), pg_temp.id('mine'), 'Scarf');
select pg_temp.call('11111111-1111-4111-8111-000000000003', 'add_gifts');
with x as (insert into public.gifts (family_id, list_id, name) values (public.my_family_id(), pg_temp.id('mamie'), 'Lamp') returning id) insert into ids select 'lamp', id from x;
select pg_temp.call('11111111-1111-4111-8111-000000000004', 'update_list');
update public.lists set body = '- [x] Passports' where id = pg_temp.id('packing');

select pg_temp.login('00000000-0000-0000-0000-00000000111b');
select is((select count(*)::int from public.activity_entries(100) e where e.list_id = pg_temp.id('mine')), 0, 'Eva never reads entries about Gabriel''s Only me list');
select is((select kind from public.activity_entries(100) e where e.list_id = pg_temp.id('mamie')), 'gifts_added', 'she reads the family list''s');
select is((select list_name from public.activity_entries(100) e where e.list_id = pg_temp.id('mamie')), 'Mamie', 'with its list''s name');
select pg_temp.login('00000000-0000-0000-0000-00000000111a');
select ok(exists (select 1 from public.activity_entries(100) e where e.list_id = pg_temp.id('mine') and e.kind = 'gifts_added'), 'Gabriel reads his own');
select is((select kind from public.activity_entries(100) e where e.list_id = pg_temp.id('packing') and e.key = '11111111-1111-4111-8111-000000000004'),
  'list_edited', 'a note change reads as an edit');

-- Undo, as Gabriel in the app.
select lives_ok($$ select public.undo_ai_change('11111111-1111-4111-8111-000000000004') $$, 'the edit is undone');
select is((select body from public.lists where id = pg_temp.id('packing')), '- [ ] Passports', 'back to the note it replaced');
select lives_ok($$ select public.undo_ai_change('11111111-1111-4111-8111-000000000003') $$, 'the gift added is undone');
select isnt((select deleted_at from public.gifts where id = pg_temp.id('lamp')), null, 'to Recently deleted');

-- A watch an assistant logged: undone for good (spec 109, decided 2026-12-21: no Recently deleted).
select pg_temp.login('00000000-0000-0000-0000-00000000111a', 'cocon_assistant', 'c111');
with x as (insert into public.lists (family_id, type, name) values (public.my_family_id(), 'movie', 'Films') returning id) insert into ids select 'films', id from x;
select public.add_list_title(pg_temp.id('films'), '{"tmdb_id": 42, "kind": "movie", "title": "Dune"}');
select pg_temp.call('11111111-1111-4111-8111-000000000005', 'mark_watched');
select is(public.mark_title_watched(42, 'movie'), 'added', 'it logs a watch');
select pg_temp.login('00000000-0000-0000-0000-00000000111b');
select is((select names from public.activity_entries(100) e where e.key = '11111111-1111-4111-8111-000000000005'), array['Dune'], 'the entry names the title');
select lives_ok($$ select public.undo_ai_change('11111111-1111-4111-8111-000000000005') $$, 'Eva undoes it');
select is((select count(*)::int from public.title_watches where tmdb_id = 42), 0, 'the watch is gone for good');

-- --- Spec 113 FR-008: a photo an assistant gives an item, and the one it replaced ----------------------
reset role;
insert into ids select n, gen_random_uuid() from unnest(array['photo1', 'photo2', 'photo3']) n;
create function pg_temp.photo(list text, n text) returns text language sql as $$
  select pg_temp.id('family') || '/' || pg_temp.id(list) || '/' || pg_temp.id(n) || '.jpg' $$;
grant execute on function pg_temp.photo(text, text) to public;
insert into storage.objects (bucket_id, name, created_at) select 'gift-photos', pg_temp.photo('mamie', n), now() - interval '2 days'
  from unnest(array['photo1', 'photo2', 'photo3']) n;
update public.gifts set photo_path = pg_temp.photo('mamie', 'photo1') where id = pg_temp.id('teapot');
insert into public.gifts (family_id, list_id, name) values (pg_temp.id('family'), pg_temp.id('evas'), 'Watch');
select pg_temp.login('00000000-0000-0000-0000-00000000111a', 'cocon_assistant', 'c111');
select pg_temp.call('11111111-1111-4111-8111-000000000006', 'update_gift');
select lives_ok($$ update public.gifts set photo_path = pg_temp.photo('mamie', 'photo2') where id = pg_temp.id('teapot') $$, 'an assistant changes an item''s photo');
select throws_ok($$ update public.gifts set photo_path = pg_temp.photo('evas', 'photo3') where id = pg_temp.id('teapot') $$,
  '23514', null, 'only to one in its own list''s folder');
with x as (update public.gifts set photo_path = pg_temp.photo('evas', 'photo3') where list_id = pg_temp.id('evas') returning 1)
select is((select count(*)::int from x), 0, 'never on another member''s Only me list');
reset role;
select results_eq($$ select x from public.unused_gift_photos() x where x like pg_temp.id('family') || '/%' $$,
  $$ values (pg_temp.photo('mamie', 'photo3')) $$, 'the photo it replaced is kept while Undo can bring it back; one nobody used goes');
select pg_temp.login('00000000-0000-0000-0000-00000000111a');
select lives_ok($$ select public.undo_ai_change('11111111-1111-4111-8111-000000000006') $$, 'the change is undone');
select is((select photo_path from public.gifts where id = pg_temp.id('teapot')), pg_temp.photo('mamie', 'photo1'), 'back to the photo it had');

-- --- SC-004: switched off -------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000111a');
update public.ai_permissions set lists = false where user_id = '00000000-0000-0000-0000-00000000111a';
insert into public.ai_permissions (family_id, user_id, lists) select pg_temp.id('family'), '00000000-0000-0000-0000-00000000111a', false
  where not exists (select 1 from public.ai_permissions where user_id = '00000000-0000-0000-0000-00000000111a');
select pg_temp.login('00000000-0000-0000-0000-00000000111a', 'cocon_assistant', 'c111');
select is((select count(*)::int from public.lists), 0, 'off, an assistant reads no list');
select throws_ok($$ insert into public.lists (family_id, type, name) values (public.my_family_id(), 'classic', 'Nope') $$,
  '42501', null, 'and adds none');

with x as (update public.gifts set photo_path = pg_temp.photo('mamie', 'photo3') where id = pg_temp.id('teapot') returning 1)
select is((select count(*)::int from x), 0, 'nor changes an item''s photo');
select is(public._sees_title(42, 'movie'), false, 'nor learns whether a title is on a list');
select throws_ok($$ select public.titles_call() $$, '42501', null, 'nor uses the film database');
select throws_ok($$ select public.gift_preview_call(false) $$, '42501', null, 'nor reads shop pages through the server');
select is(public.gift_preview_call(true), true, 'a picture for a recipe is still fetched (spec 023 FR-007)');
select pg_temp.login('00000000-0000-0000-0000-00000000111a');
update public.ai_permissions set recipes_edit = false where user_id = '00000000-0000-0000-0000-00000000111a';
select pg_temp.login('00000000-0000-0000-0000-00000000111a', 'cocon_assistant', 'c111');
select throws_ok($$ select public.gift_preview_call(true) $$, '42501', null, 'with recipes off too, no picture either');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('recipe-photos', pg_temp.id('family') || '/' || gen_random_uuid() || '/' || gen_random_uuid() || '.jpg') $$,
  '42501', null, 'nor is one stored');

-- Another family's assistant gets nothing of this family's photos.
select pg_temp.login('00000000-0000-0000-0000-00000000111c', 'cocon_assistant', 'c111');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('gift-photos', pg_temp.id('family') || '/' || pg_temp.id('mamie') || '/' || gen_random_uuid() || '.jpg') $$,
  '42501', null, 'another family''s assistant can''t store in this family''s folders');

with x as (update public.gifts set photo_path = pg_temp.photo('mamie', 'photo3') where id = pg_temp.id('teapot') returning 1)
select is((select count(*)::int from x), 0, 'nor change its items'' photos');

select * from finish();
rollback;
