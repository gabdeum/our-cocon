-- Spec 115, part A: following recipe and wish lists, and saving another family's recipe. What others
-- read of a public list (SC-001), photos only while it's public (SC-003), a followed recipe nobody in
-- the family can change (SC-004), shown once however it came (SC-005), kept up to date, ended and
-- unfollowed, and makers hidden without ever giving their family's id.
begin;
select no_plan();

create function pg_temp.login(uid uuid, r text default 'authenticated') returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', uid, 'role', r, 'client_id', case r when 'cocon_assistant' then 'c-115' end))::text, true);
  execute format('set local role %I', r);
end;
$$;
create function pg_temp.server() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;
-- One transaction has one time: what was synced becomes yesterday's, so a change after it is newer.
create function pg_temp.yesterday() returns void language sql as $$
  update public.recipes set followed_version = followed_version - interval '1 day' where followed_from is not null;
  update public.lists set synced_at = synced_at - interval '1 day' where follows_source is not null;
$$;
-- What the end of a transaction runs.
create function pg_temp.commits() returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
end;
$$;
grant execute on function pg_temp.login(uuid, text), pg_temp.server(), pg_temp.commits() to public;
grant usage on schema extensions to cocon_assistant;
grant execute on all functions in schema extensions to cocon_assistant;
create temp table ids (name text primary key, id uuid);
grant all on ids to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
grant execute on function pg_temp.id(text) to public;
create function pg_temp.names(l text) returns text language sql as $$
  select string_agg(r.name, ',' order by r.name) from public.list_recipes i join public.recipes r on r.id = i.recipe_id where i.list_id = pg_temp.id(l) and r.deleted_at is null
$$;
grant execute on function pg_temp.names(text) to public;
-- The family's recipes, as Recipes lists them.
create function pg_temp.ours() returns text language sql as $$
  select string_agg(name || case when followed_from is not null then ' (' || followed_maker || ')' else '' end, ',' order by name, followed_from)
  from public.recipes where deleted_at is null and family_id = public.my_family_id()
$$;
grant execute on function pg_temp.ours() to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000115a', 'maker@example.com'),
  ('00000000-0000-0000-0000-00000000115b', 'nina@example.com'),
  ('00000000-0000-0000-0000-00000000115c', 'olga@example.com');
select pg_temp.login('00000000-0000-0000-0000-00000000115a');
select public.create_family('Secret surname', 'Gabriel');
insert into ids select 'fam_a', public.my_family_id();
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select public.create_family('The Others', 'Nina');
insert into ids select 'fam_b', public.my_family_id();
select pg_temp.login('00000000-0000-0000-0000-00000000115c');
select public.create_family('The Third', 'Olga');
insert into ids select 'fam_c', public.my_family_id();
delete from public.recipes where family_id in (select id from ids);

-- --- The maker's lists ---------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000115a');
insert into ids select n, gen_random_uuid() from unnest(array['leek', 'soup', 'pie', 'secret', 'i1', 'i2', 'i9', 's1', 's9', 'v1']) n;
insert into public.recipes (id, family_id, name, description, serves, total_minutes, source_text, photo_path)
  values (pg_temp.id('leek'), pg_temp.id('fam_a'), 'Leek tart', 'Our Sunday one', 6, 70, 'From Grandma''s notebook', pg_temp.id('fam_a') || '/' || pg_temp.id('leek') || '/00000000-0000-4000-8000-000000000001.jpg'),
    (pg_temp.id('soup'), pg_temp.id('fam_a'), 'Soup', null, 4, 20, null, null),
    (pg_temp.id('pie'), pg_temp.id('fam_a'), 'Cock-a-leekie pie', null, 4, 30, null, null),
    (pg_temp.id('secret'), pg_temp.id('fam_a'), 'Not shared', null, 4, 30, null, null);
insert into public.recipe_ingredients (id, family_id, recipe_id, position, name, quantity, unit)
  values (pg_temp.id('i1'), pg_temp.id('fam_a'), pg_temp.id('leek'), 0, 'Leeks', 3, 'piece'), (pg_temp.id('i2'), pg_temp.id('fam_a'), pg_temp.id('leek'), 1, 'Cream', 200, 'ml');
insert into public.recipe_steps (id, family_id, recipe_id, position, body, photo_path)
  values (pg_temp.id('s1'), pg_temp.id('fam_a'), pg_temp.id('leek'), 0, 'Melt the {ing:' || pg_temp.id('i1') || '} slowly.', pg_temp.id('fam_a') || '/' || pg_temp.id('leek') || '/00000000-0000-4000-8000-000000000002.jpg');
