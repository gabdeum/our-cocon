-- Spec 109: Movies & series lists. A movie list is a `lists` row of type 'movie' (spec 105); its
-- titles live in `list_titles`, filled in from TMDB through the `titles` Edge Function (the key
-- never reaches the app). A watch belongs to the family's title, not to one list (FR-001): a movie
-- watched from one list shows as watched in every list that holds it (spec 112 relies on this),
-- and removing a title from a list keeps its watches.
--
-- Also (build plan, 2026-12-18): Places (spec 110) was dropped, so its list type goes.

-- --- No more Places ------------------------------------------------------------------------------

alter table public.lists drop constraint lists_type_check;
alter table public.lists add constraint lists_type_check check (type in ('classic', 'gift', 'movie'));

-- As spec 106's, with movie lists alone always view-only.
create or replace function public._stamp_list_share_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  l public.lists;
begin
  if tg_op = 'UPDATE' and public._leaving() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      select * into l from public.lists x where x.id = new.list_id;
      if l.id is null or l.deleted_at is not null then
        raise exception 'list_not_found' using errcode = 'P0001';
      end if;
      if l.visibility <> 'family' then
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
  else
    new.token := old.token;
    new.list_id := old.list_id;
    new.trip_id := old.trip_id;
    new.stopped_source := old.stopped_source;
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
  if (select x.type from public.lists x where x.id = new.list_id) = 'movie' then
    new.can_edit := false;
  end if;
  if new.expires_at is not null and (tg_op = 'INSERT' or new.expires_at is distinct from old.expires_at)
    and (new.expires_at <= now() or new.expires_at > now() + interval '8 days') then
    raise exception 'bad_expiry' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- --- Titles (FR-001) -----------------------------------------------------------------------------
-- Build plan NC-12: a title has `family_id`, and a private ("Only me") list's titles are as hidden
-- as the list. `top_cast` is the spec's `cast` (a reserved word in SQL); `created_by` its `added_by`.

-- Every text in an array is non-empty and at most `n` characters (a genre 60, a cast name 200), so
-- a direct write can't store what the app would refuse; the shared page shows them.
create function public._short_texts(xs text[], n integer) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(bool_and(x is not null and char_length(x) between 1 and n), true) from unnest(xs) x
$$;

create table public.list_titles (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  list_id uuid not null,
  tmdb_id integer not null check (tmdb_id > 0),
  kind text not null check (kind in ('movie', 'series')),
  title text not null check (char_length(title) between 1 and 300),
  year smallint check (year between 1870 and 2100),
  runtime_min smallint check (runtime_min between 1 and 2000),
  seasons smallint check (seasons between 1 and 500),
  genres text[] not null default '{}' check (cardinality(genres) <= 10),
  top_cast text[] not null default '{}' check (cardinality(top_cast) <= 4),
  director text check (char_length(director) between 1 and 200),
  overview text not null default '' check (char_length(overview) <= 4000),
  -- TMDB's image path ("/abc123.jpg"); the app builds the address on image.tmdb.org.
  poster_path text check (poster_path ~ '^/[A-Za-z0-9_-]{1,64}\.(jpg|png)$'),
  -- FR-006: "Watch the trailer" shows only when there is one (SC-004).
  trailer_youtube_key text check (trailer_youtube_key ~ '^[A-Za-z0-9_-]{6,20}$'),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'app',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A title can't point at another family's list.
  foreign key (list_id, family_id) references public.lists (id, family_id) on delete cascade,
  check (kind = 'movie' or runtime_min is null),
  check (kind = 'series' or seasons is null),
  check (public._short_texts(genres, 60) and public._short_texts(top_cast, 200))
);
-- FR-001: a title is once in a list; removing it and adding it again brings the same row back.
create unique index list_titles_one_per_list on public.list_titles (list_id, tmdb_id, kind);
create index list_titles_family_title on public.list_titles (family_id, tmdb_id, kind);

-- The list's other phones refetch (`['list_titles', …]` query keys).
select public._family_table('public.list_titles', live => true);
create trigger list_titles_deleted before insert or update on public.list_titles
  for each row execute function public._stamp_soft_delete();
-- Spec 095: deletes are refused for a read-only family, like every family table.
create trigger list_titles_read_only before delete on public.list_titles
  for each row execute function public._refuse_read_only_delete();

