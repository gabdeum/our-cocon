-- Spec 117: people with the link edit a Notes list or a plain wish list, without an account.
-- 1. A link's access: look, tick (what `can_edit` was), edit. `can_edit` stays, kept in step, for apps
--    from before this spec (build plan NC-31).
-- 2. Guest writes, for the `shared-list` endpoint only: each checks the link and its access under the
--    list's lock (FR-006).
-- 3. What the list was before each guest's run of changes, for the family's Undo (FR-005), kept 7 days.

-- --- Access (FR-001, FR-002) -------------------------------------------------------------------------------

alter table public.list_share_links add column access text not null default 'look' check (access in ('look', 'tick', 'edit'));
alter table public.list_share_links alter column can_edit set default false;
-- Notes links and gift lists' keep what they had. A plain wish list's link was view only whatever it said.
alter table public.list_share_links disable trigger user;
update public.list_share_links s set access = case when s.can_edit and (l.type = 'classic' or l.type = 'gift' and l.settings -> 'gift_mode' is distinct from 'false'::jsonb) then 'tick' else 'look' end
from public.lists l where l.id = s.list_id;
update public.list_share_links s set can_edit = false where s.can_edit and s.access = 'look';
alter table public.list_share_links enable trigger user;
alter table public.list_share_links add constraint list_share_links_access_can_edit check (can_edit = (access <> 'look'));
grant insert (access), update (access) on public.list_share_links to authenticated;

-- As spec 115 left it, plus the access level.
create or replace function public._stamp_list_share_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  l public.lists;
  gift_mode boolean;
begin
  if tg_op = 'UPDATE' and public._leaving() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Made public or put in Gift list mode at the same moment: one waits for the other. (An update is safe
    -- without: those changes always write the live link too.)
    select * into l from public.lists x where x.id = new.list_id for share;
  else
    select * into l from public.lists x where x.id = new.list_id;
  end if;
  gift_mode := l.type = 'gift' and l.settings -> 'gift_mode' is distinct from 'false'::jsonb;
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
  -- An app from before this spec still writes `can_edit`: on is ticking, as it was.
  if tg_op = 'INSERT' and new.can_edit and new.access = 'look' then
    new.access := 'tick';
  elsif tg_op = 'UPDATE' and new.access = old.access and new.can_edit is distinct from old.can_edit then
    new.access := case when new.can_edit then 'tick' else 'look' end;
  end if;
  -- FR-002: Edit is for Notes and plain wish lists shared by link only. A link that was public is in the
  -- hands of people the family doesn't know, so it can't become one.
  if new.access = 'edit' and (l.type in ('movie', 'recipe') or l.public or new.was_public or gift_mode) then
    if tg_op = 'INSERT' or old.access <> 'edit' then
      raise exception 'access_not_allowed' using errcode = 'P0001';
    end if;
    new.access := 'look';
  end if;
  -- Ticking is for Notes, and for "I'm getting this" in gift list mode.
  if new.access = 'tick' and not (l.type = 'classic' or gift_mode) then
    new.access := 'look';
  end if;
  if l.public then
    new.access := 'look';
    new.duration := 'none';
    new.expires_at := null;
    new.was_public := true;
  end if;
  new.can_edit := new.access <> 'look';
  if new.expires_at is not null and (tg_op = 'INSERT' or new.expires_at is distinct from old.expires_at)
    and (new.expires_at <= now() or new.expires_at > now() + interval '8 days') then
    raise exception 'bad_expiry' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- Gift list mode on or off: what a guest could do doesn't mean the same any more, so the link goes back to
-- Just look until the family chooses (SC-005).
create function public._list_mode_resets_access() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.list_share_links s set access = 'look' where s.list_id = new.id and s.stopped_at is null;
  return null;
end;
$$;
create trigger lists_mode_resets_access after update of settings on public.lists
  for each row when (new.type = 'gift' and (old.settings -> 'gift_mode' is distinct from 'false'::jsonb) <> (new.settings -> 'gift_mode' is distinct from 'false'::jsonb))
  execute function public._list_mode_resets_access();