insert into public.recipe_variants (id, family_id, recipe_id, position, name, kind, changes)
  select pg_temp.id('v1'), pg_temp.id('fam_a'), pg_temp.id('leek'), 0, 'Light', 'option', jsonb_build_array(
    jsonb_build_object('type', 'remove_ingredient', 'ingredient_id', pg_temp.id('i2')),
    jsonb_build_object('type', 'add_step', 'step_id', null, 'step', jsonb_build_object('id', pg_temp.id('s9'), 'body', 'Cool it.', 'photo_path', pg_temp.id('fam_a') || '/' || pg_temp.id('leek') || '/00000000-0000-4000-8000-000000000003.jpg')));
insert into ids select 'dinners', public.create_recipe_list('Weeknight dinners', array[pg_temp.id('leek'), pg_temp.id('soup')], false);
with x as (insert into public.lists (type, name, settings) values ('gift', 'Baby things', '{"gift_mode": false}') returning id) insert into ids select 'wish', id from x;
with x as (insert into public.lists (type, name, settings) values ('gift', 'Birthday', '{"gift_mode": true}') returning id) insert into ids select 'gifts', id from x;
with x as (insert into public.lists (type, name) values ('classic', 'Codes') returning id) insert into ids select 'notes', id from x;
insert into public.gifts (family_id, list_id, name, price_cents, currency, shop_url, shop_name, note, most_wanted, tags, photo_path)
  select pg_temp.id('fam_a'), pg_temp.id('wish'), n, 1200, 'EUR', 'https://shop.example/' || split_part(n, ' ', 2), 'Shop', 'For our Léo, size 2', true, array['Room'], case n when 'Lamp' then pg_temp.id('fam_a') || '/' || pg_temp.id('wish') || '/00000000-0000-4000-8000-000000000004.jpg' end
  from unnest(array['Lamp', 'Rug', 'Shit bin']) n;
select throws_ok(format('update public.lists set public = true where id = %L', pg_temp.id('dinners')), '42501', null, 'a member can''t make a list public past the app''s own function');
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('dinners')), 'P0001', 'list_not_found', 'and that one takes only movie lists until part B');
select pg_temp.server();
select throws_ok(format('update public.lists set public = true, public_name = ''Us'' where id = %L', pg_temp.id('notes')), '23514', null, 'Notes are never public, whoever asks (SC-002)');
select throws_ok(format('update public.lists set public = true, public_name = ''Us'' where id = %L', pg_temp.id('gifts')), '23514', null, 'nor a wish list in Gift list mode (SC-002)');
update public.lists set public = true, public_name = 'The Demange cocon', public_at = now() where id in (pg_temp.id('dinners'), pg_temp.id('wish'));

-- --- What others read (FR-005, SC-001) --------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select is(jsonb_array_length(public.find_public_lists()), 0, 'two recipes, or two items without the blocked one, aren''t enough to be listed (FR-007)');
select pg_temp.login('00000000-0000-0000-0000-00000000115a');
select lives_ok(format('insert into public.list_recipes (family_id, list_id, recipe_id) values (%L, %L, %L)', pg_temp.id('fam_a'), pg_temp.id('dinners'), pg_temp.id('pie')), 'the maker adds a third');
insert into public.gifts (family_id, list_id, name) values (pg_temp.id('fam_a'), pg_temp.id('wish'), 'Cot');
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select is((select string_agg(x ->> 'type' || ':' || (x ->> 'count'), ',' order by x ->> 'type') from jsonb_array_elements(public.find_public_lists()) x), 'gift:3,recipe:3', 'then both are, with what others see counted');
select is(jsonb_array_length(public.find_public_lists(p_type => 'recipe')), 1, 'or one kind of them');
select is((select array_agg(k order by k) from jsonb_object_keys(public.public_list(pg_temp.id('dinners')) -> 'items' -> 0) k), array['id', 'name', 'photo', 'serves', 'total_minutes'], 'a recipe''s row gives these and no others (SC-001)');
select is((select array_agg(k order by k) from jsonb_object_keys(public.public_list(pg_temp.id('wish')) -> 'items' -> 0) k), array['currency', 'id', 'name', 'photo', 'price_cents', 'shop_name', 'shop_url', 'tags'], 'and an item''s: no note, no most wanted, no taken (SC-001)');
select is((select array_agg(k order by k) from jsonb_object_keys(public.public_recipe(pg_temp.id('leek')) -> 'recipe') k),
  array['base_name', 'best_months', 'cuisine', 'description', 'facts', 'ingredients', 'name', 'photo_path', 'prep_minutes', 'serves', 'shared_by', 'source_text', 'steps', 'total_minutes', 'variants'], 'a whole recipe gives what a shared one does, and its source line');
