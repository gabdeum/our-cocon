-- Spec 086: one family invite with a 6-digit code and a link, valid 24 hours.
begin;
select plan(41);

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

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000086a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000086b', 'lea@example.com'),
  ('00000000-0000-0000-0000-00000000086c', 'marie@example.com'),
  ('00000000-0000-0000-0000-00000000086d', 'stranger@example.com'),
  ('00000000-0000-0000-0000-00000000086e', 'james@example.com');

create temp table invite (name text primary key, data jsonb);
grant all on invite to authenticated, anon;

-- FR-001: the family's invite: a 43-character token, a 6-digit code, 24 hours.
select pg_temp.login('00000000-0000-0000-0000-00000000086a');
select public.create_family('The Martin Cocon', 'Gabriel Martin');
insert into invite select 'first', public.current_invite();
select is(char_length((select data ->> 'token' from invite where name = 'first')), 43, 'the token is 32 random bytes, base64url');
select ok((select data ->> 'code' from invite where name = 'first') ~ '^[0-9]{6}$', 'the code is 6 digits');
select is(((select data ->> 'expires_at' from invite where name = 'first')::timestamptz), now() + interval '24 hours', 'it works for 24 hours');
select is((select (data ->> 'created')::boolean from invite where name = 'first'), true, 'the first one is made');
select is((select (data ->> 'renewed')::boolean from invite where name = 'first'), false, 'and is not a renewal');
select is(public.current_invite() ->> 'code', (select data ->> 'code' from invite where name = 'first'), 'opening it again shows the same code');
select is((public.current_invite() ->> 'created')::boolean, false, 'opening it again makes nothing');
select is(public.create_invite(), (select data ->> 'token' from invite where name = 'first'), 'create_invite gives the same link');
select throws_ok($$ select token from public.invites $$, '42501', null, 'members cannot read the token directly');
select throws_ok($$ select code from public.invites $$, '42501', null, 'members cannot read the code directly');

-- US2 / FR-005: Léa types the code and sees the card (first names and colours only).
select pg_temp.login('00000000-0000-0000-0000-00000000086b');
select is(public.lookup_invite((select data ->> 'code' from invite where name = 'first')),
  jsonb_build_object('status', 'found', 'token', (select data ->> 'token' from invite where name = 'first'),
    'family_name', 'The Martin Cocon', 'inviter_name', 'Gabriel', 'members', '[{"name": "Gabriel", "color": "honey"}]'::jsonb),
  'a code finds the invite card and the token to join with');
select lives_ok($$ select public.accept_invite((select data ->> 'token' from invite where name = 'first'), 'Léa') $$, 'Léa joins');

-- FR-002: anyone can use it until it expires.
select pg_temp.login('00000000-0000-0000-0000-00000000086c');
select lives_ok($$ select public.accept_invite((select data ->> 'token' from invite where name = 'first'), 'Marie') $$, 'Marie joins with the same invite');
select is((select count(*)::int from public.members), 3, 'three of them now');

-- Edge: not found, and the rate limit (5 wrong codes in 10 minutes per account).
select pg_temp.login('00000000-0000-0000-0000-00000000086d');
select is(public.lookup_invite('12345'), '{"status": "not_found"}'::jsonb, 'not 6 digits: not found');
select is(public.lookup_invite(case when (select data ->> 'code' from invite where name = 'first') = '000000' then '000001' else '000000' end),
  '{"status": "not_found"}'::jsonb, 'a wrong code: not found');
select public.lookup_invite('99999' || n) from generate_series(1, 3) n where '99999' || n <> (select data ->> 'code' from invite where name = 'first');
select is(public.lookup_invite((select data ->> 'code' from invite where name = 'first')) ->> 'status', 'rate_limited', 'after 5 wrong codes even the right one waits');
reset role;
-- Deleting the account and signing in again with the same email doesn't start over.
delete from auth.users where id = '00000000-0000-0000-0000-00000000086d';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000086d2', 'Stranger@example.com');
select pg_temp.login('00000000-0000-0000-0000-0000000086d2');
select is(public.lookup_invite('000000') ->> 'status', 'rate_limited', 'a new account with the same email still waits');
reset role;
update public.invite_lookup_failures set created_at = now() - interval '11 minutes';
select pg_temp.login('00000000-0000-0000-0000-0000000086d2');
select is(public.lookup_invite((select data ->> 'code' from invite where name = 'first')) ->> 'status', 'found', 'wrong codes older than 10 minutes no longer count');
reset role;
select is((select count(*)::int from public.invite_lookup_failures), 0, 'old failures are cleared');
select pg_temp.login('00000000-0000-0000-0000-0000000086d2');
select throws_ok($$ select * from public.invite_lookup_failures $$, '42501', null, 'nobody reads the failures');