-- As spec 106 left it, with the access level. An app from before this spec sends `p_can_edit`.
drop function public.share_list(uuid, text, timestamptz, boolean);
create function public.share_list(p_list uuid, p_duration text, p_expires_at timestamptz, p_can_edit boolean default null, p_access text default null)
returns table (token text, duration text, expires_at timestamptz, can_edit boolean, access text, created_at timestamptz, created boolean)
language plpgsql security invoker set search_path = '' as $$
declare
  link public.list_share_links;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select * into link from public.list_share_links s where s.list_id = p_list and s.trip_id is null and s.stopped_at is null;
  if link.id is not null and (link.expires_at is null or link.expires_at > now()) then
    return query select link.token, link.duration, link.expires_at, link.can_edit, link.access, link.created_at, false;
    return;
  end if;
  if link.id is not null then
    update public.list_share_links s set stopped_at = now() where s.id = link.id;
  end if;
  begin
    insert into public.list_share_links (family_id, list_id, token, duration, expires_at, access)
      values (public.my_family_id(), p_list, repeat('x', 43), p_duration, p_expires_at,
        coalesce(p_access, case when p_can_edit then 'tick' else 'look' end))
      returning * into link;
  exception when unique_violation then
    select * into link from public.list_share_links s where s.list_id = p_list and s.trip_id is null and s.stopped_at is null;
    return query select link.token, link.duration, link.expires_at, link.can_edit, link.access, link.created_at, false;
    return;
  end;
  return query select link.token, link.duration, link.expires_at, link.can_edit, link.access, link.created_at, true;
end;
$$;
grant execute on function public.share_list(uuid, text, timestamptz, boolean, text) to authenticated;

-- As spec 115 left it, plus `access`.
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
      'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', link.can_edit, 'access', link.access,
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
    'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', link.access = 'tick' and gift_mode, 'access', case when gift_mode and link.access = 'edit' then 'look' else link.access end, 'public', masked,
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

-- --- What a guest changed (FR-005) ----------------------------------------------------------------------------

-- One row per guest's run of changes: one browser, less than 10 minutes apart. `before` is what Undo brings
-- back, `after` what the run left, to tell whether someone changed it since:
--   Notes: {"body": …} and {"version": md5}; a wish list: only the items the guest touched, by id
--   (`_gift_state`), so Undo leaves everything else alone.
-- Never read by members or the endpoint directly: only through the functions below.
create table public.list_guest_edits (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  list_id uuid not null,
  -- The random id the guest's browser keeps, as `list_share_guests`.
  guest uuid not null,
  before jsonb not null,
  after jsonb not null,
  -- Someone else changed the same thing in the middle of the run.
  mixed boolean not null default false,
  -- Not `now()`: that is when the request began, before it waited for the list.
  started_at timestamptz not null default clock_timestamp(),
  last_at timestamptz not null default clock_timestamp(),
  foreign key (list_id, family_id) references public.lists (id, family_id) on delete cascade
);
create index list_guest_edits_list on public.list_guest_edits (list_id, last_at desc);
create index list_guest_edits_family_id on public.list_guest_edits (family_id);
alter table public.list_guest_edits enable row level security;
revoke all on public.list_guest_edits from anon, authenticated;

-- The run this guest's change belongs to; null for a new one. Past 50 runs in 7 days, changes join the
-- newest run: a script with many ids can't push out what the list was before it, or fill the table.
create function public._guest_run(p_list uuid, p_guest uuid) returns public.list_guest_edits
language plpgsql security definer set search_path = '' as $$
declare
  r public.list_guest_edits;
begin
  select * into r from public.list_guest_edits e
  where e.list_id = p_list and e.guest = p_guest and e.last_at > now() - interval '10 minutes' order by e.last_at desc limit 1;
  if r.id is null and (select count(*) from public.list_guest_edits e where e.list_id = p_list and e.last_at > now() - interval '7 days') >= 50 then
    select * into r from public.list_guest_edits e where e.list_id = p_list order by e.last_at desc, e.started_at desc limit 1;
  end if;
  return r;
end;
$$;