select is(public.public_recipe(pg_temp.id('leek')) -> 'list', jsonb_build_object('ref', pg_temp.id('dinners'), 'name', 'Weeknight dinners', 'maker', 'The Demange cocon'), 'and the list it''s in');
select ok((public.find_public_lists()::text || public.public_list(pg_temp.id('dinners'))::text || public.public_list(pg_temp.id('wish'))::text || public.public_recipe(pg_temp.id('leek'))::text)
  !~* ('115a|Gabriel|Secret surname|Léo|size 2|shit|' || pg_temp.id('fam_a')), 'nowhere a member, the family, its id, a note or a blocked item (SC-001)');
select is(public.public_recipe(pg_temp.id('leek')) #>> '{recipe,photo_path}', pg_temp.id('leek') || '/' || pg_temp.id('leek') || '/00000000-0000-4000-8000-000000000001.jpg', 'a photo''s path says nothing of whose folder it''s in (FR-006)');
select is(public.public_recipe(pg_temp.id('leek')) #>> '{recipe,shared_by}', null, 'and nobody is named');
select is(public.public_recipe(pg_temp.id('secret')), null, 'a recipe in no public list reads as nothing');
select is((select count(*)::int from public.recipes where family_id = pg_temp.id('fam_a')), 0, 'the rows stay closed');
select throws_ok('select * from public.hidden_makers', '42501', null, 'hidden makers can''t be read');
select throws_ok('select * from public.photo_copies', '42501', null, 'nor the photos to copy');
select throws_ok(format('select * from public.public_photo_folders(array[%L]::uuid[])', pg_temp.id('leek')), '42501', null, 'nor whose folder a photo is in');
select throws_ok(format('select public.save_public_recipe(%L, %L, ''en'')', '00000000-0000-0000-0000-00000000115a', pg_temp.id('leek')), '42501', null, 'nor another family written for');
select throws_ok(format('select public._followed_recipe(%L, r, ''x'') from public.recipes r limit 1', pg_temp.id('fam_a')), '42501', null, 'nor any of the inner functions called');
select pg_temp.login('00000000-0000-0000-0000-00000000115b', 'cocon_assistant');
select throws_ok(format('select public.public_recipe(%L)', pg_temp.id('leek')), '42501', null, 'assistants don''t browse');
select pg_temp.server();
set local role anon;
select throws_ok(format('select public.public_recipe(%L)', pg_temp.id('leek')), '42501', null, 'nor anyone signed out');

-- --- Following recipes (FR-010, SC-004) -----------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
insert into ids select 'auto', public.create_recipe_list('All of ours', '{}', true);
select pg_temp.server();
insert into ids select 'b_dinners', public.save_source_list('00000000-0000-0000-0000-00000000115b', 'follow', 'cocon', pg_temp.id('dinners')::text, 'en');
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select is(pg_temp.ours(), 'Cock-a-leekie pie (The Demange cocon),Leek tart (The Demange cocon),Soup (The Demange cocon)', 'its recipes join the family''s');
select is(pg_temp.names('b_dinners'), 'Cock-a-leekie pie,Leek tart,Soup', 'in the list');
select is(pg_temp.names('auto'), null, 'but not in a list that takes every new recipe');
insert into ids select 'b_leek', id from public.recipes where followed_from = pg_temp.id('leek');
select is((select s.body from public.recipe_steps s where s.recipe_id = pg_temp.id('b_leek')),
  'Melt the {ing:' || (select i.id from public.recipe_ingredients i where i.recipe_id = pg_temp.id('b_leek') and i.name = 'Leeks') || '} slowly.', 'a step''s ingredient is the copy''s own');
select is((select v.changes #>> '{0,ingredient_id}' from public.recipe_variants v where v.recipe_id = pg_temp.id('b_leek')),
  (select i.id::text from public.recipe_ingredients i where i.recipe_id = pg_temp.id('b_leek') and i.name = 'Cream'), 'and so is a variant''s');
select is((select v.changes #>> '{1,step,photo_path}' from public.recipe_variants v where v.recipe_id = pg_temp.id('b_leek')), pg_temp.id('fam_b') || '/' || pg_temp.id('b_leek') || '/00000000-0000-4000-8000-000000000003.jpg', 'and the photo of a step it adds');
select ok((select (to_jsonb(r)::text || (select jsonb_agg(to_jsonb(s))::text from public.recipe_steps s where s.recipe_id = r.id) || (select jsonb_agg(to_jsonb(v))::text from public.recipe_variants v where v.recipe_id = r.id))
  !~ ('115a|' || pg_temp.id('fam_a')) from public.recipes r where r.id = pg_temp.id('b_leek')), 'the copy never says whose it was');
select is((select count(*)::int from public.activity where family_id = public.my_family_id() and payload ->> 'recipe_id' = pg_temp.id('b_leek')::text), 0, 'nothing in the activity');

create function pg_temp.closed(who text) returns setof text language plpgsql as $$
declare
  r uuid := pg_temp.id('b_leek');
  i uuid := (select x.id from public.recipe_ingredients x where x.recipe_id = r and x.name = 'Leeks');
begin
  return next throws_ok(format('update public.recipes set name = ''Mine'' where id = %L', r), 'P0001', 'recipe_followed', who || ' can''t edit it');
  return next throws_ok(format('update public.recipes set deleted_at = now() where id = %L', r), 'P0001', 'recipe_followed', who || ' can''t delete it');
  return next throws_ok(format('update public.recipes set followed_from = null, followed_maker = null where id = %L', r), null, null, who || ' can''t make it theirs by hand');
  return next throws_ok(format('update public.recipe_ingredients set quantity = 9 where id = %L', i), 'P0001', 'recipe_followed', who || ' can''t change an ingredient');
  return next throws_ok(format('insert into public.recipe_steps (family_id, recipe_id, position, body) values (%L, %L, 5, ''x'')', pg_temp.id('fam_b'), r), 'P0001', 'recipe_followed', who || ' can''t add a step');
  return next is_empty(format('delete from public.recipe_ingredients where id = %L returning id', i), who || ' can''t remove an ingredient');
  return next is_empty(format('delete from public.list_recipes where list_id = %L returning recipe_id', pg_temp.id('b_dinners')), who || ' can''t take it out of the list');
end;
$$;
grant execute on function pg_temp.closed(text) to public;
select pg_temp.closed('a member');
select pg_temp.login('00000000-0000-0000-0000-00000000115b', 'cocon_assistant');
select pg_temp.closed('an assistant');
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select throws_ok(format('insert into public.list_recipes (family_id, list_id, recipe_id) values (%L, %L, %L)', pg_temp.id('fam_b'), pg_temp.id('auto'), pg_temp.id('b_leek')), 'P0001', 'recipe_followed', 'or put it in one of their own lists');
insert into public.recipes (family_id, name, followed_from, followed_maker) values (pg_temp.id('fam_b'), 'Made up', pg_temp.id('soup'), 'Someone');
insert into public.recipes (family_id, name, saved_from) values (pg_temp.id('fam_b'), 'Made up', pg_temp.id('soup'));
select is((select count(*)::int from public.recipes where name = 'Made up' and followed_from is null and followed_maker is null and saved_from is null), 2, 'or make up where a recipe comes from');
update public.recipes set deleted_at = now() where name = 'Made up';
select throws_ok(format('select public.share_recipe(%L, true, true)', pg_temp.id('b_leek')), null, null, 'it has no link of its own');
with x as (insert into public.cook_sessions (family_id, recipe_id, servings) values (pg_temp.id('fam_b'), pg_temp.id('b_leek'), 4) returning id) insert into ids select 'cook', id from x;
select ok(pg_temp.id('cook') is not null, 'but it can be cooked');

-- --- Photos (FR-006, SC-003) ------------------------------------------------------------------------------------
select pg_temp.server();
select is((select family_id from public.public_photo_folders(array[pg_temp.id('leek')])), pg_temp.id('fam_a'), 'the function finds a public recipe''s photos');
select is((select count(*)::int from public.public_photo_folders(array[pg_temp.id('secret'), pg_temp.id('gifts')])), 0, 'never another''s');
select is((select count(*)::int from public.followed_photos('00000000-0000-0000-0000-00000000115b', 'recipe-photos', array[pg_temp.id('b_leek')])), 3, 'a followed recipe''s photos: its own, its step''s and its variant''s');
select is((select count(*)::int from public.followed_photos('00000000-0000-0000-0000-00000000115b', 'recipe-photos', array[pg_temp.id('b_leek'), pg_temp.id('leek')])), 1, 'several recipes: each its first only');
select is((select count(*)::int from public.followed_photos('00000000-0000-0000-0000-00000000115c', 'recipe-photos', array[pg_temp.id('b_leek')])), 0, 'none for another family');
-- Triggers off: what the deletion itself does to followers is tested below.
select pg_temp.commits();
alter table public.recipes disable trigger user;
update public.recipes set deleted_at = now() where id = pg_temp.id('leek');
select is((select count(*)::int from public.followed_photos('00000000-0000-0000-0000-00000000115b', 'recipe-photos', array[pg_temp.id('b_leek')])), 0, 'none once its maker has deleted it');
select is((select count(*)::int from public.public_photo_folders(array[pg_temp.id('leek')])), 0, 'for anyone');
update public.recipes set deleted_at = null where id = pg_temp.id('leek');
alter table public.recipes enable trigger user;
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select throws_ok(format('insert into storage.objects (bucket_id, name) values (''recipe-photos'', %L)', pg_temp.id('fam_b') || '/' || pg_temp.id('b_leek') || '/00000000-0000-4000-8000-000000000001.jpg'), '42501', null, 'and a member can''t put another in its place');
select pg_temp.server();

-- --- Keeping up (FR-013) -------------------------------------------------------------------------------------------
select pg_temp.yesterday();
select pg_temp.login('00000000-0000-0000-0000-00000000115a');
update public.recipes set name = 'Leek and ham tart' where id = pg_temp.id('leek');
insert into public.recipe_ingredients (id, family_id, recipe_id, position, name) values (pg_temp.id('i9'), pg_temp.id('fam_a'), pg_temp.id('leek'), 2, 'Ham');
delete from public.recipe_ingredients where id = pg_temp.id('i2');
select pg_temp.commits();
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select is((select name from public.recipes where id = pg_temp.id('b_leek')), 'Leek and ham tart', 'an edit reaches the copy, the same recipe still');
select is((select string_agg(name, ',' order by position) from public.recipe_ingredients where recipe_id = pg_temp.id('b_leek')), 'Leeks,Ham', 'with its ingredients');
select pg_temp.login('00000000-0000-0000-0000-00000000115a');
delete from public.list_recipes where list_id = pg_temp.id('dinners') and recipe_id in (pg_temp.id('leek'), pg_temp.id('soup'));
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select is(pg_temp.names('b_dinners'), 'Cock-a-leekie pie', 'what''s taken out leaves the list');
select is(pg_temp.ours(), 'Cock-a-leekie pie (The Demange cocon),Leek and ham tart (The Demange cocon)', 'and the family''s recipes, except the one being cooked');
update public.cook_sessions set status = 'done' where id = pg_temp.id('cook');
select is(pg_temp.ours(), 'Cock-a-leekie pie (The Demange cocon)', 'which leaves once that cook ends');
select pg_temp.login('00000000-0000-0000-0000-00000000115a');
insert into public.list_recipes (family_id, list_id, recipe_id) values (pg_temp.id('fam_a'), pg_temp.id('dinners'), pg_temp.id('leek')), (pg_temp.id('fam_a'), pg_temp.id('dinners'), pg_temp.id('soup'));
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select is((select id from public.recipes where followed_from = pg_temp.id('leek') and deleted_at is null), pg_temp.id('b_leek'), 'back in the list, it''s the same recipe again');
select pg_temp.login('00000000-0000-0000-0000-00000000115a');
update public.recipes set deleted_at = now() where id = pg_temp.id('soup');
select pg_temp.commits();
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select is(pg_temp.names('b_dinners'), 'Cock-a-leekie pie,Leek and ham tart', 'a recipe its maker deletes leaves too');
select pg_temp.login('00000000-0000-0000-0000-00000000115a');
update public.recipes set deleted_at = null, name = 'Shit soup' where id = pg_temp.id('soup');
select pg_temp.commits();
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select is(pg_temp.names('b_dinners'), 'Cock-a-leekie pie,Leek and ham tart', 'and one with a blocked word in its name stays out (NC-30)');
select pg_temp.login('00000000-0000-0000-0000-00000000115a');
update public.recipes set name = 'Soup' where id = pg_temp.id('soup');
select pg_temp.commits();
select pg_temp.server();
select is((select public._behind(l, s) from public.lists l, public.lists s where l.id = pg_temp.id('b_dinners') and s.id = pg_temp.id('dinners')), false, 'nothing left to bring up to date');

-- --- Saving (FR-011, SC-005) ----------------------------------------------------------------------------------------
insert into ids select 'b_saved', public.save_public_recipe('00000000-0000-0000-0000-00000000115b', pg_temp.id('leek'), 'en');
select is(pg_temp.id('b_saved'), pg_temp.id('b_leek'), 'saving a followed recipe keeps the recipe');
select is(public.save_public_recipe('00000000-0000-0000-0000-00000000115b', pg_temp.id('leek'), 'en'), pg_temp.id('b_leek'), 'saving it twice too');
select is((select count(*)::int from public.photo_copies where family_id = pg_temp.id('fam_b')), 3, 'its photos are to be copied');
select is((select count(*)::int from public.followed_photos('00000000-0000-0000-0000-00000000115b', 'recipe-photos', array[pg_temp.id('b_leek')]) where pending), 3, 'and shown from where they are until then');
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select is(pg_temp.ours(), 'Cock-a-leekie pie (The Demange cocon),Leek and ham tart,Soup (The Demange cocon)', 'it shows once, as ours');
select is(pg_temp.names('b_dinners'), 'Cock-a-leekie pie,Leek and ham tart,Soup', 'still in the followed list');
select is((select (source_text, created_by)::text from public.recipes where id = pg_temp.id('b_leek')), '("From Grandma''s notebook",00000000-0000-0000-0000-00000000115b)', 'with its source line, added by who saved it');
select is(pg_temp.names('auto'), 'Leek and ham tart', 'and is a new recipe for a list that takes them');
select is((select payload ->> 'kind' from public.activity where target_id = pg_temp.id('b_leek')), 'recipe_created', 'and in the activity');
select lives_ok(format('update public.recipes set name = ''Our tart'' where id = %L', pg_temp.id('b_leek')), 'it''s theirs to change');
select pg_temp.server();
select pg_temp.yesterday();
select pg_temp.login('00000000-0000-0000-0000-00000000115a');
update public.recipes set name = 'Changed again' where id = pg_temp.id('leek');
select pg_temp.commits();
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select is((select name from public.recipes where id = pg_temp.id('b_leek')), 'Our tart', 'and its maker''s changes don''t reach it any more');
update public.recipes set deleted_at = now() where id = pg_temp.id('b_leek');
select is(pg_temp.ours(), 'Changed again (The Demange cocon),Cock-a-leekie pie (The Demange cocon),Soup (The Demange cocon)', 'deleted, the followed one takes its place');
update public.recipes set deleted_at = null where id = pg_temp.id('b_leek');
select is(pg_temp.ours(), 'Cock-a-leekie pie (The Demange cocon),Our tart,Soup (The Demange cocon)', 'and restored, it''s back alone');
-- Saved from the page, without following.
select pg_temp.server();
insert into ids select 'c_soup', public.save_public_recipe('00000000-0000-0000-0000-00000000115c', pg_temp.id('soup'), 'fr');
select is((select (name, source_text, saved_from = pg_temp.id('soup'))::text from public.recipes where id = pg_temp.id('c_soup')), '(Soup,"De The Demange cocon",t)', 'without a source line it says who it''s from, in the member''s language');
select is(public.save_public_recipe('00000000-0000-0000-0000-00000000115c', pg_temp.id('secret'), 'en'), null, 'what isn''t public can''t be saved');
select is(public.save_public_recipe('00000000-0000-0000-0000-00000000115a', pg_temp.id('soup'), 'en'), null, 'nor our own');
insert into ids select 'c_dinners', public.save_source_list('00000000-0000-0000-0000-00000000115c', 'follow', 'cocon', pg_temp.id('dinners')::text, 'en');
select pg_temp.login('00000000-0000-0000-0000-00000000115c');
select is(pg_temp.ours(), 'Changed again (The Demange cocon),Cock-a-leekie pie (The Demange cocon),Soup', 'following the list afterwards doesn''t show it twice (SC-005)');

-- --- Unfollow and Undo (FR-014) ----------------------------------------------------------------------------------------
update public.lists set deleted_at = now() where id = pg_temp.id('c_dinners');
select is(pg_temp.ours(), 'Soup', 'unfollowed, its recipes leave and what was saved stays');
update public.lists set deleted_at = null where id = pg_temp.id('c_dinners');
select is(pg_temp.ours(), 'Changed again (The Demange cocon),Cock-a-leekie pie (The Demange cocon),Soup', 'Undo brings them back');
select throws_ok(format('update public.lists set auto_add = true where id = %L', pg_temp.id('c_dinners')), 'P0001', 'list_followed', 'a followed list never takes our own recipes');

-- --- Hiding a maker (FR-015, NC-39) --------------------------------------------------------------------------------------
insert into ids select 'hid', public.hide_maker(pg_temp.id('dinners'));
select is(jsonb_array_length(public.find_public_lists()), 0, 'hidden: none of their lists show');
select is(public.public_list(pg_temp.id('wish')), null, 'nor open');
select is(public.public_recipe(pg_temp.id('pie')), null, 'nor their recipes');
select is(pg_temp.ours(), 'Soup', 'and those followed leave');
select is(public.hidden_makers_count(), 1, 'one hidden');
select throws_ok(format('select public.hide_maker(%L)', pg_temp.id('gifts')), 'P0001', 'list_not_found', 'only who made a public list can be');
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select is(public.hidden_makers_count(), 0, 'for that family alone');
select lives_ok(format('select public.show_makers(%L)', pg_temp.id('hid')), 'another family''s Undo');
select pg_temp.login('00000000-0000-0000-0000-00000000115c');
select is(public.hidden_makers_count(), 1, 'changes nothing');
select public.show_makers(pg_temp.id('hid'));
select is(pg_temp.ours(), 'Changed again (The Demange cocon),Cock-a-leekie pie (The Demange cocon),Soup', 'Undo brings the lists they followed back');
select is(jsonb_array_length(public.find_public_lists()), 2, 'and the maker''s lists');

-- --- Wish lists (FR-012) ----------------------------------------------------------------------------------------------------
select pg_temp.server();
insert into ids select 'c_wish', public.save_source_list('00000000-0000-0000-0000-00000000115c', 'follow', 'cocon', pg_temp.id('wish')::text, 'en');
select pg_temp.login('00000000-0000-0000-0000-00000000115c');
select is((select string_agg(name, ',' order by position) from public.gifts where list_id = pg_temp.id('c_wish') and deleted_at is null), 'Lamp,Rug,Cot', 'a wish list''s items, in its order');
select is((select count(*)::int from public.gifts where list_id = pg_temp.id('c_wish') and (coalesce(note, '') <> '' or most_wanted)), 0, 'without their notes');
select throws_ok(format('update public.gifts set name = ''Mine'' where list_id = %L', pg_temp.id('c_wish')), 'P0001', 'list_followed', 'nobody changes one');
select throws_ok(format('insert into public.gifts (family_id, list_id, name) values (%L, %L, ''Mine'')', pg_temp.id('fam_c'), pg_temp.id('c_wish')), 'P0001', 'list_followed', 'or adds one');
select throws_ok(format('select public.set_gift_mode(%L, true)', pg_temp.id('c_wish')), 'P0001', 'list_followed', 'or makes it a gift list');
select pg_temp.server();
select pg_temp.yesterday();
select pg_temp.login('00000000-0000-0000-0000-00000000115a');
update public.gifts set deleted_at = now() where list_id = pg_temp.id('wish') and name = 'Rug';
update public.gifts set price_cents = 900 where list_id = pg_temp.id('wish') and name = 'Lamp';
select pg_temp.login('00000000-0000-0000-0000-00000000115c');
select is((select string_agg(name || coalesce(' ' || price_cents, ''), ',' order by position) from public.gifts where list_id = pg_temp.id('c_wish') and deleted_at is null), 'Lamp 900,Cot', 'its maker''s changes reach it');

-- --- Copies (FR-009) -------------------------------------------------------------------------------------------------------------
select pg_temp.server();
insert into ids select 'b_copy', public.save_source_list('00000000-0000-0000-0000-00000000115b', 'copy', 'cocon', pg_temp.id('dinners')::text, 'en');
insert into ids select 'b_wish', public.save_source_list('00000000-0000-0000-0000-00000000115b', 'copy', 'cocon', pg_temp.id('wish')::text, 'en');
select pg_temp.login('00000000-0000-0000-0000-00000000115b');
select is(pg_temp.names('b_copy'), 'Cock-a-leekie pie,Our tart,Soup', 'a copy: the family''s own recipes, the one already saved included');
select is(pg_temp.ours(), 'Cock-a-leekie pie,Our tart,Soup', 'each once, none of them followed');
select lives_ok(format('update public.gifts set name = ''Our lamp'' where list_id = %L and name = ''Lamp''', pg_temp.id('b_wish')), 'a copied wish list is theirs to change');
select is((select settings ->> 'gift_mode' from public.lists where id = pg_temp.id('b_wish')), 'false', 'a plain wish list');

select pg_temp.login('00000000-0000-0000-0000-00000000115c');
select throws_ok(format('insert into storage.objects (bucket_id, name) values (''gift-photos'', %L)', pg_temp.id('fam_c') || '/' || pg_temp.id('c_wish') || '/00000000-0000-4000-8000-000000000009.jpg'), '42501', null, 'nor a photo in a followed wish list');

-- --- The end of a list (FR-014, SC-003) --------------------------------------------------------------------------------------------
select pg_temp.server();
delete from public.photo_copies;
update public.lists set public = false where id in (pg_temp.id('dinners'), pg_temp.id('wish'));
select is((select count(*)::int from public.public_photo_folders(array[pg_temp.id('leek'), pg_temp.id('wish')])), 0, 'gone private, its photos can''t be read again (SC-003)');
select is((select count(*)::int from public.photo_copies where family_id = pg_temp.id('fam_c')), 4, 'the follower keeps their own: three of the tart, one of the lamp');
select pg_temp.login('00000000-0000-0000-0000-00000000115c');
select is(public.public_recipe(pg_temp.id('leek')), null, 'nor the recipe');
select is(pg_temp.ours(), 'Changed again,Cock-a-leekie pie,Soup', 'the follower''s recipes are theirs now');
select is((select count(*)::int from public.lists where id in (pg_temp.id('c_dinners'), pg_temp.id('c_wish')) and follows_source is null and follow_ended_at is not null), 2, 'and so are the lists');
select lives_ok($$update public.recipes set name = 'Ours' where name = 'Changed again'$$, 'to change');
select is(public.take_follow_ended(pg_temp.id('c_dinners')), true, 'said once');
select pg_temp.server();
select is((select count(*)::int from public.photo_copies_due('00000000-0000-0000-0000-00000000115c', 50)), 4, 'the function gets what to copy');
select public.photos_copied(array(select to_path from public.photo_copies));
select is((select count(*)::int from public.photo_copies), 0, 'and says when it''s done');

-- A follower left for later (its maker had many): its photos are closed at once, and it ends when opened.
update public.lists set public = true where id = pg_temp.id('dinners');
insert into ids select 'c_again', public.save_source_list('00000000-0000-0000-0000-00000000115c', 'follow', 'cocon', pg_temp.id('dinners')::text, 'en');
insert into ids select 'c_pie', followed.id from public.recipes followed where followed.family_id = pg_temp.id('fam_c') and followed.followed_from = pg_temp.id('pie');
alter table public.lists disable trigger lists_public_changed;
update public.lists set public = false where id = pg_temp.id('dinners');
alter table public.lists enable trigger lists_public_changed;
select is((select count(*)::int from public.followed_photos('00000000-0000-0000-0000-00000000115c', 'recipe-photos', array(select recipe_id from public.list_recipes where list_id = pg_temp.id('c_again')))), 0, 'before it ends, no photo');
select ok(public.sync_cocon_follows() >= 1, 'the night''s job finishes it');
select is((select (follows_source is null, follow_ended_at is not null)::text from public.lists where id = pg_temp.id('c_again')), '(t,t)', 'the list is theirs');
select is((select count(*)::int from public.recipes where family_id = pg_temp.id('fam_c') and followed_from is not null and deleted_at is null), 0, 'and its recipes');

-- What open screens hear (the app drops a change without an id).
select is((select count(*)::int from realtime.messages where topic = 'family:' || pg_temp.id('fam_c') and payload ->> 'id' is null), 0, 'every change says which row');
select ok((select count(*) from realtime.messages where topic = 'family:' || pg_temp.id('fam_c') and payload ->> 'table' = 'list_recipes' and payload ->> 'id' = pg_temp.id('c_again')::text) > 0, 'a followed list''s recipes refresh');
select ok((select count(*) from realtime.messages where topic = 'family:' || pg_temp.id('fam_c') and payload ->> 'table' = 'recipes') > 0, 'and Recipes');

select * from finish();
rollback;
