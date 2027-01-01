-- Spec 120: a shared list is added to another family's cocon and lives as long as its link (SC-001,
-- SC-002); movie and recipe lists are edited by link (SC-003); a recipe another family puts in one
-- stays theirs (SC-004, SC-005), and the family's Undo brings everything back (SC-006).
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
insert into ids values ('mia', '11111111-1111-4111-8111-111111111111'), ('tom', '22222222-2222-4222-8222-222222222222');


insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000120a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000120b', 'nina@example.com'),
  ('00000000-0000-0000-0000-00000000120c', 'paul@example.com'),
  ('00000000-0000-0000-0000-00000000120d', 'zoe@example.com');
create function pg_temp.gabriel() returns void language sql as $$ select pg_temp.login('00000000-0000-0000-0000-00000000120a') $$;
create function pg_temp.nina() returns void language sql as $$ select pg_temp.login('00000000-0000-0000-0000-00000000120b') $$;
create function pg_temp.paul() returns void language sql as $$ select pg_temp.login('00000000-0000-0000-0000-00000000120c') $$;
create function pg_temp.zoe() returns void language sql as $$ select pg_temp.login('00000000-0000-0000-0000-00000000120d') $$;
grant execute on function pg_temp.gabriel(), pg_temp.nina(), pg_temp.paul(), pg_temp.zoe() to public;
create function pg_temp.film(n integer) returns jsonb language sql as
$$ select jsonb_build_object('tmdb_id', n, 'kind', 'movie', 'title', 'Film ' || n, 'year', 2000, 'runtime_min', 90, 'seasons', null, 'genres', '["Comedy"]'::jsonb,
  'top_cast', '["Ann"]'::jsonb, 'director', 'Bo', 'overview', '', 'poster_path', null, 'trailer_youtube_key', null) $$;
grant execute on function pg_temp.film(integer) to public;
-- The names of what a list's page shows.
create function pg_temp.page(t text) returns text language sql as
$$ select string_agg(coalesce(x ->> 'name', x ->> 'title'), ',' order by coalesce(x ->> 'name', x ->> 'title'))
   from jsonb_array_elements((select coalesce(p -> 'recipes', p -> 'titles') from (select public.shared_list(pg_temp.token(t)) p) q)) x $$;
grant execute on function pg_temp.page(text) to public;

select pg_temp.gabriel();
select public.create_family('The Demanges', 'Gabriel Demange');
with x as (insert into public.recipes (name, serves) values ('Quiche', 4) returning id) insert into ids select 'quiche', id from x;
with x as (insert into public.recipes (name, serves) values ('Soup', 4) returning id) insert into ids select 'soup', id from x;
insert into ids select 'dinners', public.create_recipe_list('Dinners', array[pg_temp.id('quiche'), pg_temp.id('soup')], false);
with x as (insert into public.lists (type, name) values ('movie', 'Film night') returning id) insert into ids select 'films', id from x;
insert into ids select 'film1', public.add_list_title(pg_temp.id('films'), pg_temp.film(1));
with x as (insert into public.lists (type, name, body) values ('classic', 'Jobs', '- [ ] Tap') returning id) insert into ids select 'jobs', id from x;
insert into tokens select 'dinners', token from public.share_list(pg_temp.id('dinners'), 'none', null);
insert into tokens select 'films', token from public.share_list(pg_temp.id('films'), 'none', null);
insert into tokens select 'jobs', token from public.share_list(pg_temp.id('jobs'), 'week', now() + interval '7 days');
select pg_temp.nina();
select public.create_family('The Others', 'Nina Other');
with x as (insert into public.recipes (name, serves, description, photo_path) values ('Tagine', 6, 'Slow', null) returning id) insert into ids select 'tagine', id from x;
update public.recipes set photo_path = family_id || '/' || id || '/33333333-3333-4333-8333-333333333333.jpg' where id = pg_temp.id('tagine');
insert into public.recipe_ingredients (recipe_id, position, name) values (pg_temp.id('tagine'), 0, 'Lamb');
select pg_temp.paul();
select public.create_family('The Pauls', 'Paul');

