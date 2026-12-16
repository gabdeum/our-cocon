-- Spec 105: the Lists tab. One `lists` row per list the family keeps (Groceries stays its own
-- tables); this spec's type is the classic list, whose body is a note in the exact format of Plan
-- and To-do notes (packages/schemas/notes.ts). Gift lists (107), Movies & series (109) and Places
-- (110) add their rows in their own tables, under a list of their type.
--
-- Build plan decisions (specs/BUILD-PLAN-lists.md):
-- NC-6: "has this member edited a list once" lives in member_list_settings.
-- NC-8: a list body is a note with its own limit, 20 000 characters (notes stop at 5 000).
-- NC-12: a private ("Only me") list is seen and changed by its creator only; later child tables
--        check it through `_sees_list`.

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  type text not null check (type in ('classic', 'gift', 'movie', 'place')),
  name text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  -- FR-001: 'private' is "Only me": its creator alone sees it (RLS below).
  visibility text not null default 'family' check (visibility in ('family', 'private')),
  -- FR-011: a note, classic lists only.
  body text not null default '' check (char_length(body) <= 20000),
  -- Type-specific (Zod per type in packages/schemas/lists.ts).
  settings jsonb not null default '{}' check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 8192),
  -- "Edited by Eva · 2 h ago": the last change to the name or the body, ticks included.
  edited_by uuid references auth.users (id) on delete set null,
  edited_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'app',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, family_id),
  check (type = 'classic' or body = '')
);
create index lists_family on public.lists (family_id, deleted_at);
create index lists_family_deleted on public.lists (family_id, deleted_at desc) where deleted_at is not null;

