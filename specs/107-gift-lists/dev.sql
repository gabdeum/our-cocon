-- Spec 107 on dev: Supabase Studio › SQL Editor. Set the email to the account you test with, run
-- one block at a time. Each block that changes something has the block that puts it back.
-- The list these act on: the newest gift list in that person's family (make one in the app first:
-- Lists › + › Gift ideas).

-- A. Eight gifts at once, to see the boxes fill 2, 3 and 4 columns (two most wanted, prices in
--    dollars and euros, no photos). Marked with the note "dev-107".
with me as (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'gabriel@cocon.local'),
list as (
  select l.id, l.family_id from public.lists l join me on me.family_id = l.family_id
  where l.type = 'gift' and l.deleted_at is null order by l.created_at desc limit 1)
insert into public.gifts (family_id, list_id, name, price_cents, currency, shop_name, most_wanted, note)
select list.family_id, list.id, g.name, g.price, g.cur, g.shop, g.wanted, 'dev-107'
from list, (values
  ('LEGO Friends Heartlake City School', 12900, 'USD', 'LEGO', true),
  ('Roller skates, size 33', 5999, 'EUR', 'Decathlon', false),
  ('Watercolour set', 2450, 'EUR', null, false),
  ('Bike helmet with lights', 3900, 'USD', 'REI', true),
  ('Board game: Dixit', 3499, 'EUR', 'Fnac', false),
  ('Headphones for kids', null, null, null, false),
  ('Library of Harry Potter books', 8900, 'USD', 'Amazon', false),
  ('Swimming goggles', 1299, 'EUR', 'Decathlon', false)
) as g (name, price, cur, shop, wanted);

-- B. Puts A back: removes the "dev-107" gifts (yours stay).
delete from public.gifts g
using public.members m join auth.users u on u.id = m.user_id
where u.email = 'gabriel@cocon.local' and g.family_id = m.family_id and g.note = 'dev-107';

-- C. gift-preview's limit: you've read 30 pages this hour, so the next pasted link shows "We couldn't
--    read that page. Add the details yourself." (the function answers 429).
insert into public.gift_preview_calls (user_id, window_start, pages, photos)
select u.id, now(), 30, 0 from auth.users u where u.email = 'gabriel@cocon.local'
on conflict (user_id) do update set window_start = now(), pages = 30;

-- D. Puts C back: the count starts again.
delete from public.gift_preview_calls c using auth.users u where u.email = 'gabriel@cocon.local' and c.user_id = u.id;

-- E. Delete and Undo after the day is up: a gift deleted 2 days ago, so tonight's purge (or
--    `pnpm purge` locally) removes it for good. Run on a gift named "Swimming goggles" (block A).
update public.gifts g set deleted_at = now() - interval '2 days'
from public.members m join auth.users u on u.id = m.user_id
where u.email = 'gabriel@cocon.local' and g.family_id = m.family_id and g.name = 'Swimming goggles' and g.note = 'dev-107';

-- F. Puts E back (if the purge hasn't run yet): the gift is on the list again.
update public.gifts g set deleted_at = null
from public.members m join auth.users u on u.id = m.user_id
where u.email = 'gabriel@cocon.local' and g.family_id = m.family_id and g.name = 'Swimming goggles' and g.note = 'dev-107';
