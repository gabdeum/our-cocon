-- Spec 097: outgoing calendars. Only the owner reads or changes theirs (SC-002); the feed's
-- function applies every selection rule (FR-011, SC-003); a reset kills the old link (SC-004);
-- removing a member deletes their calendars (FR-012); a read-only family can't change them (Q10).
begin;
select plan(60);

create function pg_temp.login(uid uuid, r text default 'authenticated', client text default null) returns void language plpgsql as $$
begin
  reset role;
  if uid is null then
    perform set_config('request.jwt.claims', '', true);
    set local role anon;
  else
    perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', uid, 'role', r, 'client_id', client))::text, true);
    execute format('set local role %I', r);
  end if;
end;
$$;
grant execute on function pg_temp.login(uuid, text, text) to public;
grant usage on schema extensions to cocon_assistant;
grant execute on all functions in schema extensions to cocon_assistant;
create temp table ids (name text primary key, id uuid);
create temp table tokens (name text primary key, token text);
grant all on ids, tokens to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
grant execute on function pg_temp.id(text) to public;
create function pg_temp.tok(n text) returns text language sql as $$ select token from tokens where name = n $$;
grant execute on function pg_temp.tok(text) to public;
-- A one-day Plan `days` from today, for `who`, with extra fields.
create function pg_temp.ev(n text, days int, who jsonb, extra jsonb default '{}', surprise jsonb default null) returns void language sql as $$
  insert into ids select n, public.save_event(
    jsonb_build_object('title', n, 'starts_on', current_date + days, 'ends_on', current_date + days, 'time_type', 'all_day') || extra,
    who, null, surprise);
$$;
grant execute on function pg_temp.ev(text, int, jsonb, jsonb, jsonb) to public;
-- The names of the Plans a calendar's feed holds.
create function pg_temp.feed(t text) returns text[] language sql as $$
  select coalesce(array_agg(i.name order by i.name), '{}')
  from jsonb_array_elements(public.get_outgoing_calendar_plans(t) -> 'plans') p
  join ids i on i.id = (p ->> 'id')::uuid;
$$;
grant execute on function pg_temp.feed(text) to public;
create function pg_temp.has(t text, n text) returns boolean language sql as $$ select n = any (pg_temp.feed(t)) $$;
grant execute on function pg_temp.has(text, text) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000097a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000097b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000097c', 'alex@example.com'),
  ('00000000-0000-0000-0000-00000000097d', 'nina@example.com');
insert into public.oauth_client_sources (client_id, source) values ('c97', 'claude');

-- Gabriel (owner), Eva and Alex; Nina has a family of her own.
select pg_temp.login('00000000-0000-0000-0000-00000000097a');
select public.create_family('The Demanges', 'Gabriel');
insert into tokens select 'eva', public.create_invite();
insert into tokens select 'alex', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000097b');
select public.accept_invite(pg_temp.tok('eva'), 'Eva');
select pg_temp.login('00000000-0000-0000-0000-00000000097c');
select public.accept_invite(pg_temp.tok('alex'), 'Alex');
select pg_temp.login('00000000-0000-0000-0000-00000000097d');
select public.create_family('The Others', 'Nina');
reset role;
insert into ids select 'gabriel', id from public.members where user_id = '00000000-0000-0000-0000-00000000097a';
insert into ids select 'eva', id from public.members where user_id = '00000000-0000-0000-0000-00000000097b';
insert into ids select 'alex', id from public.members where user_id = '00000000-0000-0000-0000-00000000097c';
insert into ids select 'nina', id from public.members where user_id = '00000000-0000-0000-0000-00000000097d';
insert into ids select 'demanges', family_id from public.members where user_id = '00000000-0000-0000-0000-00000000097a';

-- Creating (FR-007, FR-009).
select pg_temp.login('00000000-0000-0000-0000-00000000097a');
insert into ids select 'cal', (c ->> 'id')::uuid from (select public.create_outgoing_calendar('Cocon – The Demanges') c) x;
insert into tokens select 'cal', token from public.outgoing_calendars where id = pg_temp.id('cal');
select ok(pg_temp.tok('cal') ~ '^[A-Za-z0-9_-]{43}$', 'a new calendar gets a 43-character base64url token');
select is((select row(people_member_ids, include_everyone, include_others, include_sources, include_own_private, include_secret, include_notes)::text
  from public.outgoing_calendars where id = pg_temp.id('cal')),
  row(array[pg_temp.id('gabriel')], true, false, array['app', 'assistant'], true, false, true)::text,
  'defaults: me + Everyone, both sources, my private Plans on, surprises off, notes on');
