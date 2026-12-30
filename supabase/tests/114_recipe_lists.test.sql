-- Spec 114: recipe lists. Always the family's; a list and its recipes are of one family (SC-003);
-- `auto_add` takes new recipes only, whoever made them, and what was taken out stays out (SC-001,
-- SC-002); at most 500; a recipe in Recently deleted hides, then returns; a guest opens only what's
-- in the shared list (SC-004); and assistants' changes, logged, with Undo (FR-013).
begin;
select plan(64);

create function pg_temp.login(uid uuid, r text default 'authenticated', client text default null) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', uid, 'role', r, 'client_id', client))::text, true);
  perform set_config('request.headers', '', true);
  execute format('set local role %I', r);
end;
$$;
grant execute on function pg_temp.login(uuid, text, text) to public;
create function pg_temp.server() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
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
grant execute on function pg_temp.id(text) to public;
-- What's in a list, as the app reads it: recipes in Recently deleted don't show.
create function pg_temp.names(l text) returns text[] language sql as $$
  select coalesce(array_agg(r.name order by r.name), '{}') from public.list_recipes i join public.recipes r on r.id = i.recipe_id
  where i.list_id = pg_temp.id(l) and r.deleted_at is null
$$;
grant execute on function pg_temp.names(text) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000114a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000114b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000114c', 'nina@example.com');
insert into public.oauth_client_sources (client_id, source) values ('c114', 'claude');

select pg_temp.login('00000000-0000-0000-0000-00000000114a');
select public.create_family('The Demanges', 'Gabriel');
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000114b');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');
select pg_temp.login('00000000-0000-0000-0000-00000000114c');
select public.create_family('The Others', 'Nina');
with x as (insert into public.recipes (family_id, name) values (public.my_family_id(), 'Nina''s pie') returning id) insert into ids select 'pie', id from x;
insert into ids select 'ninas', public.create_recipe_list('Nina''s list', array[pg_temp.id('pie')], true);

select pg_temp.login('00000000-0000-0000-0000-00000000114a');
with x as (insert into public.recipes (family_id, name, serves, total_minutes) values (public.my_family_id(), 'Quiche', 6, 70) returning id) insert into ids select 'quiche', id from x;
with x as (insert into public.recipes (family_id, name) values (public.my_family_id(), 'Soup') returning id) insert into ids select 'soup', id from x;
with x as (insert into public.recipes (family_id, name) values (public.my_family_id(), 'Tart') returning id) insert into ids select 'tart', id from x;
insert into public.recipe_ingredients (family_id, recipe_id, position, name) values (public.my_family_id(), pg_temp.id('quiche'), 0, 'Leek');

-- --- FR-001, FR-005: the list ----------------------------------------------------------------------
insert into ids select 'book', public.create_recipe_list('Our cookbook', array[pg_temp.id('quiche'), pg_temp.id('soup'), pg_temp.id('tart')], true);
insert into ids select 'weeknight', public.create_recipe_list('Weeknight', array[pg_temp.id('soup'), pg_temp.id('soup'), pg_temp.id('pie'), gen_random_uuid()], false);
insert into ids select 'empty', public.create_recipe_list('Christmas', '{}', false);
select is(pg_temp.names('book'), array['Quiche', 'Soup', 'Tart'], 'a list is made with its recipes');
select is((select auto_add from public.lists where id = pg_temp.id('book')), true, 'and its switch');
select is(pg_temp.names('weeknight'), array['Soup'], 'once each, and never another family''s');
select is(pg_temp.names('empty'), '{}', 'or empty');
select throws_ok($$ select public.create_recipe_list('  ', '{}', false) $$, '23514', null, 'a list has a name');
select throws_ok($$ insert into public.lists (family_id, type, name, visibility) values (public.my_family_id(), 'recipe', 'Mine', 'private') $$, '23514', null, 'a recipe list is the family''s');
select throws_ok(format($$ update public.lists set visibility = 'private' where id = %L $$, pg_temp.id('book')), '23514', null, 'and stays so');
select throws_ok($$ insert into public.lists (family_id, type, name, auto_add) values (public.my_family_id(), 'classic', 'Notes', true) $$, '23514', null, 'only recipe lists add by themselves');
with x as (insert into public.lists (family_id, type, name) values (public.my_family_id(), 'classic', 'Jobs') returning id) insert into ids select 'jobs', id from x;
select throws_ok(format($$ insert into public.list_recipes (family_id, list_id, recipe_id) values (public.my_family_id(), %L, %L) $$, pg_temp.id('jobs'), pg_temp.id('soup')), '23514', 'not_a_recipe_list', 'recipes go on a recipe list only');
select throws_ok(format($$ select public.change_list_recipes(%L, array[%L]::uuid[], '{}') $$, pg_temp.id('jobs'), pg_temp.id('soup')), 'P0002', 'list_not_found', 'by either way');

