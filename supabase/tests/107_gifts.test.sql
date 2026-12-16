-- Spec 107: gift lists. Gifts are the family's, on a list they see (an Only me list's gifts are its
-- creator's alone, NC-12); only on a gift list; https shop links only; a photo only in its own
-- list's folder; deletes are soft; settings merge one field at a time; gift-preview's limit of 30
-- calls per member per hour (FR-010).
begin;
select plan(49);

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
  ('00000000-0000-0000-0000-00000000107a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000107b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000107c', 'nina@example.com');

select pg_temp.login('00000000-0000-0000-0000-00000000107a');
select public.create_family('The Demanges', 'Gabriel');
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000107b');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');
select pg_temp.login('00000000-0000-0000-0000-00000000107c');
select public.create_family('The Others', 'Nina');
with x as (insert into public.lists (type, name) values ('gift', 'Nina''s birthday') returning id) insert into ids select 'ninas', id from x;
reset role;
insert into ids select 'demanges', family_id from public.members where user_id = '00000000-0000-0000-0000-00000000107a';

select pg_temp.login('00000000-0000-0000-0000-00000000107a');
with x as (insert into public.lists (type, name, settings) values ('gift', 'James''s 1st birthday', '{"surprise": true, "layout": "boxes"}') returning id) insert into ids select 'james', id from x;
with x as (insert into public.lists (type, name, visibility) values ('gift', 'For Eva', 'private') returning id) insert into ids select 'foreva', id from x;
with x as (insert into public.lists (type, name) values ('classic', 'Jobs') returning id) insert into ids select 'jobs', id from x;

-- --- Adding gifts ----------------------------------------------------------------------------------
with x as (insert into public.gifts (list_id, name, price_cents, currency, shop_url, shop_name, most_wanted)
  values (pg_temp.id('james'), 'Wooden balance bike', 12900, 'USD', 'https://lepetitatelier.com/bike', 'Le Petit Atelier', true) returning id)
  insert into ids select 'bike', id from x;
with x as (insert into public.gifts (list_id, name) values (pg_temp.id('james'), 'Board books') returning id) insert into ids select 'books', id from x;
with x as (insert into public.gifts (list_id, name) values (pg_temp.id('foreva'), 'Scarf') returning id) insert into ids select 'scarf', id from x;
select pg_temp.server();
select is((select family_id from public.gifts where id = pg_temp.id('bike')), pg_temp.id('demanges'), 'a gift is stamped with the family');
select is((select created_by from public.gifts where id = pg_temp.id('bike')), '00000000-0000-0000-0000-00000000107a'::uuid, 'and its creator');
select is((select array_agg(position order by position) from public.gifts where list_id = pg_temp.id('james')), array[0, 1], 'a new gift goes last');

select pg_temp.login('00000000-0000-0000-0000-00000000107a');
select throws_ok($$ insert into public.gifts (list_id, name) values (pg_temp.id('jobs'), 'Nope') $$, '23514', 'not_a_gift_list', 'a gift goes only on a gift list');
select throws_ok($$ insert into public.gifts (list_id, name, shop_url) values (pg_temp.id('james'), 'Nope', 'http://shop.example/x') $$, '23514', null, 'a shop link is https only');
select throws_ok($$ insert into public.gifts (list_id, name, currency) values (pg_temp.id('james'), 'Nope', 'usd') $$, '23514', null, 'a currency is an ISO code');
select throws_ok($$ insert into public.gifts (list_id, name) values (pg_temp.id('james'), ' Padded ') $$, '23514', null, 'a name is trimmed');
select throws_ok($$ insert into public.gifts (list_id, name, note) values (pg_temp.id('james'), 'Long', repeat('x', 1001)) $$, '23514', null, 'a note stops at 1 000 characters');
select throws_ok(
  format($$ insert into public.gifts (list_id, name, photo_path) values (%L, 'Photo', %L) $$, pg_temp.id('james'), pg_temp.id('demanges')::text || '/' || pg_temp.id('foreva')::text || '/' || gen_random_uuid()::text || '.jpg'),
  '23514', null, 'a photo lives in its own list''s folder');
select lives_ok(
  format($$ insert into public.gifts (list_id, name, photo_path) values (%L, 'Photo', %L) $$, pg_temp.id('james'), pg_temp.id('demanges')::text || '/' || pg_temp.id('james')::text || '/' || gen_random_uuid()::text || '.jpg'),
  'a photo in the list''s folder is fine');