-- `l` is the list as it was, read under its lock.
create function public._guest_changed_note(l public.lists, p_guest uuid, p_to text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.list_guest_edits;
begin
  if l.body = p_to then
    return;
  end if;
  r := public._guest_run(l.id, p_guest);
  if r.id is null then
    insert into public.list_guest_edits (family_id, list_id, guest, before, after)
      values (l.family_id, l.id, p_guest, jsonb_build_object('body', l.body), jsonb_build_object('version', md5(p_to)));
  else
    update public.list_guest_edits e set last_at = clock_timestamp(), after = jsonb_build_object('version', md5(p_to)),
      mixed = e.mixed or e.after ->> 'version' is distinct from md5(l.body) where e.id = r.id;
  end if;
end;
$$;

-- What a guest can change of an item, and whether it's there.
create function public._gift_state(g public.gifts) returns jsonb
language sql stable set search_path = '' as $$
  select case when g.id is null or g.deleted_at is not null then '{"deleted": true}'::jsonb
    else jsonb_build_object('name', g.name, 'price_cents', g.price_cents, 'currency', g.currency, 'shop_url', g.shop_url,
      'shop_name', g.shop_name, 'note', g.note, 'tags', to_jsonb(g.tags)) end
$$;

create function public._guest_changed_gift(l public.lists, p_guest uuid, p_gift uuid, p_from jsonb, p_to jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  k text := p_gift::text;
  r public.list_guest_edits;
begin
  if p_from = p_to then
    return;
  end if;
  r := public._guest_run(l.id, p_guest);
  if r.id is null then
    insert into public.list_guest_edits (family_id, list_id, guest, before, after)
      values (l.family_id, l.id, p_guest, jsonb_build_object(k, p_from), jsonb_build_object(k, p_to));
    return;
  end if;
  r.mixed := r.mixed or (r.after ? k and r.after -> k <> p_from);
  if not r.before ? k then
    r.before := r.before || jsonb_build_object(k, p_from);
  end if;
  r.after := r.after || jsonb_build_object(k, p_to);
  -- Put back as it was (their own Undo): nothing left to undo for this item.
  if r.before -> k = p_to then
    r.before := r.before - k;
    r.after := r.after - k;
  end if;
  if r.before = '{}'::jsonb then
    delete from public.list_guest_edits e where e.id = r.id;
  else
    update public.list_guest_edits e set before = r.before, after = r.after, mixed = r.mixed, last_at = clock_timestamp() where e.id = r.id;
  end if;
end;
$$;

-- --- A guest's writes (FR-003, FR-004, FR-006) -------------------------------------------------------------------

-- FR-006: at most 30 saves of a whole note an hour, beside the 120 other writes.
alter table public.list_share_writes add column saves_start timestamptz not null default now(), add column saves integer not null default 0;
create function public._list_share_count_save(p_link uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  w public.list_share_writes;
begin
  insert into public.list_share_writes (link_id) values (p_link) on conflict (link_id) do nothing;
  select * into w from public.list_share_writes x where x.link_id = p_link for update;
  if w.saves_start <= now() - interval '1 hour' then
    update public.list_share_writes x set saves_start = now(), saves = 1 where x.link_id = p_link;
    return;
  end if;
  if w.saves >= 30 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  update public.list_share_writes x set saves = w.saves + 1 where x.link_id = p_link;
end;
$$;

-- The list a guest may edit through this link, locked. The link is read again once the list is ours, and
-- held until the change is in: Just look, Stop sharing, Gift list mode or Public wait for it or win.
create function public._list_for_guest_edit(p_token text, p_type text) returns public.list_share_links
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, true);
  l public.lists;
begin
  select * into l from public.lists x where x.id = link.list_id for update;
  select * into link from public.list_share_links s where s.id = link.id for share;
  if link.id is null or link.stopped_at is not null or link.expires_at <= now() or l.id is null or l.deleted_at is not null or l.visibility <> 'family' then
    raise exception 'not_shared' using errcode = 'P0001';
  end if;
  if link.access <> 'edit' or l.type <> p_type or l.public or l.type = 'gift' and l.settings -> 'gift_mode' is distinct from 'false'::jsonb then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  return link;
end;
$$;

-- `shared_list_edited`, once per guest per hour: whether this change is the one to tell.
alter table public.list_share_guests add column edit_told_at timestamptz;
create function public._guest_edit_first(p_link uuid, p_guest uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.list_share_guests g set edit_told_at = now()
  where g.link_id = p_link and g.guest = p_guest and (g.edit_told_at is null or g.edit_told_at <= now() - interval '1 hour');
  return found;
end;
$$;

-- FR-003: a guest saves the text, over the version they started from: 'moved' when the list changed since,
-- and nothing is written (SC-003). `p_added`: one item added to the checklist, which counts as a small write.
create function public.shared_list_save(p_token text, p_guest uuid, p_body text, p_version text, p_added boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.lists;
  link public.list_share_links;
begin
  link := public._list_for_guest_edit(p_token, 'classic');
  select * into l from public.lists x where x.id = link.list_id;
  if p_added then
    perform public._list_share_count_write(link.id);
  else
    perform public._list_share_count_save(link.id);
  end if;
  if md5(l.body) is distinct from p_version then
    return jsonb_build_object('status', 'moved');
  end if;
  if l.body = p_body then
    return jsonb_build_object('status', 'ok', 'first', false);
  end if;
  update public.lists x set body = p_body, edited_by = null, updated_by = null, edited_via_link = true where x.id = l.id;
  perform public._guest_changed_note(l, p_guest, p_body);
  return jsonb_build_object('status', 'ok', 'first', public._guest_edit_first(link.id, p_guest));
end;
$$;

-- FR-004: a guest adds, changes, deletes or (their own delete's Undo) brings back an item. `p_item` was
-- checked with the app's schema; the table's own checks hold too. Never the photo, Most wanted or the order.
create function public.shared_list_item(p_token text, p_guest uuid, p_op text, p_gift uuid default null, p_item jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.lists;
  link public.list_share_links;
  g public.gifts;
  was jsonb;
  new_tags text[] := coalesce((select array_agg(t.v order by t.o) from jsonb_array_elements_text(p_item -> 'tags') with ordinality t (v, o)), '{}');
begin
  link := public._list_for_guest_edit(p_token, 'gift');
  select * into l from public.lists x where x.id = link.list_id;
  perform public._list_share_count_write(link.id);
  if p_op <> 'add' then
    select * into g from public.gifts x where x.id = p_gift and x.list_id = l.id for update;
    -- Returned, not raised: raising would take the count back with it, and leave no limit on trying.
    if g.id is null or (g.deleted_at is not null) <> (p_op = 'restore') then
      return jsonb_build_object('status', 'gone');
    end if;
  end if;
  was := public._gift_state(g);
  if p_op = 'add' then
    if (select count(*) filter (where x.deleted_at is null) >= 500 or count(*) >= 2000 from public.gifts x where x.list_id = l.id) then
      return jsonb_build_object('status', 'full');
    end if;
    insert into public.gifts (family_id, list_id, name, price_cents, currency, shop_url, shop_name, note, tags, source)
      values (l.family_id, l.id, p_item ->> 'name', (p_item ->> 'price_cents')::bigint, p_item ->> 'currency', p_item ->> 'shop_url',
        p_item ->> 'shop_name', p_item ->> 'note', new_tags, 'link')
      returning * into g;
  elsif p_op = 'edit' then
    -- The shop's name goes with its link: a new link never keeps the old shop's name.
    update public.gifts x set name = p_item ->> 'name', price_cents = (p_item ->> 'price_cents')::bigint, currency = p_item ->> 'currency',
      shop_url = p_item ->> 'shop_url', shop_name = case when x.shop_url is not distinct from p_item ->> 'shop_url' then x.shop_name else p_item ->> 'shop_name' end,
      note = p_item ->> 'note', tags = new_tags, updated_by = null
    where x.id = g.id returning * into g;
  elsif p_op = 'delete' then
    update public.gifts x set deleted_at = now(), updated_by = null where x.id = g.id returning * into g;
  elsif p_op = 'restore' then
    -- Only what this guest deleted in the run they're in.
    if not exists (select 1 from public.list_guest_edits e where e.list_id = l.id and e.guest = p_guest and e.last_at > now() - interval '10 minutes'
        and e.after -> g.id::text = '{"deleted": true}'::jsonb) then
      return jsonb_build_object('status', 'gone');
    end if;
    update public.gifts x set deleted_at = null, updated_by = null where x.id = g.id returning * into g;
  else
    raise exception 'bad_op' using errcode = '22023';
  end if;
  perform public._guest_changed_gift(l, p_guest, g.id, was, public._gift_state(g));
  return jsonb_build_object('status', 'ok', 'gift', g.id, 'first', p_op <> 'restore' and public._guest_edit_first(link.id, p_guest));
end;
$$;

-- As spec 106 left it. On a link people can edit, a tick is one of the guest's changes: Undo takes it back too.
drop function public.shared_list_tick(text, integer, boolean, text);
create function public.shared_list_tick(p_token text, p_line integer, p_checked boolean, p_version text, p_guest uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, true);
  l public.lists;
  lines text[];
  line text;
  cr text;
  m text[];
begin
  select * into l from public.lists x where x.id = link.list_id for update;
  -- Checked again under the lock: the list may have gone Only me, been deleted, or its link
  -- stopped while this tick waited for it.
  if l.deleted_at is not null or l.visibility <> 'family' or not exists (
    select 1 from public.list_share_links s where s.id = link.id and s.stopped_at is null and s.can_edit
      and (s.expires_at is null or s.expires_at > now())) then
    raise exception 'not_shared' using errcode = 'P0001';
  end if;
  if l.type <> 'classic' then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  perform public._list_share_count_write(link.id);
  if md5(l.body) is distinct from p_version then
    return 'moved';
  end if;
  lines := string_to_array(l.body, E'\n');
  -- Not a checkbox: 'invalid', returned rather than raised so the write still counts (FR-010).
  if p_line is null or p_line < 0 or p_line >= coalesce(cardinality(lines), 0) then
    return 'invalid';
  end if;
  line := lines[p_line + 1];
  cr := case when right(line, 1) = E'\r' then E'\r' else '' end;
  line := left(line, length(line) - length(cr));
  m := regexp_match(line, '^(\s*[-*] \[)([ xX])\]((?: .*)?)$');
  if m is null then
    return 'invalid';
  end if;
  lines[p_line + 1] := m[1] || case when p_checked then 'x' else ' ' end || ']' || m[3] || cr;
  -- No member made it: the family's live message carries no one (`updated_by`).
  update public.lists x set body = array_to_string(lines, E'\n'), edited_by = null, updated_by = null, edited_via_link = true
  where x.id = l.id;
  if link.access = 'edit' then
    -- A page from before this spec, or a script, names no guest: still something the family can undo.
    perform public._guest_changed_note(l, coalesce(p_guest, '00000000-0000-0000-0000-000000000000'), array_to_string(lines, E'\n'));
  end if;
  return 'ok';
end;
$$;

revoke all on function public._list_mode_resets_access(), public._guest_run(uuid, uuid), public._guest_changed_note(public.lists, uuid, text),
  public._gift_state(public.gifts), public._guest_changed_gift(public.lists, uuid, uuid, jsonb, jsonb), public._list_share_count_save(uuid),
  public._list_for_guest_edit(text, text), public._guest_edit_first(uuid, uuid) from public, anon, authenticated;
revoke all on function public.shared_list_save(text, uuid, text, text, boolean), public.shared_list_item(text, uuid, text, uuid, jsonb),
  public.shared_list_tick(text, integer, boolean, text, uuid) from public, anon, authenticated;
grant execute on function public.shared_list_save(text, uuid, text, text, boolean), public.shared_list_item(text, uuid, text, uuid, jsonb),
  public.shared_list_tick(text, integer, boolean, text, uuid) to service_role;

-- --- The family's Undo (FR-005) ------------------------------------------------------------------------------------

-- The last run of changes made through the link, for "Changed via the shared link · 2 min ago · Undo".
create function public.list_guest_edit(p_list uuid) returns table (id uuid, edited_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.id, e.last_at from public.list_guest_edits e
  join public.lists l on l.id = e.list_id
  where e.list_id = p_list and l.family_id = public.my_family_id() and public._sees_list(l.visibility, l.created_by) and l.deleted_at is null
    and e.last_at > now() - interval '7 days'
  order by e.last_at desc, e.started_at desc limit 1
$$;

-- Brings back what the list was before that run. 'changed' when someone changed the same thing since and
-- `p_force` doesn't say to go on (NC-36: the app asks); 'gone' when it was undone already.
create function public.undo_list_guest_edit(p_edit uuid, p_force boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare
  l public.lists;
  e public.list_guest_edits;
  g public.gifts;
  k text;
  was jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  -- The list first, as a guest's write takes it.
  select x.* into l from public.lists x
  where x.id = (select y.list_id from public.list_guest_edits y where y.id = p_edit)
    and x.family_id = public.my_family_id() and public._sees_list(x.visibility, x.created_by) and x.deleted_at is null for update;
  select * into e from public.list_guest_edits x where x.id = p_edit and x.list_id = l.id and x.last_at > now() - interval '7 days';
  if e.id is null then
    return 'gone';
  end if;
  perform public._assert_writable(l.family_id);
  if l.type = 'classic' then
    if not coalesce(p_force, false) and (e.mixed or e.after ->> 'version' is distinct from md5(l.body)) then
      return 'changed';
    end if;
    update public.lists x set body = e.before ->> 'body' where x.id = l.id;
    -- Runs begun after this one are undone with it.
    delete from public.list_guest_edits x where x.list_id = l.id and x.started_at >= e.started_at;
    return 'ok';
  end if;
  if not coalesce(p_force, false) and (e.mixed or exists (
      select 1 from jsonb_each(e.after) a left join public.gifts x on x.id = a.key::uuid and x.list_id = l.id
      where public._gift_state(x) <> a.value)
      -- An added item would go: someone is getting it, or the family gave it a photo or a mark.
      or exists (
      select 1 from jsonb_each(e.before) b join public.gifts x on x.id = b.key::uuid and x.list_id = l.id and x.deleted_at is null
      where b.value = '{"deleted": true}'::jsonb and (x.photo_path is not null or x.most_wanted
        or exists (select 1 from public.gift_claims c where c.gift_id = x.id and public._gift_claim_active(c))
        or exists (select 1 from public.gift_chip_ins c where c.gift_id = x.id and c.removed_at is null)))) then
    return 'changed';
  end if;
  for k, was in select b.key, b.value from jsonb_each(e.before) b order by b.key loop
    select * into g from public.gifts x where x.id = k::uuid and x.list_id = l.id for update;
    continue when g.id is null or public._gift_state(g) = was;
    if was = '{"deleted": true}'::jsonb then
      update public.gifts x set deleted_at = now() where x.id = g.id;
    else
      update public.gifts x set name = was ->> 'name', price_cents = (was ->> 'price_cents')::bigint, currency = was ->> 'currency',
        shop_url = was ->> 'shop_url', shop_name = was ->> 'shop_name', note = was ->> 'note',
        tags = coalesce((select array_agg(t.v order by t.o) from jsonb_array_elements_text(was -> 'tags') with ordinality t (v, o)), '{}'),
        deleted_at = null
      where x.id = g.id;
    end if;
  end loop;
  -- What runs begun after this one did to the same items is undone with it.
  update public.list_guest_edits x set before = x.before - array(select jsonb_object_keys(e.before)), after = x.after - array(select jsonb_object_keys(e.before))
  where x.list_id = l.id and x.started_at >= e.started_at;
  delete from public.list_guest_edits x where x.list_id = l.id and (x.id = e.id or x.before = '{}'::jsonb);
  return 'ok';
end;
$$;
revoke all on function public.list_guest_edit(uuid), public.undo_list_guest_edit(uuid, boolean) from public, anon;
grant execute on function public.list_guest_edit(uuid), public.undo_list_guest_edit(uuid, boolean) to authenticated;

-- As spec 105 left it, plus what guests changed more than 7 days ago.
create or replace function public.purge_deleted_lists() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  delete from public.list_guest_edits e where e.last_at < now() - interval '7 days';
  delete from public.lists l
  where (l.deleted_at is not null and l.deleted_at < now() - interval '30 days')
     or (l.visibility = 'private' and l.created_by is null);
  get diagnostics n = row_count;
  return n;
end;
$$;
