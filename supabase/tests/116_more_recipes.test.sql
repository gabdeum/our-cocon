-- Spec 116: More recipes. Which recipes are found (FR-004, SC-001), what a result says (SC-002), when one
-- leaves (SC-003), the words that find it (FR-005, SC-004), Popular this week (FR-003) and the limit (FR-008).
begin;
select no_plan();

create function pg_temp.login(uid uuid, r text default 'authenticated') returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', uid, 'role', r, 'client_id', case r when 'cocon_assistant' then 'c-116b' end))::text, true);
  execute format('set local role %I', r);
end;
$$;
create function pg_temp.server() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;
grant execute on function pg_temp.login(uuid, text), pg_temp.server() to public;
grant usage on schema extensions to cocon_assistant;
grant execute on all functions in schema extensions to cocon_assistant;
create temp table ids (name text primary key, id uuid);
grant all on ids to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
-- The names a search finds, in order, and the maker of the first. The clock stands still here, so the count starts again each time.
create function pg_temp.reset_count() returns void language sql security definer as $$ update public.title_calls set recipe_searches = 0 $$;
create function pg_temp.found(q text default null) returns text language plpgsql as $$
begin
  perform pg_temp.reset_count();
  return (select string_agg(x ->> 'name', ', ' order by n) from jsonb_array_elements(public.find_public_recipes(q) -> 'recipes') with ordinality as e (x, n));
end;
$$;
create function pg_temp.keys(j jsonb) returns text language sql as $$ select string_agg(k, ',' order by k) from jsonb_object_keys(j) k $$;
grant execute on function pg_temp.id(text), pg_temp.reset_count(), pg_temp.found(text), pg_temp.keys(jsonb) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000116a', 'a116@example.com'),
  ('00000000-0000-0000-0000-00000000116b', 'b116@example.com'),
  ('00000000-0000-0000-0000-00000000116c', 'c116@example.com');
select pg_temp.login('00000000-0000-0000-0000-00000000116a');
select public.create_family('Secret surname', 'Gabriel');
insert into ids select 'fam_a', public.my_family_id();
select pg_temp.login('00000000-0000-0000-0000-00000000116c');
select public.create_family('Third', 'Tom');
insert into ids select 'fam_c', public.my_family_id();
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select public.create_family('The Others', 'Nina');
insert into ids select 'fam_b', public.my_family_id();
select pg_temp.server();
delete from public.recipes where family_id in (pg_temp.id('fam_a'), pg_temp.id('fam_b'), pg_temp.id('fam_c'));

-- The maker's: a leek gratin (in English), a ramen, œufs à l'ail, and one more only shared by link.
select pg_temp.login('00000000-0000-0000-0000-00000000116a');
insert into ids select n, gen_random_uuid() from unnest(array['gratin', 'ramen', 'eggs', 'secret', 'soup']) n;
insert into public.recipes (id, family_id, name, serves, total_minutes, photo_path) values
  (pg_temp.id('gratin'), pg_temp.id('fam_a'), 'Winter gratin', 6, 55, pg_temp.id('fam_a') || '/' || pg_temp.id('gratin') || '/00000000-0000-4000-8000-000000000001.jpg'),
  (pg_temp.id('ramen'), pg_temp.id('fam_a'), 'Miso Ramen', 2, 45, null),
  (pg_temp.id('eggs'), pg_temp.id('fam_a'), 'Œufs à l’ail', 2, null, null),
  (pg_temp.id('secret'), pg_temp.id('fam_a'), 'Secret ramen', 2, 45, null),
  (pg_temp.id('soup'), pg_temp.id('fam_a'), 'Ramen eggs', 4, 10, null);
insert into public.recipe_ingredients (family_id, recipe_id, position, name, catalog_key) values
  (pg_temp.id('fam_a'), pg_temp.id('gratin'), 0, 'Leek', 'leek'),
  (pg_temp.id('fam_a'), pg_temp.id('gratin'), 1, 'Dragon scales', null),
  (pg_temp.id('fam_a'), pg_temp.id('ramen'), 0, 'Noodles', null);
