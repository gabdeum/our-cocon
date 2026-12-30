-- Spec 118: notifications for followed lists. Who hears (FR-001, SC-003), what counts as new (FR-002,
-- SC-004), when it's due (FR-003, SC-001), and what's left out (FR-008). Quiet hours and the words are
-- the notifier's (apps/notifier/src/list-news.integration.test.ts).
begin;
select no_plan();

create function pg_temp.login(uid uuid, r text default 'authenticated') returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', uid, 'role', r, 'client_id', case r when 'cocon_assistant' then 'c-118' end))::text, true);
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
grant execute on function pg_temp.id(text) to public;
-- One transaction has one time: everything so far happened a day ago, so what comes next is new.
create function pg_temp.day_passes() returns void language plpgsql as $$
begin
  -- A row's own time can't be changed otherwise.
  alter table public.gifts disable trigger user;
  alter table public.list_recipes disable trigger user;
  update public.lists set synced_at = synced_at - interval '1 day' where follows_source is not null;
  update public.list_news_settings set since = since - interval '1 day';
  update public.list_news_sends set up_to = up_to - interval '1 day', day = day - 1;
  update public.list_recipes set new_at = new_at - interval '1 day', created_at = created_at - interval '1 day';
  update public.gifts set new_at = new_at - interval '1 day', created_at = created_at - interval '1 day';
  update public.list_titles set new_at = new_at - interval '1 day';
  alter table public.gifts enable trigger user;
  alter table public.list_recipes enable trigger user;
end;
$$;
-- What's due so many minutes from now: "member: count, names".
create function pg_temp.due(minutes integer default 31) returns text language sql as $$
  select string_agg((select m.display_name from public.members m where m.id = c.member_id) || ': ' || c.count || ' ' || array_to_string(c.names, ', '), ' | ' order by c.list_name, c.member_id)
  from public.list_news_candidates(now() + make_interval(mins => minutes)) c
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000118a', 'maker118@example.com'),
  ('00000000-0000-0000-0000-00000000118b', 'nina118@example.com'),
  ('00000000-0000-0000-0000-00000000118c', 'olga118@example.com'),
  ('00000000-0000-0000-0000-00000000118d', 'paul118@example.com');
select pg_temp.login('00000000-0000-0000-0000-00000000118a');
select public.create_family('Makers', 'Gabriel');
insert into ids select 'fam_a', public.my_family_id();
select pg_temp.login('00000000-0000-0000-0000-00000000118c');
select public.create_family('Others', 'Olga');
select pg_temp.login('00000000-0000-0000-0000-00000000118b');
select public.create_family('Followers', 'Nina');
insert into ids select 'fam_b', public.my_family_id();
create temp table inv as select public.create_invite() as token;
grant all on inv to public;
select pg_temp.login('00000000-0000-0000-0000-00000000118d');
select public.accept_invite((select token from inv), 'Paul');
select pg_temp.server();
delete from public.recipes where family_id in (select id from ids);
insert into public.family_calendar_settings (family_id, home_time_zone) values (pg_temp.id('fam_b'), 'Europe/Paris')
  on conflict (family_id) do update set home_time_zone = excluded.home_time_zone;
insert into ids select 'nina', id from public.members where user_id = '00000000-0000-0000-0000-00000000118b';
insert into ids select 'paul', id from public.members where user_id = '00000000-0000-0000-0000-00000000118d';
insert into public.push_devices (device_id, family_id, member_id, platform, expo_push_token, prefs)
  select n || '-118-a-device-id', pg_temp.id('fam_b'), pg_temp.id(n), 'ios', 'ExponentPushToken[' || n || '118xxxx]', '{}' from unnest(array['nina', 'paul']) n;