-- --- SC-003: two families --------------------------------------------------------------------------
select is((select count(*)::int from public.list_recipes where list_id = pg_temp.id('ninas')), 0, 'another family''s rows aren''t read');
select throws_ok(format($$ insert into public.list_recipes (family_id, list_id, recipe_id) values (public.my_family_id(), %L, %L) $$, pg_temp.id('book'), pg_temp.id('pie')), '23503', null, 'their recipe can''t join our list');
select throws_ok(format($$ insert into public.list_recipes (family_id, list_id, recipe_id) values (public.my_family_id(), %L, %L) $$, pg_temp.id('ninas'), pg_temp.id('soup')), '23503', null, 'nor ours their list');
select throws_ok(format($$ select public.change_list_recipes(%L, '{}', array[%L]::uuid[]) $$, pg_temp.id('ninas'), pg_temp.id('pie')), 'P0002', null, 'nor can we take one out');
with x as (delete from public.list_recipes where list_id = pg_temp.id('ninas') returning 1) select is((select count(*)::int from x), 0, 'even directly');
select throws_ok(format($$ update public.list_recipes set recipe_id = %L where list_id = %L $$, pg_temp.id('tart'), pg_temp.id('weeknight')), '42501', null, 'a row never changes');
select pg_temp.server();
select is((select count(*)::int from public.list_recipes where list_id = pg_temp.id('ninas')), 1, 'theirs is untouched');
set local role anon;
select throws_ok('select count(*) from public.list_recipes', '42501', null, 'signed out, nothing');
select ok(not has_function_privilege('anon', 'public.create_recipe_list(text, uuid[], boolean)', 'execute'), 'no list made signed out');
select ok(not has_function_privilege('authenticated', 'public.shared_list_recipe(text, uuid)', 'execute'), 'a shared recipe is the endpoint''s to read');
select ok(not has_function_privilege('authenticated', 'public._shared_recipe_body(public.recipes, boolean, boolean, uuid)', 'execute'), 'and its body');
select ok(not has_function_privilege('authenticated', 'public._shared_recipe_source(public.recipes)', 'execute'), 'and its source');

-- --- FR-006: automatic adding (SC-001, SC-002) -------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000114b');
with x as (insert into public.recipes (family_id, name) values (public.my_family_id(), 'Curry') returning id) insert into ids select 'curry', id from x;
select is(pg_temp.names('book'), array['Curry', 'Quiche', 'Soup', 'Tart'], 'a new recipe joins the list that adds by itself');
select is(pg_temp.names('weeknight'), array['Soup'], 'and no other');
select is(public.change_list_recipes(pg_temp.id('book'), '{}', array[pg_temp.id('curry')]), 1, 'Eva takes it out');
update public.recipes set name = 'Red curry' where id = pg_temp.id('curry');
update public.recipes set deleted_at = now() where id = pg_temp.id('curry');
update public.recipes set deleted_at = null where id = pg_temp.id('curry');
select is(pg_temp.names('book'), array['Quiche', 'Soup', 'Tart'], 'edited, deleted and restored, it stays out');
update public.lists set auto_add = true where id = pg_temp.id('weeknight');
select is(pg_temp.names('weeknight'), array['Soup'], 'turning the switch on adds nothing that exists');
select is(public.change_list_recipes(pg_temp.id('weeknight'), array[pg_temp.id('soup'), pg_temp.id('tart')], array[pg_temp.id('quiche')]), 1, 'only the difference is written');
update public.lists set auto_add = false where id = pg_temp.id('weeknight');

-- A recipe in Recently deleted leaves its lists and returns.
update public.recipes set deleted_at = now() where id = pg_temp.id('tart');
select is(pg_temp.names('book'), array['Quiche', 'Soup'], 'a deleted recipe leaves its lists');
update public.recipes set deleted_at = null where id = pg_temp.id('tart');
select is(pg_temp.names('book'), array['Quiche', 'Soup', 'Tart'], 'and returns to them');

