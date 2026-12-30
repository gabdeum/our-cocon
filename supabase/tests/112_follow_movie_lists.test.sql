-- Spec 112: public movie lists and following them. What another family reads of a public list (SC-002,
-- SC-005), a followed list closed to members and assistants but open to watches (SC-003), followers
-- kept up to date and left with their own copy (SC-004), the word filter, the limits, and who may
-- call the server's functions.
begin;
select plan(83);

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
create function pg_temp.assistant(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'cocon_assistant', 'client_id', 'c-112')::text, true);
  set local role cocon_assistant;
end;
$$;
create function pg_temp.server() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;
grant execute on function pg_temp.login(uuid), pg_temp.server(), pg_temp.assistant(uuid) to public;
create temp table ids (name text primary key, id uuid);
create temp table tokens (name text primary key, token text);
grant all on ids, tokens to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
-- A title's details as the film database answers them.
create function pg_temp.film(n integer, t text default null) returns jsonb language sql as $$
  select jsonb_build_object('tmdb_id', n, 'kind', 'movie', 'title', coalesce(t, 'Film ' || n), 'year', 2000, 'runtime_min', 90, 'seasons', null,
    'genres', '["Family"]'::jsonb, 'top_cast', '["Someone"]'::jsonb, 'director', 'A Director', 'overview', 'About film ' || n, 'poster_path', '/p' || n || '.jpg', 'trailer_youtube_key', null)
$$;
create function pg_temp.names(l uuid) returns text language sql as $$
  select string_agg(title, ',' order by created_at desc, id) from public.list_titles where list_id = l and deleted_at is null
$$;
-- The same as a set: in one transaction, titles of different syncs share their time.
create function pg_temp.films(l uuid) returns text language sql as $$
  select string_agg(title, ',' order by title) from public.list_titles where list_id = l and deleted_at is null
$$;
grant execute on function pg_temp.films(uuid), pg_temp.id(text), pg_temp.film(integer, text), pg_temp.names(uuid) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000112a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000112b', 'nina@example.com'),
  ('00000000-0000-0000-0000-00000000112c', 'olga@example.com'),
  ('00000000-0000-0000-0000-00000000112d', 'eva@example.com');
insert into public.title_cache (key, body) select 'movie:' || n || ':en', pg_temp.film(n) from generate_series(1, 30) n;

select pg_temp.login('00000000-0000-0000-0000-00000000112a');
select public.create_family('The Demanges', 'Gabriel');
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000112d');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');
select pg_temp.login('00000000-0000-0000-0000-00000000112b');
select public.create_family('The Others', 'Nina');
select pg_temp.login('00000000-0000-0000-0000-00000000112c');
select public.create_family('The Third', 'Olga');

-- --- Making a list public (FR-011, FR-012) ---------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000112a');
with x as (insert into public.lists (type, name) values ('movie', 'Friday film club') returning id) insert into ids select 'club', id from x;
with x as (insert into public.lists (type, name) values ('classic', 'Jobs') returning id) insert into ids select 'jobs', id from x;
with x as (insert into public.lists (type, name, visibility) values ('movie', 'Mine', 'private') returning id) insert into ids select 'mine', id from x;
select public.add_list_title(pg_temp.id('club'), pg_temp.film(n)) from generate_series(1, 4) n;
select throws_ok(format('update public.lists set public = true where id = %L', pg_temp.id('club')), '42501', null, 'a member can''t set public directly');
select throws_ok(format('update public.lists set follows_ref = ''1'', follows_source = ''trakt'' where id = %L', pg_temp.id('club')), '42501', null, 'or link a list');
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('jobs')), 'P0001', 'list_not_found', 'only a movie list goes public');
select throws_ok(format('select public.set_list_public(%L, true, ''The  SHÍT club'')', pg_temp.id('club')), 'P0001', 'blocked_words', 'a blocked word in Shown as, whatever its case or accents');
select throws_ok(format('select public.set_list_public(%L, true, ''Us'', ''Que des putes'')', pg_temp.id('club')), 'P0001', 'blocked_words', 'in the line, in French');
select lives_ok(format('select public.set_list_public(%L, true, ''The Demange cocon'', ''Moby Dick, film noir, cine negro'')', pg_temp.id('club')), 'ordinary words pass');
select throws_ok(format('update public.lists set name = ''Mierda'' where id = %L', pg_temp.id('club')), 'P0001', 'blocked_words', 'a public list can''t be renamed to one, in Spanish');
select pg_temp.login('00000000-0000-0000-0000-00000000112d');
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('mine')), 'P0001', 'list_not_found', 'someone else''s Only me list isn''t theirs to share');
select pg_temp.login('00000000-0000-0000-0000-00000000112b');
select throws_ok(format('select public.set_list_public(%L, false)', pg_temp.id('club')), 'P0001', 'list_not_found', 'nor another family''s');