insert into ids select 'dinners', public.create_recipe_list('Dinners', array[pg_temp.id('gratin'), pg_temp.id('ramen')], false);
insert into ids select 'linked', public.create_recipe_list('Only by link', array[pg_temp.id('secret'), pg_temp.id('gratin'), pg_temp.id('ramen'), pg_temp.id('eggs')], false);
select lives_ok(format('select * from public.share_list(%L, ''none'', null, false)', pg_temp.id('linked')), 'a list shared by link');
select public.set_list_public(pg_temp.id('dinners'), true, 'The Demange cocon');

-- --- Which recipes (FR-004, SC-001) --------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select is(pg_temp.found('ramen'), null, 'a public list with two recipes isn''t searched, nor one shared by link (SC-001)');
select is(pg_temp.found(), null, 'nor popular');
select pg_temp.login('00000000-0000-0000-0000-00000000116a');
insert into public.list_recipes (family_id, list_id, recipe_id) values (pg_temp.id('fam_a'), pg_temp.id('dinners'), pg_temp.id('eggs')), (pg_temp.id('fam_a'), pg_temp.id('dinners'), pg_temp.id('soup'));
select is(pg_temp.found('ramen'), null, 'never the family''s own');
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select is(pg_temp.found('ramen'), 'Ramen eggs, Miso Ramen', 'with three they''re found: the best name first, never the one shared by link');
select throws_ok('select * from public.public_recipe_index', '42501', null, 'the index can''t be read');
select throws_ok('select * from public.public_recipe_saves', '42501', null, 'nor who saved what');
select throws_ok(format('select public._public_recipe_row(%L, ''x'')', pg_temp.id('secret')), '42501', null, 'nor one recipe past the search');

