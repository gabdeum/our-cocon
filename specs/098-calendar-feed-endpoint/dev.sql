-- Spec 098 on dev: the feed has no screen until 099, so these make a calendar and a repeating Plan
-- for you, as you (the database checks them like the app will). Paste each part into Supabase
-- Studio's SQL Editor (http://127.0.0.1:54323 → SQL Editor). Change the email to the one you sign in with.

-- 0. Only if step 1 or 2 says "read_only" (your family's free period has ended, common on an old
--    local database): give your family a free plan for a day. Part 4 takes it away again.
update public.families set complimentary_until = now() + interval '1 day'
where id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'gabriel@cocon.local');

-- 1. A calendar of your Plans and Everyone's, and its address. Open the address in a browser (the
--    file downloads), or in macOS Calendar: File → New Calendar Subscription → paste it.
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = 'gabriel@cocon.local'), 'role', 'authenticated')::text, true);
set local role authenticated;
select 'http://localhost:8787/' || (public.create_outgoing_calendar('Cocon test') ->> 'token') || '.ics' as feed_url;
commit;

-- 2. "Swimming (test)": every week from next Saturday for everyone, the morning slot. The second
--    Saturday is cancelled; the third moves to the Sunday afternoon and is called "Swimming (moved)".
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = 'gabriel@cocon.local'), 'role', 'authenticated')::text, true);
set local role authenticated;
select public.save_event(
  jsonb_build_object('title', 'Swimming (test)', 'starts_on', d, 'ends_on', d, 'time_type', 'slot', 'slots', jsonb_build_array('morning'),
    'notes', E'Bring:\n- [ ] Goggles\n- [x] Towel', 'recurrence', '{"freq":"weekly","ends":{"type":"never"}}'::jsonb),
  '["everyone"]'::jsonb) as swim_id
from (select current_date + 7 - (extract(dow from current_date)::int + 1) % 7 as d) next_saturday;
insert into public.event_exceptions (family_id, event_id, occurrence_date, cancelled, override)
select e.family_id, e.id, e.starts_on + 7, true, null from public.events e where e.title = 'Swimming (test)' and e.deleted_at is null
union all
select e.family_id, e.id, e.starts_on + 14, false, jsonb_build_object('starts_on', e.starts_on + 15, 'ends_on', e.starts_on + 15, 'slots', jsonb_build_array('afternoon'), 'title', 'Swimming (moved)')
from public.events e where e.title = 'Swimming (test)' and e.deleted_at is null
returning occurrence_date, cancelled, override ->> 'title' as moved_title;
commit;

-- 3. Reset the calendar's link (what "Reset link" will do in 099): the old address now answers
--    "not found"; the new one is shown.
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = 'gabriel@cocon.local'), 'role', 'authenticated')::text, true);
set local role authenticated;
select 'http://localhost:8787/' || public.reset_outgoing_calendar_link(
  (select o.id from public.outgoing_calendars o where o.name = 'Cocon test' order by o.created_at desc limit 1)
) || '.ics' as new_feed_url;
commit;

-- 4. Put everything back: your outgoing calendars, the test Plan, then the free plan from step 0
--    (if you ran it; a family that had a free plan of its own before shouldn't run the update).
delete from public.outgoing_calendars
where owner_member_id in (
  select m.id from public.members m join auth.users u on u.id = m.user_id where u.email = 'gabriel@cocon.local'
);
delete from public.events
where title = 'Swimming (test)'
  and family_id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'gabriel@cocon.local');
update public.families set complimentary_until = null
where id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'gabriel@cocon.local')
  and complimentary_until between now() and now() + interval '1 day';