-- --- Finding and reading (SC-002, SC-005) ----------------------------------------------------------
select is(jsonb_array_length(public.find_public_lists()), 0, 'with 4 titles it never shows (SC-005)');
select pg_temp.login('00000000-0000-0000-0000-00000000112a');
select public.add_list_title(pg_temp.id('club'), pg_temp.film(5));
select public.mark_title_watched(1, 'movie');
select is(jsonb_array_length(public.find_public_lists()), 0, 'our own is left out');
select pg_temp.login('00000000-0000-0000-0000-00000000112b');
select is(jsonb_array_length(public.find_public_lists()), 1, 'with 5 it does');
select is((select array_agg(k order by k) from jsonb_object_keys(public.public_list(pg_temp.id('club'))) k),
  array['about', 'count', 'follows', 'items', 'likes', 'maker', 'name', 'photos', 'posters', 'ref', 'source', 'type', 'updated_at'], 'a public list gives these fields and no others (SC-002)');
select is((select array_agg(k order by k) from jsonb_object_keys(public.public_list(pg_temp.id('club')) -> 'items' -> 0) k),
  array['director', 'genres', 'kind', 'overview', 'poster_path', 'runtime_min', 'seasons', 'title', 'tmdb_id', 'top_cast', 'trailer_youtube_key', 'year'], 'its titles: the film''s details, no watch, no added_by (SC-002)');
select ok(public.public_list(pg_temp.id('club'))::text !~ '112a|Gabriel', 'no member''s name or id anywhere (SC-002)');
select is((select count(*)::int from public.lists where id = pg_temp.id('club')), 0, 'the list''s row stays closed (SC-002)');
select is((select count(*)::int from public.list_titles), 0, 'and its titles'' rows (SC-002)');
select is((select count(*)::int from public.title_watches), 0, 'and its watches (SC-002)');
select is(public.public_list(pg_temp.id('mine')), null, 'a list that isn''t public reads as nothing');
select is(jsonb_array_length(public.find_public_lists(array['FRIDAY', 'club'])), 1, 'a search finds it by its words');
select is(jsonb_array_length(public.find_public_lists(array['friday', 'ghibli'])), 0, 'every word');
select is(jsonb_array_length(public.find_public_lists(null, array['noel', 'club'])), 1, 'a season by any of its terms');
select is(jsonb_array_length(public.find_public_lists(null, array['lub'])), 0, 'as whole words');
select pg_temp.login(null);
select throws_ok('select public.find_public_lists()', '42501', null, 'signed out finds nothing');
select throws_ok(format('select public.public_list(%L)', pg_temp.id('club')), '42501', null, 'and reads nothing');
select pg_temp.assistant('00000000-0000-0000-0000-00000000112b');
select throws_ok('select public.find_public_lists()', '42501', null, 'assistants don''t browse (NC-25)');

-- --- Only the film database's words are public -----------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000112a');
select public.add_list_title(pg_temp.id('club'), pg_temp.film(6, 'Call me on 555-1234'));
select pg_temp.login('00000000-0000-0000-0000-00000000112b');
select ok(public.public_list(pg_temp.id('club'))::text !~ '555-1234', 'a title a member made up isn''t shown to others');
select pg_temp.server();
select is((select count(*)::int from public.unverified_titles(pg_temp.id('club'))), 1, 'it waits for the film database');
select public.verify_titles(pg_temp.id('club'), jsonb_build_array(pg_temp.film(6)));
select ok(public._public_titles(pg_temp.id('club')) @> '[{"title": "Film 6"}]', 'and then shows with its details');

-- --- Following (FR-006, SC-003) ------------------------------------------------------------------------
insert into ids select 'nina_follow', public.save_source_list('00000000-0000-0000-0000-00000000112b', 'follow', 'cocon', pg_temp.id('club')::text, 'en');
insert into ids select 'olga_follow', public.save_source_list('00000000-0000-0000-0000-00000000112c', 'follow', 'cocon', pg_temp.id('club')::text, 'en');
select is(public.save_source_list('00000000-0000-0000-0000-00000000112b', 'follow', 'cocon', pg_temp.id('club')::text, 'en'), pg_temp.id('nina_follow'), 'following again gives the same list');
select is(public.save_source_list('00000000-0000-0000-0000-00000000112a', 'follow', 'cocon', pg_temp.id('club')::text, 'en'), null, 'a family doesn''t follow its own');
select is((select (name, visibility, follows_maker, created_by)::text from public.lists where id = pg_temp.id('nina_follow')),
  '("Friday film club",family,"The Demange cocon",00000000-0000-0000-0000-00000000112b)', 'the follower''s list: the maker''s name for it, theirs to see');
