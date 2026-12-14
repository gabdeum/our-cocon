-- Spec 103 FR-005: my_checkin_status() gives a founder household's next check-in date and the open
-- check-in the member hasn't sent; null for anyone else, and only to a signed-in member.
begin;
select plan(15);

create function pg_temp.login(uid uuid, r text default 'authenticated') returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', r)::text, true);
  execute format('set local role %I', r);
end;
$$;
grant execute on function pg_temp.login(uuid, text) to public;
create temp table ids (name text primary key, id uuid);
grant all on ids to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
grant execute on function pg_temp.id(text) to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000103a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000103b', 'sam@example.com'),
  ('00000000-0000-0000-0000-00000000103c', 'eva@example.com');
create temp table tokens (token text);
grant all on tokens to public;
select pg_temp.login('00000000-0000-0000-0000-00000000103a');
select public.create_family('The Demanges', 'Gabriel');
insert into ids values ('demanges', public.my_family_id()), ('gabriel', public._my_member_id());
insert into tokens select public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000103c');
select public.accept_invite((select token from tokens), 'Eva');
select pg_temp.login('00000000-0000-0000-0000-00000000103b');
select public.create_family('The Others', 'Sam');

-- SC-004: not a founder, nothing to show.
select is(public.my_checkin_status(), null, 'null for a household that isn''t a founder');

reset role;
update public.families set founders_joined_at = now() - interval '1 day' where id = pg_temp.id('demanges');
select pg_temp.login('00000000-0000-0000-0000-00000000103a');
select is((public.my_checkin_status() ->> 'next_on')::date, ((now() - interval '1 day') at time zone 'UTC')::date + 3, 'first one: 3 days after joining');
select is(public.my_checkin_status() ->> 'open_instance_id', null, 'none open');
select is((public.my_checkin_status() ->> 'today')::date, (now() at time zone 'UTC')::date, 'today at home');

-- A check-in made 2 days ago, open, the member still to answer.
reset role;
with i as (
  insert into public.survey_instances (family_id, sets, snapshot, created_at, expires_at)
  values (pg_temp.id('demanges'), '[{"feature": "cooking_mode", "scenario": "heavy", "version": 1}]', '{}', now() - interval '2 days', now() + interval '5 days')
  returning id
)
insert into ids select 'instance', id from i;
insert into public.survey_recipients (instance_id, family_id, member_id) values (pg_temp.id('instance'), pg_temp.id('demanges'), pg_temp.id('gabriel'));
select pg_temp.login('00000000-0000-0000-0000-00000000103a');
select is((public.my_checkin_status() ->> 'next_on')::date, ((now() - interval '2 days') at time zone 'UTC')::date + 14, 'the last one + 14 days');
select is((public.my_checkin_status() ->> 'open_instance_id')::uuid, pg_temp.id('instance'), 'the open one, to answer now');
-- Eva isn't one of its recipients: the date, nothing to answer.
select pg_temp.login('00000000-0000-0000-0000-00000000103c');
select is(public.my_checkin_status() ->> 'open_instance_id', null, 'not a recipient: nothing to answer');
select is((public.my_checkin_status() ->> 'next_on')::date, ((now() - interval '2 days') at time zone 'UTC')::date + 14, 'the same date for every member');
-- Another household never sees the founders' status.
select pg_temp.login('00000000-0000-0000-0000-00000000103b');
select is(public.my_checkin_status(), null, 'another household: null');

reset role;
update public.survey_recipients set status = 'done' where instance_id = pg_temp.id('instance');
insert into public.survey_overrides (family_id, cadence_days) values (pg_temp.id('demanges'), 7);
select pg_temp.login('00000000-0000-0000-0000-00000000103a');
select is(public.my_checkin_status() ->> 'open_instance_id', null, 'sent: nothing to answer');
select is((public.my_checkin_status() ->> 'next_on')::date, ((now() - interval '2 days') at time zone 'UTC')::date + 7, 'the override''s cadence');

reset role;
update public.survey_overrides set paused = true where family_id = pg_temp.id('demanges');
select pg_temp.login('00000000-0000-0000-0000-00000000103a');
select ok(public.my_checkin_status() ? 'next_on' and public.my_checkin_status() ->> 'next_on' is null, 'paused: no date');

reset role;
update public.families set founders_left_at = now() where id = pg_temp.id('demanges');
select pg_temp.login('00000000-0000-0000-0000-00000000103a');
select is(public.my_checkin_status(), null, 'left the circle: null');

reset role;
set local role anon;
select throws_ok($$ select public.my_checkin_status() $$, '42501', null, 'signed out: refused');
reset role;
set local role cocon_assistant;
select throws_ok($$ select public.my_checkin_status() $$, '42501', null, 'an assistant: refused');

select * from finish();
rollback;
