-- Spec 111: AI assistants read and change the family's lists (classic, gifts, movies & series),
-- within what each member allows them.
--   - A new per-member permission, "Lists: read and change" (`lists`), Allowed until changed. Off,
--     an assistant can't read the lists' tables either (its own policies ask `ai_allowed('lists')`),
--     and every write to them is refused (`_check_ai_permission`).
--   - The assistant role sees exactly what the member sees (Only me lists included), minus what the
--     app keeps from tools (FR-002): a list's `settings` (payment handles, delivery address and
--     phone) aren't readable, only a gift list's date (`gift_list_dates`), and guests' claims and
--     chip-ins aren't either, only each gift's status and what was raised (`gift_statuses`).
--   - Every assistant write is logged for spec 026 (activity and Undo). A list's rows carry its id
--     and whether it's Only me, so only those who see the list read the entry. A removed gift or
--     title is restored like a recipe, for 30 days. A watch has no Recently deleted (spec 109,
--     decided 2026-12-21): undoing one an assistant logged removes it for good.

-- --- Permission (FR-001) ----------------------------------------------------------------------------

alter table public.ai_permissions add column lists boolean not null default true;

create or replace function public.ai_allowed(permission text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when permission is null or permission not in ('recipes_edit', 'groceries', 'events', 'reminders', 'lists', 'recipes_delete') then false
    when auth.jwt() ->> 'client_id' is null then true
    else coalesce((
      select case permission
        when 'recipes_edit' then p.recipes_edit
        when 'groceries' then p.groceries
        when 'events' then p.events
        when 'reminders' then p.reminders
        when 'lists' then p.lists
        else p.recipes_delete
      end
      from public.ai_permissions p where p.user_id = auth.uid()), true)
  end;
$$;

-- As spec 060 left it, plus the lists' tables: any assistant change to a list, a gift, a title or
-- a watch needs `lists` (removing one too: there's no separate switch for it).
create or replace function public._check_ai_permission() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ignored text[] := array['updated_at', 'updated_by', 'deleted_at', 'deleted_by'];
  edited boolean;
begin
  if auth.jwt() ->> 'client_id' is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_table_name in ('grocery_items', 'grocery_recipes') then
    if not public.ai_allowed('groceries') then
      raise exception 'groceries' using errcode = '42501', hint = 'ai_not_allowed';
    end if;
  elsif tg_table_name in ('events', 'event_members', 'event_exceptions', 'event_surprise') then
    if not public.ai_allowed('events') then
      raise exception 'events' using errcode = '42501', hint = 'ai_not_allowed';
    end if;
  elsif tg_table_name in ('reminders', 'reminder_occurrences') then
    if not public.ai_allowed('reminders') then
      raise exception 'reminders' using errcode = '42501', hint = 'ai_not_allowed';
    end if;
  elsif tg_table_name in ('lists', 'gifts', 'list_titles', 'title_watches') then
    if not public.ai_allowed('lists') then
      raise exception 'lists' using errcode = '42501', hint = 'ai_not_allowed';
    end if;
  elsif tg_table_name = 'recipes' and tg_op = 'UPDATE' then
    if new.deleted_at is distinct from old.deleted_at and not public.ai_allowed('recipes_delete') then
      raise exception 'recipes_delete' using errcode = '42501', hint = 'ai_not_allowed';
    end if;
    -- A recipe's updated_at, touched when its rows change, is part of that change, not an edit.
    edited := (to_jsonb(new) - ignored) <> (to_jsonb(old) - ignored);
    if edited and not public.ai_allowed('recipes_edit') then
      raise exception 'recipes_edit' using errcode = '42501', hint = 'ai_not_allowed';
    end if;
  elsif not public.ai_allowed('recipes_edit') then
    raise exception 'recipes_edit' using errcode = '42501', hint = 'ai_not_allowed';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger a_ai_permission before insert or update or delete on public.lists
  for each row execute function public._check_ai_permission();
create trigger a_ai_permission before insert or update or delete on public.gifts
  for each row execute function public._check_ai_permission();
create trigger a_ai_permission before insert or update or delete on public.list_titles
  for each row execute function public._check_ai_permission();
create trigger a_ai_permission before insert or update or delete on public.title_watches
  for each row execute function public._check_ai_permission();

-- --- What the assistant role reads and writes (FR-002 to FR-006) ----------------------------------

-- The assistant role has no `auth` schema: its policies use the definer helpers (`_sees_list(uuid)`,
-- `_sees_title`, `_my_member_id`), and each asks the member's switch first.

-- Lists: everything but `settings`. Added as classic, gift or movie; renamed and their note
-- changed (set_list_body); never moved to Only me or back, never deleted by an assistant.
grant select (id, family_id, type, name, visibility, body, edited_by, edited_at, edited_via_link, deleted_at,
  created_by, created_at, updated_at, source) on public.lists to cocon_assistant;
grant insert (family_id, type, name, visibility, body) on public.lists to cocon_assistant;
grant update (name, body) on public.lists to cocon_assistant;
-- The row's own fields (a new row isn't there yet for `_sees_list(id)`), through a definer helper:
-- the assistant role can't call `auth.uid()` itself.
create function public._assistant_sees_list(vis text, creator uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select vis = 'family' or creator = auth.uid()
$$;
revoke all on function public._assistant_sees_list(text, uuid) from public, anon;
grant execute on function public._assistant_sees_list(text, uuid) to cocon_assistant;
create policy "assistants read the lists their member sees" on public.lists for select to cocon_assistant
  using (family_id = public.my_family_id() and public.ai_allowed('lists') and public._assistant_sees_list(visibility, created_by));
create policy "assistants add lists to their member's family" on public.lists for insert to cocon_assistant
  with check (family_id = public.my_family_id() and public.ai_allowed('lists'));
create policy "assistants change the lists their member sees" on public.lists for update to cocon_assistant
  using (family_id = public.my_family_id() and public.ai_allowed('lists') and public._assistant_sees_list(visibility, created_by))
  with check (family_id = public.my_family_id() and public._assistant_sees_list(visibility, created_by));

-- Gifts: read, added, changed and sent to Recently deleted (`deleted_at`). The photo is set once,
-- when the gift is added.
grant select on public.gifts to cocon_assistant;
grant insert (family_id, list_id, name, price_cents, currency, shop_url, shop_name, photo_path, note, most_wanted, chip_in)
  on public.gifts to cocon_assistant;
grant update (name, price_cents, currency, shop_url, shop_name, note, most_wanted, chip_in, deleted_at) on public.gifts to cocon_assistant;
create policy "assistants read the gifts of the lists their member sees" on public.gifts for select to cocon_assistant
  using (family_id = public.my_family_id() and public.ai_allowed('lists') and public._sees_list(list_id));
create policy "assistants add gifts to the lists their member sees" on public.gifts for insert to cocon_assistant
  with check (family_id = public.my_family_id() and public.ai_allowed('lists') and public._sees_list(list_id));
create policy "assistants change the gifts of the lists their member sees" on public.gifts for update to cocon_assistant
  using (family_id = public.my_family_id() and public.ai_allowed('lists') and public._sees_list(list_id))
  with check (family_id = public.my_family_id() and public._sees_list(list_id));

-- Titles: added through add_list_title (as the caller) and removed (`deleted_at`).
grant select on public.list_titles to cocon_assistant;
grant insert (family_id, list_id, tmdb_id, kind, title, year, runtime_min, seasons, genres, top_cast, director, overview, poster_path, trailer_youtube_key)
  on public.list_titles to cocon_assistant;
grant update (title, year, runtime_min, seasons, genres, top_cast, director, overview, poster_path, trailer_youtube_key, deleted_at)
  on public.list_titles to cocon_assistant;
create policy "assistants read the titles of the lists their member sees" on public.list_titles for select to cocon_assistant
  using (family_id = public.my_family_id() and public.ai_allowed('lists') and public._sees_list(list_id));
create policy "assistants add titles to the lists their member sees" on public.list_titles for insert to cocon_assistant
  with check (family_id = public.my_family_id() and public.ai_allowed('lists') and public._sees_list(list_id));
create policy "assistants change the titles of the lists their member sees" on public.list_titles for update to cocon_assistant
  using (family_id = public.my_family_id() and public.ai_allowed('lists') and public._sees_list(list_id))
  with check (family_id = public.my_family_id() and public._sees_list(list_id));

-- Watches: read; logged through mark_title_watched only.
grant select on public.title_watches to cocon_assistant;
create policy "assistants read the watches of titles their member sees" on public.title_watches for select to cocon_assistant
  using (family_id = public.my_family_id() and public.ai_allowed('lists') and public._sees_title(tmdb_id, kind));

-- Pins: the member's own, to say what's pinned for them.
grant select on public.list_pins to cocon_assistant;
create policy "assistants read their member's pins" on public.list_pins for select to cocon_assistant
  using (family_id = public.my_family_id() and member_id = public._my_member_id() and public.ai_allowed('lists'));

-- A gift list's date and whether it takes chip-ins, and nothing else of its settings: its id,
-- `event_date` (YYYY-MM-DD, null when none) and `chip_in` (a new gift starts from it, spec 107
-- FR-006), for the gift lists the caller sees.
create function public.gift_list_dates() returns table (list_id uuid, event_date text, chip_in boolean)
language sql stable security definer set search_path = '' as $$
  select l.id, case when l.settings ->> 'event_date' ~ '^\d{4}-\d{2}-\d{2}$' then l.settings ->> 'event_date' end,
    coalesce(l.settings -> 'chip_in', 'true'::jsonb) <> 'false'::jsonb
  from public.lists l
  where l.family_id = public.my_family_id() and l.type = 'gift' and l.deleted_at is null
    and public._sees_list(l.id) and public.ai_allowed('lists')
$$;

-- FR-002, FR-005: each gift's status as the family sees it, never who: taken (a guest holds it to
-- buy or ordered it; a held chip-in doesn't take it) and what guests chipped in so far, in the gift's currency. Gifts nobody touched have
-- no row.
create function public.gift_statuses(p_list uuid) returns table (gift_id uuid, taken boolean, raised_cents bigint)
language sql stable security definer set search_path = '' as $$
  with seen as (
    select 1 where public._sees_list(p_list) and public.ai_allowed('lists')
  ), claimed as (
    select distinct c.gift_id from public.gift_claims c
    where c.list_id = p_list and c.family_id = public.my_family_id() and c.kind = 'buy' and public._gift_claim_active(c) and exists (select 1 from seen)
  ), raised as (
    select c.gift_id, sum(c.amount_cents)::bigint as cents from public.gift_chip_ins c
    where c.list_id = p_list and c.family_id = public.my_family_id() and c.removed_at is null and exists (select 1 from seen)
    group by c.gift_id
  )
  select coalesce(c.gift_id, r.gift_id), c.gift_id is not null, coalesce(r.cents, 0)
  from claimed c full join raised r on r.gift_id = c.gift_id
$$;

-- FR-005 `create_list` with a date: sets only a gift list's `event_date` (the assistant can't
-- write the rest of its settings). False when the list isn't a gift list the caller sees.
create function public.set_gift_list_date(p_list uuid, p_date date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if not public._sees_list(p_list) then
    return false;
  end if;
  update public.lists l
  set settings = case when p_date is null then l.settings - 'event_date' else l.settings || jsonb_build_object('event_date', p_date::text) end
  where l.id = p_list and l.type = 'gift' and l.deleted_at is null and l.family_id = public.my_family_id();
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- The gift's photo, the first the shop's page shows, stored as the member: their lists' folders
-- only, like the app (spec 107 FR-005).
grant usage on schema storage to cocon_assistant;
grant select, insert on storage.objects to cocon_assistant;
grant select on storage.buckets to cocon_assistant;
create policy "assistants read the gift photos of lists their member sees" on storage.objects for select to cocon_assistant using (
  bucket_id = 'gift-photos' and public.ai_allowed('lists') and public._gift_folder(name, false));
create policy "assistants add gift photos to lists their member sees" on storage.objects for insert to cocon_assistant with check (
  bucket_id = 'gift-photos' and public.ai_allowed('lists') and public._gift_folder(name, true) and public.my_family_writable());

-- With Lists off, an assistant can't use the shop and film functions or ask whether a title is on a
-- list either (FR-001). `ai_allowed` is true for the app, so members see no change.
create or replace function public._sees_title(p_tmdb integer, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.ai_allowed('lists') and exists (
    select 1 from public.list_titles t join public.lists l on l.id = t.list_id
    where t.family_id = public.my_family_id() and t.tmdb_id = p_tmdb and t.kind = p_kind
      and t.deleted_at is null and l.deleted_at is null and public._sees_list(l.visibility, l.created_by)
  )
$$;

create or replace function public.gift_preview_call(p_photo boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c public.gift_preview_calls;
begin
  if me is null or public.my_family_id() is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if not public.ai_allowed('lists') then
    raise exception 'lists' using errcode = '42501', hint = 'ai_not_allowed';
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

create or replace function public.titles_call() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c public.title_calls;
begin
  if me is null or public.my_family_id() is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if not public.ai_allowed('lists') then
    raise exception 'lists' using errcode = '42501', hint = 'ai_not_allowed';
  end if;
  insert into public.title_calls (user_id) values (me) on conflict (user_id) do nothing;
  select * into c from public.title_calls x where x.user_id = me for update;
  if c.window_start <= now() - interval '1 hour' then
    update public.title_calls x set window_start = now(), calls = 0 where x.user_id = me;
    c.calls := 0;
  end if;
  if c.calls >= 300 then
    return false;
  end if;
  update public.title_calls x set calls = c.calls + 1 where x.user_id = me;
  return true;
end;
$$;

revoke all on function public.gift_list_dates(), public.gift_statuses(uuid), public.set_gift_list_date(uuid, date) from public, anon;
grant execute on function public.gift_list_dates(), public.gift_statuses(uuid), public.set_gift_list_date(uuid, date) to authenticated, cocon_assistant;
grant execute on function public._sees_list(uuid), public._sees_title(integer, text), public._short_texts(text[], integer),
  public._my_member_id(), public._gift_folder(text, boolean), public.my_family_writable(),
  public.set_list_body(uuid, text, text), public.add_list_title(uuid, jsonb),
  public.mark_title_watched(integer, text, date, uuid[]), public.titles_call(), public.gift_preview_call(boolean)
  to cocon_assistant;

-- --- The activity log (FR-008) ----------------------------------------------------------------------

-- Whether the caller may read a logged row of a list: while the list is there, whoever sees it;
-- once it's gone for good, an Only me list's rows stay with their author.
create function public._sees_logged_list(lid uuid, private boolean, actor uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.lists l where l.id = lid and l.family_id = public.my_family_id()) then public._sees_list(lid)
    else not coalesce(private, false) or actor = auth.uid()
  end;
$$;
-- A watch's row: whoever has the title in a list they see, and its author.
create function public._sees_logged_watch(p_tmdb integer, p_kind text, actor uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select actor = auth.uid() or public._sees_title(p_tmdb, p_kind);
$$;
revoke all on function public._sees_logged_list(uuid, boolean, uuid), public._sees_logged_watch(integer, text, uuid) from public, anon;
grant execute on function public._sees_logged_list(uuid, boolean, uuid), public._sees_logged_watch(integer, text, uuid) to authenticated;

-- As spec 053 left it, plus a list's rows (their list's id) and a watch's (its title). Only rows
-- the database logged carry them; a malformed value is never cast.
alter policy "members read their family's activity" on public.activity
  using (family_id = public.my_family_id() and (action not in ('insert', 'update', 'delete') or (
    (payload ->> 'event_id' is null
      or (payload ->> 'event_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and case when source = 'app'
          then public._sees_logged_app_event((payload ->> 'event_id')::uuid, payload -> 'secret' = 'true'::jsonb, payload -> 'surprise' = 'true'::jsonb, actor_id)
          else public._sees_logged_event((payload ->> 'event_id')::uuid, payload -> 'secret' = 'true'::jsonb, actor_id)
        end))
    and (payload ->> 'list_id' is null
      or (payload ->> 'list_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and public._sees_logged_list((payload ->> 'list_id')::uuid, payload -> 'private_list' = 'true'::jsonb, actor_id)))
    and (target_kind <> 'title_watches'
      or (payload ->> 'tmdb_id' ~ '^[0-9]{1,9}$' and payload ->> 'title_kind' in ('movie', 'series')
        and public._sees_logged_watch((payload ->> 'tmdb_id')::integer, payload ->> 'title_kind', actor_id))))));

-- As spec 092 left it, plus the lists' rows: their list (`list_id`, `list_name`, `private_list`
-- when it's Only me), the gift's or title's name, a watch's title (`tmdb_id`, `title_kind`), and
-- `deleted` when a list, gift or title goes to Recently deleted. One entry never mixes two lists.
create or replace function public._log_assistant_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  was jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  headers jsonb;
  call_id text;
  tool text;
  payload jsonb;
  event_id uuid;
  secret boolean;
  list_id uuid;
  list_name text;
  private_list boolean;
  watched_title text;
begin
  -- Spec 092: what deleting an account changes on its way (leaving events, nulled authors) isn't a
  -- write of theirs to log, and their account is already gone, so the log can't name them.
  if public._leaving() then
    return null;
  end if;
  if tg_op = 'UPDATE' and (r - 'updated_at' - 'updated_by') = (was - 'updated_at' - 'updated_by') then
    return null;
  end if;
  if auth.jwt() ->> 'client_id' is null then
    if auth.uid() is not null then
      perform public._log_app_write(tg_op, tg_table_name, r, was);
    end if;
    return null;
  end if;
  begin
    headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    headers := null;
  end;
  call_id := headers ->> 'x-cocon-call';
  tool := headers ->> 'x-cocon-tool';
  -- The labels come from whoever holds the token, which can call the API directly. A call id only
  -- groups rows of one fresh call by this person and assistant, never undone: otherwise the row is
  -- an entry of its own, so nobody can hide a write in an undone or week-old entry, or another's.
  if call_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and exists (
    select 1 from public.activity a
    where a.family_id = (r ->> 'family_id')::uuid
      and (a.target_id = call_id::uuid and a.action in ('undo', 'restore')
        or public._activity_key(a.payload, a.id) = call_id::uuid
          and (a.actor_id is distinct from auth.uid() or a.source <> public._request_source() or a.created_at < now() - interval '10 minutes'))
  ) then
    call_id := null;
  end if;
  if tg_table_name in ('events', 'event_members', 'event_exceptions', 'event_surprise') then
    event_id := coalesce(r ->> 'event_id', r ->> 'id')::uuid;
    secret := case when tg_table_name = 'events' then r ->> 'visibility' <> 'family' or was ->> 'visibility' <> 'family'
      else coalesce((select e.visibility <> 'family' from public.events e where e.id = event_id), true) end;
  end if;
  if tg_table_name = 'lists' then
    list_id := (r ->> 'id')::uuid;
    list_name := r ->> 'name';
    private_list := r ->> 'visibility' <> 'family' or coalesce(was ->> 'visibility' <> 'family', false);
  elsif tg_table_name in ('gifts', 'list_titles') then
    list_id := (r ->> 'list_id')::uuid;
    select l.name, l.visibility <> 'family' into list_name, private_list from public.lists l where l.id = list_id;
    private_list := coalesce(private_list, true);
  elsif tg_table_name = 'title_watches' then
    select t.title into watched_title from public.list_titles t
    where t.family_id = (r ->> 'family_id')::uuid and t.tmdb_id = (r ->> 'tmdb_id')::integer and t.kind = r ->> 'kind'
    order by t.deleted_at nulls first, t.created_at limit 1;
  end if;
  -- One entry never mixes rows people read under different rules (a private event's with a family
  -- event's, an event's with a recipe's, or two lists'), so nobody undoes a part they can't see.
  if call_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and exists (
    select 1 from public.activity a
    where a.family_id = (r ->> 'family_id')::uuid and public._activity_key(a.payload, a.id) = call_id::uuid
      and ((a.payload ? 'event_id') <> (event_id is not null) or coalesce((a.payload ->> 'secret')::boolean, false) <> coalesce(secret, false)
        or (a.payload ->> 'list_id') is distinct from list_id::text
        or (a.target_kind = 'title_watches') <> (tg_table_name = 'title_watches'))
  ) then
    call_id := null;
  end if;
  -- Empty labels are left out; `before` keeps its empty fields (Undo puts them back too).
  select coalesce(jsonb_object_agg(k, v), '{}') into payload
  from jsonb_each(jsonb_build_object(
    'recipe_id', coalesce(r ->> 'recipe_id', case when tg_table_name = 'recipes' then r ->> 'id' end),
    'event_id', event_id,
    'reminder_id', case when tg_table_name = 'reminders' then r ->> 'id' when tg_table_name = 'reminder_occurrences' then r ->> 'reminder_id' end,
    'list_id', list_id,
    'list_name', list_name,
    'private_list', case when private_list then true end,
    'tmdb_id', case when tg_table_name = 'title_watches' then r -> 'tmdb_id' end,
    'title_kind', case when tg_table_name = 'title_watches' then r ->> 'kind' end,
    'secret', case when secret then true end,
    'call_id', case when call_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then call_id end,
    'tool', case when tool ~ '^[a-z][a-z_]{0,39}$' then tool end,
    'name', case when tg_table_name in ('recipes', 'grocery_items', 'gifts') then r ->> 'name'
      when tg_table_name in ('events', 'reminders', 'list_titles') then r ->> 'title'
      when tg_table_name = 'title_watches' then watched_title end,
    'after_hash', case when tg_op <> 'DELETE' then public._row_fingerprint(r) end,
    -- Going to Recently deleted: what makes an entry a delete (Restore), not its label.
    'deleted', case when tg_table_name in ('recipes', 'events', 'reminders', 'lists', 'gifts', 'list_titles') and tg_op = 'UPDATE'
      and was ->> 'deleted_at' is null and r ->> 'deleted_at' is not null then true end,
    -- A reminder ticked off for good (a one-off, or the last date): what makes complete_reminder's entry a tick.
    'completed', case when tg_table_name = 'reminders' and tg_op = 'UPDATE' and was ->> 'completed_at' is null and r ->> 'completed_at' is not null then true end,
    'before', was)) as e (k, v)
  where v <> 'null'::jsonb;
  -- The log keeps payloads under 64 KB. A change it couldn't undo (a variant's long change list) is
  -- refused rather than made without its `before`; the tool says it couldn't save.
  if octet_length(payload::text) > 60000 then
    raise exception 'too big to log for undo' using errcode = '54000';
  end if;
  insert into public.activity (family_id, actor_id, action, target_kind, target_id, payload)
  values ((r ->> 'family_id')::uuid, auth.uid(), lower(tg_op), tg_table_name, (r ->> 'id')::uuid, payload);
  return null;
end;
$$;

-- The app's own list writes aren't logged (spec 105 NC-9): `_log_app_write` has no case for them.
create trigger lists_log_assistant after insert or update or delete on public.lists
  for each row execute function public._log_assistant_write();
create trigger gifts_log_assistant after insert or update or delete on public.gifts
  for each row execute function public._log_assistant_write();
create trigger list_titles_log_assistant after insert or update or delete on public.list_titles
  for each row execute function public._log_assistant_write();
create trigger title_watches_log_assistant after insert or update or delete on public.title_watches
  for each row execute function public._log_assistant_write();

-- As spec 060 left it, plus the list tools, each checked against the rows.
create or replace function public._activity_kind(p_key uuid) returns text
language sql stable security invoker set search_path = '' as $$
  with logged as (
    select * from public.activity a
    where public._activity_key(a.payload, a.id) = p_key and a.action in ('insert', 'update', 'delete')
  )
  select coalesce((select payload ->> 'kind' from logged where source = 'app' order by seq limit 1), case (select payload ->> 'tool' from logged order by seq limit 1)
    when 'create_recipe' then 'recipe_created'
    when 'update_recipe' then 'recipe_edited'
    when 'delete_recipe' then
      case when (select bool_and(target_kind = 'recipes' and action = 'update' and coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'recipe_deleted' else 'other' end
    when 'add_groceries' then 'groceries_added'
    when 'add_recipe_to_groceries' then 'groceries_added'
    when 'check_grocery' then
      case when (select bool_and((payload -> 'before' ->> 'checked')::boolean) from logged where target_kind = 'grocery_items')
        then 'groceries_unticked' else 'groceries_ticked' end
    when 'remove_grocery' then 'groceries_removed'
    when 'clear_done_groceries' then 'groceries_cleared'
    when 'create_event' then 'event_created'
    when 'update_event' then 'event_edited'
    when 'delete_event' then
      case when exists (select 1 from logged where target_kind = 'events' and coalesce((payload ->> 'deleted')::boolean, false))
        then 'event_deleted' else 'event_date_deleted' end
    -- The label comes from whoever holds the token: each reminder kind is checked against the rows.
    when 'create_reminder' then
      case when exists (select 1 from logged where coalesce((payload ->> 'deleted')::boolean, false)) then 'other'
        when exists (select 1 from logged where target_kind = 'reminders' and action = 'insert') then 'reminder_created' else 'other' end
    when 'update_reminder' then
      case when exists (select 1 from logged where coalesce((payload ->> 'deleted')::boolean, false)) then 'other' else 'reminder_edited' end
    when 'complete_reminder' then
      case when exists (select 1 from logged where coalesce((payload ->> 'deleted')::boolean, false)) then 'other'
        when exists (select 1 from logged where target_kind = 'reminder_occurrences' and action = 'insert' or coalesce((payload ->> 'completed')::boolean, false))
          then 'reminder_completed' else 'other' end
    when 'snooze_reminder' then
      case when (select bool_and(target_kind = 'reminders' and action = 'update' and not coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'reminder_snoozed' else 'other' end
    when 'delete_reminder' then
      case when (select bool_and(target_kind = 'reminders' and action = 'update' and coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'reminder_deleted' else 'other' end
    -- Spec 111: the list tools, likewise.
    when 'create_list' then
      case when exists (select 1 from logged where coalesce((payload ->> 'deleted')::boolean, false)) then 'other'
        when (select bool_and(target_kind = 'lists') from logged) and exists (select 1 from logged where action = 'insert') then 'list_created' else 'other' end
    when 'update_list' then
      case when (select bool_and(target_kind = 'lists' and action = 'update' and not coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'list_edited' else 'other' end
    when 'add_gifts' then
      case when (select bool_and(target_kind = 'gifts' and action = 'insert') from logged) then 'gifts_added' else 'other' end
    when 'update_gift' then
      case when (select bool_and(target_kind = 'gifts' and action = 'update' and not coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'gift_edited' else 'other' end
    when 'remove_gift' then
      case when (select bool_and(target_kind = 'gifts' and action = 'update' and coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'gift_removed' else 'other' end
    when 'add_titles' then
      case when (select bool_and(target_kind = 'list_titles' and action in ('insert', 'update') and not coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'titles_added' else 'other' end
    when 'mark_watched' then
      case when (select bool_and(target_kind = 'title_watches' and action in ('insert', 'update')) from logged) then 'title_watched' else 'other' end
    when 'remove_title' then
      case when (select bool_and(target_kind = 'list_titles' and action = 'update' and coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'title_removed' else 'other' end
    else 'other'
  end);
$$;

-- As spec 060 left it, plus the list an entry changed (`list_id`, `list_name`: as it is now when
-- the caller sees it, else as logged), gift and title names in `names`, and Restore for a gift or
-- title an assistant removed, while it's in Recently deleted (30 days). The return type changes.
drop function public.activity_entries(int, timestamptz, uuid, text, uuid);
create function public.activity_entries(
  p_limit int default 20,
  p_before timestamptz default null,
  p_actor uuid default null,
  p_source text default null,
  p_before_key uuid default null
) returns table (
  key uuid,
  actor_id uuid,
  source text,
  kind text,
  created_at timestamptz,
  count int,
  names text[],
  recipe_id uuid,
  recipe_name text,
  from_recipe_name text,
  event_id uuid,
  event_name text,
  event_when jsonb,
  event_secret boolean,
  reminder_id uuid,
  reminder_name text,
  list_id uuid,
  list_name text,
  undone_by uuid,
  undone_at timestamptz,
  undo_action text,
  can_undo boolean,
  can_restore boolean
)
language sql stable security invoker set search_path = '' as $$
  with logged as (
    select a.*, public._activity_key(a.payload, a.id) as k
    from public.activity a
    where a.action in ('insert', 'update', 'delete')
  ),
  entries as (
    select
      k,
      (array_agg(r.actor_id order by r.seq))[1] as actor_id,
      (array_agg(r.source::text order by r.seq))[1] as source,
      min(r.created_at) as created_at,
      count(distinct r.target_id) filter (where r.target_kind not in ('grocery_items', 'lists')) as others,
      count(distinct r.payload ->> 'name') filter (where r.target_kind = 'grocery_items') as items,
      coalesce((array_agg(distinct r.payload ->> 'name') filter (where r.target_kind = 'grocery_items'))[1:3],
        (array_agg(r.payload ->> 'name' order by r.seq) filter (where r.target_kind in ('gifts', 'list_titles', 'title_watches') and r.payload ? 'name'))[1:3]) as names,
      (array_agg((r.payload ->> 'recipe_id')::uuid order by r.seq)
        filter (where r.target_kind in ('recipes', 'recipe_ingredients', 'recipe_steps', 'recipe_variants')))[1] as recipe_id,
      (array_agg(r.payload ->> 'name' order by r.seq desc) filter (where r.target_kind = 'recipes'))[1] as logged_name,
      (array_agg((r.payload ->> 'recipe_id')::uuid order by r.seq) filter (where r.target_kind = 'grocery_items' and r.payload ? 'recipe_id'))[1] as from_recipe,
      (array_agg((r.payload ->> 'event_id')::uuid order by r.seq) filter (where r.payload ? 'event_id'))[1] as event_id,
      (array_agg(r.payload ->> 'name' order by r.seq) filter (where r.target_kind = 'events'))[1] as logged_event_name,
      coalesce(bool_or((r.payload ->> 'secret')::boolean), false) as event_secret,
      (array_agg(r.target_id order by r.seq) filter (where r.target_kind = 'events' and coalesce((r.payload ->> 'deleted')::boolean, false)))[1] as deleted_event,
      (array_agg((r.payload ->> 'reminder_id')::uuid order by r.seq) filter (where r.target_kind in ('reminders', 'reminder_occurrences')))[1] as reminder_id,
      (array_agg(r.payload ->> 'name' order by r.seq desc) filter (where r.target_kind = 'reminders'))[1] as logged_reminder_name,
      (array_agg(r.target_id order by r.seq) filter (where r.target_kind = 'reminders' and coalesce((r.payload ->> 'deleted')::boolean, false)))[1] as deleted_reminder,
      (array_agg((r.payload ->> 'list_id')::uuid order by r.seq) filter (where r.payload ? 'list_id'))[1] as list_id,
      (array_agg(r.payload ->> 'list_name' order by r.seq desc) filter (where r.payload ? 'list_name'))[1] as logged_list_name,
      (array_agg(r.target_id order by r.seq) filter (where r.target_kind = 'gifts' and coalesce((r.payload ->> 'deleted')::boolean, false)))[1] as deleted_gift,
      (array_agg(r.target_id order by r.seq) filter (where r.target_kind = 'list_titles' and coalesce((r.payload ->> 'deleted')::boolean, false)))[1] as deleted_title
    from logged r
    group by k
    having (p_actor is null or (array_agg(r.actor_id order by r.seq))[1] = p_actor)
      and (p_source is null
        or (p_source = 'ai' and (array_agg(r.source::text order by r.seq))[1] <> 'app')
        -- 'other': any assistant the app can't name (OC-Activity's "Other" pill).
        or (p_source = 'other' and (array_agg(r.source::text order by r.seq))[1] not in ('app', 'claude', 'chatgpt', 'gemini'))
        or (array_agg(r.source::text order by r.seq))[1] = p_source)
  ),
  page as (
    select * from entries e
    where p_before is null
      or e.created_at < p_before
      or (e.created_at = p_before and p_before_key is not null and e.k < p_before_key)
    order by e.created_at desc, e.k desc
    limit least(greatest(coalesce(p_limit, 20), 1), 100)
  )
  select
    p.k,
    p.actor_id,
    p.source,
    kind.v,
    p.created_at,
    case when p.items > 0 then p.items else p.others end::int,
    coalesce(p.names, '{}'),
    p.recipe_id,
    coalesce(rec.name, p.logged_name),
    fr.name,
    p.event_id,
    coalesce(ev.title, p.logged_event_name),
    case when ev.id is not null then jsonb_build_object('starts_on', ev.starts_on, 'time_type', ev.time_type, 'slots', ev.slots,
      'start_time', ev.start_time, 'end_time', ev.end_time) end,
    p.event_secret,
    p.reminder_id,
    coalesce(rem.title, p.logged_reminder_name),
    p.list_id,
    coalesce(lst.name, p.logged_list_name),
    u.actor_id,
    u.created_at,
    u.action,
    p.source <> 'app' and u.id is null and kind.v not in ('recipe_deleted', 'event_deleted', 'reminder_deleted', 'gift_removed', 'title_removed')
      and p.created_at > now() - interval '7 days',
    p.source <> 'app' and u.id is null and (kind.v = 'recipe_deleted' and rec.deleted_at is not null and rec.deleted_at > now() - interval '30 days'
      or kind.v = 'event_deleted' and dev.deleted_at is not null and dev.deleted_at > now() - interval '30 days'
      or kind.v = 'reminder_deleted' and drem.deleted_at is not null and drem.deleted_at > now() - interval '30 days'
      or kind.v = 'gift_removed' and dg.deleted_at is not null and dg.deleted_at > now() - interval '30 days'
      or kind.v = 'title_removed' and dt.deleted_at is not null and dt.deleted_at > now() - interval '30 days')
  from page p
  cross join lateral (select public._activity_kind(p.k) as v) kind
  left join public.recipes rec on rec.id = p.recipe_id
  left join public.recipes fr on fr.id = p.from_recipe
  left join public.events ev on ev.id = p.event_id
  left join public.events dev on dev.id = p.deleted_event
  left join public.reminders rem on rem.id = p.reminder_id
  left join public.reminders drem on drem.id = p.deleted_reminder
  left join public.lists lst on lst.id = p.list_id
  left join public.gifts dg on dg.id = p.deleted_gift
  left join public.list_titles dt on dt.id = p.deleted_title
  left join lateral (
    select a.id, a.actor_id, a.created_at, a.action from public.activity a
    where a.target_id = p.k and a.action in ('undo', 'restore')
    order by a.seq limit 1
  ) u on true
  order by p.created_at desc, p.k desc;
$$;
grant execute on function public.activity_entries(int, timestamptz, uuid, text, uuid) to authenticated;

-- --- Undo -------------------------------------------------------------------------------------------

-- As spec 054 left it, plus the lists' tables: what an assistant added (a list, gifts, titles) goes
-- to Recently deleted, a watch it logged goes for good, and a removed gift or title is restored for
-- 30 days. Only the columns the member may change are put back (who and when are the database's).
create or replace function public._undo_ai_change(p_key uuid, p_skip_changed boolean default false) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  stamps constant text[] := array['id', 'family_id', 'created_by', 'created_at', 'source', 'updated_at', 'updated_by'];
  tables constant text[] := array['recipes', 'recipe_ingredients', 'recipe_steps', 'recipe_variants', 'grocery_items', 'grocery_recipes',
    'events', 'event_members', 'event_exceptions', 'event_surprise', 'reminders', 'reminder_occurrences',
    'lists', 'gifts', 'list_titles', 'title_watches'];
  restores constant text[] := array['recipe_deleted', 'event_deleted', 'reminder_deleted', 'gift_removed', 'title_removed'];
  kind text;
  started timestamptz;
  lasts interval;
  changed boolean;
  t record;
  cur jsonb;
  conflict jsonb;
  conflicts jsonb := '[]';
  safe jsonb := '[]';
  dropped uuid[] := '{}';
  cols text;
  done int := 0;
  s jsonb;
begin
  -- Two people pressing Undo at once: the second waits, then finds it undone.
  perform pg_advisory_xact_lock(hashtextextended(p_key::text, 0));
  select min(a.created_at) into started from public.activity a
    where public._activity_key(a.payload, a.id) = p_key and a.action in ('insert', 'update', 'delete') and a.source <> 'app';
  if started is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.activity a where a.target_id = p_key and a.action in ('undo', 'restore')) then
    raise exception 'already_undone' using errcode = '22023';
  end if;
  kind := public._activity_kind(p_key);
  lasts := case when kind = any (restores) then interval '30 days' else interval '7 days' end;
  if started < now() - lasts then
    raise exception 'expired' using errcode = '22023';
  end if;

  -- Each row once: how it was before the call’s first write, what the call left it as.
  for t in
    select a.target_kind as tbl, a.target_id as id,
      (array_agg(a.action order by a.seq))[1] as first_op,
      (array_agg(a.payload -> 'before' order by a.seq))[1] as before,
      (array_agg(a.action order by a.seq desc))[1] as last_op,
      (array_agg(a.payload ->> 'after_hash' order by a.seq desc))[1] as after_hash,
      max(a.created_at) as at,
      min(a.seq) as seq
    from public.activity a
    where public._activity_key(a.payload, a.id) = p_key and a.action in ('insert', 'update', 'delete') and a.source <> 'app'
      and a.target_id is not null
    group by a.target_kind, a.target_id
    order by min(a.seq)
  loop
    continue when not (t.tbl = any (tables));
    -- Added then removed in the same call: nothing to put back.
    continue when t.first_op = 'insert' and t.last_op = 'delete';
    execute format('select to_jsonb(r) from public.%I r where r.id = $1', t.tbl) into cur using t.id;
    -- Older entries (before this migration) have no fingerprint: changed if touched after the call.
    changed := cur is not null and coalesce(public._row_fingerprint(cur) <> t.after_hash, (cur ->> 'updated_at')::timestamptz > t.at);
    conflict := null;
    if t.last_op = 'delete' then
      if cur is not null then
        conflict := jsonb_build_object('kind', 'edited', 'by', cur ->> 'updated_by');
      end if;
    elsif cur is null then
      conflict := jsonb_build_object('kind', 'gone', 'by', null);
    elsif changed then
      conflict := case
        when t.tbl = 'grocery_items' and cur ->> 'deleted_at' is not null and (cur ->> 'deleted_at')::timestamptz > t.at
          then jsonb_build_object('kind', 'cleared', 'by', cur ->> 'deleted_by')
        when t.tbl = 'grocery_items' and (cur ->> 'checked')::boolean and (cur ->> 'checked_at')::timestamptz > t.at
          then jsonb_build_object('kind', 'ticked', 'by', cur ->> 'checked_by')
        else jsonb_build_object('kind', 'edited', 'by', cur ->> 'updated_by')
      end;
    elsif t.tbl = 'events' and t.first_op = 'insert' and public._event_changed_outside(t.id, p_key, t.at) is not null then
      -- Someone added to it since (a date, a share link): it stays.
      conflict := jsonb_build_object('kind', 'edited', 'by', public._event_changed_outside(t.id, p_key, t.at) ->> 'by');
    elsif t.tbl = 'grocery_items' and t.before is not null and t.before ->> 'deleted_at' is null
      and cur ->> 'deleted_at' is not null and (cur ->> 'deleted_at')::timestamptz < now() - interval '1 day' then
      -- Cleared over a day ago: the nightly purge is about to take it (spec 020), so it stays cleared.
      conflict := jsonb_build_object('kind', 'gone', 'by', null);
    end if;
    if conflict is not null then
      conflicts := conflicts || jsonb_build_array(conflict);
    else
      safe := safe || jsonb_build_array(jsonb_build_object('tbl', t.tbl, 'id', t.id, 'first_op', t.first_op, 'before', t.before, 'exists', cur is not null,
        'parent', coalesce(cur ->> 'recipe_id', cur ->> 'event_id', cur ->> 'reminder_id'), 'seq', t.seq,
        'step', case when t.first_op = 'insert' and t.tbl in ('events', 'reminders') then 3 when t.first_op = 'insert' then 0 when cur is not null then 1 else 2 end));
      if t.tbl in ('recipes', 'events', 'reminders') and t.first_op = 'insert' then
        dropped := dropped || t.id;
      end if;
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('kind', c.kind, 'by', c.by, 'count', c.n) order by c.n desc), '[]') into conflicts
  from (select x ->> 'kind' as kind, x ->> 'by' as by, count(*) as n from jsonb_array_elements(conflicts) x group by 1, 2) c;

  if jsonb_array_length(safe) = 0 or (jsonb_array_length(conflicts) > 0 and not p_skip_changed) then
    -- `left`: what Undo the rest would still do (0: nothing, everything changed since).
    return jsonb_build_object('applied', false, 'kind', kind, 'done', 0, 'left', jsonb_array_length(safe), 'conflicts', conflicts);
  end if;

  for s in select x from jsonb_array_elements(safe) x order by (x ->> 'step')::int, (x ->> 'seq')::bigint loop
    if s ->> 'first_op' = 'insert' then
      -- What the call added goes. A new recipe’s own rows stay with it in Recently deleted, as do a
      -- new list, gift or title; a new event or reminder goes for good, with its rows.
      if s ->> 'tbl' in ('recipes', 'grocery_items', 'lists', 'gifts', 'list_titles') then
        execute format('update public.%I set deleted_at = now() where id = $1 and deleted_at is null', s ->> 'tbl') using (s ->> 'id')::uuid;
      elsif s ->> 'tbl' in ('events', 'reminders') then
        execute format('update public.%I set deleted_at = now() where id = $1 and deleted_at is null', s ->> 'tbl') using (s ->> 'id')::uuid;
        execute format('delete from public.%I where id = $1 and deleted_at is not null', s ->> 'tbl') using (s ->> 'id')::uuid;
      elsif s ->> 'tbl' = 'grocery_recipes' then
        -- Never removed by people (spec 022): it waits, unused, until the recipe is added again.
        continue;
      elsif (s ->> 'parent')::uuid = any (dropped) then
        continue;
      else
        execute format('delete from public.%I where id = $1', s ->> 'tbl') using (s ->> 'id')::uuid;
      end if;
    elsif (s ->> 'exists')::boolean then
      -- Changed: every field the member may change back as it was (who and when are stamped as this member).
      select string_agg(format('%I', attname), ', ' order by attnum) into cols
      from pg_attribute
      where attrelid = format('public.%I', s ->> 'tbl')::regclass and attnum > 0 and not attisdropped
        and attgenerated = '' and not (attname = any (stamps)) and (s -> 'before') ? attname
        and has_column_privilege(format('public.%I', s ->> 'tbl'), attname, 'UPDATE');
      if cols is not null then
        execute format('update public.%I t set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1) p) where t.id = $2',
          s ->> 'tbl', cols, cols, s ->> 'tbl') using s -> 'before', (s ->> 'id')::uuid;
      end if;
    else
      -- Removed (a step or variant a save left out, L37; who an event was for): back with its own id.
      select string_agg(format('%I', attname), ', ' order by attnum) into cols
      from pg_attribute
      where attrelid = format('public.%I', s ->> 'tbl')::regclass and attnum > 0 and not attisdropped
        and attgenerated = '' and (s -> 'before') ? attname;
      execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)',
        s ->> 'tbl', cols, cols, s ->> 'tbl') using s -> 'before';
    end if;
    done := done + 1;
  end loop;

  insert into public.activity (family_id, actor_id, action, target_kind, target_id, payload)
  values (public.my_family_id(), auth.uid(), case when kind = any (restores) then 'restore' else 'undo' end, 'activity', p_key,
    jsonb_build_object('kind', kind, 'skipped', (select coalesce(sum((c ->> 'count')::int), 0) from jsonb_array_elements(conflicts) c)));
  return jsonb_build_object('applied', true, 'kind', kind, 'done', done, 'conflicts', conflicts);
end;
$$;
