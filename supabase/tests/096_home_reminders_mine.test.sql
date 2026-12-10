-- Spec 096 (Home v2) SC-002: Home's "My to-dos" (reminders_home with p_mine) shows mine and
-- Everyone's, never another member's; `total` counts them all for the To-dos quick button.
begin;
select plan(8);

create function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  if uid is null then
    perform set_config('request.jwt.claims', '', true);
    set local role anon;
  else
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    set local role authenticated;
  end if;
end;
$$;
grant execute on function pg_temp.login(uuid) to public;
create temp table tokens (name text primary key, token text);
grant all on tokens to public;
create temp table ids (name text primary key, id uuid);
grant all on ids to public;
create function pg_temp.name(i uuid) returns text language sql as $$ select name from ids where id = i $$;
grant execute on function pg_temp.name(uuid) to public;
create function pg_temp.add(n text, due timestamptz, assignee uuid, snoozed timestamptz default null) returns void language sql as $$
  with r as (
    insert into public.reminders (title, due_at, has_time, rollover, snoozed_until, assignee_id)
    values (n, due, true, 'day', snoozed, assignee) returning id
  )
  insert into ids select n, id from r;
$$;
grant execute on function pg_temp.add(text, timestamptz, uuid, timestamptz) to public;
create function pg_temp.home(mine boolean) returns text[] language sql as $$
  select coalesce(array_agg(pg_temp.name((r ->> 'id')::uuid) order by pg_temp.name((r ->> 'id')::uuid)), '{}')
  from jsonb_array_elements(public.reminders_home('UTC', mine) -> 'rows') r;
$$;
grant execute on function pg_temp.home(boolean) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000096a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000096b', 'eva@example.com');
select pg_temp.login('00000000-0000-0000-0000-00000000096a');
select public.create_family('The Demanges', 'Gabriel');
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000096b');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');

select pg_temp.login('00000000-0000-0000-0000-00000000096a');
insert into ids select 'gabriel', id from public.members where user_id = '00000000-0000-0000-0000-00000000096a';
insert into ids select 'eva', id from public.members where user_id = '00000000-0000-0000-0000-00000000096b';
select pg_temp.add('mine_late', now() - interval '2 days', (select id from ids where name = 'gabriel'));
select pg_temp.add('everyone_today', now() - interval '1 minute', null);
select pg_temp.add('eva_late', now() - interval '1 day', (select id from ids where name = 'eva'));
select pg_temp.add('mine_snoozed', now() - interval '1 day', (select id from ids where name = 'gabriel'), now() + interval '1 day');

select is(pg_temp.home(true), array['everyone_today', 'mine_late'], 'Mine: my to-dos and Everyone''s, never Eva''s, nor a snoozed one');
select is((public.reminders_home('UTC', true) ->> 'total')::int, 2, 'the To-dos count is every open one of mine on Home');
select is(pg_temp.home(false), array['eva_late', 'everyone_today', 'mine_late'], 'without Mine, the whole family as before');
select is((public.reminders_home('UTC') ->> 'total')::int, 3, 'and the old call still works, family-wide');

select pg_temp.login('00000000-0000-0000-0000-00000000096b');
select is(pg_temp.home(true), array['eva_late', 'everyone_today'], 'Eva''s Mine has hers and Everyone''s, not Gabriel''s');
select is((public.reminders_home('UTC', true) ->> 'snoozed')::int, 0, 'and Gabriel''s snoozed one isn''t counted as hers');

select pg_temp.login(null);
select throws_ok($$ select public.reminders_home('UTC', true) $$, '42501', null, 'signed out can''t call it');
reset role;
select is((select count(*)::int from pg_proc where proname = 'reminders_home'), 1, 'only the new signature is left');

select * from finish();
rollback;