select is(pg_temp.names(pg_temp.id('nina_follow')), pg_temp.names(pg_temp.id('club')), 'with the same titles in the same order');
select is((select count(*)::int from public.list_titles where list_id = pg_temp.id('nina_follow') and (created_by is not null or updated_by is not null or new_at is not null)), 0, 'added by nobody, none of them new');
select pg_temp.login('00000000-0000-0000-0000-00000000112a');
select is((select follows from public.public_list_followers() where list_id = pg_temp.id('club')), 2, '2 families follow it');

select pg_temp.login('00000000-0000-0000-0000-00000000112b');
insert into ids select 'nina_title', id from public.list_titles where list_id = pg_temp.id('nina_follow') and tmdb_id = 2;
select throws_ok(format('select public.add_list_title(%L, %L)', pg_temp.id('nina_follow'), pg_temp.film(9)), 'P0001', 'list_followed', 'a member can''t add a title (SC-003)');
select throws_ok(format('update public.list_titles set title = ''Mine'' where id = %L', pg_temp.id('nina_title')), 'P0001', 'list_followed', 'edit one (SC-003)');
select throws_ok(format('update public.list_titles set deleted_at = now() where id = %L', pg_temp.id('nina_title')), 'P0001', 'list_followed', 'or remove one (SC-003)');
select throws_ok(format('update public.lists set name = ''Mine'' where id = %L', pg_temp.id('nina_follow')), 'P0001', 'list_followed', 'or rename the list');
select lives_ok(format('update public.lists set visibility = ''private'' where id = %L', pg_temp.id('nina_follow')), 'who sees it is theirs to choose');
select is(public.mark_title_watched(2, 'movie'), 'added', 'and a watch is logged (SC-003)');
select throws_ok(format('insert into public.list_share_links (list_id) values (%L)', pg_temp.id('nina_follow')), 'P0001', null, 'a followed list has no share link');
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('nina_follow')), 'P0001', 'list_not_found', 'and doesn''t go public');
select pg_temp.assistant('00000000-0000-0000-0000-00000000112b');
select throws_ok(format('select public.add_list_title(%L, %L)', pg_temp.id('nina_follow'), pg_temp.film(9)), 'P0001', 'list_followed', 'an assistant can''t add a title either (NC-25)');
select is(public.mark_title_watched(3, 'movie'), 'added', 'but logs a watch');

-- --- Kept up to date (FR-011) ---------------------------------------------------------------------------
select pg_temp.server();
delete from public.activity;
select pg_temp.assistant('00000000-0000-0000-0000-00000000112a');
select public.add_list_title(pg_temp.id('club'), pg_temp.film(7));
update public.list_titles set deleted_at = now() where list_id = pg_temp.id('club') and tmdb_id = 2;
select pg_temp.login('00000000-0000-0000-0000-00000000112a');
update public.lists set name = 'Saturday film club' where id = pg_temp.id('club');
select pg_temp.server();
select is(pg_temp.films(pg_temp.id('olga_follow')), pg_temp.films(pg_temp.id('club')), 'a title added and one removed reach a follower at once');
select is((select count(*)::int from public.list_titles where list_id = pg_temp.id('olga_follow') and new_at is not null and deleted_at is null), 1, 'the added one is new');
select is((select name from public.lists where id = pg_temp.id('olga_follow')), 'Saturday film club', 'and the new name');
select is((select count(*)::int from public.list_titles where list_id in (pg_temp.id('olga_follow'), pg_temp.id('nina_follow')) and (created_by, updated_by, deleted_by) is distinct from (null::uuid, null::uuid, null::uuid)), 0, 'with no trace of who did it');
select is((select count(*)::int from public.activity where family_id <> (select family_id from public.lists where id = pg_temp.id('club'))), 0, 'nothing in the followers'' activity');
select is((select count(*)::int from public.title_watches where tmdb_id = 2 and family_id = (select family_id from public.lists where id = pg_temp.id('nina_follow'))), 1, 'a watch of a removed title stays');
select is((select auth.uid()), null, 'and the request is still who it was');

