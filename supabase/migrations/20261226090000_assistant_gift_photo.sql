-- Spec 113 FR-008: an assistant can give an item on a wish list its photo from an image address,
-- also one that's already on the list (update_gift). The file goes to the list's own folder (spec
-- 111's storage policy), and the table's check keeps `photo_path` in that folder.
grant update (photo_path) on public.gifts to cocon_assistant;

-- The photo an assistant replaced is kept while its change can still be undone (7 days, and a day
-- more), so Undo brings back a photo that's still there. Otherwise as spec 107 left it.
create or replace function public.unused_gift_photos() returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'gift-photos' and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.gifts g where g.photo_path = o.name)
    and not exists (
      select 1 from public.activity a
      where a.target_kind = 'gifts' and a.action = 'update' and a.source <> 'app'
        and a.created_at > now() - interval '8 days' and a.payload -> 'before' ->> 'photo_path' = o.name)
  order by o.name
  limit 1000;
$$;
