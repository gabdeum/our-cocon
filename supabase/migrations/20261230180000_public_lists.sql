-- Spec 115, part B: the share sheet's one choice, Only with the link or Public in Our Cocon.
--   - `set_list_public` takes recipe, movie and wish lists. Notes, wish lists in Gift list mode and
--     followed lists are refused, here and by the table's check (FR-002, SC-002).
--   - A public list always has its link: view only, with no end (FR-003). Its page shows what other
--     families see and "Shown as", never first names, notes, watches or authors (NC-28), and goes on
--     doing so when the list is private again: people who follow it may have sent that link on.
--   - Private again (FR-004): by the choice, by stopping the link, by Only me, or by Gift list mode.

-- --- Links that were public (NC-28) --------------------------------------------------------------------

-- Set for good while the list is public. Members can read it, not write it (column grants).
alter table public.list_share_links add column was_public boolean not null default false;

-- As spec 106 left it, plus: a public list's link is view only, has no end, and is marked. An Only me
-- list made public before this one (112) has a link too, so it can be stopped (NC-29).
create or replace function public._stamp_list_share_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  l public.lists;
begin
  if tg_op = 'UPDATE' and public._leaving() then
    return new;
  end if;
  select * into l from public.lists x where x.id = new.list_id;
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      if l.id is null or l.deleted_at is not null then
        raise exception 'list_not_found' using errcode = 'P0001';
      end if;
      if l.visibility <> 'family' and not l.public then
        raise exception 'list_not_shareable' using errcode = 'P0001';
      end if;
      -- Spec 110 shares one trip; until then a link is for the whole list.
      if new.trip_id is not null then
        raise exception 'list_not_shareable' using errcode = 'P0001';
      end if;
      new.token := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
      new.stopped_at := null;
      new.stopped_by := null;
      new.stopped_source := null;
    end if;
    new.was_public := false;
  else
    new.token := old.token;
    new.list_id := old.list_id;
    new.trip_id := old.trip_id;
    new.stopped_source := old.stopped_source;
    new.was_public := old.was_public;
    if old.stopped_at is not null then
      raise exception 'link_stopped' using errcode = 'P0001';
    end if;
    if new.stopped_at is not null then
      new.stopped_at := now();
      new.stopped_by := auth.uid();
      new.stopped_source := public._request_source();
      -- Stopping an ended link keeps its end as it was.
      return new;
    end if;
  end if;
  if l.type in ('movie', 'recipe') then
    new.can_edit := false;
  end if;
  if l.public then
    new.can_edit := false;
    new.duration := 'none';
    new.expires_at := null;
    new.was_public := true;
  end if;
  if new.expires_at is not null and (tg_op = 'INSERT' or new.expires_at is distinct from old.expires_at)
    and (new.expires_at <= now() or new.expires_at > now() + interval '8 days') then
    raise exception 'bad_expiry' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- As spec 106 left it, plus a public list's link, whoever sees the list in the family.
create or replace function public._list_share_link(p_token text, p_write boolean) returns public.list_share_links
language plpgsql stable security definer set search_path = '' as $$
declare
  link public.list_share_links;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    if p_write then
      raise exception 'not_shared' using errcode = 'P0001';
    end if;
    return null;
  end if;
  select s.* into link from public.list_share_links s
  join public.lists l on l.id = s.list_id
  where s.token = p_token and s.stopped_at is null and (s.expires_at is null or s.expires_at > now())
    and l.deleted_at is null and (l.visibility = 'family' or l.public);
  if link.id is null then
    if p_write then
      raise exception 'not_shared' using errcode = 'P0001';
    end if;
    return null;
  end if;
  if p_write and not link.can_edit then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  if p_write and (select a.state from public.family_access(link.family_id) a) = 'read_only' then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  return link;
end;
$$;