-- A read-only family's list waits, without stopping the maker.
update public.families set free_from = now() - interval '40 days' where id = (select family_id from public.lists where id = pg_temp.id('olga_follow'));
select is((select state from public.family_access((select family_id from public.lists where id = pg_temp.id('olga_follow')))), 'read_only', 'Olga''s family is read-only');
select pg_temp.login('00000000-0000-0000-0000-00000000112a');
select lives_ok(format('select public.add_list_title(%L, %L)', pg_temp.id('club'), pg_temp.film(8)), 'the maker still adds');
select pg_temp.server();
select is((select count(*)::int from public.list_titles where list_id = pg_temp.id('olga_follow') and tmdb_id = 8), 0, 'the read-only list waits');
select is((select count(*)::int from public.list_titles where list_id = pg_temp.id('nina_follow') and tmdb_id = 8), 1, 'the others don''t');

-- --- No longer shared (SC-004) -------------------------------------------------------------------------
-- In one transaction every change has the same time: Olga's last sync was before the title added since.
update public.lists set synced_at = now() - interval '1 day' where id = pg_temp.id('olga_follow');
select pg_temp.login('00000000-0000-0000-0000-00000000112a');
select public.set_list_public(pg_temp.id('club'), false);
select pg_temp.server();
select is((select count(*)::int from public.lists where id in (pg_temp.id('nina_follow'), pg_temp.id('olga_follow')) and follows_source is null and follow_ended_at is not null), 2, 'made private: every follower''s list is unlinked (SC-004)');
select is(pg_temp.films(pg_temp.id('olga_follow')), pg_temp.films(pg_temp.id('club')), 'with the same titles, the read-only family''s too (SC-004)');
select pg_temp.login('00000000-0000-0000-0000-00000000112b');
select is(public.take_follow_ended(pg_temp.id('nina_follow')), true, 'they''re told once');
select is(public.take_follow_ended(pg_temp.id('nina_follow')), false, 'and not again');
select lives_ok(format('select public.add_list_title(%L, %L)', pg_temp.id('nina_follow'), pg_temp.film(9)), 'and it''s theirs to change');

-- Deleted: the same, and Undo doesn't make it public again (NC-18).
select pg_temp.login('00000000-0000-0000-0000-00000000112a');
select public.set_list_public(pg_temp.id('club'), true, 'The Demange cocon');
select pg_temp.server();
insert into ids select 'nina_again', public.save_source_list('00000000-0000-0000-0000-00000000112b', 'follow', 'cocon', pg_temp.id('club')::text, 'en');
insert into ids select 'nina_copy', public.save_source_list('00000000-0000-0000-0000-00000000112b', 'copy', 'cocon', pg_temp.id('club')::text, 'en');
select is((select (follows_source, (select count(*) from public.list_titles t where t.list_id = l.id and t.created_by = l.created_by))::text from public.lists l where id = pg_temp.id('nina_copy')), '(,7)', 'a copy has no link, its titles added by whoever copied it (FR-010)');
select pg_temp.login('00000000-0000-0000-0000-00000000112a');
update public.lists set deleted_at = now() where id = pg_temp.id('club');
update public.lists set deleted_at = null where id = pg_temp.id('club');
select pg_temp.server();
select is((select public from public.lists where id = pg_temp.id('club')), false, 'restored, it isn''t public (NC-18)');
select is((select follows_source from public.lists where id = pg_temp.id('nina_again')), null, 'deleting it unlinked its follower (SC-004)');

