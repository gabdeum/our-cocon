-- Spec 107: gift lists, the family's side. A gift list is a `lists` row of type 'gift' (spec 105);
-- its settings (date, layout, Surprise, chip-in, the ways to chip in, the delivery address) live in
-- `lists.settings`, checked by GiftListSettings (packages/schemas/gifts.ts). Its gifts live here.
-- Claims and chip-ins are spec 108's tables.
--
-- Build plan NC-12: a gift has `family_id`, and a private ("Only me") list's gifts are as hidden as
-- the list: every policy also asks `_sees_list(list_id)`.

create table public.gifts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  list_id uuid not null,
  name text not null check (char_length(name) between 1 and 120 and name = btrim(name)),
  -- In the currency's smallest unit (cents). Null: no price.
  price_cents bigint check (price_cents between 0 and 99999999999),
  currency text check (currency ~ '^[A-Z]{3}$'),
  -- FR-001: https only.
  shop_url text check (shop_url ~ '^https://[^\s]+$' and char_length(shop_url) <= 2048),
  shop_name text check (char_length(shop_name) between 1 and 80),
  -- `<family>/<list>/<uuid>.jpg` in the gift-photos bucket (below).
  photo_path text,
  -- FR-006: Markdown, shown to guests on the gift (spec 108).
  note text not null default '' check (char_length(note) <= 1000),
  most_wanted boolean not null default false,
  -- FR-006: starts from the list's setting; the gift can change it.
  chip_in boolean not null default true,
  position integer not null default 0,
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'app',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A gift can't point at another family's list.
  foreign key (list_id, family_id) references public.lists (id, family_id) on delete cascade,
  -- Its photo is in its own family's and list's folder, so replacing it never removes another's.
  check (photo_path is null or photo_path ~ ('^' || family_id::text || '/' || list_id::text || '/[0-9a-f-]{36}\.jpg$'))
);
create index gifts_list on public.gifts (list_id, deleted_at);

-- The list's other phones refetch (`['gifts', …]` query keys).
select public._family_table('public.gifts', live => true);
create trigger gifts_deleted before insert or update on public.gifts
  for each row execute function public._stamp_soft_delete();
-- Spec 095: deletes are refused for a read-only family, like every family table.
create trigger gifts_read_only before delete on public.gifts
  for each row execute function public._refuse_read_only_delete();

-- NC-12: the family's rows, and only on a list the member sees.
drop policy "members read their family's rows" on public.gifts;
drop policy "members add to their family" on public.gifts;
drop policy "members change their family's rows" on public.gifts;
drop policy "members remove their family's rows" on public.gifts;
create policy "members read the gifts of the lists they see" on public.gifts
  for select to authenticated using (family_id = public.my_family_id() and public._sees_list(list_id));
create policy "members add gifts to the lists they see" on public.gifts
  for insert to authenticated with check (family_id = public.my_family_id() and public._sees_list(list_id));
create policy "members change the gifts of the lists they see" on public.gifts
  for update to authenticated using (family_id = public.my_family_id() and public._sees_list(list_id))
  with check (family_id = public.my_family_id() and public._sees_list(list_id));
create policy "members remove the deleted gifts of the lists they see" on public.gifts
  for delete to authenticated using (family_id = public.my_family_id() and public._sees_list(list_id) and deleted_at is not null);
-- A gift stays on its list; who and when are the database's.
revoke insert, update on public.gifts from authenticated;
grant insert (family_id, list_id, name, price_cents, currency, shop_url, shop_name, photo_path, note, most_wanted, chip_in)
  on public.gifts to authenticated;
grant update (name, price_cents, currency, shop_url, shop_name, photo_path, note, most_wanted, chip_in, position, deleted_at)
  on public.gifts to authenticated;

-- Gifts only go on a gift list that isn't deleted, and a new one goes last.
create function public._gift_on_gift_list() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.lists l where l.id = new.list_id and l.type = 'gift' and l.deleted_at is null) then
    raise exception 'not_a_gift_list' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    new.position := coalesce((select max(g.position) + 1 from public.gifts g where g.list_id = new.list_id), 0);
  end if;
  return new;
end;
$$;
-- One gift per photo: replacing a gift's photo removes the old file, which no other gift may use.
create unique index gifts_photo_path_key on public.gifts (photo_path) where photo_path is not null;

create trigger gifts_on_gift_list before insert on public.gifts
  for each row execute function public._gift_on_gift_list();