-- US3 / SC-001: 24 hours later the code says expired, with who to ask.
reset role;
update public.invites set created_at = now() - interval '24 hours', expires_at = now()
  where code = (select data ->> 'code' from invite where name = 'first');
select pg_temp.login('00000000-0000-0000-0000-0000000086d2');
select is(public.lookup_invite((select data ->> 'code' from invite where name = 'first')), '{"status": "expired", "inviter_name": "Gabriel"}'::jsonb, 'an expired code says who to ask, by first name');
select throws_ok($$ select public.accept_invite((select data ->> 'token' from invite where name = 'first'), 'Sam') $$, 'invite_expired', 'an expired link fails');

-- Edge: opening Invite after 24 hours makes a new code automatically.
select pg_temp.login('00000000-0000-0000-0000-00000000086b');
insert into invite select 'second', public.current_invite();
select is((select (data ->> 'renewed')::boolean from invite where name = 'second'), true, 'any member opening it after 24 hours gets a new one');
select isnt((select data ->> 'token' from invite where name = 'second'), (select data ->> 'token' from invite where name = 'first'), 'with a new link');

-- FR-002: stopping it makes it fail at once.
select public.revoke_invite();
select pg_temp.login('00000000-0000-0000-0000-0000000086d2');
select is(public.lookup_invite((select data ->> 'code' from invite where name = 'second')) ->> 'status', 'not_found', 'a stopped code is gone');
reset role;
select is((select revoked_by from public.invites where token_hash = public._token_hash((select data ->> 'token' from invite where name = 'second'))), '00000000-0000-0000-0000-00000000086b'::uuid, 'it records who stopped it');
select pg_temp.login('00000000-0000-0000-0000-0000000086d2');
select throws_ok($$ select public.accept_invite((select data ->> 'token' from invite where name = 'second'), 'Sam') $$, 'invite_expired', 'a stopped link fails');
select is(public.invite_status((select data ->> 'token' from invite where name = 'second')), '{"status": "expired"}'::jsonb, 'a stopped link previews as expired');

-- Managed members (spec 033): one per person, single use, with a code.
select pg_temp.login('00000000-0000-0000-0000-00000000086a');
insert into invite select 'james-member', jsonb_build_object('id', public.add_managed_member('James', null));
insert into invite select 'james', public.current_invite((select (data ->> 'id')::uuid from invite where name = 'james-member'));
select ok((select data ->> 'code' from invite where name = 'james') ~ '^[0-9]{6}$', 'a managed member''s invite has a code too');
select isnt((select data ->> 'token' from invite where name = 'james'), public.current_invite() ->> 'token', 'and is not the family invite');
select pg_temp.login('00000000-0000-0000-0000-00000000086e');
select is(public.lookup_invite((select data ->> 'code' from invite where name = 'james')) ->> 'member_name', 'James', 'the card says who you join as');
select lives_ok($$ select public.accept_invite((select data ->> 'token' from invite where name = 'james'), 'James') $$, 'James links his account');
select pg_temp.login('00000000-0000-0000-0000-0000000086d2');
select throws_ok($$ select public.accept_invite((select data ->> 'token' from invite where name = 'james'), 'Sam') $$, 'invite_expired', 'a managed member''s invite is single use');

-- Another family can't reach this one's invites.
select pg_temp.login('00000000-0000-0000-0000-0000000086d2');
select public.create_family('The Other Cocon', 'Sam');
select throws_ok($$ select public.current_invite((select (data ->> 'id')::uuid from invite where name = 'james-member')) $$, 'not_a_member', 'no invite for another family''s member');
select throws_ok($$ select public.revoke_invite((select (data ->> 'id')::uuid from invite where name = 'james-member')) $$, 'not_a_member', 'nor stopping one');
select public.revoke_invite();
reset role;
select is((select count(*)::int from public.invites i join public.families f on f.id = i.family_id where f.name = 'The Martin Cocon' and i.revoked_at is not null and i.revoked_by = '00000000-0000-0000-0000-0000000086d2'), 0, 'stopping your own leaves another family''s alone');
select pg_temp.login('00000000-0000-0000-0000-0000000086d2');
select throws_ok($$ select public._new_code() $$, '42501', null, 'members cannot draw codes');

-- Who can call what.
select pg_temp.login(null);
select throws_ok($$ select public.lookup_invite('123456') $$, '42501', null, 'signed out cannot look codes up');
select throws_ok($$ select public.current_invite() $$, '42501', null, 'signed out cannot make invites');
select pg_temp.login('00000000-0000-0000-0000-00000000086e');
select lives_ok($$ select public.current_invite() $$, 'James, now with an account, can invite too');

select * from finish();
rollback;