select throws_ok($$ select public.create_outgoing_calendar('') $$, '23514', null, 'an empty name is refused');
select throws_ok($$ select public.create_outgoing_calendar(repeat('x', 61)) $$, '23514', null, 'a name over 60 characters is refused');
select throws_ok(format($$ select public.create_outgoing_calendar('Theirs', array[%L]::uuid[]) $$, pg_temp.id('nina')),
  '23514', 'outgoing_calendar_people', 'someone outside the family can''t be ticked');
select throws_ok($$ insert into public.outgoing_calendars (owner_member_id, name, token) values (gen_random_uuid(), 'x', repeat('a', 43)) $$,
  '42501', null, 'calendars are only made through create_outgoing_calendar');
select throws_ok(format($$ update public.outgoing_calendars set token = repeat('a', 43) where id = %L $$, pg_temp.id('cal')),
  '42501', null, 'nobody sets a token by hand');
select lives_ok(format($$ update public.outgoing_calendars set name = 'Family plans' where id = %L $$, pg_temp.id('cal')),
  'the owner renames it');

-- SC-002: nobody else reads or changes it, not the family, not an assistant, not signed out.
select pg_temp.login('00000000-0000-0000-0000-00000000097b');
select is((select count(*)::int from public.outgoing_calendars), 0, 'Eva can''t see Gabriel''s calendar');
update public.outgoing_calendars set name = 'Mine now' where id = pg_temp.id('cal');
delete from public.outgoing_calendars where id = pg_temp.id('cal');
select throws_ok(format($$ select public.reset_outgoing_calendar_link(%L) $$, pg_temp.id('cal')), 'P0002', 'outgoing_calendar_not_found',
  'nor reset its link');
select pg_temp.login('00000000-0000-0000-0000-00000000097d');
select is((select count(*)::int from public.outgoing_calendars), 0, 'Nina, in another family, can''t see it');
update public.outgoing_calendars set name = 'Nina''s now' where id = pg_temp.id('cal');
delete from public.outgoing_calendars where id = pg_temp.id('cal');
select throws_ok(format($$ select public.reset_outgoing_calendar_link(%L) $$, pg_temp.id('cal')), 'P0002', 'outgoing_calendar_not_found',
  'nor reset its link');
select pg_temp.login('00000000-0000-0000-0000-00000000097a', 'cocon_assistant', 'c97');
select throws_ok($$ select count(*) from public.outgoing_calendars $$, '42501', null, 'an assistant can''t read calendars at all');
select pg_temp.login(null);
select throws_ok($$ select count(*) from public.outgoing_calendars $$, '42501', null, 'nor can someone signed out');
reset role;
select is((select name from public.outgoing_calendars where id = pg_temp.id('cal')), 'Family plans', 'Eva''s and Nina''s changes and deletes did nothing');
select ok(has_function_privilege('anon', 'public.get_outgoing_calendar_plans(text)', 'execute'), 'the feed server reads with the anon key (Q2)');
select ok(not has_function_privilege('authenticated', 'public.get_outgoing_calendar_plans(text)', 'execute')
  and not has_function_privilege('cocon_assistant', 'public.get_outgoing_calendar_plans(text)', 'execute'), 'members and assistants don''t');
select ok(not has_function_privilege('anon', 'public.create_outgoing_calendar(text, uuid[], boolean, boolean, text[], boolean, boolean, boolean)', 'execute'),
  'signed out, nobody creates one');

-- The family's Plans.
select pg_temp.login('00000000-0000-0000-0000-00000000097a');
select pg_temp.ev('mine', 1, jsonb_build_array(pg_temp.id('gabriel')));
select pg_temp.ev('everyone', 2, '["everyone"]');
select pg_temp.ev('others', 2, '["others"]');
select pg_temp.ev('for_eva_by_me', 3, jsonb_build_array(pg_temp.id('eva')));
select pg_temp.ev('my_private', 4, jsonb_build_array(pg_temp.id('gabriel')), '{"visibility":"private"}');
select pg_temp.ev('my_surprise', 5, '["everyone"]', '{"visibility":"surprise"}',
  jsonb_build_object('hidden_from', jsonb_build_array(pg_temp.id('eva')), 'cover_title', 'Dinner out'));
select pg_temp.ev('deleted', 6, '["everyone"]');
update public.events set deleted_at = now() where id = pg_temp.id('deleted');
select pg_temp.ev('too_old', -100, '["everyone"]');
select pg_temp.ev('too_far', 380, '["everyone"]');
select pg_temp.ev('weekly_since_last_year', -400, '["everyone"]', '{"recurrence":{"freq":"weekly","ends":{"type":"never"}}}');
select pg_temp.ev('ended_series', -400, '["everyone"]', jsonb_build_object('recurrence',
  jsonb_build_object('freq', 'daily', 'ends', jsonb_build_object('type', 'on', 'date', current_date - 200))));
