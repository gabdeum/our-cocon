-- Spec 098 FR-013 (build plan Q5): a ticket exports one Plan exactly as the member sees it, once,
-- for five minutes. Nobody reads the tickets table; assistants and signed-out callers can't make one.
begin;
select plan(23);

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
create temp table ids (name text primary key, id uuid);
create temp table tokens (name text primary key, token text);
grant all on ids, tokens to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
grant execute on function pg_temp.id(text) to public;
create function pg_temp.tok(n text) returns text language sql as $$ select token from tokens where name = n $$;
grant execute on function pg_temp.tok(text) to public;
create function pg_temp.ev(n text, who jsonb, extra jsonb default '{}', surprise jsonb default null) returns void language sql as $$
  insert into ids select n, public.save_event(
    jsonb_build_object('title', n, 'starts_on', current_date + 3, 'ends_on', current_date + 3, 'time_type', 'all_day') || extra,
    who, null, surprise);
$$;
grant execute on function pg_temp.ev(text, jsonb, jsonb, jsonb) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000098a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000098b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000098d', 'nina@example.com');
insert into public.oauth_client_sources (client_id, source) values ('c98', 'claude');

select pg_temp.login('00000000-0000-0000-0000-00000000098a');
select public.create_family('The Demanges', 'Gabriel');
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000098b');
select public.accept_invite(pg_temp.tok('eva'), 'Eva');
select pg_temp.login('00000000-0000-0000-0000-00000000098d');
select public.create_family('The Others', 'Nina');
reset role;
insert into ids select 'gabriel', id from public.members where user_id = '00000000-0000-0000-0000-00000000098a';
insert into ids select 'eva', id from public.members where user_id = '00000000-0000-0000-0000-00000000098b';

-- Eva's Plans: one for everyone, one private, one surprise kept from Gabriel.
select pg_temp.login('00000000-0000-0000-0000-00000000098b');
select pg_temp.ev('swim', '["everyone"]', '{"notes":"- [ ] towel","location":"Pool","recurrence":{"freq":"weekly","ends":{"type":"never"}}}');
select pg_temp.ev('eva_private', '["everyone"]', '{"visibility":"private"}');
select pg_temp.ev('party', '["everyone"]', '{"visibility":"surprise","notes":"Cake at Lea''s"}',
  jsonb_build_object('hidden_from', jsonb_build_array(pg_temp.id('gabriel')), 'cover_title', 'Errands', 'cover_note', 'Back by six'));
reset role;
insert into public.event_exceptions (family_id, event_id, occurrence_date, cancelled)
select e.family_id, e.id, current_date + 10, true from public.events e where e.id = pg_temp.id('swim');

-- Nobody reads the table.
select pg_temp.login('00000000-0000-0000-0000-00000000098a');
insert into tokens select 'swim', public.create_event_ics_ticket(pg_temp.id('swim'), current_date + 3);
select ok(pg_temp.tok('swim') ~ '^[A-Za-z0-9_-]{43}$', 'a ticket is 43 characters of base64url');
select throws_ok($$ select * from public.event_ics_tickets $$, '42501', null, 'members can''t read tickets');
select throws_ok($$ insert into public.event_ics_tickets (family_id, user_id, ticket_hash, source, payload) values (gen_random_uuid(), gen_random_uuid(), repeat('a', 64), 'event_page', '{}') $$,
  '42501', null, 'or write them');
reset role;
select is((select ticket_hash from public.event_ics_tickets limit 1), encode(extensions.digest(pg_temp.tok('swim'), 'sha256'), 'hex'),
  'only the ticket''s sha256 is kept');

-- Who may make one.
select ok(not has_function_privilege('anon', 'public.create_event_ics_ticket(uuid, date, text)', 'execute'), 'signed out can''t make a ticket');
select ok(not has_function_privilege('cocon_assistant', 'public.create_event_ics_ticket(uuid, date, text)', 'execute'), 'assistants can''t');
select ok(has_function_privilege('anon', 'public.redeem_event_ics_ticket(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.redeem_event_ics_ticket(text)', 'execute'), 'only the feed server (anon) redeems');

select pg_temp.login('00000000-0000-0000-0000-00000000098a');
select throws_ok(format($$ select public.create_event_ics_ticket(%L, current_date) $$, pg_temp.id('eva_private')),
  'P0002', 'event_not_found', 'someone else''s private Plan ("Busy") can''t be exported');
select throws_ok(format($$ select public.create_event_ics_ticket(%L, current_date, 'share') $$, pg_temp.id('swim')),
  '22023', 'invalid_source', 'an unknown source is refused');