drop policy "members read their family's rows" on public.list_titles;
drop policy "members add to their family" on public.list_titles;
drop policy "members change their family's rows" on public.list_titles;
drop policy "members remove their family's rows" on public.list_titles;
create policy "members read the titles of the lists they see" on public.list_titles
  for select to authenticated using (family_id = public.my_family_id() and public._sees_list(list_id));
create policy "members add titles to the lists they see" on public.list_titles
  for insert to authenticated with check (family_id = public.my_family_id() and public._sees_list(list_id));
create policy "members change the titles of the lists they see" on public.list_titles
  for update to authenticated using (family_id = public.my_family_id() and public._sees_list(list_id))
  with check (family_id = public.my_family_id() and public._sees_list(list_id));
create policy "members remove the deleted titles of the lists they see" on public.list_titles
  for delete to authenticated using (family_id = public.my_family_id() and public._sees_list(list_id) and deleted_at is not null);
-- A title stays on its list and stays the same title; who and when are the database's.
revoke insert, update on public.list_titles from authenticated;
grant insert (family_id, list_id, tmdb_id, kind, title, year, runtime_min, seasons, genres, top_cast, director, overview, poster_path, trailer_youtube_key)
  on public.list_titles to authenticated;
grant update (title, year, runtime_min, seasons, genres, top_cast, director, overview, poster_path, trailer_youtube_key, deleted_at)
  on public.list_titles to authenticated;

-- Titles only go on a movie list that isn't deleted.
create function public._title_on_movie_list() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.lists l where l.id = new.list_id and l.type = 'movie' and l.deleted_at is null) then
    raise exception 'not_a_movie_list' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger list_titles_on_movie_list before insert on public.list_titles
  for each row execute function public._title_on_movie_list();

