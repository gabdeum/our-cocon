-- Spec 109: Movies & series. Titles are the family's, on a movie list they see (an Only me list's
-- titles are its creator's alone, NC-12); deletes are soft and adding again brings the title back.
-- Watches belong to the family's title, across lists: one a day (SC-002), today in the family's
-- time zone, only the family's members; the film database's limit; the shared view (FR-009); and
-- the Places type is gone.
begin;
select plan(58);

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
  ('00000000-0000-0000-0000-00000000109a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000109b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000109c', 'nina@example.com');

select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select public.create_family('The Demanges', 'Gabriel');
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000109b');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');
select pg_temp.login('00000000-0000-0000-0000-00000000109c');
select public.create_family('The Others', 'Nina');
with x as (insert into public.lists (type, name) values ('movie', 'Nina''s films') returning id) insert into ids select 'ninas', id from x;
reset role;
insert into ids select 'demanges', family_id from public.members where user_id = '00000000-0000-0000-0000-00000000109a';
insert into ids select 'gabriel_m', id from public.members where user_id = '00000000-0000-0000-0000-00000000109a';
insert into ids select 'eva_m', id from public.members where user_id = '00000000-0000-0000-0000-00000000109b';
insert into ids select 'nina_m', id from public.members where user_id = '00000000-0000-0000-0000-00000000109c';

-- --- No more Places --------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select throws_ok($$ insert into public.lists (type, name) values ('place', 'Trips') $$, '23514', null, 'the Places type is gone');

with x as (insert into public.lists (type, name) values ('movie', 'Movie night') returning id) insert into ids select 'night', id from x;
with x as (insert into public.lists (type, name) values ('movie', 'Kids'' films') returning id) insert into ids select 'kids', id from x;
with x as (insert into public.lists (type, name, visibility) values ('movie', 'Mine', 'private') returning id) insert into ids select 'mine', id from x;
with x as (insert into public.lists (type, name) values ('classic', 'Jobs') returning id) insert into ids select 'jobs', id from x;

-- --- Adding titles (FR-005) ------------------------------------------------------------------------
insert into ids select 'paddington', public.add_list_title(pg_temp.id('night'),
  '{"tmdb_id": 516729, "kind": "movie", "title": "Paddington in Peru", "year": 2024, "runtime_min": 106, "genres": ["Family", "Comedy"], "top_cast": ["Ben Whishaw", "Hugh Bonneville", "Olivia Colman", "Emily Mortimer"], "director": "Dougal Wilson", "overview": "Paddington heads to Peru.", "poster_path": "/abc123.jpg", "trailer_youtube_key": "dQw4w9WgXcQ"}');
insert into ids select 'bear', public.add_list_title(pg_temp.id('night'),
  '{"tmdb_id": 136315, "kind": "series", "title": "The Bear", "year": 2022, "seasons": 3, "genres": ["Drama"], "top_cast": ["Jeremy Allen White"]}');
insert into ids select 'paddington_kids', public.add_list_title(pg_temp.id('kids'), '{"tmdb_id": 516729, "kind": "movie", "title": "Paddington in Peru"}');
insert into ids select 'secret', public.add_list_title(pg_temp.id('mine'), '{"tmdb_id": 999, "kind": "movie", "title": "Secret pick"}');
select pg_temp.server();
select is((select family_id from public.list_titles where id = pg_temp.id('paddington')), pg_temp.id('demanges'), 'a title is stamped with the family');
select is((select created_by from public.list_titles where id = pg_temp.id('paddington')), '00000000-0000-0000-0000-00000000109a'::uuid, 'and who added it');
select is((select top_cast from public.list_titles where id = pg_temp.id('paddington')), array['Ben Whishaw', 'Hugh Bonneville', 'Olivia Colman', 'Emily Mortimer'], 'with its details');

select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select throws_ok(format($$ select public.add_list_title(%L, '{"tmdb_id": 1, "kind": "movie", "title": "Nope"}') $$, pg_temp.id('jobs')), '23514', 'not_a_movie_list', 'a title goes only on a movie list');
select throws_ok(format($$ select public.add_list_title(%L, '{"tmdb_id": 2, "kind": "film", "title": "Nope"}') $$, pg_temp.id('night')), '23514', null, 'a movie or a series');
select throws_ok(format($$ select public.add_list_title(%L, '{"tmdb_id": 3, "kind": "movie", "title": "Nope", "seasons": 2}') $$, pg_temp.id('night')), '23514', null, 'only a series has seasons');
select throws_ok(format($$ select public.add_list_title(%L, '{"tmdb_id": 4, "kind": "movie", "title": "Nope", "top_cast": ["a", "b", "c", "d", "e"]}') $$, pg_temp.id('night')), '23514', null, 'the top 4 cast at most');
select throws_ok(format($$ select public.add_list_title(%L, '{"tmdb_id": 5, "kind": "movie", "title": "Nope", "poster_path": "https://evil.example/x.jpg"}') $$, pg_temp.id('night')), '23514', null, 'a poster is a TMDB path, not an address');
select throws_ok(format($$ select public.add_list_title(%L, '{"tmdb_id": 6, "kind": "movie", "title": "Nope", "trailer_youtube_key": "javascript:alert(1)"}') $$, pg_temp.id('night')), '23514', null, 'a trailer is a YouTube key');
select throws_ok(format($$ select public.add_list_title(%L, '{"tmdb_id": 7, "kind": "movie", "title": "Theirs"}') $$, pg_temp.id('ninas')), '42501', null, 'no title on another family''s list');
select throws_ok(format($$ select public.add_list_title(%L, jsonb_build_object('tmdb_id', 9, 'kind', 'movie', 'title', 'Long', 'genres', jsonb_build_array(repeat('x', 61)))) $$, pg_temp.id('night')), '23514', null, 'a genre is 60 characters at most');
select throws_ok(format($$ insert into public.list_titles (list_id, tmdb_id, kind, title) values (%L, 516729, 'movie', 'Twice') $$, pg_temp.id('night')), '23505', null, 'a title is once in a list');
select throws_ok(format($$ update public.list_titles set list_id = %L where id = %L $$, pg_temp.id('kids'), pg_temp.id('bear')), '42501', null, 'a title stays on its list');