-- SC-004: a tick reaches the other phones (the app's `['lists', …]` query keys refetch).
select public._family_table('public.lists', live => true);
create trigger lists_deleted before insert or update on public.lists
  for each row execute function public._stamp_soft_delete();
-- Spec 095: deletes are refused for a read-only family, like every family table.
create trigger lists_read_only before delete on public.lists
  for each row execute function public._refuse_read_only_delete();

-- Whether the caller sees a list: a family list, or a private one they made. Policies call it (and
-- 107–110's child tables), so members can execute it; it only answers for the caller's family.
create function public._sees_list(vis text, creator uuid) returns boolean
language sql stable set search_path = '' as $$
  select vis = 'family' or creator = auth.uid()
$$;
create function public._sees_list(lid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.lists l
    where l.id = lid and l.family_id = public.my_family_id() and public._sees_list(l.visibility, l.created_by)
  )
$$;

-- FR-001, FR-008: anyone in the family reads and changes a family list; an Only me list, only its
-- creator. Only the creator can make a list private (the check after the change). Deletes are soft
-- (FR-009): removed for good only by the nightly purge, or from Recently deleted.
drop policy "members read their family's rows" on public.lists;
drop policy "members add to their family" on public.lists;
drop policy "members change their family's rows" on public.lists;
drop policy "members remove their family's rows" on public.lists;
create policy "members read the lists they see" on public.lists
  for select to authenticated using (family_id = public.my_family_id() and public._sees_list(visibility, created_by));
create policy "members add lists to their family" on public.lists
  for insert to authenticated with check (family_id = public.my_family_id());
create policy "members change the lists they see" on public.lists
  for update to authenticated using (family_id = public.my_family_id() and public._sees_list(visibility, created_by))
  with check (family_id = public.my_family_id() and public._sees_list(visibility, created_by));
create policy "members remove the deleted lists they see" on public.lists
  for delete to authenticated using (family_id = public.my_family_id() and public._sees_list(visibility, created_by) and deleted_at is not null);
-- The type never changes; who edited and when are the database's.
revoke insert, update on public.lists from authenticated;
grant insert (family_id, type, name, visibility, body, settings) on public.lists to authenticated;
grant update (name, visibility, body, settings, deleted_at) on public.lists to authenticated;

create function public._stamp_list_edited() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.edited_by := coalesce(auth.uid(), new.edited_by);
    new.edited_at := now();
  elsif new.name is distinct from old.name or new.body is distinct from old.body then
    new.edited_by := coalesce(auth.uid(), new.edited_by);
    new.edited_at := now();
  else
    new.edited_by := old.edited_by;
    new.edited_at := old.edited_at;
  end if;
  return new;
end;
$$;
create trigger lists_edited before insert or update on public.lists
  for each row execute function public._stamp_list_edited();

-- FR-010 (spec 075's way): a tick saves the body only if it's still the one the tick was made on,
-- so two ticks at once never undo each other. False: the body moved on; the app refetches and the
-- member ticks again on what's there now.
create function public.set_list_body(p_list uuid, p_from text, p_to text) returns boolean
language plpgsql set search_path = '' as $$
declare
  n integer;
begin
  update public.lists l set body = p_to where l.id = p_list and l.type = 'classic' and l.body = p_from and l.deleted_at is null;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- FR-012: the editor's ✓. Saves the name and body whatever happened meanwhile (last save wins), and
-- says who changed the list since the member opened it (`p_seen`, the edited_at they started
-- from), when it wasn't them, for the toast "Eva changed this list while you were editing."
create function public.save_list(p_list uuid, p_name text, p_body text, p_seen timestamptz) returns uuid
language plpgsql set search_path = '' as $$
declare
  was public.lists;
begin
  select * into was from public.lists l where l.id = p_list and l.deleted_at is null for update;
  if was.id is null then
    raise exception 'list_not_found' using errcode = 'P0002';
  end if;
  update public.lists l set name = p_name, body = p_body where l.id = p_list;
  if was.edited_at > p_seen and was.edited_by is distinct from auth.uid() then
    return was.edited_by;
  end if;
  return null;
end;
$$;

-- FR-002: pins, per member. `list_key` is a list's id or 'groceries'. Groceries is pinned for
-- everyone until they unpin it: no row means pinned, `pinned_at` null means unpinned. A deleted
-- list keeps its pins, so a restore brings them back (SC-006).
create table public.list_pins (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  member_id uuid not null,
  list_key text not null check (list_key = 'groceries' or list_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  pinned_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'app',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (member_id, list_key),
  foreign key (member_id, family_id) references public.members (id, family_id) on delete cascade
);

-- NC-6: what a member has seen of Lists. FR-013's hint shows until they've edited a list once.
create table public.member_list_settings (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  member_id uuid not null unique,
  edit_hint_done_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'app',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (member_id, family_id) references public.members (id, family_id) on delete cascade
);

-- Personal and private: each member reads and writes only their own rows.
select public._family_table('public.list_pins', live => false);
select public._family_table('public.member_list_settings', live => false);
do $$
declare
  t text;
begin
  foreach t in array array['list_pins', 'member_list_settings'] loop
    execute format('drop policy "members read their family''s rows" on public.%I', t);
    execute format('drop policy "members add to their family" on public.%I', t);
    execute format('drop policy "members change their family''s rows" on public.%I', t);
    execute format('drop policy "members remove their family''s rows" on public.%I', t);
    execute format('create policy "members read their own rows" on public.%I for select to authenticated
      using (family_id = public.my_family_id() and member_id = public._my_member_id())', t);
    execute format('create policy "members add their own rows" on public.%I for insert to authenticated
      with check (family_id = public.my_family_id() and member_id = public._my_member_id())', t);
    execute format('create policy "members change their own rows" on public.%I for update to authenticated
      using (family_id = public.my_family_id() and member_id = public._my_member_id())
      with check (family_id = public.my_family_id() and member_id = public._my_member_id())', t);
    execute format('create policy "members remove their own rows" on public.%I for delete to authenticated
      using (family_id = public.my_family_id() and member_id = public._my_member_id())', t);
  end loop;
end;
$$;

-- Pins and the hint are a member's own settings, like member_recipe_settings: a read-only family
-- (spec 095) still pins, unpins and dismisses.
create or replace function public._read_only_exempt_table(t name) returns boolean
language sql immutable set search_path = '' as $$
  select t in ('member_calendar_settings', 'member_recipe_settings', 'ai_permissions', 'cook_sessions', 'list_pins', 'member_list_settings')
$$;

-- A list removed for good takes its pins with it.
create function public._list_gone_pins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.list_pins p where p.family_id = old.family_id and p.list_key = old.id::text;
  return old;
end;
$$;
create trigger lists_gone_pins after delete on public.lists
  for each row execute function public._list_gone_pins();

-- A member who leaves takes their Only me lists with them: nobody else could ever see them.
create function public._member_leaves_lists() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.lists l where l.family_id = old.family_id and l.visibility = 'private' and l.created_by = old.user_id;
  return old;
end;
$$;
create trigger members_leave_lists before delete on public.members
  for each row execute function public._member_leaves_lists();

-- Deleting an account also sets `created_by` to null (on delete set null), maybe before the member
-- row goes: an Only me list left with no maker goes too, whichever cascade runs first.
create function public._orphan_private_list() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.lists l where l.id = new.id;
  return null;
end;
$$;
create trigger lists_orphan_private after update of created_by on public.lists
  for each row when (new.created_by is null and new.visibility = 'private')
  execute function public._orphan_private_list();

-- FR-009: the nightly job (server only, scripts/purge-deleted.ts) removes lists deleted over 30
-- days ago, with everything in them (their child tables cascade) and their pins.
create function public.purge_deleted_lists() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  delete from public.lists l
  where (l.deleted_at is not null and l.deleted_at < now() - interval '30 days')
     or (l.visibility = 'private' and l.created_by is null);
  get diagnostics n = row_count;
  return n;
end;
$$;

grant execute on function public._sees_list(text, uuid), public._sees_list(uuid),
  public.set_list_body(uuid, text, text), public.save_list(uuid, text, text, timestamptz)
  to authenticated;
revoke execute on function public.purge_deleted_lists() from public, anon, authenticated;
grant execute on function public.purge_deleted_lists() to service_role;