-- FR-005: add a title with its details. A title removed from this list before comes back (with
-- fresher details) instead of failing on the unique index. As the caller: RLS decides.
create function public.add_list_title(p_list uuid, p_title jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  t record;
  new_id uuid;
begin
  if p_title is null or jsonb_typeof(p_title) <> 'object' then
    raise exception 'bad_title' using errcode = '22023';
  end if;
  select * into t from jsonb_to_record(p_title) as x(
    tmdb_id integer, kind text, title text, year smallint, runtime_min smallint, seasons smallint,
    genres text[], top_cast text[], director text, overview text, poster_path text, trailer_youtube_key text);
  insert into public.list_titles (family_id, list_id, tmdb_id, kind, title, year, runtime_min, seasons,
    genres, top_cast, director, overview, poster_path, trailer_youtube_key)
  values (public.my_family_id(), p_list, t.tmdb_id, t.kind, t.title, t.year, t.runtime_min, t.seasons,
    coalesce(t.genres, '{}'), coalesce(t.top_cast, '{}'), t.director, coalesce(t.overview, ''), t.poster_path, t.trailer_youtube_key)
  on conflict (list_id, tmdb_id, kind) do update set
    deleted_at = null, title = excluded.title, year = excluded.year, runtime_min = excluded.runtime_min,
    seasons = excluded.seasons, genres = excluded.genres, top_cast = excluded.top_cast,
    director = excluded.director, overview = excluded.overview, poster_path = excluded.poster_path,
    trailer_youtube_key = excluded.trailer_youtube_key
  returning id into new_id;
  return new_id;
end;
$$;

-- --- Watches (FR-001, FR-004) ----------------------------------------------------------------------

create table public.title_watches (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  tmdb_id integer not null check (tmdb_id > 0),
  kind text not null check (kind in ('movie', 'series')),
  watched_on date not null check (watched_on >= date '1900-01-01'),
  -- Who watched: the family's members (members.id).
  who uuid[] not null check (cardinality(who) between 1 and 50 and array_position(who, null) is null),
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'app',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- FR-004, SC-002: one watch per title per day for the family.
  unique (family_id, tmdb_id, kind, watched_on)
);

select public._family_table('public.title_watches', live => true);
create trigger title_watches_read_only before delete on public.title_watches
  for each row execute function public._refuse_read_only_delete();

-- Whether the caller has this title in a list they see (NC-12: a title only in someone's Only me
-- list keeps its watches theirs). Watches they logged stay theirs too.
create function public._sees_title(p_tmdb integer, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.list_titles t join public.lists l on l.id = t.list_id
    where t.family_id = public.my_family_id() and t.tmdb_id = p_tmdb and t.kind = p_kind
      and t.deleted_at is null and l.deleted_at is null and public._sees_list(l.visibility, l.created_by)
  )
$$;

drop policy "members read their family's rows" on public.title_watches;
drop policy "members add to their family" on public.title_watches;
drop policy "members change their family's rows" on public.title_watches;
drop policy "members remove their family's rows" on public.title_watches;
create policy "members read the watches of titles they see" on public.title_watches
  for select to authenticated using (family_id = public.my_family_id() and (created_by = auth.uid() or public._sees_title(tmdb_id, kind)));
create policy "members change the watches of titles they see" on public.title_watches
  for update to authenticated using (family_id = public.my_family_id() and (created_by = auth.uid() or public._sees_title(tmdb_id, kind)))
  with check (family_id = public.my_family_id());
create policy "members remove the watches of titles they see" on public.title_watches
  for delete to authenticated using (family_id = public.my_family_id() and (created_by = auth.uid() or public._sees_title(tmdb_id, kind)));
-- New watches go through mark_title_watched (one a day, today in the family's time zone); an
-- existing one changes its day and who watched.
revoke insert, update on public.title_watches from authenticated;
grant update (watched_on, who) on public.title_watches to authenticated;

-- Who watched are members of the family (when added), and a watch is never in the future (a day of slack for
-- time zones). Named after `title_watches_stamp` (_stamp_row), so it runs once the family is set.
create function public._title_watch_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Someone who has left the family stays on the watches they were part of.
  if exists (select 1 from unnest(new.who) w where not exists (
    select 1 from public.members m where m.id = w and m.family_id = new.family_id)
    and (tg_op = 'INSERT' or not w = any (old.who))) then
    raise exception 'not_a_member' using errcode = '23514';
  end if;
  new.who := array(select distinct w from unnest(new.who) w order by w);
  if new.watched_on > public._family_today(new.family_id) + 1 then
    raise exception 'watch_in_future' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger title_watches_tz_rules before insert or update on public.title_watches
  for each row execute function public._title_watch_rules();

-- FR-004, FR-006: log a watch. With no day: today in the family's home time zone, and a second
-- mark that day (by anyone) changes nothing: 'already' (SC-002). With a day ("Other day"): the
-- watchers join that day's watch if there is one ('merged'). With no one named: the whole family.
-- The caller must have the title in a list they see. 'added' | 'already' | 'merged'.
create function public.mark_title_watched(p_tmdb_id integer, p_kind text, p_on date default null, p_who uuid[] default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
  day date;
  people uuid[];
  existing public.title_watches;
  added uuid;
begin
  if auth.uid() is null or fam is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('movie', 'series') or not public._sees_title(p_tmdb_id, p_kind) then
    raise exception 'title_not_found' using errcode = 'P0001';
  end if;
  day := coalesce(p_on, public._family_today(fam));
  people := coalesce(nullif(p_who, '{}'), array(select m.id from public.members m where m.family_id = fam order by m.id));
  select * into existing from public.title_watches w
  where w.family_id = fam and w.tmdb_id = p_tmdb_id and w.kind = p_kind and w.watched_on = day for update;
  if existing.id is not null then
    if p_on is null then
      return 'already';
    end if;
    update public.title_watches w set who = existing.who || people where w.id = existing.id;
    return 'merged';
  end if;
  insert into public.title_watches (family_id, tmdb_id, kind, watched_on, who)
  values (fam, p_tmdb_id, p_kind, day, people)
  on conflict (family_id, tmdb_id, kind, watched_on) do nothing
  returning id into added;
  return case when added is null then 'already' else 'added' end;
end;
$$;

-- --- The film database (FR-002) -------------------------------------------------------------------

-- TMDB details by title and language, kept 7 days. The `titles` function's alone (service role).
create table public.title_cache (
  key text primary key check (char_length(key) <= 64),
  body jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.title_cache enable row level security;
revoke all on public.title_cache from anon, authenticated;

-- Per member: 300 calls to the film database an hour (searches and details together).
create table public.title_calls (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_start timestamptz not null default now(),
  calls integer not null default 0
);
alter table public.title_calls enable row level security;
revoke all on public.title_calls from anon, authenticated;

-- True when the caller may make one more call this hour, and counts it. Members only.
create function public.titles_call() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c public.title_calls;
begin
  if me is null or public.my_family_id() is null then
    raise exception 'not_a_member' using errcode = '42501';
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

-- --- Shared view (FR-009) ------------------------------------------------------------------------

create or replace function public.shared_list(p_token text, p_guest uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, false);
  l public.lists;
  expired integer := 0;
  surprise boolean;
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
  surprise := not (jsonb_typeof(l.settings -> 'surprise') = 'boolean' and (l.settings ->> 'surprise')::boolean = false);
  return jsonb_build_object(
    'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', link.can_edit,
    'duration', link.duration, 'expires_at', link.expires_at,
    'settings', l.settings - 'delivery',
    'closed', public._gift_list_closed(l.id),
    'delivery', case when p_guest is null then null else public._gift_delivery(l.id, p_guest) end,
    'photo_prefix', l.family_id::text || '/' || l.id::text || '/',
    'expired', expired,
    'gifts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'price_cents', g.price_cents, 'currency', g.currency,
        'shop_url', g.shop_url, 'shop_name', g.shop_name, 'photo_path', g.photo_path, 'note', g.note,
        'most_wanted', g.most_wanted, 'chip_in', g.chip_in, 'position', g.position,
        'taken', c.id is not null,
        'held', c.id is not null and c.status = 'held',
        'taken_by', case when c.id is not null and c.kind = 'buy' and not surprise and c.guest_name is not null then split_part(c.guest_name, ' ', 1) end,
        'mine', case when c.id is not null and c.guest_key = p_guest then (case when c.kind = 'chip' then 'chipping' else c.status end) end,
        'raised_cents', coalesce(ci.total, 0),
        'chip_in_count', coalesce(ci.people, 0)
      ) order by g.position, g.id), '[]')
      from public.gifts g
      left join public.gift_claims c on c.gift_id = g.id and c.status in ('held', 'ordered')
      left join lateral (select sum(x.amount_cents) as total, count(distinct x.guest_key) as people
        from public.gift_chip_ins x where x.gift_id = g.id and x.removed_at is null) ci on true
      where g.list_id = l.id and g.deleted_at is null)
  );