-- The live link of a list that has just become public: the one it has, or a new one.
create function public._public_list_link(p_list uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.list_share_links s set stopped_at = now()
  where s.list_id = p_list and s.trip_id is null and s.stopped_at is null and s.expires_at <= now();
  update public.list_share_links s set duration = 'none', expires_at = null, can_edit = false
  where s.list_id = p_list and s.trip_id is null and s.stopped_at is null;
  if not found then
    insert into public.list_share_links (family_id, list_id, token, duration, can_edit)
      select l.family_id, l.id, rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '='), 'none', false
      from public.lists l where l.id = p_list
      on conflict do nothing;
  end if;
end;
$$;
revoke all on function public._public_list_link(uuid) from public, anon, authenticated;

-- The movie lists that are public already.
do $$
declare
  lid uuid;
begin
  for lid in select l.id from public.lists l where l.public order by l.id loop
    perform public._public_list_link(lid);
  end loop;
end;
$$;

-- --- Public or not (FR-002 to FR-004, FR-007) ------------------------------------------------------------

-- As part A left it, plus: Only me and Gift list mode end being public (FR-004, NC-29).
create or replace function public._list_follow_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- SC-003: a followed list's name is its maker's. Writes with no member behind them are the sync's.
  if tg_op = 'UPDATE' and auth.uid() is not null and old.follows_source is not null
    and (new.name is distinct from old.name or new.settings is distinct from old.settings or new.auto_add is distinct from old.auto_add) then
    raise exception 'list_followed' using errcode = 'P0001';
  end if;
  -- FR-011, NC-18: a deleted list isn't public any more, and restoring it doesn't make it so again.
  if new.public and (new.deleted_at is not null or new.public_blocked_at is not null) then
    new.public := false;
  end if;
  if tg_op = 'UPDATE' and old.public and new.public and (new.visibility = 'private' and old.visibility <> 'private'
      or new.type = 'gift' and new.settings -> 'gift_mode' is distinct from 'false'::jsonb) then
    new.public := false;
  end if;
  if new.public and (tg_op = 'INSERT' or not old.public or new.name is distinct from old.name
      or new.public_name is distinct from old.public_name or new.public_about is distinct from old.public_about)
    and (public._blocked_words(new.name) or public._blocked_words(new.public_name) or public._blocked_words(new.public_about)) then
    raise exception 'blocked_words' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- A trigger on columns runs for the columns a statement names, not for what the rules above change.
drop trigger lists_public_changed on public.lists;
create trigger lists_public_changed after update of public, name, public_name, deleted_at, public_blocked_at, visibility, settings on public.lists
  for each row when (old.public) execute function public._public_list_changed();
drop trigger lists_share_ping on public.lists;
create trigger lists_share_ping after update of name, body, settings, public, public_name on public.lists
  for each row execute function public._list_share_ping();

-- Gift list mode shows a date, ways to pay and an address: not to whoever got the link while the list
-- was public. That link stops; the family makes a new one for its guests. So does the link of a list we
-- take down (`public_blocked_at`), or its page would stay up.
create function public._stop_public_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.list_share_links s set stopped_at = now() where s.list_id = new.id and s.stopped_at is null and s.was_public;
  return null;
end;
$$;
create trigger lists_gift_mode_stops_public_link after update of settings on public.lists
  for each row when (new.type = 'gift' and old.settings -> 'gift_mode' is not distinct from 'false'::jsonb
    and new.settings -> 'gift_mode' is distinct from 'false'::jsonb) execute function public._stop_public_link();
create trigger lists_blocked_stops_public_link after update of public_blocked_at on public.lists
  for each row when (old.public_blocked_at is null and new.public_blocked_at is not null) execute function public._stop_public_link();

