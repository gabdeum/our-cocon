-- Spec 100 FR-010: "Pause at night" (member_calendar_settings.quiet_enabled). On by default; each
-- member changes only their own; off, family_quiet_hours gives null hours for them.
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

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000100a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000100b', 'eva@example.com');
select pg_temp.login('00000000-0000-0000-0000-00000000100a');
select public.create_family('The Demanges', 'Gabriel');
insert into tokens select 'eva', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000100b');
select public.accept_invite((select token from tokens where name = 'eva'), 'Eva');

-- On by default, with or without a settings row.
select pg_temp.login('00000000-0000-0000-0000-00000000100a');
insert into public.member_calendar_settings (family_id) values (public.my_family_id());
select is((select quiet_enabled from public.member_calendar_settings), true, 'Pause at night is on by default');
select is((select count(*)::int from public.family_quiet_hours() where quiet_from is null), 0, 'everyone''s quiet hours show while it''s on (Eva has no row yet)');

-- Each member turns their own off.
select lives_ok($$ update public.member_calendar_settings set quiet_enabled = false $$, 'a member turns theirs off');
select throws_ok($$ update public.member_calendar_settings set quiet_enabled = null $$, '23502', null, 'never to null');
select pg_temp.login('00000000-0000-0000-0000-00000000100b');
select is((select count(*)::int from public.member_calendar_settings), 0, 'another member can''t see that row');
update public.member_calendar_settings set quiet_enabled = true;
select pg_temp.login('00000000-0000-0000-0000-00000000100a');
select is((select quiet_enabled from public.member_calendar_settings), false, 'nor change it');

-- family_quiet_hours: null hours for the member who turned it off, the others' as before.
select is((select array_agg(coalesce(quiet_from, 'none') || '–' || coalesce(quiet_to, 'none') order by quiet_from nulls first) from public.family_quiet_hours()),
  array['none–none', '22:00–07:00'], 'off: no quiet hours for Gabriel; Eva keeps the defaults');
select pg_temp.login(null);
select throws_ok($$ select * from public.family_quiet_hours() $$, '42501', null, 'signed out can''t ask');

select * from finish();
rollback;
