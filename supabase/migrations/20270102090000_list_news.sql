-- Spec 118: a notification when the maker of a followed list adds something.
--   - `list_news_settings`: who hears about which list. Private to each member; on for whoever tapped
--     Follow, off for the others until they turn it on.
--   - When each item reached the family's list (`new_at`), as `list_titles` has had since spec 112.
--   - The notifier (service role) reads `list_news_candidates` every minute, claims each send in
--     `list_news_sends`, then sends it. Quiet hours are its own rule (`@cocon/reminders`).

-- FR-005: the per-phone "Lists you follow" switch joins the others.
create or replace function public._push_prefs_ok(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_each(p) e
      where not (
        (e.key in ('timers_live', 'timers_alert', 'reminders_on', 'todo_on', 'lists_on', 'clock_24h') and jsonb_typeof(e.value) = 'boolean')
        or (e.key = 'reminders_scope' and e.value in ('"mine"', '"all"'))
        or (e.key = 'lang' and e.value in ('"en"', '"fr"', '"es"'))
      )
    )
$$;

-- The send log knows this kind too.
alter table public.notification_log drop constraint notification_log_kind_check;
alter table public.notification_log add constraint notification_log_kind_check check (kind in ('timer_done', 'reminder', 'todo', 'checkin', 'list_news', 'test'));

-- --- Who hears about which list (FR-001) -------------------------------------------------------------

create table public.list_news_settings (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  list_id uuid not null,
  member_id uuid not null,
  enabled boolean not null,
  -- Followed, or turned on, then: only what comes after is news (FR-002).
  since timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'app',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (list_id, member_id),
  foreign key (list_id, family_id) references public.lists (id, family_id) on delete cascade,
  foreign key (member_id, family_id) references public.members (id, family_id) on delete cascade
);
create index list_news_settings_member on public.list_news_settings (member_id);
select public._family_table('public.list_news_settings', live => false);

-- A member reads their own rows, and changes them only with `set_list_news`.
revoke insert, update, delete on public.list_news_settings from authenticated;
drop policy "members read their family's rows" on public.list_news_settings;
drop policy "members add to their family" on public.list_news_settings;
drop policy "members change their family's rows" on public.list_news_settings;
drop policy "members remove their family's rows" on public.list_news_settings;
create policy "members read their own rows" on public.list_news_settings for select to authenticated
  using (family_id = public.my_family_id() and member_id = public._my_member_id());

-- A member's own setting, like their pins: a read-only family (spec 095) still changes it.
create or replace function public._read_only_exempt_table(t name) returns boolean
language sql immutable set search_path = '' as $$
  select t in ('member_calendar_settings', 'member_recipe_settings', 'ai_permissions', 'cook_sessions', 'list_pins', 'member_list_settings', 'list_news_settings')
$$;