-- At most 500, and a full list never stops a recipe from being saved.
select pg_temp.server();
insert into public.recipes (family_id, name) select (select family_id from public.members where user_id = '00000000-0000-0000-0000-00000000114a'), 'R' || n from generate_series(1, 510) n;
select is((select count(*)::int from public.list_recipes where list_id = pg_temp.id('book')), 500, 'a full list stops taking recipes, which are saved all the same');
select pg_temp.login('00000000-0000-0000-0000-00000000114a');
select throws_ok(format($$ select public.change_list_recipes(%L, array[%L]::uuid[], '{}') $$, pg_temp.id('book'), pg_temp.id('curry')), 'P0001', 'list_full', 'the 501st is refused');
select throws_ok($$ select public.create_recipe_list('All', (select array_agg(id) from public.recipes where family_id = public.my_family_id()), false) $$, 'P0001', 'list_full', 'in a new list too');
select pg_temp.server();
delete from public.recipes where name ~ '^R\d+$';
select is(pg_temp.names('book'), array['Quiche', 'Soup', 'Tart'], 'a recipe removed for good leaves its lists');

-- --- FR-012: shared by link -------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000114a');
insert into tokens select 'weeknight', token from public.share_list(pg_temp.id('weeknight'), 'none', null, true);
select is((select can_edit from public.list_share_links where list_id = pg_temp.id('weeknight')), false, 'a recipe list''s link is view only');
select pg_temp.server();
select is((select public.shared_list(token) ->> 'type' from tokens where name = 'weeknight'), 'recipe', 'a guest reads the list');
select is((select jsonb_agg(x ->> 'name' order by x ->> 'name') from tokens t, jsonb_array_elements(public.shared_list(t.token) -> 'recipes') x where t.name = 'weeknight'), '["Soup", "Tart"]', 'and its recipes');
select is((select array_agg(k order by k) from tokens t, jsonb_object_keys(public.shared_list(t.token) -> 'recipes' -> 0) k where t.name = 'weeknight'), array['id', 'name', 'photo_path', 'serves', 'total_minutes', 'variant_count'], 'with what a row shows, no more');
select is((select public.shared_list_recipe(token, pg_temp.id('soup')) -> 'recipe' ->> 'name' from tokens where name = 'weeknight'), 'Soup', 'one opens');
select is((select public.shared_list_recipe(token, pg_temp.id('quiche')) from tokens where name = 'weeknight'), null, 'one that isn''t in the list doesn''t');
select is((select public.shared_list_recipe(token, pg_temp.id('pie')) from tokens where name = 'weeknight'), null, 'nor another family''s');
select is(public.shared_list_recipe(repeat('a', 43), pg_temp.id('soup')), null, 'nor with a guessed link');
-- The same fields as the recipe's own link, never more.
select pg_temp.login('00000000-0000-0000-0000-00000000114a');
with x as (insert into public.share_links (family_id, recipe_id, token, include_variants, include_tips) values (public.my_family_id(), pg_temp.id('soup'), repeat('x', 43), true, true) returning token) insert into tokens select 'soup', token from x;
select pg_temp.server();
select is((select public.shared_list_recipe((select token from tokens where name = 'weeknight'), pg_temp.id('soup'))), (select public.shared_recipe(token) from tokens where name = 'soup'), 'with the fields of a shared recipe');
delete from public.list_recipes where list_id = pg_temp.id('weeknight') and recipe_id = pg_temp.id('tart');
select is((select public.shared_list_recipe(token, pg_temp.id('tart')) from tokens where name = 'weeknight'), null, 'a recipe taken out isn''t shared any more');
update public.recipes set deleted_at = now() where id = pg_temp.id('soup');
select is((select public.shared_list_recipe(token, pg_temp.id('soup')) from tokens where name = 'weeknight'), null, 'nor one in Recently deleted');
update public.recipes set deleted_at = null where id = pg_temp.id('soup');
update public.list_share_links set stopped_at = now() where list_id = pg_temp.id('weeknight');
select is((select public.shared_list_recipe(token, pg_temp.id('soup')) from tokens where name = 'weeknight'), null, 'nor once sharing has stopped');

