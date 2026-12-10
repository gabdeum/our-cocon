-- Spec 096 dev scripts (Home v2). LOCAL ONLY: never run them in Studio against staging or prod.
-- Run one block at a time in Studio (http://127.0.0.1:54323) › SQL Editor.
-- Replace YOUR_EMAIL with the email you sign in with. Everything added here has the note
-- 'dev-096', so block D removes exactly that and nothing else.

-- A. A busy day: a trip with a place (for the other member, or you when you're alone), a birthday
--    today, school holidays until next week, and four plans with a set time. Home's sentence starts
--    "Big day: it’s … and … is in Lyon.", Today's plans shows the beige block and "See all 4 plans today".
with me as (
  select m.id as member_id, m.family_id, u.id as user_id,
    (now() at time zone coalesce((select s.home_time_zone from public.family_calendar_settings s where s.family_id = m.family_id), 'UTC'))::date as today
  from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL'
), other as (
  select coalesce((select m.id from public.members m, me where m.family_id = me.family_id and m.id <> me.member_id order by m.joined_at limit 1), (select member_id from me)) as member_id
), plans (title, category, location, start_day, end_day, time_type, start_time, end_time, who) as (
  values
    ('Lyon work trip', 'travel', 'Lyon', 0, 1, 'all_day', null, null, 'other'),
    ('Grandma’s birthday', 'birthday', null, 0, 0, 'all_day', null, null, 'me'),
    ('School holidays', 'school', null, -3, 7, 'all_day', null, null, 'everyone'),
    ('Swim class', 'sport', null, 0, 0, 'custom', '10:30', '11:15', 'me'),
    ('Lunch by the beach', 'social', null, 0, 0, 'custom', '13:00', '14:30', 'everyone'),
    ('Surf lesson', 'sport', null, 0, 0, 'custom', '16:00', '17:30', 'me'),
    ('Dinner by the port', 'social', null, 0, 0, 'custom', '20:00', '22:00', 'everyone')
), made as (
  insert into public.events (family_id, title, category, location, notes, starts_on, ends_on, time_type, start_time, end_time, recurrence, created_by)
  select me.family_id, p.title, p.category, p.location, 'dev-096', me.today + p.start_day, me.today + p.end_day, p.time_type, p.start_time, p.end_time,
    case when p.category = 'birthday' then '{"freq": "yearly", "ends": {"type": "never"}}'::jsonb end, me.user_id
  from plans p, me
  returning id, family_id, title
)
insert into public.event_members (family_id, event_id, who, member_id)
select made.family_id, made.id, case when p.who = 'everyone' then 'everyone' else 'member' end,
  case p.who when 'me' then (select member_id from me) when 'other' then (select member_id from other) end
from made join plans p on p.title = made.title;

-- B. My to-dos: two late ones of yours, one for Everyone today, one for the other member (it must
--    NOT show on your Home), and one tomorrow (shows as "Next one" once you tick the others).
with me as (
  select m.id as member_id, m.family_id, u.id as user_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL'
), other as (
  select m.id as member_id from public.members m, me where m.family_id = me.family_id and m.id <> me.member_id order by m.joined_at limit 1
)
insert into public.reminders (family_id, title, notes, assignee_id, due_at, has_time, rollover, created_by)
select me.family_id, t.title, 'dev-096', t.assignee, t.due_at, t.has_time, 'day', me.user_id
from me, (values
  ('Water the plants', (select member_id from me), now() - interval '2 days', false),
  ('Call the car insurance', (select member_id from me), now() - interval '1 day', false),
  ('Reply to Léa’s party invite', null::uuid, now(), false),
  ('Pay the daycare', (select member_id from other), now(), false),
  ('Book the check-up', (select member_id from me), now() + interval '1 day', false)
) as t (title, assignee, due_at, has_time)
where t.assignee is not null or t.title = 'Reply to Léa’s party invite';

-- C. A recipe being cooked (the dark card under the quick buttons): your family's newest recipe,
--    at step 3. Needs a recipe; on a phone with no timer for it, the card reads "{name} · started just
--    now" (the database stamps the start time). Marked by servings = 49 (Home doesn't show servings) so D stops only this one.
insert into public.cook_sessions (family_id, recipe_id, started_by, started_at, last_active_at, current_step, servings)
select r.family_id, r.id, u.id, now(), now(), 2, 49
from public.recipes r join public.members m on m.family_id = r.family_id join auth.users u on u.id = m.user_id
where u.email = 'YOUR_EMAIL' and r.deleted_at is null
order by r.created_at desc limit 1
on conflict do nothing;

-- D. Put everything back: the plans and to-dos from A and B, and the cook from C (as cancelled,
--    like Stop; sessions are never deleted).
delete from public.events where notes = 'dev-096'
  and family_id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
delete from public.reminders where notes = 'dev-096'
  and family_id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
update public.cook_sessions set status = 'cancelled', cancel_reason = 'user', finished_at = null
where status = 'in_progress' and servings = 49
  and family_id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