-- --- The maker's lists: 40 recipes, and a wish list ---------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000118a');
insert into public.recipes (family_id, name, serves) select pg_temp.id('fam_a'), 'Recipe ' || lpad(n::text, 2, '0'), 4 from generate_series(1, 40) n;
insert into ids select 'baking', public.create_recipe_list('Christmas baking', array(select id from public.recipes where family_id = pg_temp.id('fam_a')), false);
with x as (insert into public.lists (type, name, settings) values ('gift', 'Wishes', '{"gift_mode": false}') returning id) insert into ids select 'wish', id from x;
insert into public.gifts (family_id, list_id, name) select pg_temp.id('fam_a'), pg_temp.id('wish'), n from unnest(array['Lamp', 'Rug', 'Cot']) n;
select pg_temp.server();
alter table public.gifts disable trigger user;
update public.gifts set created_at = now() - interval '1 hour' where list_id = pg_temp.id('wish');
alter table public.gifts enable trigger user;
alter table public.list_recipes disable trigger user;
update public.list_recipes set created_at = now() - interval '1 hour' where list_id = pg_temp.id('baking');
alter table public.list_recipes enable trigger user;
update public.lists set public = true, public_name = 'Les Martin', public_at = now() where id in (pg_temp.id('baking'), pg_temp.id('wish'));

-- --- Who (FR-001) and what was there (SC-004) ------------------------------------------------------------
insert into ids select 'b_baking', public.save_source_list('00000000-0000-0000-0000-00000000118b', 'follow', 'cocon', pg_temp.id('baking')::text, 'en');
insert into ids select 'b_wish', public.save_source_list('00000000-0000-0000-0000-00000000118b', 'follow', 'cocon', pg_temp.id('wish')::text, 'en');
insert into ids select 'b_copy', public.save_source_list('00000000-0000-0000-0000-00000000118b', 'copy', 'cocon', pg_temp.id('wish')::text, 'en');
select is((select count(*)::int from public.list_recipes where list_id = pg_temp.id('b_baking')), 40, 'a list of 40 is followed');
select is(pg_temp.due(), null, 'and what was there when it was followed is no news (SC-004)');
select is((select count(*)::int from public.list_news_settings), 2, 'whoever tapped Follow hears about both lists, not about a copy');
select pg_temp.login('00000000-0000-0000-0000-00000000118b');
select is((select enabled from public.list_news_settings where list_id = pg_temp.id('b_baking')), true, 'Nina followed: hers is on');
select pg_temp.login('00000000-0000-0000-0000-00000000118d');
select is((select count(*)::int from public.list_news_settings), 0, 'Paul doesn''t see Nina''s setting, and has none');
select throws_ok(format('insert into public.list_news_settings (family_id, list_id, member_id, enabled) values (%L, %L, %L, true)', pg_temp.id('fam_b'), pg_temp.id('b_baking'), pg_temp.id('nina')), '42501', null, 'nor writes one by hand');
select throws_ok('select * from public.list_news_sends', '42501', null, 'what was sent stays the server''s');
select throws_ok('select * from public.list_news_candidates(now())', '42501', null, 'and so does who is about to hear');
select throws_ok(format('select * from public._list_news_items(%L, ''recipe'', ''-infinity'', now())', pg_temp.id('baking')), '42501', null, 'and a list''s news');

