-- Spec 105 dev scripts (Lists). LOCAL ONLY: never run them in Studio against staging or prod.
-- Run one block at a time in Studio (http://127.0.0.1:54323) › SQL Editor.
-- Replace YOUR_EMAIL with the email you sign in with. Every list added here carries
-- settings {"dev": "105"}, so block B removes exactly those and nothing else.

-- A. Five lists (six rows with Groceries), so the Lists tab shows search and chips: one checklist,
--    several checklists, none, an Only me list, and one with "tap washer" inside it.
with me as (
  select m.family_id, u.id as user_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL'
)
insert into public.lists (family_id, type, name, visibility, body, settings, created_by, edited_by)
select me.family_id, 'classic', x.name, x.visibility, x.body, '{"dev": "105"}'::jsonb, me.user_id, me.user_id
from me, (values
  ('Weekend jobs', 'family', E'Plan for **Saturday**. James naps 1–3 pm, so do the noisy jobs then.\n\n**Jobs**\n\n- [x] Clear the gutters\n- [x] Change the hallway bulbs\n- [ ] Fix the dripping bathroom tap\n- [ ] Put up James’s shelf\n- [ ] Pump the bike tyres\n\nTo buy for it: tap washer, 15 mm.'),
  ('Before we leave', 'family', E'- [ ] Passports\n- [ ] Chargers\n\nThen, at the door:\n\n- [ ] Close the shutters\n- [ ] Water the plants'),
  ('Books to read', 'family', E'The Pugh book Eva liked\nSomething by Le Guin'),
  ('Birthday ideas', 'private', E'- [ ] A kite for James'),
  ('Packing for Brittany', 'family', E'Sun cream\nRain coats')
) as x(name, visibility, body);

-- B. Put everything back: removes the lists from block A (their pins go with them).
delete from public.lists where settings ->> 'dev' = '105'
  and family_id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