-- --- The words (FR-005, SC-004) --------------------------------------------------------------------------------
select is(pg_temp.found('leek'), 'Winter gratin', 'an ingredient finds it');
select is(pg_temp.found('Poireau'), 'Winter gratin', 'in French too (SC-004)');
select is(pg_temp.found('poireaux'), 'Winter gratin', 'and in the plural');
select is(pg_temp.found('leeks'), 'Winter gratin', 'in English too');
select is(pg_temp.found('puerro'), 'Winter gratin', 'and in Spanish');
select is(pg_temp.found('poirea'), 'Winter gratin', 'before the word is finished');
select is(pg_temp.found('gratin de poireaux'), 'Winter gratin', 'small words don''t count');
select is(pg_temp.found('gratin noodles'), null, 'every other word does');
select is(pg_temp.found('SCALES dragon'), 'Winter gratin', 'an ingredient the catalog doesn''t know, in any case and order');
select is(pg_temp.found('oeufs a l''ail'), 'Œufs à l’ail', 'accents and ligatures are ignored');
select is(pg_temp.found('ragon'), null, 'a word is found from its start');
select is(pg_temp.found('''|:*&!('), pg_temp.found(E'?? \\'), 'signs find nothing, and break nothing');
select is(pg_temp.found('#leek'), 'Winter gratin', 'nor do they reach the catalog''s keys');
select is(pg_temp.found(repeat('ramen ', 60)), 'Miso Ramen, Ramen eggs', 'a long search is cut');

-- --- What a result says (SC-002, FR-008) ----------------------------------------------------------------------------
select is(pg_temp.keys(public.find_public_recipes('leek')), 'allowed,recipes,total', 'the answer');
select is(pg_temp.keys(public.find_public_recipes('leek') #> '{recipes,0}'), 'id,maker,name,photo,serves,total_minutes', 'a result''s fields');
select is(public.find_public_recipes('leek') #>> '{recipes,0,maker}', 'The Demange cocon', 'its maker is Shown as');
select is(public.find_public_recipes('leek') #>> '{recipes,0,photo}', pg_temp.id('gratin') || '/' || pg_temp.id('gratin') || '/00000000-0000-4000-8000-000000000001.jpg', 'its photo''s path has no family');
select ok((public.find_public_recipes()::text || public.find_public_recipes('leek')::text) !~ ('Gabriel|Secret surname|' || pg_temp.id('fam_a')), 'no family id, member or name (SC-002)');

-- --- Kept up to date (SC-003) ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000116a');
update public.recipes set name = 'Laksa' where id = pg_temp.id('ramen');
select public.save_recipe_ingredients(pg_temp.id('gratin'), '[{"id": "00000000-0000-4000-8000-000000000116", "name": "Potato", "catalog_key": "potato"}]');
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select is(pg_temp.found('ramen'), 'Ramen eggs', 'an old name isn''t found');
select is(pg_temp.found('laksa'), 'Laksa', 'the new one is');
select is(pg_temp.found('leek'), null, 'nor an ingredient taken out');
select is(pg_temp.found('pomme de terre'), 'Winter gratin', 'the new one is');
select pg_temp.login('00000000-0000-0000-0000-00000000116a');
update public.recipes set deleted_at = now() where id = pg_temp.id('ramen');
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select is(pg_temp.found('laksa'), null, 'a deleted recipe leaves');
select pg_temp.login('00000000-0000-0000-0000-00000000116a');
update public.recipes set deleted_at = null where id = pg_temp.id('ramen');
update public.recipes set name = 'Fuck ramen' where id = pg_temp.id('soup');
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select is(pg_temp.found('laksa'), 'Laksa', 'restored, it''s back');
select is(pg_temp.found('ramen'), null, 'one with a blocked word is left out (NC-30)');
select pg_temp.login('00000000-0000-0000-0000-00000000116a');
delete from public.list_recipes where list_id = pg_temp.id('dinners') and recipe_id = pg_temp.id('eggs');
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select is(pg_temp.found('oeufs'), null, 'one taken out of the list leaves');
select is(pg_temp.found('laksa'), null, 'and the others, when fewer than 3 are left (SC-001)');
select pg_temp.login('00000000-0000-0000-0000-00000000116a');
update public.recipes set name = 'Ramen eggs' where id = pg_temp.id('soup');
select public.set_list_public(pg_temp.id('linked'), true, 'Us again');
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select is(pg_temp.found('laksa'), 'Laksa', 'in two public lists it shows once (FR-004)');
select is(public.find_public_recipes('laksa') #>> '{total}', '1', 'and counts once');
select pg_temp.login('00000000-0000-0000-0000-00000000116a');
select public.set_list_public(pg_temp.id('linked'), false);
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select is(pg_temp.found('laksa') || (public.find_public_recipes('laksa') #>> '{recipes,0,maker}'), 'LaksaThe Demange cocon', 'one of them private, it shows from the other');
select is(pg_temp.found('secret'), null, 'and what was only in that one is gone (SC-003)');
select pg_temp.login('00000000-0000-0000-0000-00000000116a');
select public.set_list_public(pg_temp.id('dinners'), false);
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select is(coalesce(pg_temp.found('laksa'), pg_temp.found()), null, 'both private, nothing is found (SC-003)');
select pg_temp.server();
select is((select count(*)::integer from public.public_recipe_index), 0, 'nor kept');
select pg_temp.login('00000000-0000-0000-0000-00000000116a');
select public.set_list_public(pg_temp.id('dinners'), true, 'The Demange cocon');

-- --- Popular this week (FR-003) and hidden makers ------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000116c');
insert into ids select n, gen_random_uuid() from unnest(array['c1', 'c2', 'c3']) n;
insert into public.recipes (id, family_id, name, serves) select id, pg_temp.id('fam_c'), 'Dish ' || name, 2 from ids where name in ('c1', 'c2', 'c3');
insert into ids select 'theirs', public.create_recipe_list('Theirs', array[pg_temp.id('c1'), pg_temp.id('c2'), pg_temp.id('c3')], false);
select public.set_list_public(pg_temp.id('theirs'), true, 'Third cocon');
select pg_temp.server();
select isnt(public.save_source_list('00000000-0000-0000-0000-00000000116b', 'follow', 'cocon', pg_temp.id('theirs')::text, 'en'), null, 'B follows C''s list');
select isnt(public.save_public_recipe('00000000-0000-0000-0000-00000000116b', pg_temp.id('gratin'), 'en'), null, 'and saves');
select isnt(public.save_public_recipe('00000000-0000-0000-0000-00000000116b', pg_temp.id('soup'), 'en'), null, 'two of A''s recipes');
select is((select count(*)::integer from public.public_recipe_saves), (select count(*)::integer from public.recipes where family_id = pg_temp.id('fam_b') and saved_from is not null), 'each save counts');
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select matches(pg_temp.found(), '^(Ramen eggs, Winter gratin|Winter gratin, Ramen eggs), Dish c', 'saved this week first, then the most followed list''s');
select pg_temp.server();
update public.public_recipe_saves set saved_at = now() - interval '8 days';
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select matches(pg_temp.found(), '^Dish c', 'a save counts for a week');
select pg_temp.server();
select lives_ok('select public.purge_deleted_titles()', 'the nightly job');
select is((select count(*)::integer from public.public_recipe_saves), 0, 'forgets it after');
-- Should the index ever miss a change: a recipe that left the list still isn't shown, and the night puts it right.
alter table public.list_recipes disable trigger user;
delete from public.list_recipes where list_id = pg_temp.id('dinners') and recipe_id = pg_temp.id('ramen');
alter table public.list_recipes enable trigger user;
select is((select count(*)::integer from public.public_recipe_index where recipe_id = pg_temp.id('ramen')), 1, 'a row the index forgot to remove');
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select is(pg_temp.found('laksa'), null, 'isn''t found');
select unalike(pg_temp.found(), '%Laksa%', 'nor popular');
select pg_temp.server();
select public.purge_deleted_titles();
select is((select count(*)::integer from public.public_recipe_index where recipe_id = pg_temp.id('ramen')), 0, 'and is gone after the night');
insert into public.list_recipes (family_id, list_id, recipe_id) values (pg_temp.id('fam_a'), pg_temp.id('dinners'), pg_temp.id('ramen'));
select pg_temp.login('00000000-0000-0000-0000-00000000116b');
select public.hide_maker(pg_temp.id('dinners'));
select is(pg_temp.found('laksa'), null, 'a hidden maker''s recipes aren''t found');
select unalike(pg_temp.found(), '%Laksa%', 'nor popular');
select pg_temp.server();
update public.lists set public_blocked_at = now() where id = pg_temp.id('theirs');
select pg_temp.login('00000000-0000-0000-0000-00000000116a');
select is(pg_temp.found('dish'), null, 'nor are those of a list we took down');

-- --- 20 at a time, and the limit (FR-005, FR-008) --------------------------------------------------------------------------------
insert into public.recipes (id, family_id, name, serves) select gen_random_uuid(), pg_temp.id('fam_a'), 'Pancakes ' || n, 2 from generate_series(10, 34) n;
insert into public.list_recipes (family_id, list_id, recipe_id) select pg_temp.id('fam_a'), pg_temp.id('dinners'), id from public.recipes where name like 'Pancakes%';
select pg_temp.login('00000000-0000-0000-0000-00000000116c');
select pg_temp.reset_count();
select is(jsonb_array_length(public.find_public_recipes('pancakes') -> 'recipes'), 20, '20 at a time');
select is(public.find_public_recipes('pancakes') ->> 'total', '25', 'of all there are');
select is(jsonb_array_length(public.find_public_recipes('pancakes', 20) -> 'recipes'), 5, 'then the rest');
select is(jsonb_array_length(public.find_public_recipes() -> 'recipes'), 20, 'popular too');
select is((select count(*)::integer from generate_series(1, 27) n, lateral public.find_public_recipes('pancakes', n - n) f where (f ->> 'allowed')::boolean), 26, '30 searches a minute');
select is(public.find_public_recipes('pancakes'), '{"allowed": false}', 'then none (FR-008)');
select pg_temp.server();
update public.title_calls set recipe_searches_from = now() - interval '61 seconds';
select pg_temp.login('00000000-0000-0000-0000-00000000116c');
select is(public.find_public_recipes('pancakes') ->> 'allowed', 'true', 'a minute later, again');
select pg_temp.login('00000000-0000-0000-0000-00000000116b', 'cocon_assistant');
select throws_ok('select public.find_public_recipes()', '42501', null, 'assistants don''t search other families'' recipes');
select pg_temp.server();
set local role anon;
select throws_ok('select public.find_public_recipes()', '42501', null, 'nor does anyone signed out');
reset role;

-- An account that leaves takes its rows along.
select lives_ok(format('delete from public.families where id = %L', pg_temp.id('fam_a')), 'the maker''s family can go');
select is((select count(*)::integer from public.public_recipe_index where family_id = pg_temp.id('fam_a')), 0, 'and nothing of it is found');

select * from finish();
rollback;
