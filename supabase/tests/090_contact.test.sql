-- Spec 090 FR-008: the contact form's limit, 5 an hour per (hashed) address, for the service role only.
begin;
select plan(17);


-- Nobody but the service role reads the table or calls the functions.
set local role anon;
select throws_ok('select * from public.contact_attempts', '42501', null, 'anon can''t read the attempts');
reset role;
set local role authenticated;
select throws_ok('select * from public.contact_attempts', '42501', null, 'a signed-in member can''t read them either');
reset role;
select ok(not has_function_privilege('anon', 'public.contact_attempt(text)', 'execute'), 'anon can''t call contact_attempt');
select ok(not has_function_privilege('authenticated', 'public.contact_attempt(text)', 'execute'), 'nor can a member');
select ok(not has_function_privilege('authenticated', 'public.purge_contact_attempts()', 'execute'), 'nor purge them');
select ok(has_function_privilege('service_role', 'public.contact_attempt(text)', 'execute'), 'the service role can');

set local role service_role;
-- Five an hour from one address, then no.
select ok(public.contact_attempt(repeat('a', 64)), 'the 1st message sends');
select ok(public.contact_attempt(repeat('a', 64)) and public.contact_attempt(repeat('a', 64)) and public.contact_attempt(repeat('a', 64)), 'the 2nd to 4th send');
select ok(public.contact_attempt(repeat('a', 64)), 'the 5th sends');
select ok(not public.contact_attempt(repeat('a', 64)), 'the 6th in the hour doesn''t');
select ok(public.contact_attempt(repeat('b', 64)), 'another address still sends');
select is((select count(*)::int from public.contact_attempts where who = repeat('a', 64)), 5, 'a refused attempt isn''t counted');

-- An hour later the address can send again; after a day the rows go.
update public.contact_attempts set created_at = now() - interval '61 minutes' where who = repeat('a', 64);
select ok(public.contact_attempt(repeat('a', 64)), 'after an hour it sends again');
update public.contact_attempts set created_at = now() - interval '25 hours' where who = repeat('b', 64);
select is(public.purge_contact_attempts(), 1, 'the nightly purge removes rows over a day old');
update public.contact_attempts set created_at = now() - interval '25 hours';
select ok(public.contact_attempt(repeat('c', 64)), 'a new address sends');
select is((select count(*)::int from public.contact_attempts), 1, 'each attempt also clears rows over a day old');

select throws_ok($$ select public.contact_attempt('eva@example.com') $$, '22023', null, 'it takes only the hash, never an address');

reset role;
select * from finish();
rollback;