select pg_temp.login('00000000-0000-0000-0000-00000000098d');
select throws_ok(format($$ select public.create_event_ics_ticket(%L, current_date) $$, pg_temp.id('swim')),
  'P0002', 'event_not_found', 'another family''s Plan can''t be exported');

-- Redeeming: the Plan as seen, once.
select pg_temp.login(null);
create temp table got as select public.redeem_event_ics_ticket(pg_temp.tok('swim')) p;
select is((select p #>> '{plan,title}' from got), 'swim', 'the ticket gives its Plan');
select is((select row(p #>> '{plan,notes}', p #>> '{plan,location}', p #>> '{plan,recurrence,freq}', p ->> 'source', p ->> 'user_id', p #>> '{calendar,language}')::text from got),
  row('- [ ] towel', 'Pool', 'weekly', 'event_page', '00000000-0000-0000-0000-00000000098a', 'en')::text,
  'with its notes, place, whole series (Q6), source and who asked');
select is((select jsonb_array_length(p #> '{plan,exceptions}') from got), 1, 'and its cancelled date');
select ok(not ((select p -> 'plan' from got) ?| array['members', 'responsible_member_id', 'created_by', 'visibility', 'surprise']),
  'never people, who made it or its privacy');
select is(public.redeem_event_ics_ticket(pg_temp.tok('swim')), null, 'a ticket works once');

-- A surprise kept from Gabriel exports its cover, even for a date whose title and notes changed.
reset role;
insert into public.event_exceptions (family_id, event_id, occurrence_date, override)
select e.family_id, e.id, current_date + 3, '{"title":"Lea''s party (moved)","notes":"Hide the cake","slots":["evening"],"time_type":"slot"}'::jsonb
from public.events e where e.id = pg_temp.id('party');
select pg_temp.login('00000000-0000-0000-0000-00000000098a');
insert into tokens select 'party', public.create_event_ics_ticket(pg_temp.id('party'), current_date + 3);
select pg_temp.login(null);
select is((select row(p #>> '{plan,title}', p #>> '{plan,notes}')::text from (select public.redeem_event_ics_ticket(pg_temp.tok('party')) p) x),
  row('Errands', 'Back by six')::text, 'a surprise kept from me exports its cover, never the real Plan');
select pg_temp.login('00000000-0000-0000-0000-00000000098a');
insert into tokens select 'party2', public.create_event_ics_ticket(pg_temp.id('party'), current_date + 3);
select pg_temp.login(null);
select is((select p #> '{plan,exceptions,0,override}' from (select public.redeem_event_ics_ticket(pg_temp.tok('party2')) p) x),
  '{"slots":["evening"],"time_type":"slot"}'::jsonb, 'nor a changed date''s real title or notes');

-- A deleted Plan can't be exported.
select pg_temp.login('00000000-0000-0000-0000-00000000098b');
update public.events set deleted_at = now() where id = pg_temp.id('eva_private');
select pg_temp.ev('gone', '["everyone"]');
update public.events set deleted_at = now() where id = pg_temp.id('gone');
select pg_temp.login('00000000-0000-0000-0000-00000000098a');
select throws_ok(format($$ select public.create_event_ics_ticket(%L, current_date) $$, pg_temp.id('gone')),
  'P0002', 'event_not_found', 'a deleted Plan can''t be exported');

-- At most 20 live tickets each.
select lives_ok($$ select public.create_event_ics_ticket(pg_temp.id('swim'), current_date) from generate_series(1, 20) $$, 'twenty live tickets are fine');
select throws_ok($$ select public.create_event_ics_ticket(pg_temp.id('swim'), current_date) $$, '54000', 'too_many_tickets', 'the twenty-first is refused');

-- Five minutes.
reset role;
delete from public.event_ics_tickets;
select pg_temp.login('00000000-0000-0000-0000-00000000098a');
insert into tokens select 'late', public.create_event_ics_ticket(pg_temp.id('swim'), current_date);
reset role;
update public.event_ics_tickets set expires_at = now() - interval '1 second';
select pg_temp.login(null);
select is(public.redeem_event_ics_ticket(pg_temp.tok('late')), null, 'an expired ticket gives nothing');
select pg_temp.login('00000000-0000-0000-0000-00000000098b');
select public.create_event_ics_ticket(pg_temp.id('swim'), current_date);
reset role;
select is((select count(*)::int from public.event_ics_tickets where expires_at <= now()), 0, 'anyone''s new ticket clears everyone''s expired ones');
select pg_temp.login(null);
select is(public.redeem_event_ics_ticket(repeat('a', 43)), null, 'an unknown one gives nothing');

select * from finish();
rollback;
