-- Spec 113: wish lists. Items' tags are checked by the database, written by the family and by
-- assistants within "Lists: read and change", and shown to guests. Out of gift list mode a list's
-- link is view only: no guest write goes through, and no date, way to pay, address, claim or
-- chip-in reaches the page.
begin;
select plan(31);

create function pg_temp.login(uid uuid, r text default 'authenticated', client text default null) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', uid, 'role', r, 'client_id', client))::text, true);
  execute format('set local role %I', r);
end;
$$;
grant execute on function pg_temp.login(uuid, text, text) to public;
create function pg_temp.server() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  set local role service_role;
end;
$$;
grant execute on function pg_temp.server() to public;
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
create function pg_temp.token(n text) returns text language sql as $$ select token from tokens where name = n $$;
grant execute on function pg_temp.id(text), pg_temp.token(text) to public;

insert into ids values ('anna', '0a0a0a0a-0000-4000-8000-000000000113');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000113a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000113b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000113c', 'nina@example.com');
insert into public.oauth_client_sources (client_id, source) values ('c113', 'claude');

select pg_temp.login('00000000-0000-0000-0000-00000000113a');
select public.create_family('The Demanges', 'Gabriel');
insert into tokens select 'invite', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000113b');
select public.accept_invite((select token from tokens where name = 'invite'), 'Eva');
with x as (insert into public.lists (family_id, type, name, visibility) values (public.my_family_id(), 'gift', 'For Gabriel', 'private') returning id) insert into ids select 'evas', id from x;
with x as (insert into public.gifts (family_id, list_id, name, tags) values (public.my_family_id(), pg_temp.id('evas'), 'Watch', '{Secret}') returning id) insert into ids select 'watch', id from x;
select pg_temp.login('00000000-0000-0000-0000-00000000113a');
with x as (insert into public.lists (type, name, settings) values ('gift', 'Home', jsonb_build_object('surprise', true, 'event_date', (current_date + 30)::text,
  'ways', '[{"id": "77777777-7777-4777-8777-777777777777", "app": "venmo", "value": "gab"}]'::jsonb, 'delivery', jsonb_build_object('address', '12 rue des Lilas')))
  returning id) insert into ids select 'home', id from x;
with x as (insert into public.gifts (list_id, name, price_cents, currency, shop_url, tags) values (pg_temp.id('home'), 'Lamp', 5000, 'EUR', 'https://shop.example/lamp', '{Salon,Lumière}') returning id) insert into ids select 'lamp', id from x;
with x as (insert into public.gifts (list_id, name, price_cents, currency) values (pg_temp.id('home'), 'Sofa', 90000, 'EUR') returning id) insert into ids select 'sofa', id from x;
with x as (insert into public.lists (type, name) values ('gift', 'Not shared') returning id) insert into ids select 'plain', id from x;
insert into tokens select 'home', token from public.share_list(pg_temp.id('home'), 'none', null, true);

-- --- Tags ------------------------------------------------------------------------------------------------
select is((select tags from public.gifts where id = pg_temp.id('sofa')), '{}'::text[], 'an item starts with no tags');
select lives_ok($$ update public.gifts set tags = '{Salon}' where id = pg_temp.id('sofa') $$, 'the family tags an item');
select throws_ok($$ update public.gifts set tags = '{Salon,salon}' where id = pg_temp.id('sofa') $$, '23514', null, 'each tag once, whatever its capitals');
select throws_ok($$ update public.gifts set tags = '{" Salon"}' where id = pg_temp.id('sofa') $$, '23514', null, 'trimmed');
select throws_ok($$ update public.gifts set tags = array[repeat('x', 31)] where id = pg_temp.id('sofa') $$, '23514', null, 'at most 30 characters');
select throws_ok($$ update public.gifts set tags = array[null]::text[] where id = pg_temp.id('sofa') $$, '23514', null, 'never null');
select throws_ok($$ update public.gifts set tags = array[E'a\nb'] where id = pg_temp.id('sofa') $$, '23514', null, 'on one line');
select throws_ok($$ update public.gifts set tags = (select array_agg('t' || n) from generate_series(1, 11) n) where id = pg_temp.id('sofa') $$, '23514', null, 'at most 10');
select throws_ok($$ update public.gifts set tags = '{{a,b},{c,d}}' where id = pg_temp.id('sofa') $$, '23514', null, 'a plain list');

