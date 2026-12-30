-- Spec 115, part B: Public in Our Cocon. Which lists can be (SC-002), what being public does to the
-- link (FR-003), what the link's page says of the family (SC-001, NC-28), the ways back to private
-- (FR-004, SC-006), and the limits (FR-007).
begin;
select no_plan();

create function pg_temp.login(uid uuid, r text default 'authenticated') returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', uid, 'role', r, 'client_id', case r when 'cocon_assistant' then 'c-115b' end))::text, true);
  execute format('set local role %I', r);
end;
$$;
create function pg_temp.server() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;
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
-- A list's live link, read past the family's rules: these tests call it as others too.
create function pg_temp.token(l text) returns text language sql security definer as $$
  select token from public.list_share_links where list_id = (select id from ids where name = l) and stopped_at is null
$$;
grant execute on function pg_temp.token(text) to public;
create function pg_temp.keys(j jsonb) returns text language sql as $$ select string_agg(k, ',' order by k) from jsonb_object_keys(j) k $$;
grant execute on function pg_temp.keys(jsonb) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000115ba', 'maker@example.com'),
  ('00000000-0000-0000-0000-0000000115bb', 'nina@example.com');
select pg_temp.login('00000000-0000-0000-0000-0000000115ba');
select public.create_family('Secret surname', 'Gabriel');
insert into ids select 'fam_a', public.my_family_id();
select pg_temp.login('00000000-0000-0000-0000-0000000115bb');
select public.create_family('The Others', 'Nina');
insert into ids select 'fam_b', public.my_family_id();
delete from public.recipes where family_id = pg_temp.id('fam_b');

select pg_temp.login('00000000-0000-0000-0000-0000000115ba');
delete from public.recipes where family_id = pg_temp.id('fam_a');
insert into ids select n, gen_random_uuid() from unnest(array['leek', 'soup', 'pie']) n;
insert into public.recipes (id, family_id, name, serves, total_minutes, source_text, photo_path) values
  (pg_temp.id('leek'), pg_temp.id('fam_a'), 'Leek tart', 6, 70, 'From Grandma''s notebook', pg_temp.id('fam_a') || '/' || pg_temp.id('leek') || '/00000000-0000-4000-8000-000000000001.jpg'),
  (pg_temp.id('soup'), pg_temp.id('fam_a'), 'Soup', 4, 20, null, null),
  (pg_temp.id('pie'), pg_temp.id('fam_a'), 'Pie', 4, 30, null, null);
insert into ids select 'dinners', public.create_recipe_list('Weeknight dinners', array[pg_temp.id('leek'), pg_temp.id('soup')], false);
with x as (insert into public.lists (type, name, settings) values ('gift', 'Baby things', '{"gift_mode": false}') returning id) insert into ids select 'wish', id from x;
with x as (insert into public.lists (type, name, settings) values ('gift', 'Birthday', '{"gift_mode": true}') returning id) insert into ids select 'gifts', id from x;
with x as (insert into public.lists (type, name, body) values ('classic', 'Codes', '- [ ] Alarm') returning id) insert into ids select 'notes', id from x;
with x as (insert into public.lists (type, name) values ('movie', 'Fridays') returning id) insert into ids select 'films', id from x;
with x as (insert into public.lists (type, name, visibility) values ('movie', 'Mine alone', 'private') returning id) insert into ids select 'alone', id from x;
insert into public.gifts (family_id, list_id, name, note, most_wanted) select pg_temp.id('fam_a'), pg_temp.id('wish'), n, 'For our Léo', true from unnest(array['Lamp', 'Rug', 'Cot']) n;

-- --- Which lists (FR-002, SC-002) ---------------------------------------------------------------------------
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('notes')), 'P0001', 'list_not_found', 'Notes can''t be public (SC-002)');
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('gifts')), 'P0001', 'list_not_shareable', 'nor a wish list in Gift list mode (SC-002)');
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('alone')), 'P0001', 'list_not_shareable', 'nor an Only me list (NC-29)');
select pg_temp.login('00000000-0000-0000-0000-0000000115bb');
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('dinners')), 'P0001', 'list_not_found', 'nor another family''s');
select pg_temp.login('00000000-0000-0000-0000-0000000115ba', 'cocon_assistant');
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('dinners')), '42501', null, 'and assistants can''t');