-- FR-002: a list's settings change one field at a time (a merge), so two people changing
-- different settings at once both keep theirs. Gift lists only, and only their keys; the values'
-- shape is checked by whoever reads them (giftListSettings in the app and, spec 108, the server).
create function public.set_list_settings(p_list uuid, p_patch jsonb) returns boolean
language plpgsql set search_path = '' as $$
declare
  n integer;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'bad_settings' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k where k not in ('event_date', 'layout', 'surprise', 'chip_in', 'ways', 'delivery')) then
    raise exception 'bad_settings' using errcode = '22023';
  end if;
  update public.lists l set settings = l.settings || p_patch where l.id = p_list and l.type = 'gift' and l.deleted_at is null;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- --- Photos (FR-005) ----------------------------------------------------------------------------
-- Private, like recipe photos: shown through short-lived signed links. The app resizes to 2000 px
-- JPEG before upload, the shop's photo included (gift-preview brings its bytes to the app).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gift-photos', 'gift-photos', false, 5242880, array['image/jpeg']);

-- True when the path's list folder is a list of the caller's family they see (a private list's
-- photos are its creator's alone), and, to add one, not deleted. Compared as text, so a malformed
-- path is simply false.
create function public._gift_folder(path text, adding boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and exists (
    select 1 from public.lists l
    where l.family_id::text = split_part(path, '/', 1) and l.id::text = split_part(path, '/', 2)
      and l.family_id = public.my_family_id() and l.type = 'gift'
      and public._sees_list(l.visibility, l.created_by)
      and (not adding or l.deleted_at is null)
  );
$$;
-- Storage policies run as the member.
grant execute on function public._gift_folder(text, boolean) to authenticated;

create policy "members read the gift photos of lists they see" on storage.objects for select to authenticated using (
  bucket_id = 'gift-photos' and public._gift_folder(name, false));
create policy "members add gift photos to lists they see" on storage.objects for insert to authenticated with check (
  bucket_id = 'gift-photos' and public._gift_folder(name, true) and public.my_family_writable());
create policy "members remove gift photos of lists they see" on storage.objects for delete to authenticated using (
  bucket_id = 'gift-photos' and public._gift_folder(name, false) and public.my_family_writable());

-- The nightly job (scripts/purge-deleted.ts): gifts deleted over 30 days ago (constitution VI:
-- kept for Undo and, spec 111, an assistant's undo), then the photos no gift uses any more (a replaced or removed photo, a cancelled form, a
-- gift or list removed for good), once a day old so a form still open keeps its upload.
create function public.purge_deleted_gifts() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  delete from public.gifts g where g.deleted_at is not null and g.deleted_at < now() - interval '30 days';
  get diagnostics n = row_count;
  return n;
end;
$$;
create function public.unused_gift_photos() returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'gift-photos' and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.gifts g where g.photo_path = o.name)
  order by o.name
  limit 1000;
$$;

-- --- gift-preview's limit (FR-010) ----------------------------------------------------------------
-- 30 pages per member per hour, counted by the function as the member; and, apart, 30 shop photos
-- (the one picked, fetched when the gift is saved). One row per member.
create table public.gift_preview_calls (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_start timestamptz not null default now(),
  pages integer not null default 0,
  photos integer not null default 0
);
alter table public.gift_preview_calls enable row level security;
revoke all on public.gift_preview_calls from anon, authenticated;

-- True when the caller may fetch one more page (or photo) this hour, and counts it. Members only.
create function public.gift_preview_call(p_photo boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c public.gift_preview_calls;
begin
  if me is null or public.my_family_id() is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  insert into public.gift_preview_calls (user_id) values (me) on conflict (user_id) do nothing;
  select * into c from public.gift_preview_calls x where x.user_id = me for update;
  if c.window_start <= now() - interval '1 hour' then
    update public.gift_preview_calls x set window_start = now(), pages = 0, photos = 0 where x.user_id = me;
    c.pages := 0;
    c.photos := 0;
  end if;
  if (case when p_photo then c.photos else c.pages end) >= 30 then
    return false;
  end if;
  update public.gift_preview_calls x
  set pages = c.pages + (case when p_photo then 0 else 1 end), photos = c.photos + (case when p_photo then 1 else 0 end)
  where x.user_id = me;
  return true;
end;
$$;

grant execute on function public.set_list_settings(uuid, jsonb), public.gift_preview_call(boolean) to authenticated;
revoke execute on function public.purge_deleted_gifts(), public.unused_gift_photos() from public, anon, authenticated;
grant execute on function public.purge_deleted_gifts(), public.unused_gift_photos() to service_role;