-- Nobody waits behind a list, or a title, that fails.
insert into public.lists (family_id, type, name, follows_source, follows_ref, synced_at)
select family_id, 'movie', 'T' || r, 'trakt', r, now() - interval '3 days' - (r || ' hours')::interval
from public.lists, unnest(array['901', '902']) r where id = pg_temp.id('nina_again');
select is((select array_agg(ref) from public.trakt_follows_due(9)), array['902', '901'], 'the longest waiting syncs first');
select public.trakt_sync_failed('902', 'en');
select is((select array_agg(ref) from public.trakt_follows_due(9)), array['901'], 'one that failed is left for the next night');
update public.lists set sync_failed_at = now() - interval '21 hours' where follows_ref = '902';
select is((select array_agg(ref) from public.trakt_follows_due(9)), array['901', '902'], 'and then goes behind the others');
select pg_temp.login('00000000-0000-0000-0000-00000000112a');
select public.set_list_public(pg_temp.id('club'), true, 'The Demange cocon');
select public.add_list_title(pg_temp.id('club'), pg_temp.film(77, 'Made up'));
select pg_temp.server();
select public.verify_titles(pg_temp.id('club'), '[]', '[{"tmdb_id": 77, "kind": "movie"}]');
select is((select count(*)::int from public.unverified_titles()), 0, 'a title the film database doesn''t have isn''t asked again');
-- A follower left behind catches up when the list is opened.
insert into ids select 'nina_late', public.save_source_list('00000000-0000-0000-0000-00000000112b', 'follow', 'cocon', pg_temp.id('club')::text, 'en');
update public.lists set synced_at = now() - interval '1 day' where id = pg_temp.id('nina_late');
update public.list_titles set deleted_at = now() where list_id = pg_temp.id('nina_late') and tmdb_id = 1;
select public.sync_cocon_follow(pg_temp.id('nina_late'));
select is(pg_temp.films(pg_temp.id('nina_late')) like '%Film 1,%', true, 'a list left behind catches up when it''s opened');
select is(public.blocked_texts(array['sh' || U&'\200B' || 'it', U&'\FF33\FF28\FF29\FF34', 'shiitake']), array[true, true, false], 'invisible and look-alike letters don''t hide a blocked word');
select pg_temp.login('00000000-0000-0000-0000-00000000112b');
select is(jsonb_array_length(public.find_public_lists(array_fill('film'::text, array[11]))), 0, 'a search too long finds nothing');
select is((public.list_sources_call('follow') ->> 'allowed')::boolean, true, 'a follow is allowed');
select pg_temp.server();
select is((select calls from public.title_calls where user_id = '00000000-0000-0000-0000-00000000112b'), 15, 'and counts for 15 of the 300 calls');

-- Taken down by hand (NC-14).
select pg_temp.server();
update public.lists set public_blocked_at = now() where id = pg_temp.id('club');
select pg_temp.login('00000000-0000-0000-0000-00000000112a');
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('club')), 'P0001', 'list_blocked', 'a list taken down stays down');

-- --- Trakt (FR-002, FR-006), Unfollow and Make it ours --------------------------------------------------------
select pg_temp.server();
insert into ids select 'trakt', public.save_source_list('00000000-0000-0000-0000-00000000112b', 'follow', 'trakt', '42', 'fr', 'Christmas', 'holly', jsonb_build_array(pg_temp.film(11), pg_temp.film(12), pg_temp.film(11)));
select is(pg_temp.names(pg_temp.id('trakt')), 'Film 11,Film 12', 'a Trakt list in its maker''s order, each title once');
select public.sync_trakt_followers('42', 'fr', 'Christmas!', 'holly', jsonb_build_array(pg_temp.film(12), pg_temp.film(13)));
select is(pg_temp.films(pg_temp.id('trakt')), 'Film 12,Film 13', 'a sync brings the new one and takes the removed one');
select pg_temp.login('00000000-0000-0000-0000-00000000112b');
update public.lists set deleted_at = now() where id = pg_temp.id('trakt');
select pg_temp.server();
select is(public.save_source_list('00000000-0000-0000-0000-00000000112b', 'follow', 'trakt', '42', 'fr', 'Christmas!', 'holly', jsonb_build_array(pg_temp.film(12))), pg_temp.id('trakt'), 'following again after Unfollow brings the same list back');
select pg_temp.login('00000000-0000-0000-0000-00000000112b');
select public.make_list_ours(pg_temp.id('trakt'));
select lives_ok(format('update public.lists set name = ''Our Christmas'' where id = %L', pg_temp.id('trakt')), 'Make it ours: theirs to change (FR-010)');

-- --- Limits and who may call what -------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000112a');
with x as (insert into public.lists (type, name) select 'movie', 'Many ' || n from generate_series(1, 21) n returning id, name) insert into ids select name, id from x;
select public.set_list_public(pg_temp.id('Many ' || n), true, 'Us') from generate_series(1, 20) n;
select throws_ok(format('select public.set_list_public(%L, true, ''Us'')', pg_temp.id('Many 21')), 'P0001', 'too_many_public', '20 public lists a family (FR-012)');
select pg_temp.server();
select ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute') and not has_function_privilege('cocon_assistant', f, 'execute'), f || ' is the server''s')
from unnest(array['public.save_source_list(uuid,text,text,text,text,text,text,jsonb)', 'public.sync_trakt_followers(text,text,text,text,jsonb)', 'public.verify_titles(uuid,jsonb,jsonb)', 'public._act_as(text)']) f;

select * from finish();
rollback;
