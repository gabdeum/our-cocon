-- Spec 106 on dev: Supabase Studio › SQL Editor. Set the email to the account you test with, run
-- one block at a time. Each block that changes something has the block that puts it back.
-- The link these act on: the newest live link of a list in that person's family.

-- A. "opened by Mamie Claire and 3 others": four guests open the link, one gave a name (spec 108
--    asks for names; this fakes one). Reopen the share sheet to see the line.
with me as (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'gabriel@cocon.local'),
link as (
  select s.* from public.list_share_links s join me on me.family_id = s.family_id
  where s.stopped_at is null and (s.expires_at is null or s.expires_at > now())
  order by s.created_at desc limit 1)
insert into public.list_share_guests (family_id, link_id, list_id, guest, name, source)
select link.family_id, link.id, link.list_id, gen_random_uuid(), g.name, 'dev-106'
from link, (values ('Mamie Claire'), (null), (null), (null)) as g (name);

-- B. Puts A back: removes the fake guests (real guests stay).
delete from public.list_share_guests g
using public.members m join auth.users u on u.id = m.user_id
where u.email = 'gabriel@cocon.local' and g.family_id = m.family_id and g.source = 'dev-106';

-- C. SC-001 "ended": the link's time runs out now (its rules refuse an end in the past, so they're
--    off for this one statement). An open page says "This list is no longer shared." within 15 s.
begin;
alter table public.list_share_links disable trigger list_share_links_rules;
update public.list_share_links s set duration = '1h', expires_at = now() - interval '1 minute'
where s.id = (
  select s2.id from public.list_share_links s2
  join public.members m on m.family_id = s2.family_id join auth.users u on u.id = m.user_id
  where u.email = 'gabriel@cocon.local' and s2.stopped_at is null and (s2.expires_at is null or s2.expires_at > now())
  order by s2.created_at desc limit 1);
alter table public.list_share_links enable trigger list_share_links_rules;
commit;

-- D. Puts C back: the ended link is live again, Until I stop (unless a new link was made meanwhile).
begin;
alter table public.list_share_links disable trigger list_share_links_rules;
update public.list_share_links s set duration = 'none', expires_at = null
where s.id = (
  select s2.id from public.list_share_links s2
  join public.members m on m.family_id = s2.family_id join auth.users u on u.id = m.user_id
  where u.email = 'gabriel@cocon.local' and s2.stopped_at is null and s2.expires_at <= now()
    and not exists (select 1 from public.list_share_links o where o.list_id = s2.list_id and o.stopped_at is null and o.id <> s2.id)
  order by s2.created_at desc limit 1);
alter table public.list_share_links enable trigger list_share_links_rules;
commit;