select pg_temp.ev('with_notes', 7, '["everyone"]', '{"notes":"Bring the **cake**"}');
select pg_temp.ev('counted_ended', -400, '["everyone"]', '{"recurrence":{"freq":"weekly","ends":{"type":"after","count":3}}}');
select pg_temp.ev('counted_live', -10, '["everyone"]', '{"recurrence":{"freq":"daily","ends":{"type":"after","count":100}}}');
select pg_temp.ev('alex_cancelled', 1, jsonb_build_array(pg_temp.id('alex')), '{"recurrence":{"freq":"weekly","ends":{"type":"never"}}}');
select pg_temp.ev('alex_weekly', 1, jsonb_build_array(pg_temp.id('alex')), '{"recurrence":{"freq":"weekly","ends":{"type":"never"}}}');
with r as (
  insert into public.reminders (title, due_at, has_time, rollover, assignee_id)
  values ('my_todo', now() + interval '1 day', true, 'day', pg_temp.id('gabriel')) returning id)
insert into ids select 'my_todo', id from r;
select pg_temp.login('00000000-0000-0000-0000-00000000097b');
select pg_temp.ev('for_me_by_eva', 3, jsonb_build_array(pg_temp.id('gabriel')));
select pg_temp.ev('eva_private', 4, '["everyone"]', '{"visibility":"private"}');
select pg_temp.ev('kept_from_me', 5, '["everyone"]', '{"visibility":"surprise"}',
  jsonb_build_object('hidden_from', jsonb_build_array(pg_temp.id('gabriel')), 'cover_title', 'Errands'));
select pg_temp.ev('kept_from_alex', 5, '["everyone"]', '{"visibility":"surprise"}',
  jsonb_build_object('hidden_from', jsonb_build_array(pg_temp.id('alex')), 'cover_title', 'Errands'));
select pg_temp.login('00000000-0000-0000-0000-00000000097b', 'cocon_assistant', 'c97');
select pg_temp.ev('by_claude', 8, '["everyone"]');
select pg_temp.login('00000000-0000-0000-0000-00000000097d');
select pg_temp.ev('nina_plan', 2, '["everyone"]');
select pg_temp.login('00000000-0000-0000-0000-00000000097a');
reset role;
-- Q7: one date of Alex's weekly Plan moved to Everyone.
insert into public.event_exceptions (family_id, event_id, occurrence_date, override)
values (pg_temp.id('demanges'), pg_temp.id('alex_weekly'), current_date + 8, '{"members":["everyone"],"title":"Family swim","notes":"Towels"}');
-- A ticked series: one date moved to Alex only, one with someone else taking the kids.
insert into public.event_exceptions (family_id, event_id, occurrence_date, override) values
  (pg_temp.id('demanges'), pg_temp.id('weekly_since_last_year'), current_date + 7, jsonb_build_object('members', jsonb_build_array(pg_temp.id('alex')), 'title', 'Alex only')),
  (pg_temp.id('demanges'), pg_temp.id('weekly_since_last_year'), current_date + 14, jsonb_build_object('responsible_member_id', pg_temp.id('eva'), 'title', 'Pickup'));
-- A cancelled date doesn't bring a series in, whoever it was for.
insert into public.event_exceptions (family_id, event_id, occurrence_date, cancelled, override)
values (pg_temp.id('demanges'), pg_temp.id('alex_cancelled'), current_date + 8, true, '{"members":["everyone"]}');

-- SC-003, one per FR-011 rule (the token is the credential, so these run signed out).
select pg_temp.login(null);
select ok(pg_temp.has(pg_temp.tok('cal'), 'mine') and pg_temp.has(pg_temp.tok('cal'), 'everyone'), 'Plans for me and for Everyone are in');
select ok(pg_temp.has(pg_temp.tok('cal'), 'for_me_by_eva'), 'by who it''s for: Eva''s Plan for me is in');
select ok(not pg_temp.has(pg_temp.tok('cal'), 'for_eva_by_me'), 'not who made it: my Plan for Eva is out');
select ok(not pg_temp.has(pg_temp.tok('cal'), 'others'), 'Others isn''t ticked by default');
select ok(pg_temp.has(pg_temp.tok('cal'), 'by_claude'), 'Plans added by an assistant are in by default');
select ok(pg_temp.has(pg_temp.tok('cal'), 'my_private'), 'my own private Plans are in by default');
select ok(not pg_temp.has(pg_temp.tok('cal'), 'eva_private'), 'another member''s private Plan never is');
select ok(not pg_temp.has(pg_temp.tok('cal'), 'kept_from_me'), 'a surprise kept from me never is');
select ok(not pg_temp.has(pg_temp.tok('cal'), 'kept_from_alex') and not pg_temp.has(pg_temp.tok('cal'), 'my_surprise'),
  'other surprises are out by default');