-- --- Gift list mode on (no value: a list from before) -----------------------------------------------------
select pg_temp.server();
select public.shared_list_opened(pg_temp.token('home'), pg_temp.id('anna'));
select is(public.shared_list(pg_temp.token('home')) ->> 'can_edit', 'true', 'guests can say what they''re getting');
select is((select g -> 'tags' from jsonb_array_elements(public.shared_list(pg_temp.token('home')) -> 'gifts') g where g ->> 'name' = 'Lamp'), '["Salon", "Lumière"]'::jsonb, 'guests see the tags');
select is(public.gift_claim(pg_temp.token('home'), pg_temp.id('anna'), pg_temp.id('lamp'), false) ->> 'status', 'held', 'a guest takes the lamp');

-- --- Off ----------------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000113a');
select is(public.set_list_settings(pg_temp.id('home'), '{"gift_mode": false}'), true, 'a member turns it off');
select pg_temp.server();
select is(public.shared_list(pg_temp.token('home'), pg_temp.id('anna')) ->> 'can_edit', 'false', 'the link is view only, whatever it was made with');
select ok(not (public.shared_list(pg_temp.token('home'), pg_temp.id('anna')) -> 'settings' ?| array['ways', 'delivery', 'event_date']), 'no ways to pay, address or date');
select is(public.shared_list(pg_temp.token('home'), pg_temp.id('anna')) ->> 'delivery', null, 'not even to a guest who held an item');
select is((select g ->> 'taken' from jsonb_array_elements(public.shared_list(pg_temp.token('home')) -> 'gifts') g where g ->> 'name' = 'Lamp'), 'false', 'nothing reads as taken');
select throws_ok($$ select public.gift_claim(pg_temp.token('home'), pg_temp.id('anna'), pg_temp.id('sofa'), true) $$, 'P0001', 'read_only', 'no taking');
select throws_ok($$ select public.gift_chip_hold(pg_temp.token('home'), pg_temp.id('anna'), pg_temp.id('sofa')) $$, 'P0001', 'read_only', 'no chipping in');

-- --- Assistants ------------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000113a', 'cocon_assistant', 'c113');
select is((select gift_mode from public.gift_list_dates() where list_id = pg_temp.id('home')), false, 'an assistant reads whether it''s in gift list mode');
select is((select count(*)::int from public.gift_statuses(pg_temp.id('home'))), 0, 'no statuses out of it');
select pg_temp.call('11111111-1111-4111-8111-000000000113', 'tag_gifts');
select lives_ok($$ update public.gifts set tags = '{Déco}' where list_id = pg_temp.id('home') $$, 'it tags many items at once');
select is((select count(*)::int from public.gifts where id = pg_temp.id('watch')), 0, 'never another member''s Only me list''s');
select pg_temp.call('11111111-1111-4111-8111-000000000114', 'create_list');
select is(public.set_gift_mode(pg_temp.id('evas'), false), false, 'nor its mode');
select is(public.set_gift_mode(pg_temp.id('plain'), true), true, 'it sets the mode of a list nobody has a link to');
select is(public.set_gift_mode(pg_temp.id('home'), true), false, 'but never opens a shared one to guests');
select throws_ok($$ select settings from public.lists $$, '42501', null, 'the other settings stay unreadable');
select pg_temp.login('00000000-0000-0000-0000-00000000113a');
select is((select kind from public.activity_entries(100) where key = '11111111-1111-4111-8111-000000000113'), 'list_edited', 'tagging reads as an edit of the list');
select lives_ok($$ select public.undo_ai_change('11111111-1111-4111-8111-000000000113') $$, 'and is undone');
select is((select tags from public.gifts where id = pg_temp.id('sofa')), '{Salon}'::text[], 'with the tags as they were');

select pg_temp.login('00000000-0000-0000-0000-00000000113c');
select public.create_family('The Others', 'Nina');
select is(public.set_gift_mode(pg_temp.id('home'), false), false, 'another family can''t change it');

select * from finish();
rollback;