-- --- Added to a cocon (FR-003, SC-001) ------------------------------------------------------------------------------
select pg_temp.gabriel();
select is(public.join_shared_list(pg_temp.token('dinners')) ->> 'status', 'own', 'the family''s own list opens as its own');
select pg_temp.login(null);
select throws_ok($$ select public.join_shared_list(pg_temp.token('dinners')) $$, '42501', null, 'not signed in');
select pg_temp.zoe();
select throws_ok($$ select public.join_shared_list(pg_temp.token('dinners')) $$, '42501', 'not_a_member', 'nor without a family');
select pg_temp.nina();
select throws_ok($$ select public.join_shared_list(repeat('a', 43)) $$, 'P0001', 'not_shared', 'nor a guessed link');
insert into ids select 'nina-dinners', (public.join_shared_list(pg_temp.token('dinners'), pg_temp.id('mia')) ->> 'id')::uuid;
insert into ids select 'nina-films', (public.join_shared_list(pg_temp.token('films')) ->> 'id')::uuid;
insert into ids select 'nina-jobs', (public.join_shared_list(pg_temp.token('jobs')) ->> 'id')::uuid;
select is((public.join_shared_list(pg_temp.token('dinners'), pg_temp.id('tom')) ->> 'id')::uuid, pg_temp.id('nina-dinners'), 'added once');
select results_eq($$ select type, name, shared_by, access, items, cardinality(ours) from public.joined_lists() order by type $$,
  $$ values ('classic', 'Jobs', '{Gabriel}'::text[], 'look', null::integer, 0), ('movie', 'Film night', '{Gabriel}', 'look', 1, 0), ('recipe', 'Dinners', '{Gabriel}', 'look', 2, 0) $$, 'every kind of list');
select is((select guest from public.joined_lists() where type = 'recipe'), pg_temp.id('mia'), 'who they were on the page');
select throws_ok($$ select * from public.joined_lists $$, '42501', null, 'whose list it is stays in the database');
select is((select count(*)::int from public.lists), 0, 'and the list itself is still closed to them');
select pg_temp.paul();
select is((select count(*)::int from public.joined_lists()), 0, 'another family sees none of it');
select public.leave_joined_list(pg_temp.id('nina-dinners'));
select pg_temp.nina();
select is((select count(*)::int from public.joined_lists()), 3, 'nor takes it away');

-- --- Just look (SC-003) -----------------------------------------------------------------------------------------------
select throws_ok($$ select public.lend_recipes(pg_temp.id('nina-dinners'), array[pg_temp.id('tagine')]) $$, 'P0001', 'read_only', 'Just look takes no recipe');
select pg_temp.server();
select throws_ok($$ select public.shared_list_title(pg_temp.token('films'), pg_temp.id('mia'), 'add', null, pg_temp.film(2)) $$, 'P0001', 'read_only', 'no title');
select throws_ok($$ select public.shared_list_title(pg_temp.token('films'), pg_temp.id('mia'), 'delete', pg_temp.id('film1')) $$, 'P0001', 'read_only', 'takes none out');
select throws_ok($$ select public.shared_list_recipe_out(pg_temp.token('dinners'), pg_temp.id('mia'), pg_temp.id('soup')) $$, 'P0001', 'read_only', 'nor a recipe');
select throws_ok($$ select public.shared_titles_call(pg_temp.token('films')) $$, 'P0001', 'read_only', 'and asks the film database nothing');