-- FR-006: "Tell me about new recipes", for the caller, in a followed list they see.
create function public.set_list_news(p_list uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
begin
  if auth.uid() is null or fam is null or p_on is null or not public._sees_list(p_list)
    or not exists (select 1 from public.lists l where l.id = p_list and l.deleted_at is null and l.follows_source is not null) then
    raise exception 'list_not_found' using errcode = 'P0001';
  end if;
  insert into public.list_news_settings as n (family_id, list_id, member_id, enabled) values (fam, p_list, public._my_member_id(), p_on)
    on conflict (list_id, member_id) do update set enabled = excluded.enabled, since = now() where n.enabled <> excluded.enabled;
end;
$$;
revoke all on function public.set_list_news(uuid, boolean) from public, anon;
grant execute on function public.set_list_news(uuid, boolean) to authenticated;

-- Lists already followed: on, for the member who followed.
insert into public.list_news_settings (family_id, list_id, member_id, enabled)
select l.family_id, l.id, m.id, true
from public.lists l join public.members m on m.family_id = l.family_id and m.user_id = l.created_by
where l.follows_source is not null;

-- --- When an item reached the family's list (FR-002) ----------------------------------------------------

alter table public.list_recipes add column new_at timestamptz;
alter table public.gifts add column new_at timestamptz;
-- By time first: the notifier starts every minute from what's new, not from every list followed.
create index list_recipes_new on public.list_recipes (new_at, list_id) where new_at is not null;
create index gifts_new on public.gifts (new_at, list_id) where new_at is not null;
create index list_titles_new on public.list_titles (new_at, list_id) where new_at is not null;

-- Whether what a sync brings is new: its maker listed it since the last sync (5 minutes more, for one
-- saved while another sync ran). Null for what was there at first, and for one that comes back: a
-- recipe its maker restored.
create function public._new_in_list(l public.lists, p_listed_at timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select case when p_listed_at > l.synced_at - interval '5 minutes' then now() end
$$;

-- As spec 115 left it, plus `new_at`: not for a recipe back within a day (its maker's Undo), or a copy
-- taking the place of a saved recipe the family deleted.
create or replace function public._set_list_recipes(l public.lists, src public.lists) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
  sync text := public._sync_flag('on');
  s record;
  ids uuid[] := '{}';
  at timestamptz[] := '{}';
  news timestamptz[] := '{}';
  -- In the list already, maybe as a recipe the family saved, or out of it for less than a day.
  had uuid[];
begin
  perform public._lock_followed(l.family_id);
  had := array(select coalesce(c.followed_from, c.saved_from) from public.list_recipes i join public.recipes c on c.id = i.recipe_id where i.list_id = l.id
    union select c.followed_from from public.recipes c where c.family_id = l.family_id and c.followed_from is not null and c.deleted_at > now() - interval '1 day');
  -- `mine`: the family's recipe for it, when there's nothing to write (as `_followed_recipe` finds it).
  for s in
    select r, x.listed_at, coalesce(
      (select c.id from public.recipes c where c.family_id = l.family_id and c.saved_from = r.id and c.deleted_at is null order by c.created_at limit 1),
      (select c.id from public.recipes c where c.family_id = l.family_id and c.followed_from = r.id and c.deleted_at is null
        and c.followed_version = r.updated_at and c.followed_maker = src.public_name)) as mine
    from public._public_recipes(src.id) x join public.recipes r on r.id = x.recipe_id
  loop
    ids := ids || coalesce(s.mine, public._followed_recipe(l.family_id, s.r, src.public_name));
    at := at || s.listed_at;
    news := array_append(news, case when (s.r).id = any (had) then null else public._new_in_list(l, s.listed_at) end);
  end loop;
  delete from public.list_recipes i where i.list_id = l.id and i.recipe_id <> all (ids);
  insert into public.list_recipes as i (family_id, list_id, recipe_id, created_at, new_at)
    select l.family_id, l.id, y.id, y.t, y.n from unnest(ids, at, news) as y (id, t, n)
    on conflict (list_id, recipe_id) do update set created_at = excluded.created_at where i.created_at <> excluded.created_at;
  perform public._sync_flag(sync);
  perform public._retire_followed(l.family_id);
  perform public._tell_family(l.family_id, 'recipes', l.family_id);
  perform public._tell_family(l.family_id, 'list_recipes', l.id);
  perform public._act_as(was);
end;
$$;

-- As spec 115 left it, plus `new_at`.
create or replace function public._set_list_gifts(l public.lists, src public.lists, p_author uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
  sync text := public._sync_flag('on');
begin
  insert into public.gifts as c (id, family_id, list_id, name, price_cents, currency, shop_url, shop_name, photo_path, tags, position, created_by, new_at)
  select public._copy_id(l.id, g.id), l.family_id, l.id, g.name, g.price_cents, g.currency, g.shop_url, g.shop_name,
    public._copy_photo(g.photo_path, src.id, l.family_id, l.id), g.tags, g.position, p_author, public._new_in_list(l, g.created_at)
  from public._public_gifts(src.id) g
  on conflict (id) do update set name = excluded.name, price_cents = excluded.price_cents, currency = excluded.currency, shop_url = excluded.shop_url,
    shop_name = excluded.shop_name, photo_path = excluded.photo_path, tags = excluded.tags, position = excluded.position,
    new_at = case when c.deleted_at is null then c.new_at else excluded.new_at end, deleted_at = null
  where c.deleted_at is not null or (c.name, c.price_cents, c.currency, c.shop_url, c.shop_name, c.photo_path, c.tags, c.position)
    is distinct from (excluded.name, excluded.price_cents, excluded.currency, excluded.shop_url, excluded.shop_name, excluded.photo_path, excluded.tags, excluded.position);
  -- An item's place is given on its way in (`_gift_on_gift_list`): then the maker's.
  update public.gifts c set position = g.position from public._public_gifts(src.id) g
  where c.list_id = l.id and c.id = public._copy_id(l.id, g.id) and c.position <> g.position;
  update public.gifts c set deleted_at = now()
  where c.list_id = l.id and c.deleted_at is null and not exists (select 1 from public._public_gifts(src.id) g where c.id = public._copy_id(l.id, g.id));
  perform public._sync_flag(sync);
  perform public._tell_family(l.family_id, 'gifts', l.id);
  perform public._act_as(was);
end;
$$;

-- As spec 112 left it, except that a title back within a day (its maker's Undo) isn't new again.
create or replace function public._set_list_titles(p_list uuid, p_titles jsonb, p_first boolean, p_author uuid default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := (select l.family_id from public.lists l where l.id = p_list);
  was text := public._act_as(null);
  n integer;
  changed integer := 0;
begin
  perform set_config('cocon.list_sync', 'on', true);
  with given as (
    select distinct on (x.tmdb_id, x.kind) x.*, i
    from jsonb_array_elements(p_titles) with ordinality as e(t, i),
      jsonb_to_record(e.t) as x(tmdb_id integer, kind text, title text, year smallint, runtime_min smallint, seasons smallint,
        genres text[], top_cast text[], director text, overview text, poster_path text, trailer_youtube_key text)
    where i <= 500
    order by x.tmdb_id, x.kind, i
  )
  insert into public.list_titles as t (family_id, list_id, tmdb_id, kind, title, year, runtime_min, seasons, genres, top_cast,
    director, overview, poster_path, trailer_youtube_key, verified, new_at, created_by, created_at)
  select fam, p_list, g.tmdb_id, g.kind, g.title, g.year, g.runtime_min, g.seasons, coalesce(g.genres, '{}'), coalesce(g.top_cast, '{}'),
    g.director, coalesce(g.overview, ''), g.poster_path, g.trailer_youtube_key, true,
    case when p_first then null else now() end, p_author, now() - g.i * interval '1 millisecond'
  from given g
  on conflict (list_id, tmdb_id, kind) do update set
    title = excluded.title, year = excluded.year, runtime_min = excluded.runtime_min, seasons = excluded.seasons,
    genres = excluded.genres, top_cast = excluded.top_cast, director = excluded.director, overview = excluded.overview,
    poster_path = excluded.poster_path, trailer_youtube_key = excluded.trailer_youtube_key, verified = true,
    new_at = case when t.deleted_at is null or t.deleted_at > now() - interval '1 day' then t.new_at else excluded.new_at end, deleted_at = null
  where t.deleted_at is not null or not t.verified
    or (t.title, t.year, t.runtime_min, t.seasons, t.genres, t.top_cast, t.director, t.overview, t.poster_path, t.trailer_youtube_key)
      is distinct from (excluded.title, excluded.year, excluded.runtime_min, excluded.seasons, excluded.genres, excluded.top_cast,
        excluded.director, excluded.overview, excluded.poster_path, excluded.trailer_youtube_key);
  get diagnostics n = row_count;
  changed := changed + n;
  update public.list_titles t set deleted_at = now()
  where t.list_id = p_list and t.deleted_at is null and not exists (
    select 1 from jsonb_array_elements(p_titles) with ordinality as e(g, i)
    where i <= 500 and (g ->> 'tmdb_id')::integer = t.tmdb_id and g ->> 'kind' = t.kind);
  get diagnostics n = row_count;
  changed := changed + n;
  perform set_config('cocon.list_sync', '', true);
  if changed > 0 then
    perform realtime.send(jsonb_build_object('table', 'list_titles', 'op', 'update', 'id', p_list, 'source', 'app'), 'change', 'family:' || fam, true);
  end if;
  perform public._act_as(was);
  return changed > 0;
end;
$$;

-- As spec 115 left it, plus the news of whoever follows.
create or replace function public.save_source_list(p_user uuid, p_mode text, p_source text, p_ref text, p_language text,
  p_name text default null, p_maker text default null, p_titles jsonb default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(jsonb_build_object('sub', p_user, 'role', 'authenticated')::text);
  fam uuid := public.my_family_id();
  src public.lists;
  kind text := 'movie';
  l public.lists;
  gone boolean;
begin
  if fam is null or p_mode not in ('follow', 'copy') then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  perform public._assert_writable(fam);
  if p_source = 'cocon' then
    perform pg_advisory_xact_lock(hashtextextended('follow:' || p_ref, 0));
    select * into src from public.lists x where x.id::text = p_ref and x.public and (x.family_id <> fam or p_mode = 'copy') and not public._maker_hidden(x.family_id);
    if src.id is null then
      perform public._act_as(was);
      return null;
    end if;
    kind := src.type;
    p_name := src.name;
    p_maker := src.public_name;
    p_titles := public._public_titles(src.id);
  end if;
  if p_mode = 'follow' then
    perform pg_advisory_xact_lock(hashtextextended('follows:' || fam || p_source || p_ref, 0));
    select x.* into l from public.lists x
    where x.family_id = fam and x.follows_source = p_source and x.follows_ref = p_ref and public._sees_list(x.visibility, x.created_by)
      and (x.deleted_at is null or x.deleted_at > now() - interval '30 days')
    order by x.deleted_at is not null, x.deleted_at desc limit 1;
    gone := l.deleted_at is not null;
    if l.id is not null and not gone then
      perform public._act_as(was);
      return l.id;
    end if;
  end if;
  if l.id is not null then
    update public.lists x set deleted_at = null where x.id = l.id;
  else
    insert into public.lists (family_id, type, name, visibility, follows_source, follows_ref, titles_language, settings)
    values (fam, kind, p_name, 'family', case when p_mode = 'follow' then p_source end, case when p_mode = 'follow' then p_ref end, p_language,
      case when kind = 'gift' then '{"gift_mode": false}'::jsonb else '{}' end)
    returning * into l;
  end if;
  if kind = 'recipe' and p_mode = 'copy' then
    perform public._copy_recipe_list(l, src, p_user);
  elsif kind = 'recipe' then
    perform public._set_list_recipes(l, src);
  elsif kind = 'gift' then
    perform public._set_list_gifts(l, src, case when p_mode = 'copy' then p_user end);
    if p_mode = 'copy' then
      perform public._own_gift_photos(l.id, src.id);
    end if;
  else
    perform public._set_list_titles(l.id, p_titles, true, case when p_mode = 'copy' then p_user end);
  end if;
  if p_mode = 'follow' then
    -- Spec 118 FR-001: whoever tapped Follow hears about what comes from now on.
    insert into public.list_news_settings as n (family_id, list_id, member_id, enabled) values (fam, l.id, public._my_member_id(), true)
      on conflict (list_id, member_id) do update set enabled = true, since = now();
    -- Followed again: what came meanwhile is no news to the others who hear about it either.
    if gone then
      update public.list_news_settings n set since = now() where n.list_id = l.id;
    end if;
    perform public._act_as(null);
    update public.lists x set name = p_name, follows_maker = p_maker, synced_at = now() where x.id = l.id;
  end if;
  perform public._act_as(was);
  return l.id;
end;
$$;

-- --- What the notifier sends (FR-003, FR-008) -------------------------------------------------------------

-- One row per notification: a list, a member, a day in the family's home time zone. The notifier adds
-- it before sending; one that's already there means it went out. Service role only, as reminder_nudges.
create table public.list_news_sends (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  list_id uuid not null,
  member_id uuid not null,
  day date not null,
  -- The last item it told about: the next one starts after it.
  up_to timestamptz not null,
  sent_at timestamptz not null default now(),
  unique (list_id, member_id, day),
  foreign key (list_id, family_id) references public.lists (id, family_id) on delete cascade,
  foreign key (member_id, family_id) references public.members (id, family_id) on delete cascade
);
create index list_news_sends_family_id on public.list_news_sends (family_id);
create index list_news_sends_member on public.list_news_sends (member_id);
create index list_news_sends_sent_at on public.list_news_sends (sent_at);
alter table public.list_news_sends enable row level security;
revoke all on public.list_news_sends from anon, authenticated;

-- What reached a followed list after one moment and up to another, and is still there.
create function public._list_news_items(p_list uuid, p_type text, p_after timestamptz, p_until timestamptz)
returns table (name text, new_at timestamptz, listed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.name, i.new_at, i.created_at from public.list_recipes i join public.recipes r on r.id = i.recipe_id
  where p_type = 'recipe' and i.list_id = p_list and i.new_at > p_after and i.new_at <= p_until and r.deleted_at is null
  union all
  select t.title, t.new_at, t.created_at from public.list_titles t
  where p_type = 'movie' and t.list_id = p_list and t.new_at > p_after and t.new_at <= p_until and t.deleted_at is null
  union all
  select g.name, g.new_at, g.created_at from public.gifts g
  where p_type = 'gift' and g.list_id = p_list and g.new_at > p_after and g.new_at <= p_until and g.deleted_at is null
$$;

-- FR-003: who has news to hear at p_now, a page at a time (`p_after`: the last row of the page before).
-- 30 minutes after the first new item, once a day per list and member, and never what's over 3 days
-- old (a phone turned on weeks later isn't told what it missed). FR-008: not a list that ended, was
-- taken down, or was unfollowed. The last minute's items wait for the next look: another sync may
-- still be saving what it brought just before them. Each with the member's language and quiet hours. Families without a home time zone get nothing, as for reminders.
create function public.list_news_candidates(p_now timestamptz, p_after uuid default null, p_limit integer default 150)
returns table (id uuid, family_id uuid, time_zone text, member_id uuid, list_id uuid, type text, list_name text, maker text,
  day date, up_to timestamptz, count integer, names text[], language text, quiet_enabled boolean, quiet_from text, quiet_to text)
language sql stable security definer set search_path = '' as $$
  with fresh as (
    select i.list_id from public.list_recipes i where i.new_at > p_now - interval '3 days'
    union select t.list_id from public.list_titles t where t.new_at > p_now - interval '3 days'
    union select g.list_id from public.gifts g where g.new_at > p_now - interval '3 days'
  ), due as materialized (
    select n.id, n.family_id, f.home_time_zone, n.member_id, l.id as list_id, l.type, l.name, l.follows_maker, l.follows_source, d.day, i.up_to, i.count, i.names,
      m.language, s.quiet_enabled, s.quiet_from, s.quiet_to
    from fresh
    join public.list_news_settings n on n.list_id = fresh.list_id
    join public.lists l on l.id = n.list_id and l.deleted_at is null and l.follows_source is not null
    join public.members m on m.id = n.member_id and m.user_id is not null and (l.visibility = 'family' or l.created_by = m.user_id)
    join public.family_calendar_settings f on f.family_id = n.family_id and f.home_time_zone is not null
    left join public.member_calendar_settings s on s.family_id = n.family_id and s.user_id = m.user_id
    cross join lateral (select (p_now at time zone f.home_time_zone)::date as day) d
    cross join lateral (
      select count(*)::integer as count, min(x.new_at) as first_at, max(x.new_at) as up_to,
        (array_agg(x.name order by x.new_at, x.listed_at desc, x.name))[1:2] as names
      from public._list_news_items(l.id, l.type, greatest(n.since, p_now - interval '3 days',
        (select max(o.up_to) from public.list_news_sends o where o.list_id = n.list_id and o.member_id = n.member_id)), p_now - interval '1 minute') x
    ) i
    -- Only someone with a phone that takes it (on unless its switch says off, as DEFAULT_NOTIFICATION_PREFS).
    where n.enabled and exists (select 1 from public.push_devices p where p.member_id = n.member_id and p.disabled_at is null
        and p.expo_push_token is not null and coalesce(p.prefs -> 'lists_on', 'true') = 'true')
      and (p_after is null or n.id > p_after)
      and i.count > 0 and i.first_at <= p_now - interval '30 minutes'
      and not exists (select 1 from public.list_news_sends o where o.list_id = n.list_id and o.member_id = n.member_id and o.day = d.day)
      and case when l.follows_source = 'cocon' then exists (select 1 from public.lists o where o.id = l.follows_ref::uuid and o.public and o.deleted_at is null) else true end
  )
  select x.id, x.family_id, x.home_time_zone, x.member_id, x.list_id, x.type, x.name, x.follows_maker, x.day, x.up_to, x.count, x.names,
    x.language, x.quiet_enabled, x.quiet_from, x.quiet_to
  from due x
  -- A Trakt list can be renamed to anything; a Cocon one was checked when it was made public.
  where x.follows_source = 'cocon' or not public._blocked_words(x.name || ' ' || coalesce(x.follows_maker, ''))
  order by x.id limit p_limit
$$;
revoke all on function public.list_news_candidates(timestamptz, uuid, integer) from public, anon, authenticated;
grant execute on function public.list_news_candidates(timestamptz, uuid, integer) to service_role;

-- The nightly purge keeps 90 days of these too.
create or replace function public.purge_notification_history() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  logged integer;
  delivered integer;
  nudged integer;
  told integer;
begin
  delete from public.notification_log where sent_at < now() - interval '90 days';
  get diagnostics logged = row_count;
  delete from public.reminder_deliveries where sent_at < now() - interval '90 days';
  get diagnostics delivered = row_count;
  delete from public.reminder_nudges where sent_at < now() - interval '90 days';
  get diagnostics nudged = row_count;
  delete from public.list_news_sends where sent_at < now() - interval '90 days';
  get diagnostics told = row_count;
  return logged + delivered + nudged + told;
end;
$$;