-- The first of these words another family shouldn't read, for "Please choose other words" to name it: the
-- list's name, Shown as, its line, then (NC-30: only when it's made public) its recipes or items.
create function public._first_blocked(l public.lists, p_name text, p_about text, p_items boolean) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select x.t from (values (1, l.name), (2, btrim(p_name)), (3, btrim(p_about))) x (o, t) where public._blocked_words(x.t) order by x.o limit 1),
    case when p_items and l.type = 'recipe' then (select r.name from public.list_recipes i join public.recipes r on r.id = i.recipe_id
        where i.list_id = l.id and r.deleted_at is null and public._blocked_dish(r.name) order by i.created_at desc, r.id limit 1)
      when p_items and l.type = 'gift' then (select g.name from public.gifts g
        where g.list_id = l.id and g.deleted_at is null and public._blocked_words(g.name) order by g.position, g.id limit 1) end)
$$;
revoke all on function public._first_blocked(public.lists, text, text, boolean) from public, anon, authenticated;

-- As spec 112 left it, for every kind that can be public. Off works in a read-only family too.
create or replace function public.set_list_public(p_list uuid, p_public boolean, p_name text default null, p_about text default null, p_language text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.lists;
  was text;
  bad text;
begin
  select * into l from public.lists x where x.id = p_list and x.family_id = public.my_family_id() and x.deleted_at is null
    and public._sees_list(x.visibility, x.created_by) for update;
  if auth.uid() is null or l.id is null or l.type not in ('movie', 'recipe', 'gift') or l.follows_source is not null then
    raise exception 'list_not_found' using errcode = 'P0001';
  end if;
  if not coalesce(p_public, false) then
    was := public._act_as(null);
    update public.lists x set public = false, public_at = null where x.id = p_list and x.public;
    perform public._act_as(was);
    -- An Only me list (made public before this migration) has no Share: its link stops for good (spec 106).
    if l.visibility <> 'family' then
      perform set_config('cocon.read_only_exempt', 'on', true);
      update public.list_share_links s set stopped_at = now() where s.list_id = p_list and s.stopped_at is null;
      perform set_config('cocon.read_only_exempt', '', true);
    end if;
    return;
  end if;
  if l.public_blocked_at is not null then
    raise exception 'list_blocked' using errcode = 'P0001';
  end if;
  if l.type = 'gift' and public._gift_mode(l.id) or not l.public and l.visibility <> 'family' then
    raise exception 'list_not_shareable' using errcode = 'P0001';
  end if;
  bad := public._first_blocked(l, p_name, p_about, not l.public);
  if bad is not null then
    raise exception 'blocked_words' using errcode = 'P0001', detail = bad;
  end if;
  if not l.public then
    -- FR-007: 20 a family, all kinds together, counted one at a time.
    perform pg_advisory_xact_lock(hashtextextended('public-lists:' || l.family_id, 0));
    if (select count(*) from public.lists x where x.family_id = l.family_id and x.public) >= 20 then
      raise exception 'too_many_public' using errcode = 'P0001';
    end if;
  end if;
  update public.lists x set public = true, public_name = nullif(btrim(p_name), ''), public_about = nullif(btrim(p_about), ''),
    titles_language = coalesce(p_language, x.titles_language), public_at = case when l.public then l.public_at else now() end
  where x.id = p_list;
  if not l.public then
    perform public._public_list_link(p_list);
  end if;
end;
$$;

-- As spec 106 left it, plus FR-004: stopping a public list's link takes it out of Lists to follow. An
-- installed app that doesn't know the choice yet does the same.
create or replace function public.stop_list_share(p_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  lid uuid;
  was text;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  -- The list first, then its link, as `set_list_public` takes them.
  select l.id into lid from public.lists l
  where l.id = (select s.list_id from public.list_share_links s where s.token = p_token and s.stopped_at is null)
    and l.family_id = public.my_family_id() and public._sees_list(l.visibility, l.created_by) for update;
  if lid is null then
    return false;
  end if;
  perform set_config('cocon.read_only_exempt', 'on', true);
  update public.list_share_links s set stopped_at = now() where s.token = p_token and s.stopped_at is null;
  perform set_config('cocon.read_only_exempt', '', true);
  was := public._act_as(null);
  update public.lists l set public = false, public_at = null where l.id = lid and l.public;
  perform public._act_as(was);
  return true;
end;
$$;

-- As spec 112 left it, plus whether it has enough in it to be in Lists to follow (FR-007).
drop function public.public_list_followers();
create function public.public_list_followers() returns table (list_id uuid, follows integer, listed boolean)
language sql stable security definer set search_path = '' as $$
  select l.id, public._follower_count(l.id), public._enough_to_list(l) from public.lists l
  where l.family_id = public.my_family_id() and l.public and public._sees_list(l.visibility, l.created_by)
$$;
revoke all on function public.public_list_followers() from public, anon;
grant execute on function public.public_list_followers() to authenticated;

-- Share on a followed recipe: the link of the public list it comes from, and that list's name. A follower
-- never makes one.
create function public.followed_recipe_link(p_recipe uuid) returns table (name text, token text)
language sql stable security definer set search_path = '' as $$
  select s.name, k.token
  from public.recipes r
  join public.list_recipes i on i.recipe_id = r.id and i.family_id = r.family_id
  join public.lists l on l.id = i.list_id and l.follows_source = 'cocon' and l.deleted_at is null
  join public.lists s on s.id = case when l.follows_source = 'cocon' then l.follows_ref::uuid end and s.public
  join public.list_share_links k on k.list_id = s.id and k.trip_id is null and k.stopped_at is null and k.expires_at is null
  where auth.uid() is not null and r.id = p_recipe and r.family_id = public.my_family_id() and r.followed_from is not null and r.deleted_at is null
  order by l.created_at, l.id limit 1
$$;
revoke all on function public.followed_recipe_link(uuid) from public, anon;
grant execute on function public.followed_recipe_link(uuid) to authenticated;

-- --- The link's page (NC-28) -----------------------------------------------------------------------------------

-- As spec 114 left it, plus `public`: other families' view of the list. "Shown as" stands for the
-- first names, watches, notes and most wanted stay in the family, and items with a blocked word are left out.
CREATE OR REPLACE FUNCTION public.shared_list(p_token text, p_guest uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  link public.list_share_links := public._list_share_link(p_token, false);
  l public.lists;
  expired integer := 0;
  surprise boolean;
  gift_mode boolean;
  shared_by jsonb;
  masked boolean;
begin
  if link.id is null then
    return null;
  end if;
  select * into l from public.lists x where x.id = link.list_id;
  if l.type not in ('classic', 'gift', 'movie', 'recipe') then
    return null;
  end if;
  shared_by := (select coalesce(jsonb_agg(split_part(m.display_name, ' ', 1) order by m.created_at, m.id), '[]')
    from (select * from public.members m where m.family_id = link.family_id and m.user_id is not null
      order by m.created_at, m.id limit 4) m);
  -- What other families may see, and no more, when the list is or was public with this link.
  masked := l.public or link.was_public;
  if masked then
    shared_by := jsonb_build_array(l.public_name);
  end if;
  if l.type = 'classic' then
    return jsonb_build_object(
      'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', link.can_edit,
      'duration', link.duration, 'expires_at', link.expires_at, 'body', l.body, 'version', md5(l.body));
  end if;
  -- Spec 109 FR-009: a movie list, view only: its titles and whether the family watched each,
  -- never who or when.
  if l.type = 'movie' then
    return jsonb_build_object(
      'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', false, 'public', masked,
      'duration', link.duration, 'expires_at', link.expires_at,
      'titles', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', t.id, 'kind', t.kind, 'title', t.title, 'year', t.year, 'runtime_min', t.runtime_min,
          'seasons', t.seasons, 'genres', to_jsonb(t.genres), 'top_cast', to_jsonb(t.top_cast),
          'director', t.director, 'poster_path', t.poster_path,
          'watched', not masked and exists (select 1 from public.title_watches w
            where w.family_id = t.family_id and w.tmdb_id = t.tmdb_id and w.kind = t.kind)
        ) order by t.created_at desc, t.id), '[]')
        from public.list_titles t where t.list_id = l.id and t.deleted_at is null and (t.verified or not masked))
    );
  end if;
  -- Spec 114 FR-012: a recipe list, view only: what a row shows. `shared_list_recipe` opens one.
  if l.type = 'recipe' then
    return jsonb_build_object(
      'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', false, 'public', masked,
      'duration', link.duration, 'expires_at', link.expires_at,
      'photo_prefix', l.family_id::text || '/',
      'recipes', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', r.id, 'name', r.name, 'total_minutes', r.total_minutes, 'serves', r.serves, 'photo_path', r.photo_path,
          'variant_count', (select count(*) from public.recipe_variants v where v.recipe_id = r.id)
        ) order by i.created_at desc, r.created_at desc, r.id), '[]')
        from public.list_recipes i join public.recipes r on r.id = i.recipe_id
        where i.list_id = l.id and r.deleted_at is null
          and not (masked and (r.followed_from is not null or public._blocked_dish(r.name))))
    );
  end if;
  expired := public._gift_expire(l.id);
  gift_mode := public._gift_mode(l.id);
  surprise := not (jsonb_typeof(l.settings -> 'surprise') = 'boolean' and (l.settings ->> 'surprise')::boolean = false);
  return jsonb_build_object(
    'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', link.can_edit and gift_mode, 'public', masked,
    'duration', link.duration, 'expires_at', link.expires_at,
    'settings', case when gift_mode then l.settings - 'delivery' else l.settings - '{delivery,ways,event_date}'::text[] end,
    'closed', public._gift_list_closed(l.id),
    'delivery', case when p_guest is null or not gift_mode then null else public._gift_delivery(l.id, p_guest) end,
    'photo_prefix', l.family_id::text || '/' || l.id::text || '/',
    'expired', expired,
    'gifts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'price_cents', g.price_cents, 'currency', g.currency,
        'shop_url', g.shop_url, 'shop_name', g.shop_name, 'photo_path', g.photo_path, 'note', case when masked then '' else g.note end,
        'most_wanted', g.most_wanted and not masked, 'tags', to_jsonb(g.tags), 'chip_in', g.chip_in, 'position', g.position,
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
      where g.list_id = l.id and g.deleted_at is null and not (masked and public._blocked_words(g.name)))
  );