select throws_ok(format($$ insert into public.gifts (list_id, name) values (%L, 'Theirs') $$, pg_temp.id('ninas')), '42501', null, 'no gift on another family''s list');
select throws_ok(format($$ update public.gifts set list_id = %L where id = %L $$, pg_temp.id('foreva'), pg_temp.id('bike')), '42501', null, 'a gift stays on its list');

-- --- Who sees what (NC-12) -----------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000107b');
select is((select count(*)::int from public.gifts where list_id = pg_temp.id('james')), 3, 'the family reads a family list''s gifts');
select is((select count(*)::int from public.gifts where id = pg_temp.id('scarf')), 0, 'nobody else reads an Only me list''s gifts');
select throws_ok(format($$ insert into public.gifts (list_id, name) values (%L, 'Sneaky') $$, pg_temp.id('foreva')), '42501', null, 'or adds to it');
update public.gifts set name = 'Changed' where id = pg_temp.id('scarf');
select pg_temp.server();
select is((select name from public.gifts where id = pg_temp.id('scarf')), 'Scarf', 'or changes it');
select pg_temp.login('00000000-0000-0000-0000-00000000107b');
update public.gifts set most_wanted = true, note = 'Any **wood** one' where id = pg_temp.id('books');
select pg_temp.server();
select is((select updated_by from public.gifts where id = pg_temp.id('books')), '00000000-0000-0000-0000-00000000107b'::uuid, 'the family changes a gift, stamped');
select pg_temp.login('00000000-0000-0000-0000-00000000107c');
select is((select count(*)::int from public.gifts), 0, 'another family reads none');
select pg_temp.login(null);
select throws_ok('select count(*) from public.gifts', '42501', null, 'signed out reads none');

-- --- Deleting --------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000107b');
delete from public.gifts where id = pg_temp.id('books');
select is((select count(*)::int from public.gifts where id = pg_temp.id('books')), 1, 'a live gift isn''t removed outright');
update public.gifts set deleted_at = now() where id = pg_temp.id('books');
select pg_temp.server();
select is((select deleted_by from public.gifts where id = pg_temp.id('books')), '00000000-0000-0000-0000-00000000107b'::uuid, 'a delete is soft and says who');
select pg_temp.login('00000000-0000-0000-0000-00000000107b');
update public.gifts set deleted_at = null where id = pg_temp.id('books');
select pg_temp.server();
select is((select deleted_at from public.gifts where id = pg_temp.id('books')), null, 'Undo brings it back');
update public.gifts set deleted_at = now() - interval '29 days' where id = pg_temp.id('books');
select is(public.purge_deleted_gifts(), 0, 'a deleted gift is kept 30 days');
update public.gifts set deleted_at = null where id = pg_temp.id('books');
update public.gifts set deleted_at = now() - interval '31 days' where id = pg_temp.id('books');
select is(public.purge_deleted_gifts(), 1, 'then the purge removes it');
select is((select count(*)::int from public.gifts where id = pg_temp.id('books')), 0, 'for good');

-- --- Settings (FR-002) ------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000107b');
select ok(public.set_list_settings(pg_temp.id('james'), '{"chip_in": false}'), 'a setting saves');
select is((select settings from public.lists where id = pg_temp.id('james')), '{"surprise": true, "layout": "boxes", "chip_in": false}'::jsonb, 'merged into the others');
select ok(not public.set_list_settings(pg_temp.id('foreva'), '{"chip_in": false}'), 'not on an Only me list someone else made');
select throws_ok(format($$ select public.set_list_settings(%L, '[1]') $$, pg_temp.id('james')), '22023', 'bad_settings', 'settings are an object');
select throws_ok(format($$ select public.set_list_settings(%L, '{"admin": true}') $$, pg_temp.id('james')), '22023', 'bad_settings', 'only a gift list''s keys');
select ok(not public.set_list_settings(pg_temp.id('jobs'), '{"chip_in": false}'), 'not on a classic list');
select ok(not public.set_list_settings(pg_temp.id('ninas'), '{"chip_in": false}'), 'not on another family''s list');
select pg_temp.login(null);
select throws_ok(format($$ select public.set_list_settings(%L, '{"chip_in": false}') $$, pg_temp.id('james')), '42501', null, 'not signed out');