-- --- Movies (FR-002) --------------------------------------------------------------------------------------------------------
select pg_temp.gabriel();
select lives_ok($$ update public.list_share_links set access = 'edit' where list_id in (pg_temp.id('films'), pg_temp.id('dinners')) $$, 'Edit, for movies and recipes');
select pg_temp.nina();
select is((select count(*)::int from public.joined_lists() where access = 'edit'), 2, 'the lists added follow the choice');
select pg_temp.server();
select public.shared_list_opened(pg_temp.token('films'), pg_temp.id('mia'));
select is(public.shared_list(pg_temp.token('films')) ->> 'access', 'edit', 'the page knows');
select ok(public.shared_titles_call(pg_temp.token('films')), 'the film database answers');
select is(public.shared_list_title(pg_temp.token('films'), pg_temp.id('mia'), 'add', null, pg_temp.film(2)), '{"status": "ok", "first": true}', 'a guest adds a title');
select is(public.shared_list_title(pg_temp.token('films'), pg_temp.id('mia'), 'add', null, pg_temp.film(2)) ->> 'first', 'false', 'twice is once');
select is(pg_temp.page('films'), 'Film 1,Film 2', 'it is there');
select is(public.shared_list_title(pg_temp.token('films'), pg_temp.id('mia'), 'delete', pg_temp.id('film1')) ->> 'status', 'ok', 'and takes one out');
select is(public.shared_list_title(pg_temp.token('films'), pg_temp.id('tom'), 'restore', pg_temp.id('film1')) ->> 'status', 'gone', 'only who took it out puts it back');
select is(public.shared_list_title(pg_temp.token('films'), pg_temp.id('mia'), 'restore', pg_temp.id('film1')) ->> 'status', 'ok', 'as they do');
select public.shared_list_title(pg_temp.token('films'), pg_temp.id('mia'), 'delete', pg_temp.id('film1'));
select is(public.shared_list_title(pg_temp.token('films'), pg_temp.id('mia'), 'delete', pg_temp.id('soup')) ->> 'status', 'gone', 'nothing that isn''t on the list');
select throws_ok($$ select public.shared_list_title(pg_temp.token('dinners'), pg_temp.id('mia'), 'add', null, pg_temp.film(3)) $$, 'P0001', 'read_only', 'no title on a recipe list');
select pg_temp.gabriel();
select is((select source::text from public.list_titles where list_id = pg_temp.id('films') and tmdb_id = 2), 'link', 'it came through the link');
insert into ids select 'run', id from public.list_guest_edit(pg_temp.id('films'));
select is(public.undo_list_guest_edit(pg_temp.id('run')), 'ok', 'SC-006: the family undoes the run');
select results_eq($$ select title from public.list_titles where list_id = pg_temp.id('films') and deleted_at is null $$, $$ values ('Film 1') $$, 'what was there is back, what was added is gone');
select is((select count(*)::int from public.list_guest_edit(pg_temp.id('films'))), 0, 'once');