-- --- Who sees what (NC-12) -----------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000109b');
select is((select count(*)::int from public.list_titles where list_id = pg_temp.id('night')), 2, 'the family reads a family list''s titles');
select is((select count(*)::int from public.list_titles where id = pg_temp.id('secret')), 0, 'nobody else reads an Only me list''s titles');
select throws_ok(format($$ select public.add_list_title(%L, '{"tmdb_id": 8, "kind": "movie", "title": "Sneaky"}') $$, pg_temp.id('mine')), '42501', null, 'or adds to it');
select pg_temp.login('00000000-0000-0000-0000-00000000109c');
select is((select count(*)::int from public.list_titles), 0, 'another family reads none');
select pg_temp.login(null);
select throws_ok('select count(*) from public.list_titles', '42501', null, 'signed out reads none');

-- --- Removing (FR-006 ⋯) ----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000109b');
delete from public.list_titles where id = pg_temp.id('bear');
select is((select count(*)::int from public.list_titles where id = pg_temp.id('bear')), 1, 'a live title isn''t removed outright');
update public.list_titles set deleted_at = now() where id = pg_temp.id('bear');
select pg_temp.server();
select is((select deleted_by from public.list_titles where id = pg_temp.id('bear')), '00000000-0000-0000-0000-00000000109b'::uuid, 'a removal is soft and says who');
select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select is(public.add_list_title(pg_temp.id('night'), '{"tmdb_id": 136315, "kind": "series", "title": "The Bear", "seasons": 4}'), pg_temp.id('bear'), 'adding it again brings the same title back');
select pg_temp.server();
select is((select (deleted_at, seasons)::text from public.list_titles where id = pg_temp.id('bear')), '(,4)', 'live, with the fresher details');

-- --- Watches (FR-004, SC-002) ----------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select is(public.mark_title_watched(516729, 'movie'), 'added', 'the eye logs a watch for today');
select pg_temp.login('00000000-0000-0000-0000-00000000109b');
select is(public.mark_title_watched(516729, 'movie'), 'already', 'a second member''s tap the same day changes nothing');
select pg_temp.server();
select is((select count(*)::int from public.title_watches where tmdb_id = 516729), 1, 'two taps, one watch (SC-002)');
select is((select watched_on from public.title_watches where tmdb_id = 516729), public._family_today(pg_temp.id('demanges')), 'on today in the family''s time zone');
select is((select who from public.title_watches where tmdb_id = 516729),
  array(select x from unnest(array[pg_temp.id('gabriel_m'), pg_temp.id('eva_m')]) x order by x), 'with the whole family preselected');

select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select is(public.mark_title_watched(516729, 'movie', current_date - 40, array[pg_temp.id('eva_m')]), 'added', '"Other day" logs a watch on a picked day');
select is(public.mark_title_watched(516729, 'movie', current_date - 40, array[pg_temp.id('gabriel_m')]), 'merged', 'the same day again adds who watched');
select pg_temp.server();
select is((select cardinality(who) from public.title_watches where tmdb_id = 516729 and watched_on = current_date - 40), 2, 'to that day''s watch');
select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select throws_ok(format($$ select public.mark_title_watched(516729, 'movie', current_date - 3, array[%L::uuid]) $$, pg_temp.id('nina_m')), '23514', 'not_a_member', 'only the family''s members watch');
select throws_ok($$ select public.mark_title_watched(516729, 'movie', current_date + 5) $$, '22023', 'watch_in_future', 'not in the future');
select throws_ok($$ select public.mark_title_watched(424242, 'movie') $$, 'P0001', 'title_not_found', 'only a title in a list they see');
select throws_ok($$ insert into public.title_watches (tmdb_id, kind, watched_on, who) values (516729, 'movie', current_date - 9, '{}') $$, '42501', null, 'new watches go through mark_title_watched');