-- --- Another family ---------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000107c');
update public.gifts set name = 'Mine now' where id = pg_temp.id('bike');
delete from public.gifts where id = pg_temp.id('bike');
select pg_temp.server();
select is((select name from public.gifts where id = pg_temp.id('bike')), 'Wooden balance bike', 'another family can''t change or remove a gift');
select pg_temp.login('00000000-0000-0000-0000-00000000107c');
select ok(not public._gift_folder(pg_temp.id('demanges')::text || '/' || pg_temp.id('james')::text || '/' || gen_random_uuid()::text || '.jpg', true), 'nor store photos in its folder');

-- --- One gift per photo, and no gifts on a deleted list ---------------------------------------------
select pg_temp.server();
insert into ids values ('photo', gen_random_uuid());
update public.gifts set photo_path = pg_temp.id('demanges') || '/' || pg_temp.id('james') || '/' || pg_temp.id('photo') || '.jpg' where id = pg_temp.id('bike');
with x as (insert into public.gifts (family_id, list_id, name) values (pg_temp.id('demanges'), pg_temp.id('james'), 'Rattle') returning id) insert into ids select 'rattle', id from x;
select throws_ok(format($$ update public.gifts set photo_path = %L where id = %L $$, pg_temp.id('demanges') || '/' || pg_temp.id('james') || '/' || pg_temp.id('photo') || '.jpg', pg_temp.id('rattle')), '23505', null, 'two gifts can''t share a photo');
with x as (insert into public.lists (family_id, type, name, deleted_at) values (pg_temp.id('demanges'), 'gift', 'Gone', now()) returning id) insert into ids select 'gone', id from x;
select pg_temp.login('00000000-0000-0000-0000-00000000107a');
select throws_ok(format($$ insert into public.gifts (list_id, name) values (%L, 'Late') $$, pg_temp.id('gone')), '23514', 'not_a_gift_list', 'no gift on a deleted list');
select ok(not public._gift_folder(pg_temp.id('demanges')::text || '/' || pg_temp.id('gone')::text || '/' || gen_random_uuid()::text || '.jpg', true), 'nor a photo');
select pg_temp.login('00000000-0000-0000-0000-00000000107b');

-- --- Photos (FR-005) --------------------------------------------------------------------------------
select ok(public._gift_folder(pg_temp.id('demanges')::text || '/' || pg_temp.id('james')::text || '/' || gen_random_uuid()::text || '.jpg', true), 'the family stores a family gift list''s photos');
select ok(not public._gift_folder(pg_temp.id('demanges')::text || '/' || pg_temp.id('foreva')::text || '/' || gen_random_uuid()::text || '.jpg', false), 'not an Only me list''s, someone else''s');
select ok(not public._gift_folder(pg_temp.id('demanges')::text || '/' || pg_temp.id('jobs')::text || '/' || gen_random_uuid()::text || '.jpg', true), 'not a classic list''s');
select ok(not public._gift_folder(pg_temp.id('demanges')::text || '/' || pg_temp.id('james')::text || '/../x.jpg', false), 'no other path');
select pg_temp.login('00000000-0000-0000-0000-00000000107a');
select ok(public._gift_folder(pg_temp.id('demanges')::text || '/' || pg_temp.id('foreva')::text || '/' || gen_random_uuid()::text || '.jpg', true), 'its creator stores an Only me list''s photos');

-- --- gift-preview's limit (FR-010) --------------------------------------------------------------
select is((select count(*)::int from generate_series(1, 30) where public.gift_preview_call(false)), 30, '30 pages an hour');
select ok(not public.gift_preview_call(false), 'not 31');
select ok(public.gift_preview_call(true), 'photos are counted apart');
select pg_temp.server();
update public.gift_preview_calls set window_start = now() - interval '61 minutes';
select pg_temp.login('00000000-0000-0000-0000-00000000107a');
select ok(public.gift_preview_call(false), 'the next hour starts again');
select pg_temp.login(null);
select ok(not has_function_privilege('anon', 'public.gift_preview_call(boolean)', 'execute'), 'signed out can''t call it');

-- --- Grants -------------------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.purge_deleted_gifts()', 'execute')
  and not has_function_privilege('authenticated', 'public.unused_gift_photos()', 'execute'), 'only the server purges');

select * from finish();
rollback;
