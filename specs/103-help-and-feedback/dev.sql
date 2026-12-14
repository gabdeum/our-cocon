-- Spec 103 dev scripts: the Founders' circle row on Help & feedback (FR-005, SC-004).
-- Run one block at a time in Studio (http://127.0.0.1:54323) › SQL Editor. Replace YOUR_EMAIL with
-- the email you sign in with. Step Z puts everything back.

-- A. Where your family stands now (note founders_joined_at, to put it back in step Z).
select f.id, f.name, f.founders_joined_at, f.founders_left_at
from public.families f
where f.id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');

-- B. A founder family whose last check-in was 10 days ago (answered): Help & feedback reads
--    "Next check-in in 4 days", with no "Answer now".
update public.families set founders_joined_at = now() - interval '30 days', founders_left_at = null
where id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
insert into public.survey_instances (family_id, sets, snapshot, status, source, created_at, expires_at, first_completed_at)
select m.family_id, '[{"dev": true}]', '{}', 'completed', 'override', now() - interval '10 days', now() - interval '3 days', now() - interval '9 days'
from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL';

-- C. Check-ins paused by the admin override: the row reads "Your family is a founder", no date.
insert into public.survey_overrides (family_id, paused)
select m.family_id, true from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL'
on conflict (family_id) do update set paused = true;

-- D. "Answer now" needs a real check-in (its questions): undo C, make yourself an app admin, then
--    Menu › Family check-ins › "Send a check-in now"; the notifier (`pnpm dev`) makes it within a minute.
update public.survey_overrides set paused = false
where family_id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
insert into public.app_admins (user_id) select id from auth.users where email = 'YOUR_EMAIL' on conflict do nothing;

-- Z. Put everything back: no fake or real check-ins, no override, not an admin, not a founder.
--    If your family was a founder before step B, set founders_joined_at back to what step A showed.
delete from public.survey_instances
where family_id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
delete from public.survey_overrides
where family_id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
update public.families set founders_joined_at = null, founders_left_at = null
where id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
delete from public.app_admins where user_id = (select id from auth.users where email = 'YOUR_EMAIL');