-- --- When (FR-003, SC-001, SC-003) ---------------------------------------------------------------------------
select pg_temp.server();
select pg_temp.day_passes();
select pg_temp.login('00000000-0000-0000-0000-00000000118a');
insert into public.recipes (family_id, name, serves) select pg_temp.id('fam_a'), 'Stollen ' || n, 4 from generate_series(0, 9) n;
insert into public.list_recipes (family_id, list_id, recipe_id) select pg_temp.id('fam_a'), pg_temp.id('baking'), id from public.recipes where name like 'Stollen%' and family_id = pg_temp.id('fam_a');
select pg_temp.server();
select is(pg_temp.due(29), null, 'nothing before 30 minutes');
select is(pg_temp.due(), 'Nina: 10 Stollen 0, Stollen 1', 'then all ten at once, to Nina only (SC-001, SC-003)');
select is((select c.maker || ', ' || c.type || ', ' || c.list_name || ', ' || c.time_zone from public.list_news_candidates(now() + interval '31 minutes') c), 'Les Martin, recipe, Christmas baking, Europe/Paris', 'with what the words need');
select is((select count(*)::int from public.list_news_candidates(now() + interval '31 minutes', (select max(id::text)::uuid from public.list_news_settings))), 0, 'and pages end');
insert into public.list_news_sends (family_id, list_id, member_id, day, up_to) select family_id, list_id, member_id, day, up_to from public.list_news_candidates(now() + interval '31 minutes');
select is(pg_temp.due(40), null, 'once sent, nothing more');
-- The afternoon's five: they came two hours after the ten.
insert into public.recipes (family_id, name, serves) select pg_temp.id('fam_a'), 'Panettone ' || n, 4 from generate_series(1, 5) n;
insert into public.list_recipes (family_id, list_id, recipe_id) select pg_temp.id('fam_a'), pg_temp.id('baking'), id from public.recipes where name like 'Panettone%' and family_id = pg_temp.id('fam_a');
update public.list_recipes i set new_at = new_at + interval '2 hours' from public.recipes r where r.id = i.recipe_id and r.name like 'Panettone%' and i.list_id = pg_temp.id('b_baking');
update public.list_news_sends set day = ((now() + interval '3 hours') at time zone 'Europe/Paris')::date;
select is(pg_temp.due(180), null, 'what comes later the same day waits (SC-001)');
select is(pg_temp.due(180 + 24 * 60), 'Nina: 5 Panettone 1, Panettone 2', 'for the next day''s, which leaves out what was told');
select is(pg_temp.due(5 * 24 * 60), null, 'and after 3 days nobody is told any more');

-- --- Not removals, edits or what comes back (FR-002) -------------------------------------------------------
select pg_temp.day_passes();
select pg_temp.day_passes();
delete from public.list_news_sends;
update public.list_recipes set new_at = null;
select pg_temp.login('00000000-0000-0000-0000-00000000118a');
update public.recipes set name = 'Recipe 01, better' where name = 'Recipe 01' and family_id = pg_temp.id('fam_a');
update public.recipes set deleted_at = now() where name in ('Recipe 02', 'Recipe 03') and family_id = pg_temp.id('fam_a');
update public.recipes set deleted_at = null where name = 'Recipe 02' and family_id = pg_temp.id('fam_a');
update public.lists set name = 'Our Christmas baking' where id = pg_temp.id('baking');
set constraints all immediate;
set constraints all deferred;
select pg_temp.server();
select is((select count(*)::int from public.list_recipes i join public.recipes r on r.id = i.recipe_id where i.list_id = pg_temp.id('b_baking') and r.name = 'Recipe 02' and r.deleted_at is null), 1, 'a restored recipe is back');
select is(pg_temp.due(), null, 'a new name, a removal and a restored recipe are no news');

-- A recipe added, then taken out of the list and put back (Undo); and one the family saved, then deleted.
select pg_temp.login('00000000-0000-0000-0000-00000000118a');
delete from public.list_recipes where list_id = pg_temp.id('baking') and recipe_id = (select id from public.recipes where name = 'Recipe 04' and family_id = pg_temp.id('fam_a'));
insert into public.list_recipes (family_id, list_id, recipe_id) select pg_temp.id('fam_a'), pg_temp.id('baking'), id from public.recipes where name = 'Recipe 04' and family_id = pg_temp.id('fam_a');
select pg_temp.server();
select is((select count(*)::int from public.list_recipes i join public.recipes r on r.id = i.recipe_id where i.list_id = pg_temp.id('b_baking') and r.name = 'Recipe 04' and r.deleted_at is null), 1, 'one put back is in the list');
insert into ids select 'saved', public.save_public_recipe('00000000-0000-0000-0000-00000000118b', (select id from public.recipes where name = 'Recipe 04' and family_id = pg_temp.id('fam_a')), 'en');
select pg_temp.login('00000000-0000-0000-0000-00000000118b');
update public.recipes set deleted_at = now() where id = pg_temp.id('saved');
select pg_temp.server();
select ok((select i.recipe_id <> pg_temp.id('saved') from public.list_recipes i join public.recipes r on r.id = i.recipe_id where i.list_id = pg_temp.id('b_baking') and r.name = 'Recipe 04' and r.deleted_at is null), 'and a copy takes the place of a saved one that was deleted');
select is(pg_temp.due(), null, 'none of which is news');

