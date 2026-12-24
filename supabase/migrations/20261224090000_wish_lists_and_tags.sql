-- Spec 113: wish lists. A gift list (type `gift`) is any list of things the family would like:
-- 1. Gift list mode (`settings.gift_mode`): on, guests with the link take things, chip in and get
--    the delivery details; off, the list is a plain wish list and its link is view only. Lists made
--    before this have no value and stay as they were (on).
-- 2. Tags on items (`gifts.tags`), read and written by the family and assistants, shown to guests.

-- --- Tags --------------------------------------------------------------------------------------------

-- Up to 10 tags of 1 to 30 characters, trimmed, on one line, each once whatever its capitals
-- (packages/schemas/gifts.ts › GiftTags).
create function public._gift_tags_ok(xs text[]) returns boolean
language sql immutable set search_path = '' as $$
  select cardinality(xs) <= 10 and coalesce(array_ndims(xs), 1) = 1
    and coalesce((select bool_and(x is not null and char_length(x) between 1 and 30 and x = btrim(x) and x !~ '[[:cntrl:]]')
      and count(distinct lower(x)) = count(*) from unnest(xs) x), true)
$$;
revoke all on function public._gift_tags_ok(text[]) from public, anon;
grant execute on function public._gift_tags_ok(text[]) to authenticated, cocon_assistant, service_role;

alter table public.gifts add column tags text[] not null default '{}' check (public._gift_tags_ok(tags));
grant insert (tags), update (tags) on public.gifts to authenticated, cocon_assistant;

-- --- Gift list mode ------------------------------------------------------------------------------------

create function public._gift_mode(p_list uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select l.settings -> 'gift_mode' is distinct from 'false'::jsonb from public.lists l where l.id = p_list), false)
$$;
revoke all on function public._gift_mode(uuid) from public, anon, authenticated;

-- `gift_mode` joins the settings a member changes one at a time.
create or replace function public.set_list_settings(p_list uuid, p_patch jsonb) returns boolean
language plpgsql set search_path = '' as $$
declare
  n integer;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'bad_settings' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k where k not in ('event_date', 'layout', 'surprise', 'chip_in', 'ways', 'delivery', 'closed_at', 'gift_mode')) then
    raise exception 'bad_settings' using errcode = '22023';
  end if;
  update public.lists l set settings = l.settings || p_patch where l.id = p_list and l.type = 'gift' and l.deleted_at is null;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- A list that isn't in gift list mode takes no guest writes, as a closed one.
create or replace function public._gift_for_guest(p_token text, p_gift uuid) returns public.list_share_links
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, true);
begin
  if (select l.type from public.lists l where l.id = link.list_id) <> 'gift' or public._gift_list_closed(link.list_id)
    or not public._gift_mode(link.list_id) then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  perform 1 from public.gifts x where x.id = p_gift and x.list_id = link.list_id and x.deleted_at is null for update;
  if not found then
    raise exception 'gone' using errcode = 'P0001';
  end if;
  perform public._list_share_count_write(link.id);
  return link;
end;
$$;

-- The guest page: as before, plus each item's tags. Out of gift list mode it's view only: no date,
-- ways, delivery details, claims or chip-ins.
create or replace function public.shared_list(p_token text, p_guest uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, false);
  l public.lists;
  expired integer := 0;
  surprise boolean;
  gift_mode boolean;
  shared_by jsonb;