end;
$$;

-- Guest pages refetch (spec 106 FR-006) when a title or a watch changes.
create function public._title_share_ping() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._list_share_ping_list(case when tg_op = 'DELETE' then old.list_id else new.list_id end);
  return null;
end;
$$;
create trigger list_titles_share_ping after insert or update or delete on public.list_titles
  for each row execute function public._title_share_ping();
create function public._title_watch_share_ping() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  w public.title_watches := case when tg_op = 'DELETE' then old else new end;
  lid uuid;
begin
  for lid in
    select distinct t.list_id from public.list_titles t
    where t.family_id = w.family_id and t.tmdb_id = w.tmdb_id and t.kind = w.kind and t.deleted_at is null
  loop
    perform public._list_share_ping_list(lid);
  end loop;
  return null;
end;
$$;
create trigger title_watches_share_ping after insert or update or delete on public.title_watches
  for each row execute function public._title_watch_share_ping();

-- --- Nightly purge (scripts/purge-deleted.ts) ------------------------------------------------------

-- Titles removed more than 30 days ago (kept until then for Undo), film details older than 7 days.
create function public.purge_deleted_titles() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  delete from public.list_titles t where t.deleted_at is not null and t.deleted_at < now() - interval '30 days';
  get diagnostics n = row_count;
  delete from public.title_cache c where c.fetched_at < now() - interval '7 days';
  delete from public.title_calls c where c.window_start < now() - interval '1 day';
  return n;
end;
$$;

grant execute on function public.add_list_title(uuid, jsonb), public.mark_title_watched(integer, text, date, uuid[]),
  public.titles_call(), public._sees_title(integer, text), public._short_texts(text[], integer) to authenticated;
revoke execute on function public.purge_deleted_titles() from public, anon, authenticated;
grant execute on function public.purge_deleted_titles() to service_role;