-- Across lists (FR-001): the watch belongs to the family's title.
select pg_temp.login('00000000-0000-0000-0000-00000000109b');
update public.list_titles set deleted_at = now() where id = pg_temp.id('paddington');
select is((select count(*)::int from public.title_watches where tmdb_id = 516729), 2, 'removing a title from one list keeps its watches (still in Kids'' films)');
update public.list_titles set deleted_at = null where id = pg_temp.id('paddington');

-- Edit and delete a watch (FR-006).
update public.title_watches set who = array[pg_temp.id('eva_m')] where tmdb_id = 516729 and watched_on = current_date - 40;
select pg_temp.server();
select is((select who from public.title_watches where tmdb_id = 516729 and watched_on = current_date - 40), array[pg_temp.id('eva_m')], 'a watch''s people change');
select pg_temp.login('00000000-0000-0000-0000-00000000109b');
delete from public.title_watches where tmdb_id = 516729 and watched_on = current_date - 40;
select is((select count(*)::int from public.title_watches where tmdb_id = 516729), 1, 'and a watch can be deleted');

-- An Only me title's watches stay its creator's.
select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select is(public.mark_title_watched(999, 'movie'), 'added', 'the creator logs a watch of an Only me title');
select pg_temp.login('00000000-0000-0000-0000-00000000109b');
select is((select count(*)::int from public.title_watches where tmdb_id = 999), 0, 'nobody else sees it');
select throws_ok($$ select public.mark_title_watched(999, 'movie') $$, 'P0001', 'title_not_found', 'or marks it');
update public.title_watches set who = array[pg_temp.id('eva_m')] where tmdb_id = 999;
delete from public.title_watches where tmdb_id = 999;
update public.list_titles set deleted_at = now() where id = pg_temp.id('secret');
select pg_temp.server();
select is((select (count(*), max(cardinality(who)))::text from public.title_watches where tmdb_id = 999), '(1,2)', 'nor changes or deletes it');
select is((select deleted_at from public.list_titles where id = pg_temp.id('secret')), null, 'nor removes an Only me title');
select pg_temp.login('00000000-0000-0000-0000-00000000109c');
select is((select count(*)::int from public.title_watches), 0, 'another family reads no watches');
update public.title_watches set who = array[pg_temp.id('nina_m')];
delete from public.title_watches;
select throws_ok($$ select public.mark_title_watched(516729, 'movie') $$, 'P0001', 'title_not_found', 'or marks one');
select throws_ok('select * from public.title_calls', '42501', null, 'nor reads the call counts');
select pg_temp.server();
select is((select count(*)::int from public.title_watches where tmdb_id = 516729), 1, 'nor changes or deletes them');

-- --- Shared view (FR-009) --------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000109a');
insert into public.list_share_links (list_id, can_edit) values (pg_temp.id('night'), true);
select pg_temp.server();
select is((select can_edit from public.list_share_links where list_id = pg_temp.id('night')), false, 'a movie list''s link is always view-only');
insert into tokens select 'night', token from public.list_share_links where list_id = pg_temp.id('night');
select is(
  (select jsonb_agg(jsonb_build_array(t ->> 'title', t ->> 'watched') order by t ->> 'title') from jsonb_array_elements(public.shared_list((select token from tokens where name = 'night')) -> 'titles') t),
  '[["Paddington in Peru", "true"], ["The Bear", "false"]]'::jsonb, 'the shared page lists the titles and whether they were watched');
select ok(public.shared_list((select token from tokens where name = 'night'))::text !~ '(who|created_by|watched_on|00000000-0000-0000-0000-00000000109)',
  'never who watched or added, or when');
update public.list_titles set deleted_at = now() where id = pg_temp.id('bear');
select is(jsonb_array_length(public.shared_list((select token from tokens where name = 'night')) -> 'titles'), 1, 'a removed title leaves the shared page');
update public.lists set visibility = 'private' where id = pg_temp.id('night');
select is(public.shared_list((select token from tokens where name = 'night')), null, 'an Only me list isn''t shared any more');
update public.lists set visibility = 'family' where id = pg_temp.id('night');

-- --- The film database's limit (FR-002) ------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select is((select count(*)::int from generate_series(1, 300) where public.titles_call()), 300, '300 calls an hour');
select ok(not public.titles_call(), 'not 301');
select pg_temp.server();
update public.title_calls set window_start = now() - interval '61 minutes';
select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select ok(public.titles_call(), 'the next hour starts again');

-- --- Grants --------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.titles_call()', 'execute')
  and not has_function_privilege('anon', 'public.mark_title_watched(integer, text, date, uuid[])', 'execute')
  and not has_function_privilege('anon', 'public.add_list_title(uuid, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public._sees_title(integer, text)', 'execute'), 'signed out calls none');
select ok(not has_function_privilege('authenticated', 'public.purge_deleted_titles()', 'execute'), 'only the server purges');
select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select throws_ok('select * from public.title_cache', '42501', null, 'film details are the server''s alone');

select * from finish();
rollback;