-- --- Public, and its link (FR-003) -------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000115ba');
select is(pg_temp.token('dinners'), null, 'a list starts without a link');
select lives_ok(format('select public.set_list_public(%L, true, '' The Demange cocon '', ''Quick ones'', ''en'')', pg_temp.id('dinners')), 'a recipe list can be public');
select isnt(pg_temp.token('dinners'), null, 'which makes its link');
select results_eq(format('select can_edit, duration, expires_at is null, was_public from public.list_share_links where list_id = %L', pg_temp.id('dinners')), $$values (false, 'none', true, true)$$, 'view only, with no end');
select results_eq('select list_id, follows, listed from public.public_list_followers()', format('values (%L::uuid, 0, false)', pg_temp.id('dinners')), 'two recipes aren''t enough to be found yet (FR-007)');
insert into public.list_recipes (family_id, list_id, recipe_id) values (pg_temp.id('fam_a'), pg_temp.id('dinners'), pg_temp.id('pie'));
select is((select listed from public.public_list_followers()), true, 'three are');
update public.list_share_links set duration = '1h', expires_at = now() + interval '1 hour', can_edit = true where list_id = pg_temp.id('dinners');
select results_eq(format('select can_edit, duration, expires_at is null from public.list_share_links where list_id = %L', pg_temp.id('dinners')), $$values (false, 'none', true)$$, 'and its link takes no end and no editing while it''s public');
select throws_ok(format('update public.list_share_links set was_public = false where list_id = %L', pg_temp.id('dinners')), '42501', null, 'nor can a member unmark it');
-- A link that was there: the same one, without its end.
select lives_ok(format('select * from public.share_list(%L, ''1h'', now() + interval ''1 hour'', false)', pg_temp.id('wish')), 'a wish list shared for an hour');
create temp table before_link as select pg_temp.token('wish') as token;
select lives_ok(format('select public.set_list_public(%L, true, ''The Demange cocon'')', pg_temp.id('wish')), 'then made public');
select is(pg_temp.token('wish'), (select token from before_link), 'keeps the link people have');
select is((select expires_at from public.list_share_links where list_id = pg_temp.id('wish')), null, 'which has no end any more');