-- --- A recipe of theirs (FR-005, SC-004) -----------------------------------------------------------------------------------------
select pg_temp.nina();
select throws_ok($$ select public.lend_recipes(pg_temp.id('nina-films'), array[pg_temp.id('tagine')]) $$, 'P0001', 'read_only', 'only in a recipe list');
select is(public.lend_recipes(pg_temp.id('nina-dinners'), array[pg_temp.id('quiche')]) ->> 'added', '0', 'only recipes of their own');
select is(public.lend_recipes(pg_temp.id('nina-dinners'), array[pg_temp.id('tagine')]), '{"status": "ok", "added": 1}', 'Nina adds her tagine');
select is(public.lend_recipes(pg_temp.id('nina-dinners'), array[pg_temp.id('tagine')]) ->> 'added', '0', 'once');
select results_eq($$ select items, ours from public.joined_lists() where type = 'recipe' $$, $$ values (3, array[pg_temp.id('tagine')]) $$, 'her cocon knows it is in');
select pg_temp.paul();
select throws_ok($$ select public.lend_recipes(pg_temp.id('nina-dinners'), array[pg_temp.id('tagine')]) $$, 'P0001', 'not_shared', 'nobody uses another family''s list');
select pg_temp.gabriel();
insert into ids select 'copy', id from public.recipes where name = 'Tagine';
select results_eq($$ select followed_from, followed_maker, description from public.recipes where id = pg_temp.id('copy') $$, $$ values (pg_temp.id('tagine'), 'The Others', 'Slow') $$, 'Gabriel has it, from The Others');
select is((select count(*)::int from public.recipe_ingredients where recipe_id = pg_temp.id('copy')), 1, 'all of it');
select throws_ok($$ update public.recipes set name = 'Mine' where id = pg_temp.id('copy') $$, null, null, 'SC-004: it is not his to change');
select is((select name from public.recipes where id = pg_temp.id('copy')), 'Tagine', 'and it did not');
with x as (insert into public.lists (type, name) values ('recipe', 'Sundays') returning id) insert into ids select 'sundays', id from x;
select throws_ok($$ insert into public.list_recipes (list_id, recipe_id, lent) values (pg_temp.id('sundays'), pg_temp.id('copy'), true) $$, 'P0001', 'recipe_followed', 'nor to lend on');
insert into public.list_recipes (list_id, recipe_id, lent) values (pg_temp.id('sundays'), pg_temp.id('soup'), true);
select is((select lent from public.list_recipes where list_id = pg_temp.id('sundays')), false, 'a member''s own recipe is never lent');
select pg_temp.server();
select is(pg_temp.page('dinners'), 'Quiche,Soup,Tagine', 'the page shows it');
select is((select x ->> 'from' from jsonb_array_elements(public.shared_list(pg_temp.token('dinners')) -> 'recipes') x where x ->> 'name' = 'Tagine'), 'The Others', 'and whose it is');
select ok((select x ->> 'photo_from' like '%/' || pg_temp.id('tagine') || '/33333333-3333-4333-8333-333333333333.jpg' from jsonb_array_elements(public.shared_list(pg_temp.token('dinners')) -> 'recipes') x where x ->> 'name' = 'Tagine'), 'with its photo, where it is');
select is(public.shared_list_recipe(pg_temp.token('dinners'), pg_temp.id('copy')) #>> '{recipe,author_name}', 'The Others', 'the recipe page too');
select is(public.shared_list_recipe(pg_temp.token('dinners'), pg_temp.id('tagine')), null, 'never the original');
select is((select count(*)::int from public.followed_photos('00000000-0000-0000-0000-00000000120a', 'recipe-photos', array[pg_temp.id('copy')])), 1, 'the family sees its photo');
select is((select count(*)::int from public.followed_photos('00000000-0000-0000-0000-00000000120c', 'recipe-photos', array[pg_temp.id('copy')])), 0, 'another doesn''t');

-- Its maker changes it, deletes it, restores it (SC-005).
-- One transaction is one moment: the copy is made a little older, as it would be.
reset role;
select set_config('request.jwt.claims', '', true);
update public.recipes set followed_version = followed_version - interval '1 minute' where id = pg_temp.id('copy');
select pg_temp.nina();
update public.recipes set name = 'Lamb tagine' where id = pg_temp.id('tagine');
set constraints all immediate;
set constraints all deferred;
select pg_temp.gabriel();
select is((select name from public.recipes where id = pg_temp.id('copy')), 'Lamb tagine', 'SC-005: it follows its maker');
select pg_temp.nina();
update public.recipes set deleted_at = now() where id = pg_temp.id('tagine');
set constraints all immediate;
set constraints all deferred;
select pg_temp.server();
select is(pg_temp.page('dinners'), 'Quiche,Soup', 'deleted, it leaves');
select pg_temp.nina();
update public.recipes set deleted_at = null where id = pg_temp.id('tagine');
set constraints all immediate;
set constraints all deferred;
select pg_temp.server();
select is(pg_temp.page('dinners'), 'Lamb tagine,Quiche,Soup', 'restored, it is back');

-- The list deleted and restored.
select pg_temp.gabriel();
update public.lists set deleted_at = now() where id = pg_temp.id('dinners');
select is((select count(*)::int from public.recipes where id = pg_temp.id('copy') and deleted_at is null), 0, 'it goes with the list');
select pg_temp.nina();
select is((select count(*)::int from public.joined_lists() where type = 'recipe'), 0, 'which Nina doesn''t see meanwhile');
select pg_temp.gabriel();
update public.lists set deleted_at = null where id = pg_temp.id('dinners');
select results_eq($$ select deleted_at is null, followed_from from public.recipes where id = pg_temp.id('copy') $$, $$ values (true, pg_temp.id('tagine')) $$, 'and is back with it, still hers');

-- A deleted list's link is over (spec 106): a new one, added again.
delete from tokens where name = 'dinners';
insert into tokens select 'dinners', token from public.share_list(pg_temp.id('dinners'), 'none', null, p_access => 'edit');
select pg_temp.nina();
update ids set id = (public.join_shared_list(pg_temp.token('dinners')) ->> 'id')::uuid where name = 'nina-dinners';
select is((select ours from public.joined_lists() where type = 'recipe'), array[pg_temp.id('tagine')], 'her recipe is in it still');

-- --- Taken out (FR-002) ---------------------------------------------------------------------------------------------------------
select pg_temp.server();
select public.shared_list_recipe_out(pg_temp.token('dinners'), pg_temp.id('tom'), pg_temp.id('copy'));
select is(public.shared_list_recipe_out(pg_temp.token('dinners'), pg_temp.id('tom'), pg_temp.id('soup')) ->> 'status', 'ok', 'a guest takes two out');
select is(pg_temp.page('dinners'), 'Quiche', 'off the list');
select is(public.shared_list_recipe_out(pg_temp.token('dinners'), pg_temp.id('mia'), pg_temp.id('soup'), true) ->> 'status', 'gone', 'someone else can''t put it back');
select is(public.shared_list_recipe_out(pg_temp.token('dinners'), pg_temp.id('tom'), pg_temp.id('copy'), true) ->> 'status', 'ok', 'they can');
select is(pg_temp.page('dinners'), 'Lamb tagine,Quiche', 'it is back');
select public.shared_list_recipe_out(pg_temp.token('dinners'), pg_temp.id('tom'), pg_temp.id('copy'));
select pg_temp.gabriel();
select is((select count(*)::int from public.recipes where id = pg_temp.id('soup') and deleted_at is null), 1, 'the soup is still a recipe');
select pg_temp.nina();
select is((select count(*)::int from public.recipes where id = pg_temp.id('tagine') and deleted_at is null), 1, 'and so is Nina''s tagine');
select pg_temp.gabriel();
update public.recipes set name = 'Onion soup' where id = pg_temp.id('soup');
delete from ids where name = 'run';
insert into ids select 'run', id from public.list_guest_edit(pg_temp.id('dinners'));
select is(public.undo_list_guest_edit(pg_temp.id('run')), 'ok', 'SC-006: Undo');
select is((select string_agg(r.name, ',' order by r.name) from public.list_recipes i join public.recipes r on r.id = i.recipe_id where i.list_id = pg_temp.id('dinners') and r.deleted_at is null),
  'Lamb tagine,Onion soup,Quiche', 'brings both back');
select is((select lent from public.list_recipes where recipe_id = pg_temp.id('copy')), true, 'the tagine still hers');

-- Nina takes her own out, from her recipe's page.
select pg_temp.paul();
select is(public.take_back_recipe(pg_temp.id('nina-dinners'), pg_temp.id('tagine')) ->> 'status', 'gone', 'not anyone');
select pg_temp.nina();
select is(public.take_back_recipe(pg_temp.id('nina-dinners'), pg_temp.id('tagine')), '{"status": "ok"}', 'Nina takes it back');
select public.lend_recipes(pg_temp.id('nina-dinners'), array[pg_temp.id('tagine')]);

-- Gabriel takes it out himself.
select pg_temp.gabriel();
select public.change_list_recipes(pg_temp.id('dinners'), '{}', array[pg_temp.id('copy')]);
select is((select count(*)::int from public.recipes where id = pg_temp.id('copy') and deleted_at is null), 0, 'the family takes it out: its copy leaves');
select pg_temp.nina();
select public.lend_recipes(pg_temp.id('nina-dinners'), array[pg_temp.id('tagine')]);

-- Made public, the list never shows a recipe its maker only lent.
reset role;
select is((select count(*)::int from public._public_recipes(pg_temp.id('dinners')) x where x.recipe_id = pg_temp.id('copy')), 0, 'never shown to other families');

-- The maker's family goes.
delete from public.recipes where id = pg_temp.id('tagine');
select is((select count(*)::int from public.recipes where id = pg_temp.id('copy') and deleted_at is null), 0, 'deleted for good, it leaves');

-- --- Theirs to keep (security review) ---
insert into ids values ('pie', gen_random_uuid());
select pg_temp.nina();
insert into public.recipes (id, name, family_id) values (pg_temp.id('pie'), 'Pie', public.my_family_id());
select public.lend_recipes(pg_temp.id('nina-dinners'), array[pg_temp.id('pie')]);
reset role;
insert into ids select 'pie-copy', r.id from public.recipes r where r.followed_from = pg_temp.id('pie');
-- The list's family saved it, changed it, and took it off the list: its maker can't put that one back.
select public.save_public_recipe('00000000-0000-0000-0000-00000000120a', pg_temp.id('pie'), 'en');
update public.recipes set name = 'Our secret pie' where id = pg_temp.id('pie-copy');
delete from public.list_recipes where recipe_id = pg_temp.id('pie-copy');
select pg_temp.nina();
select is(public.lend_recipes(pg_temp.id('nina-dinners'), array[pg_temp.id('pie')]) ->> 'added', '1', 'lent again');
reset role;
select is((select count(*)::int from public.list_recipes where recipe_id = pg_temp.id('pie-copy')), 0, 'what the family saved and changed never comes back on by itself');
select is((select string_agg(r.name, ',') from public.list_recipes i join public.recipes r on r.id = i.recipe_id where i.list_id = pg_temp.id('dinners') and r.followed_from = pg_temp.id('pie')), 'Pie', 'a fresh copy does');
-- Back to Just look: what's lent still comes out, and nobody's told who did it.
delete from realtime.messages;
update public.list_share_links set access = 'look' where list_id = pg_temp.id('dinners') and stopped_at is null;
select is((select count(*)::int from realtime.messages m where m.payload ->> 'table' = 'joined_lists'), 1, 'FR-002: the cocon that added it hears its link changed');
delete from realtime.messages;
select pg_temp.nina();
select is(public.take_back_recipe(pg_temp.id('nina-dinners'), pg_temp.id('pie')) ->> 'status', 'ok', 'FR-005: taken back at any time');
reset role;
select is((select count(*)::int from public.list_recipes i join public.recipes r on r.id = i.recipe_id where r.followed_from = pg_temp.id('pie')), 0, 'it''s off the list');
select is((select count(*)::int from realtime.messages m where m.topic like '%' || (select l.family_id from public.lists l where l.id = pg_temp.id('dinners')) || '%'
  and m.payload::text like '%00000000-0000-0000-0000-00000000120b%'), 0, 'the list''s family isn''t sent who took it');
-- Left and added again, the cocon is the same guest.
create temp table was_guest as select guest from public.joined_lists where id = pg_temp.id('nina-dinners');
select pg_temp.nina();
select public.leave_joined_list(pg_temp.id('nina-dinners'));
select is((select count(*)::int from public.joined_lists() where type = 'recipe'), 0, 'left');
select is((public.join_shared_list(pg_temp.token('dinners')) ->> 'id')::uuid, pg_temp.id('nina-dinners'), 'added again');
reset role;
select is((select guest from public.joined_lists where id = pg_temp.id('nina-dinners')), (select guest from was_guest), 'what it took on the list is still its own');
-- The film database, 300 times an hour.
update public.list_share_writes set searches = 300, searches_start = now() where link_id = (select id from public.list_share_links where list_id = pg_temp.id('films'));
select is(public.shared_titles_call(pg_temp.token('films')), false, 'FR-007: no more this hour');

-- --- The end (SC-002) ----------------------------------------------------------------------------------------------------------------
select pg_temp.gabriel();
update public.list_share_links set access = 'look' where list_id = pg_temp.id('films');
select pg_temp.nina();
select is((select access from public.joined_lists() where type = 'movie'), 'look', 'SC-002: back to Just look at once');
select public.leave_joined_list(pg_temp.id('nina-films'));
select is((select count(*)::int from public.joined_lists() where type = 'movie'), 0, 'taken off the cocon');
select pg_temp.gabriel();
select public.stop_list_share(pg_temp.token('dinners'));
select pg_temp.nina();
select is((select count(*)::int from public.joined_lists() where type = 'recipe'), 0, 'SC-002: Stop sharing ends it');
select throws_ok($$ select public.lend_recipes(pg_temp.id('nina-dinners'), array[pg_temp.id('tagine')]) $$, 'P0001', 'not_shared', 'for writing too');
select is((select count(*)::int from public.joined_lists()), 1, 'a link with a time is still there');
reset role;
alter table public.list_share_links disable trigger user;
update public.list_share_links set expires_at = now() - interval '1 second' where list_id = pg_temp.id('jobs');
alter table public.list_share_links enable trigger user;
select pg_temp.nina();
select is((select count(*)::int from public.joined_lists()), 0, 'until its time is up');
reset role;
select * from finish();
rollback;