-- --- FR-013: assistants ------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000114a', 'cocon_assistant', 'c114');
select pg_temp.call('11411411-1111-4111-8111-000000000001', 'create_list');
insert into ids select 'ai', public.create_recipe_list('Summer', array[pg_temp.id('quiche'), pg_temp.id('soup')], true);
select is(pg_temp.names('ai'), array['Quiche', 'Soup'], 'an assistant makes a list');
select pg_temp.call('11411411-1111-4111-8111-000000000002', 'remove_recipes_from_list');
select is(public.change_list_recipes(pg_temp.id('ai'), '{}', array[pg_temp.id('soup')]), 1, 'takes a recipe out');
select pg_temp.call('11411411-1111-4111-8111-000000000003', 'add_recipes_to_list');
select is(public.change_list_recipes(pg_temp.id('ai'), array[pg_temp.id('tart')], '{}'), 1, 'and adds one');
select pg_temp.call('11411411-1111-4111-8111-000000000004', 'create_recipe');
with x as (insert into public.recipes (family_id, name) values (public.my_family_id(), 'Gazpacho') returning id) insert into ids select 'gazpacho', id from x;
select is(pg_temp.names('ai'), array['Gazpacho', 'Quiche', 'Tart'], 'its new recipe joins by itself (SC-001)');

select pg_temp.login('00000000-0000-0000-0000-00000000114b');
select is((select array[e.kind, e.list_name] from public.activity_entries(100) e where e.key = '11411411-1111-4111-8111-000000000001'), array['list_created', 'Summer'], 'one entry for the list and its recipes');
select is((select array[e.kind, e.count::text, e.names[1]] from public.activity_entries(100) e where e.key = '11411411-1111-4111-8111-000000000003'), array['list_recipes_added', '1', 'Tart'], 'an addition names the recipe');
select is((select e.kind from public.activity_entries(100) e where e.key = '11411411-1111-4111-8111-000000000002'), 'list_recipes_removed', 'a removal has its own');
select is((select array[e.kind, e.recipe_name] from public.activity_entries(100) e where e.key = '11411411-1111-4111-8111-000000000004'), array['recipe_created', 'Gazpacho'], 'joining by itself adds nothing to the recipe''s entry');
select is((select count(*)::int from public.activity where target_kind = 'list_recipes' and payload ->> 'name' = 'Gazpacho'), 0, 'nor an entry');
select lives_ok($$ select public.undo_ai_change('11411411-1111-4111-8111-000000000002') $$, 'Eva undoes the removal');
select lives_ok($$ select public.undo_ai_change('11411411-1111-4111-8111-000000000003') $$, 'and the addition');
select is(pg_temp.names('ai'), array['Gazpacho', 'Quiche', 'Soup'], 'the list is as it was');
select is((select public.undo_ai_change('11411411-1111-4111-8111-000000000001', true) ->> 'applied'), 'true', 'and the list itself');
select pg_temp.server();
select is((select count(*)::int from public.list_recipes where list_id = pg_temp.id('ninas')), 1, 'another family''s list, which adds by itself too, took nothing of ours');
select is((select array[(deleted_at is not null)::text, (select count(*)::text from public.list_recipes i where i.list_id = l.id)] from public.lists l where l.id = pg_temp.id('ai')), array['true', '3'], 'it goes to Recently deleted with its recipes');

-- Lists off: nothing read or written, but the member's own `auto_add` still works.
update public.lists set auto_add = true where id = pg_temp.id('weeknight');
insert into public.ai_permissions (family_id, user_id, lists) select family_id, user_id, false from public.members where user_id = '00000000-0000-0000-0000-00000000114a' on conflict (user_id) do update set lists = false;
select pg_temp.login('00000000-0000-0000-0000-00000000114a', 'cocon_assistant', 'c114');
select is((select count(*)::int from public.list_recipes), 0, 'with Lists off an assistant reads no list''s recipes');
select throws_ok($$ select public.create_recipe_list('No', '{}', false) $$, '42501', null, 'nor makes one');
insert into public.recipes (family_id, name) values (public.my_family_id(), 'Pancakes');
select pg_temp.server();
select ok('Pancakes' = any (pg_temp.names('weeknight')), 'its new recipe still joins the family''s list');

select * from finish();
rollback;
