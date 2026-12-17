-- Spec 108 on dev: Supabase Studio › SQL Editor. Set the email to the account you test with, run
-- one block at a time. Each block that changes something has the block that puts it back.
-- The list these act on: the newest gift list in that person's family (make one in the app first,
-- add a few gifts, and share it by link with "Guests can edit" on).
-- The fake guest's browser id is 00000000-0000-4000-8000-000000000108: it's never yours, so these
-- rows show as "Taken" on your own guest page.

-- A. Another guest chipped in $45 on the newest gift that takes chip-ins (the gift needs a price):
--    the family page shows "$45 of …", the guest page the bar, Edit gift "Chipped in" with
--    "Remove this part". Name "Mamie Claire", note "dev-108".
with me as (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'gabriel@cocon.local'),
gift as (
  select g.id, g.list_id, g.family_id, g.currency from public.gifts g
  join public.lists l on l.id = g.list_id join me on me.family_id = l.family_id
  where l.type = 'gift' and l.deleted_at is null and g.deleted_at is null and g.chip_in and g.price_cents >= 4500
  order by l.created_at desc, g.created_at desc limit 1)
insert into public.gift_chip_ins (family_id, list_id, gift_id, guest_key, amount_cents, currency, way_app, guest_name, message)
select family_id, list_id, id, '00000000-0000-4000-8000-000000000108', 4500, coalesce(currency, 'USD'), 'venmo', 'Mamie Claire', 'dev-108'
from gift;

-- B. Puts A back.
delete from public.gift_chip_ins c using public.members m join auth.users u on u.id = m.user_id
where u.email = 'gabriel@cocon.local' and c.family_id = m.family_id and c.message = 'dev-108';

-- C. Another guest ordered the newest gift nobody has yet: "Taken" everywhere, Edit gift shows the
--    claim card with "Free this gift". With Surprise on and a date ahead, the family sees no name;
--    change the date to yesterday in List settings to see "From Mamie Claire" and the note.
with me as (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'gabriel@cocon.local'),
gift as (
  select g.id, g.list_id, g.family_id from public.gifts g
  join public.lists l on l.id = g.list_id join me on me.family_id = l.family_id
  where l.type = 'gift' and l.deleted_at is null and g.deleted_at is null
    and not exists (select 1 from public.gift_claims c where c.gift_id = g.id and c.status in ('held', 'ordered'))
    and not exists (select 1 from public.gift_chip_ins c where c.gift_id = g.id)
  order by l.created_at desc, g.created_at desc limit 1)
insert into public.gift_claims (family_id, list_id, gift_id, guest_key, status, guest_name, guest_contact, tracking, message)
select family_id, list_id, id, '00000000-0000-4000-8000-000000000108', 'ordered', 'Mamie Claire', 'claire@example.com', '1Z999AA10123456784', 'dev-108'
from gift;

-- D. Puts C back (also after "Free this gift", which keeps the row as released).
delete from public.gift_claims c using public.members m join auth.users u on u.id = m.user_id
where u.email = 'gabriel@cocon.local' and c.family_id = m.family_id and c.message = 'dev-108';

-- E. SC-002 without waiting an hour: your own holds on that list ran out a minute ago. Reload the
--    guest page: the gift is free again ("I’m getting this"), and PostHog gets
--    gift_claim_released {reason: expired}. Nothing to put back.
update public.gift_claims c set held_until = now() - interval '1 minute'
from public.members m join auth.users u on u.id = m.user_id
where u.email = 'gabriel@cocon.local' and c.family_id = m.family_id and c.status = 'held';

-- F. FR-012: every guest on your links has used their 10 claims this hour, so the next
--    "I’m getting this" shows "Too many changes for now. Try again later.".
update public.gift_guest_writes w set window_start = now(), claims = 10
from public.list_share_links k join public.members m on m.family_id = k.family_id join auth.users u on u.id = m.user_id
where u.email = 'gabriel@cocon.local' and w.link_id = k.id;

-- G. Puts F back: the counts start again.
delete from public.gift_guest_writes w
using public.list_share_links k join public.members m on m.family_id = k.family_id join auth.users u on u.id = m.user_id
where u.email = 'gabriel@cocon.local' and w.link_id = k.id;