-- --- Wish items and movies --------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000118a');
insert into public.gifts (family_id, list_id, name) values (pg_temp.id('fam_a'), pg_temp.id('wish'), 'Blanket');
update public.gifts set deleted_at = now() where list_id = pg_temp.id('wish') and name = 'Rug';
update public.gifts set deleted_at = null where list_id = pg_temp.id('wish') and name = 'Rug';
select pg_temp.server();
select is(pg_temp.due(), 'Nina: 1 Blanket', 'a new wish is news; one removed and put back isn''t');
insert into ids select 'b_trakt', public.save_source_list('00000000-0000-0000-0000-00000000118d', 'follow', 'trakt', '118', 'en', 'Top films', null,
  '[{"tmdb_id": 1, "kind": "movie", "title": "Old one"}]');
select is(pg_temp.due(), 'Nina: 1 Blanket', 'the films there at first aren''t news either');
update public.list_news_settings set since = since - interval '1 day' where list_id = pg_temp.id('b_trakt');
select ok(public._set_list_titles(pg_temp.id('b_trakt'), '[{"tmdb_id": 2, "kind": "movie", "title": "New one"}, {"tmdb_id": 1, "kind": "movie", "title": "Old one"}]', false), 'a Trakt list brings a film');
select is(pg_temp.due(), 'Paul: 1 New one | Nina: 1 Blanket', 'which Paul, who followed that one, hears about');
select ok(public._set_list_titles(pg_temp.id('b_trakt'), '[{"tmdb_id": 2, "kind": "movie", "title": "New one"}]', false), 'a film taken out');
select ok(public._set_list_titles(pg_temp.id('b_trakt'), '[{"tmdb_id": 2, "kind": "movie", "title": "New one"}, {"tmdb_id": 1, "kind": "movie", "title": "Old one"}]', false), 'and put back');
select is(pg_temp.due(), 'Paul: 1 New one | Nina: 1 Blanket', 'isn''t new again');

-- --- Turning it on and off (FR-001, FR-006) -----------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000118b');
select lives_ok(format('select public.set_list_news(%L, false)', pg_temp.id('b_wish')), 'Nina turns the wish list off');
select throws_ok(format('select public.set_list_news(%L, true)', pg_temp.id('b_copy')), 'P0001', 'list_not_found', 'a list that isn''t followed has no news');
select throws_ok(format('select public.set_list_news(%L, true)', pg_temp.id('wish')), 'P0001', 'list_not_found', 'nor has another family''s');
select pg_temp.server();
select is(pg_temp.due(), 'Paul: 1 New one', 'hers is no longer sent');
select pg_temp.login('00000000-0000-0000-0000-00000000118d');
select lives_ok(format('select public.set_list_news(%L, true)', pg_temp.id('b_wish')), 'Paul turns it on for himself');
select pg_temp.server();
select is(pg_temp.due(), 'Paul: 1 New one', 'from now on: what came before stays untold');
update public.list_news_settings set since = since - interval '1 day' where member_id = pg_temp.id('paul');
select is(pg_temp.due(), 'Paul: 1 New one | Paul: 1 Blanket', 'then he hears, and Nina doesn''t');
select pg_temp.login('00000000-0000-0000-0000-00000000118d');
select public.set_list_news(pg_temp.id('b_wish'), true);
select ok((select since < now() from public.list_news_settings where list_id = pg_temp.id('b_wish')), 'saying on twice loses nothing');
select pg_temp.login('00000000-0000-0000-0000-00000000118c');
select is((select count(*)::int from public.list_news_settings), 0, 'another family reads none of it');
select throws_ok(format('select public.set_list_news(%L, true)', pg_temp.id('b_wish')), 'P0001', 'list_not_found', 'and changes none of it');
select pg_temp.login('00000000-0000-0000-0000-00000000118d', 'cocon_assistant');
select throws_ok(format('select public.set_list_news(%L, true)', pg_temp.id('b_wish')), '42501', null, 'nor does an assistant');
select throws_ok('select * from public.list_news_settings', '42501', null, 'or read it');
select pg_temp.server();
set local role anon;
select throws_ok('select * from public.list_news_settings', '42501', null, 'nor anyone signed out');
select throws_ok(format('select public.set_list_news(%L, true)', pg_temp.id('b_wish')), '42501', null, 'who can''t change it either');
select pg_temp.server();

