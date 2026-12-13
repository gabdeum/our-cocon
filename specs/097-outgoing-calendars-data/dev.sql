-- Spec 097 on dev: an outgoing calendar has no screen until 099. Paste each part into Supabase
-- Studio's SQL Editor (http://127.0.0.1:54323 → SQL Editor). Change the email to the one you sign in with.

-- 0. Only if step 1 says "read_only" (your family's free period has ended, common on an old local
--    database): give your family a free plan for a day. Part 3 takes it away again.
update public.families set complimentary_until = now() + interval '1 day'
where id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'gabriel@example.com');

-- 1. Create a calendar for you (as you, so the database checks it like the app will), and show its token.
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = 'gabriel@example.com'), 'role', 'authenticated')::text, true);
set local role authenticated;
select public.create_outgoing_calendar('Cocon test') as created;
commit;

-- 2. What the feed (spec 098) will get, signed out with only the token. Paste the token from step 1.
begin;
set local role anon;
select jsonb_pretty(public.get_outgoing_calendar_plans('PASTE-THE-TOKEN-HERE'));
rollback;

-- 3. Put everything back: remove every outgoing calendar of yours, then the free plan from step 0
--    (if you ran it; a family that had a free plan of its own before shouldn't run the update).
delete from public.outgoing_calendars
where owner_member_id in (
  select m.id from public.members m join auth.users u on u.id = m.user_id where u.email = 'gabriel@example.com'
);
update public.families set complimentary_until = null
where id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'gabriel@example.com')
  and complimentary_until between now() and now() + interval '1 day';