select ok(not pg_temp.has(pg_temp.tok('cal'), 'deleted') and not pg_temp.has(pg_temp.tok('cal'), 'my_todo'), 'deleted Plans and To dos never are');
select ok(not pg_temp.has(pg_temp.tok('cal'), 'too_old') and not pg_temp.has(pg_temp.tok('cal'), 'too_far')
  and not pg_temp.has(pg_temp.tok('cal'), 'ended_series'), 'outside 3 months back to 12 ahead: out');
select ok(pg_temp.has(pg_temp.tok('cal'), 'weekly_since_last_year'), 'a series that started earlier but still repeats is in');
select ok(not pg_temp.has(pg_temp.tok('cal'), 'counted_ended') and pg_temp.has(pg_temp.tok('cal'), 'counted_live'),
  '"after N times": a series done long ago is out, one still repeating is in');
select ok(not pg_temp.has(pg_temp.tok('cal'), 'alex_cancelled'), 'a cancelled date for Everyone doesn''t bring Alex''s series in');
reset role;
select is((select source::text from public.events where id = pg_temp.id('by_claude')), 'claude', 'SC-001: a Plan an assistant added keeps its name as source');
select pg_temp.login(null);
select is((select row(p -> 'matches', x -> 'matches', x -> 'override')::text
  from jsonb_array_elements(public.get_outgoing_calendar_plans(pg_temp.tok('cal')) -> 'plans') p, jsonb_array_elements(p -> 'exceptions') x
  where p ->> 'id' = pg_temp.id('alex_weekly')::text),
  row('false'::jsonb, 'true'::jsonb, '{"notes":"Towels","title":"Family swim"}'::jsonb)::text,
  'Q7: Alex''s series is out but its date for Everyone is in, without member ids');
select is((select p -> 'recurrence' from jsonb_array_elements(public.get_outgoing_calendar_plans(pg_temp.tok('cal')) -> 'plans') p
  where p ->> 'id' = pg_temp.id('alex_weekly')::text), 'null'::jsonb, 'and Alex''s series sends no repeat rule, only that date');
select is((select jsonb_agg(jsonb_build_object('cancelled', x -> 'cancelled', 'override', x -> 'override') order by x ->> 'occurrence_date')
  from jsonb_array_elements(public.get_outgoing_calendar_plans(pg_temp.tok('cal')) -> 'plans') p, jsonb_array_elements(p -> 'exceptions') x
  where p ->> 'id' = pg_temp.id('weekly_since_last_year')::text),
  '[{"cancelled":true,"override":null},{"cancelled":false,"override":{"title":"Pickup"}}]'::jsonb,
  'in a ticked series, a date for Alex only is just a cancelled date; another sends its shown fields, never who takes the kids');
select ok(not pg_temp.has(pg_temp.tok('cal'), 'nina_plan'), 'another family''s Plans never are');
select is((select p ->> 'notes' from jsonb_array_elements(public.get_outgoing_calendar_plans(pg_temp.tok('cal')) -> 'plans') p
  where p ->> 'id' = pg_temp.id('with_notes')::text), 'Bring the **cake**', 'notes are in when asked');
select ok(not (public.get_outgoing_calendar_plans(pg_temp.tok('cal'))::text ~ '(created_by|member_id|email|hidden_from|eva@)'),
  'the feed never carries who made a Plan, member ids or emails');
select is(public.get_outgoing_calendar_plans(pg_temp.tok('cal')) -> 'calendar' ->> 'name', 'Family plans', 'the feed has the calendar''s name');

-- The switches.
select pg_temp.login('00000000-0000-0000-0000-00000000097a');
update public.outgoing_calendars set include_own_private = false, include_secret = true, include_notes = false,
  include_sources = array['app'], include_others = true where id = pg_temp.id('cal');
select pg_temp.login(null);
select ok(not pg_temp.has(pg_temp.tok('cal'), 'my_private'), 'private Plans off: mine are out');
select ok(pg_temp.has(pg_temp.tok('cal'), 'kept_from_alex') and pg_temp.has(pg_temp.tok('cal'), 'my_surprise')
  and not pg_temp.has(pg_temp.tok('cal'), 'kept_from_me'), 'surprises on: other surprises are in, never one kept from me');