begin
  if link.id is null then
    return null;
  end if;
  select * into l from public.lists x where x.id = link.list_id;
  if l.type not in ('classic', 'gift', 'movie') then
    return null;
  end if;
  shared_by := (select coalesce(jsonb_agg(split_part(m.display_name, ' ', 1) order by m.created_at, m.id), '[]')
    from (select * from public.members m where m.family_id = link.family_id and m.user_id is not null
      order by m.created_at, m.id limit 4) m);
  if l.type = 'classic' then
    return jsonb_build_object(
      'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', link.can_edit,
      'duration', link.duration, 'expires_at', link.expires_at, 'body', l.body, 'version', md5(l.body));
  end if;
  -- Spec 109 FR-009: a movie list, view only: its titles and whether the family watched each,
  -- never who or when.
  if l.type = 'movie' then
    return jsonb_build_object(
      'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', false,
      'duration', link.duration, 'expires_at', link.expires_at,
      'titles', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', t.id, 'kind', t.kind, 'title', t.title, 'year', t.year, 'runtime_min', t.runtime_min,
          'seasons', t.seasons, 'genres', to_jsonb(t.genres), 'top_cast', to_jsonb(t.top_cast),
          'director', t.director, 'poster_path', t.poster_path,
          'watched', exists (select 1 from public.title_watches w
            where w.family_id = t.family_id and w.tmdb_id = t.tmdb_id and w.kind = t.kind)
        ) order by t.created_at desc, t.id), '[]')
        from public.list_titles t where t.list_id = l.id and t.deleted_at is null)
    );
  end if;
  expired := public._gift_expire(l.id);
  gift_mode := public._gift_mode(l.id);
  surprise := not (jsonb_typeof(l.settings -> 'surprise') = 'boolean' and (l.settings ->> 'surprise')::boolean = false);
  return jsonb_build_object(
    'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', link.can_edit and gift_mode,
    'duration', link.duration, 'expires_at', link.expires_at,
    'settings', case when gift_mode then l.settings - 'delivery' else l.settings - '{delivery,ways,event_date}'::text[] end,
    'closed', public._gift_list_closed(l.id),
    'delivery', case when p_guest is null or not gift_mode then null else public._gift_delivery(l.id, p_guest) end,
    'photo_prefix', l.family_id::text || '/' || l.id::text || '/',
    'expired', expired,
    'gifts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'price_cents', g.price_cents, 'currency', g.currency,
        'shop_url', g.shop_url, 'shop_name', g.shop_name, 'photo_path', g.photo_path, 'note', g.note,
        'most_wanted', g.most_wanted, 'tags', to_jsonb(g.tags), 'chip_in', g.chip_in, 'position', g.position,
        'taken', c.id is not null,
        'held', c.id is not null and c.status = 'held',
        'taken_by', case when c.id is not null and c.kind = 'buy' and not surprise and c.guest_name is not null then split_part(c.guest_name, ' ', 1) end,
        'mine', case when c.id is not null and c.guest_key = p_guest then (case when c.kind = 'chip' then 'chipping' else c.status end) end,
        'raised_cents', coalesce(ci.total, 0),
        'chip_in_count', coalesce(ci.people, 0)
      ) order by g.position, g.id), '[]')
      from public.gifts g
      left join public.gift_claims c on c.gift_id = g.id and c.status in ('held', 'ordered') and gift_mode
      left join lateral (select sum(x.amount_cents) as total, count(distinct x.guest_key) as people
        from public.gift_chip_ins x where x.gift_id = g.id and x.removed_at is null and gift_mode) ci on true
      where g.list_id = l.id and g.deleted_at is null)
  );
end;
$$;

-- --- Assistants (spec 111) -------------------------------------------------------------------------------

-- As before, plus whether the list is in gift list mode.
drop function public.gift_list_dates();
create function public.gift_list_dates() returns table (list_id uuid, event_date text, chip_in boolean, gift_mode boolean)
language sql stable security definer set search_path = '' as $$
  select l.id, case when l.settings ->> 'event_date' ~ '^\d{4}-\d{2}-\d{2}$' then l.settings ->> 'event_date' end,
    coalesce(l.settings -> 'chip_in', 'true'::jsonb) <> 'false'::jsonb,
    public._gift_mode(l.id)
  from public.lists l
  where l.family_id = public.my_family_id() and l.type = 'gift' and l.deleted_at is null
    and public._sees_list(l.id) and public.ai_allowed('lists')
$$;
revoke all on function public.gift_list_dates() from public, anon;
grant execute on function public.gift_list_dates() to authenticated, cocon_assistant;

-- As before; nothing out of gift list mode.
create or replace function public.gift_statuses(p_list uuid) returns table (gift_id uuid, taken boolean, raised_cents bigint)
language sql stable security definer set search_path = '' as $$
  with seen as (
    select 1 where public._sees_list(p_list) and public.ai_allowed('lists') and public._gift_mode(p_list)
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

-- `create_list`: sets only `gift_mode`. False when the list isn't a gift list the caller sees. An
-- assistant never turns it on for a list people already have a link to: that would show them the
-- date, the ways to pay and the address (the family does it, in List settings).
create function public.set_gift_mode(p_list uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if p_on is null or not public._sees_list(p_list) then
    return false;
  end if;
  if p_on and (select auth.jwt() ->> 'client_id') is not null
    and exists (select 1 from public.list_share_links k where k.list_id = p_list and k.stopped_at is null) then
    return false;
  end if;
  update public.lists l set settings = l.settings || jsonb_build_object('gift_mode', p_on)
  where l.id = p_list and l.type = 'gift' and l.deleted_at is null and l.family_id = public.my_family_id();
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public.set_gift_mode(uuid, boolean) from public, anon;
grant execute on function public.set_gift_mode(uuid, boolean) to authenticated, cocon_assistant;

-- As spec 111 left it, plus `tag_gifts`.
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
    -- Spec 113: tags on many items at once reads as an edit of the list.
    when 'tag_gifts' then
      case when (select bool_and(target_kind = 'gifts' and action = 'update' and not coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'list_edited' else 'other' end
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