-- --- Its page (SC-001, NC-28) ---------------------------------------------------------------------------------------
select pg_temp.server();
select is(public.shared_list(pg_temp.token('dinners')) -> 'shared_by', '["The Demange cocon"]', 'a public list''s page is shared by its Shown as');
select is(public.shared_list(pg_temp.token('dinners')) -> 'public', 'true', 'and says it''s public, for its photos');
select ok((public.shared_list(pg_temp.token('dinners')) - 'photo_prefix')::text !~* 'Gabriel|Secret surname', 'without a first name or the family''s');
select ok(public.shared_list(pg_temp.token('wish'))::text !~* 'Gabriel|Secret surname|Léo', 'nor a wish list''s, with no note');
select is(public.shared_list(pg_temp.token('wish')) #> '{gifts,0,most_wanted}', 'false', 'or most wanted');
select is(public.shared_list_recipe(pg_temp.token('dinners'), pg_temp.id('leek')) #>> '{recipe,shared_by}', 'The Demange cocon', 'one recipe is its Shown as''s too');
select is(public.shared_list_recipe(pg_temp.token('dinners'), pg_temp.id('leek')) #>> '{recipe,source_text}', 'From Grandma''s notebook', 'with its source line');
select ok((public.shared_list_recipe(pg_temp.token('dinners'), pg_temp.id('leek')) -> 'recipe')::text !~* 'Gabriel|Secret surname', 'and no name');

-- --- Films: watched stays in the family ------------------------------------------------------------------------------
insert into public.list_titles (family_id, list_id, tmdb_id, kind, title, verified) select pg_temp.id('fam_a'), pg_temp.id('films'), n, 'movie', 'Film ' || n, n < 6 from generate_series(1, 6) n;
insert into public.title_watches (family_id, tmdb_id, kind, watched_on, who) select pg_temp.id('fam_a'), 1, 'movie', current_date, array[m.id] from public.members m where m.family_id = pg_temp.id('fam_a');
select pg_temp.login('00000000-0000-0000-0000-0000000115ba');
select lives_ok(format('select * from public.share_list(%L, ''none'', null, false)', pg_temp.id('films')), 'a movie list shared by link');
select pg_temp.server();
select is((select count(*)::int from jsonb_array_elements(public.shared_list(pg_temp.token('films')) -> 'titles') t where (t ->> 'watched')::boolean), 1, 'shows what the family watched');
select pg_temp.login('00000000-0000-0000-0000-0000000115ba');
select lives_ok(format('select public.set_list_public(%L, true, ''Film fans'', null, ''en'')', pg_temp.id('films')), 'made public');
select pg_temp.server();
select is((select count(*)::int from jsonb_array_elements(public.shared_list(pg_temp.token('films')) -> 'titles') t where (t ->> 'watched')::boolean), 0, 'it doesn''t');
select is(jsonb_array_length(public.shared_list(pg_temp.token('films')) -> 'titles'), 5, 'nor a title the film database hasn''t confirmed');

-- --- Followers, and private again (FR-004, SC-006) -------------------------------------------------------------------
insert into ids select 'b_dinners', public.save_source_list('00000000-0000-0000-0000-0000000115bb', 'follow', 'cocon', pg_temp.id('dinners')::text, 'en');
insert into ids select 'b_wish', public.save_source_list('00000000-0000-0000-0000-0000000115bb', 'follow', 'cocon', pg_temp.id('wish')::text, 'en');
select pg_temp.commits();
select pg_temp.login('00000000-0000-0000-0000-0000000115bb');
insert into ids select 'b_leek', id from public.recipes where family_id = pg_temp.id('fam_b') and name = 'Leek tart';
select results_eq(format('select name, token from public.followed_recipe_link(%L)', pg_temp.id('b_leek')), format('values (''Weeknight dinners'', %L)', pg_temp.token('dinners')), 'Share on a followed recipe sends its maker''s public link');
select is_empty(format('select * from public.followed_recipe_link(%L)', pg_temp.id('leek')), 'not by the maker''s recipe');
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('b_dinners')), 'P0001', 'list_not_found', 'a followed list can''t be made public (SC-002)');
select pg_temp.login('00000000-0000-0000-0000-0000000115ba');
select is_empty(format('select * from public.followed_recipe_link(%L)', pg_temp.id('b_leek')), 'nor by another family');
select is((select follows from public.public_list_followers() where list_id = pg_temp.id('dinners')), 1, 'its maker sees how many follow');
select lives_ok(format('select public.set_list_public(%L, false)', pg_temp.id('dinners')), 'Only with the link');
select pg_temp.commits();
select isnt(pg_temp.token('dinners'), null, 'keeps the link');
select pg_temp.server();
select is(public.shared_list(pg_temp.token('dinners')) -> 'shared_by', '["The Demange cocon"]', 'which still names nobody: followers may have sent it on (NC-28)');
select pg_temp.login('00000000-0000-0000-0000-0000000115bb');
select is((select follows_source from public.lists where id = pg_temp.id('b_dinners')), null, 'the follower''s list is theirs');
select is((select count(*)::int from public.list_recipes i join public.recipes r on r.id = i.recipe_id where i.list_id = pg_temp.id('b_dinners') and r.deleted_at is null and r.followed_from is null), 3, 'with its three recipes, unlinked (SC-006)');
select is_empty(format('select * from public.followed_recipe_link(%L)', pg_temp.id('b_leek')), 'and no link to give any more');

select pg_temp.login('00000000-0000-0000-0000-0000000115ba');
select is(public.stop_list_share(pg_temp.token('films')), true, 'Stop sharing a public list');
select is(pg_temp.token('films'), null, 'ends its link');
select is((select public from public.lists where id = pg_temp.id('films')), false, 'and makes it private');

-- Gift list mode shows a date, ways to pay and an address: the link that was public ends.
select lives_ok(format('update public.lists set settings = settings || ''{"gift_mode": true}'' where id = %L', pg_temp.id('wish')), 'Gift list mode on a public wish list');
select pg_temp.commits();
select is((select public from public.lists where id = pg_temp.id('wish')), false, 'makes it private (FR-004)');
select is(pg_temp.token('wish'), null, 'and stops its link');
select pg_temp.login('00000000-0000-0000-0000-0000000115bb');
select is((select follows_source from public.lists where id = pg_temp.id('b_wish')), null, 'its follower keeps a copy');
select is((select count(*)::int from public.gifts where list_id = pg_temp.id('b_wish') and deleted_at is null), 3, 'with its items');

-- Only me does the same, and a link on it opens nothing.
select pg_temp.login('00000000-0000-0000-0000-0000000115ba');
select lives_ok(format('select public.set_list_public(%L, true, ''Film fans'')', pg_temp.id('films')), 'public again');
update public.lists set visibility = 'private' where id = pg_temp.id('films');
select is((select public from public.lists where id = pg_temp.id('films')), false, 'Only me makes a list private (NC-29)');
select pg_temp.server();
select is(public.shared_list(pg_temp.token('films')), null, 'and its link shows nothing');

-- An Only me list that was public before this migration: private again, its link stops for good.
select public._act_as(null);
update public.lists set public = true, public_name = 'Us' where id = pg_temp.id('alone');
select public._public_list_link(pg_temp.id('alone'));
select isnt(public.shared_list(pg_temp.token('alone')), null, 'an old public Only me list opens by its link');
select pg_temp.login('00000000-0000-0000-0000-0000000115ba');
select public.set_list_public(pg_temp.id('alone'), false);
select is(pg_temp.token('alone'), null, 'made private, its link stops');
update public.lists set visibility = 'family' where id = pg_temp.id('alone');
select is(pg_temp.token('alone'), null, 'and doesn''t come back when the list becomes the family''s');

-- --- Limits and words (FR-007, NC-30) ------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000115ba');
update public.recipes set name = 'Shit pie' where id = pg_temp.id('pie');
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('dinners')), 'P0001', 'blocked_words', 'a recipe with a blocked word');
create function pg_temp.refused(l uuid, n text) returns text language plpgsql as $$
declare d text;
begin
  perform public.set_list_public(l, true, n);
  return null;
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return d;
end;
$$;
select is(pg_temp.refused(pg_temp.id('dinners'), 'Us'), 'Shit pie', 'is named, for the family to change it');
select is(pg_temp.refused(pg_temp.id('dinners'), 'Shit family'), 'Shit family', 'and so is Shown as');
update public.recipes set name = 'Pie' where id = pg_temp.id('pie');
select lives_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('dinners')), 'other words are fine');
select lives_ok(format('update public.recipes set name = ''Shit pie'' where id = %L', pg_temp.id('pie')), 'later, a recipe can still be saved');
select pg_temp.server();
select is(jsonb_array_length(public.shared_list(pg_temp.token('dinners')) -> 'recipes'), 2, 'it''s only left out of what others see (NC-30)');
select is(public.shared_list_recipe(pg_temp.token('dinners'), pg_temp.id('pie')), null, 'and doesn''t open');

select pg_temp.login('00000000-0000-0000-0000-0000000115ba');
insert into public.lists (type, name, settings) select 'gift', 'Wishes ' || n, '{"gift_mode": false}' from generate_series(1, 20) n;
select lives_ok($$select public.set_list_public(id, true, 'Us') from (select id from public.lists where name like 'Wishes %' order by name limit 19) x$$, '20 public lists, all kinds together');
select throws_ok($$select public.set_list_public(id, true, 'Us') from public.lists l where l.name like 'Wishes %' and not l.public$$, 'P0001', 'too_many_public', 'and no more');

-- --- Taken down (docs/operations.md) --------------------------------------------------------------------------------------
select pg_temp.server();
update public.lists set public_blocked_at = now() where id = pg_temp.id('dinners');
select is((select public from public.lists where id = pg_temp.id('dinners')), false, 'a list we take down isn''t public');
select is(pg_temp.token('dinners'), null, 'and its page is gone');

select * from finish();
rollback;