-- --- Left out (FR-008) ------------------------------------------------------------------------------------------
update public.lists set visibility = 'private' where id = pg_temp.id('b_wish');
select is(pg_temp.due(), 'Paul: 1 New one', 'a list Nina keeps to herself isn''t told to Paul');
update public.lists set visibility = 'family' where id = pg_temp.id('b_wish');
savepoint before;
select pg_temp.login('00000000-0000-0000-0000-00000000118b');
update public.lists set deleted_at = now() where id = pg_temp.id('b_wish');
select pg_temp.server();
select is(pg_temp.due(), 'Paul: 1 New one', 'nor one unfollowed meanwhile');
select public.save_source_list('00000000-0000-0000-0000-00000000118b', 'follow', 'cocon', pg_temp.id('wish')::text, 'en');
select is((select string_agg(m.display_name, ',' order by m.display_name) from public.list_news_settings n join public.members m on m.id = n.member_id where n.list_id = pg_temp.id('b_wish') and n.enabled and n.since = now()), 'Nina,Paul', 'following again turns hers back on, and both hear from now');
rollback to before;
update public.lists set name = 'Shit films' where id = pg_temp.id('b_trakt');
select is(pg_temp.due(), 'Paul: 1 Blanket', 'nor one renamed on Trakt with words we don''t show');
rollback to before;
alter table public.lists disable trigger user;
update public.lists set public = false where id = pg_temp.id('wish');
alter table public.lists enable trigger user;
select is(pg_temp.due(), 'Paul: 1 New one', 'nor one that stopped being public, even before its follow has ended');
rollback to before;
update public.lists set public = false, public_blocked_at = now() where id = pg_temp.id('wish');
select is(pg_temp.due(), 'Paul: 1 New one', 'nor one taken down');
rollback to before;
update public.push_devices set prefs = '{"lists_on": false}' where member_id = pg_temp.id('nina');
update public.push_devices set disabled_at = now() where member_id = pg_temp.id('paul');
select is(pg_temp.due(), null, 'nor to someone whose phones have it off, or are gone: nothing is claimed for them');
rollback to before;
update public.family_calendar_settings set home_time_zone = null where family_id = pg_temp.id('fam_b');
select is(pg_temp.due(), null, 'a family with no home time zone gets nothing, as for reminders');
rollback to before;

-- --- The phone's switch, and the purge ------------------------------------------------------------------------------
select ok(public._push_prefs_ok('{"lists_on": false, "todo_on": true}'), 'a phone''s switches may name lists (FR-005)');
select ok(not public._push_prefs_ok('{"lists_on": "no"}'), 'as on or off only');
insert into public.list_news_sends (family_id, list_id, member_id, day, up_to, sent_at) values (pg_temp.id('fam_b'), pg_temp.id('b_wish'), pg_temp.id('nina'), current_date - 91, now(), now() - interval '91 days');
select ok(public.purge_notification_history() >= 1, 'the nightly purge clears old sends');
select is((select count(*)::int from public.list_news_sends), 0, 'and they''re gone');

select * from finish();
rollback;