select ok(not pg_temp.has(pg_temp.tok('cal'), 'by_claude'), 'only "Added in Cocon": assistant Plans are out');
select ok(pg_temp.has(pg_temp.tok('cal'), 'others'), 'Other ticked: Plans for Others are in');
select is((select p -> 'notes' from jsonb_array_elements(public.get_outgoing_calendar_plans(pg_temp.tok('cal')) -> 'plans') p
  where p ->> 'id' = pg_temp.id('with_notes')::text), 'null'::jsonb, 'notes off: none are sent');
select is((select x -> 'override' from jsonb_array_elements(public.get_outgoing_calendar_plans(pg_temp.tok('cal')) -> 'plans') p,
  jsonb_array_elements(p -> 'exceptions') x where p ->> 'id' = pg_temp.id('alex_weekly')::text),
  '{"title":"Family swim"}'::jsonb, 'notes off: not even a changed date''s');
select is(public.get_outgoing_calendar_plans(pg_temp.tok('cal')) -> 'calendar' ->> 'language', 'en', 'an "automatic" owner gets English (Q9)');
select pg_temp.login('00000000-0000-0000-0000-00000000097a');
select public.set_my_language('fr');
select throws_ok(format($$ update public.outgoing_calendars set people_member_ids = array[%L]::uuid[] where id = %L $$, pg_temp.id('nina'), pg_temp.id('cal')),
  '23514', 'outgoing_calendar_people', 'nor can a change tick someone outside the family');
select pg_temp.login(null);
select is(public.get_outgoing_calendar_plans(pg_temp.tok('cal')) -> 'calendar' ->> 'language', 'fr', 'and a French owner French');

-- SC-004: a reset kills the old link at once.
select pg_temp.login('00000000-0000-0000-0000-00000000097a');
insert into tokens select 'new', public.reset_outgoing_calendar_link(pg_temp.id('cal'));
select pg_temp.login(null);
select is(public.get_outgoing_calendar_plans(pg_temp.tok('cal')), null, 'after a reset the old token returns nothing');
select ok(pg_temp.tok('new') <> pg_temp.tok('cal') and public.get_outgoing_calendar_plans(pg_temp.tok('new')) is not null, 'the new one works');
select is(public.get_outgoing_calendar_plans('not-a-token'), null, 'an unknown token returns nothing');

-- FR-012: removing a member deletes their calendars and unticks them in the others'.
select pg_temp.login('00000000-0000-0000-0000-00000000097b');
select public.create_outgoing_calendar('Eva''s');
select pg_temp.login('00000000-0000-0000-0000-00000000097a');
update public.outgoing_calendars set people_member_ids = array[pg_temp.id('gabriel'), pg_temp.id('eva')] where id = pg_temp.id('cal');
select public.remove_member('00000000-0000-0000-0000-00000000097b');
reset role;
select is((select count(*)::int from public.outgoing_calendars where owner_member_id = pg_temp.id('eva')), 0, 'Eva''s calendars are gone with her');
select is((select people_member_ids from public.outgoing_calendars where id = pg_temp.id('cal')), array[pg_temp.id('gabriel')],
  'and she''s no longer ticked in Gabriel''s');
select pg_temp.login(null);
select ok(not pg_temp.has(pg_temp.tok('new'), 'kept_from_alex'), 'a surprise whose creator has left is out, even with surprises on');
reset role;

-- Q10: a read-only family keeps its feeds but can't change its calendars. (remove_member's
-- exemption lasts the transaction, which here is the whole test.)
select set_config('cocon.read_only_exempt', '', true);
update public.families set free_from = now() - interval '31 days' where id = pg_temp.id('demanges');
select pg_temp.login('00000000-0000-0000-0000-00000000097a');
select throws_ok($$ select public.create_outgoing_calendar('Another') $$, '42501', 'read_only', 'read-only: creating is refused');
select throws_ok(format($$ delete from public.outgoing_calendars where id = %L $$, pg_temp.id('cal')), '42501', 'read_only', 'and deleting');
select throws_ok(format($$ update public.outgoing_calendars set name = 'New name' where id = %L $$, pg_temp.id('cal')), '42501', 'read_only', 'and changing');
select throws_ok(format($$ select public.reset_outgoing_calendar_link(%L) $$, pg_temp.id('cal')), '42501', 'read_only', 'and resetting the link');
select pg_temp.login(null);
select isnt(public.get_outgoing_calendar_plans(pg_temp.tok('new')), null, 'but the feed keeps working');

select * from finish();
rollback;