end;
$function$
;

-- As spec 114 left it. From a public list, a recipe's maker is "Shown as", and nobody else is named.
create or replace function public.shared_list_recipe(p_token text, p_recipe uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, false);
  r public.recipes;
  base jsonb;
  shown_as text;
  masked boolean;
begin
  if link.id is null then
    return null;
  end if;
  select x.* into r from public.recipes x
  join public.list_recipes i on i.recipe_id = x.id and i.list_id = link.list_id
  join public.lists l on l.id = i.list_id and l.type = 'recipe'
  where x.id = p_recipe and x.deleted_at is null;
  if r.id is null then
    return null;
  end if;
  select l.public_name, l.public or link.was_public into shown_as, masked from public.lists l where l.id = link.list_id;
  if masked then
    if public._blocked_dish(r.name) or r.followed_from is not null then
      return null;
    end if;
    base := public._shared_recipe_body(r, true, true, null);
    return base || jsonb_build_object('public', true, 'recipe', (base -> 'recipe') || jsonb_build_object('shared_by', shown_as, 'base_name', r.base_name,
      'source_text', nullif(btrim(r.source_text), ''), 'source', case when nullif(btrim(r.source_text), '') is not null then r.source end));
  end if;
  base := public._shared_recipe_body(r, true, true, link.created_by);
  return jsonb_set(base, '{recipe}', (base -> 'recipe') || public._shared_recipe_source(r) || jsonb_build_object('base_name', r.base_name));
end;
$$;
