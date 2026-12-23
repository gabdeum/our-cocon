-- Spec 112: public movie lists, browsing and following.
--   - A family makes one of its movie lists public: other families read its name, line, "Shown as",
--     titles and follower count through `find_public_lists` and `public_list`, and nothing else
--     (SC-002): never a watch, a member, a note, or who added a title.
--   - A followed list is a `lists` row linked by `follows_source` / `follows_ref`. Its name and titles
--     are written only by the functions here (SC-003); members and assistants still log watches.
--   - A Cocon list's followers are written as soon as it changes (FR-011); a Trakt list's by the
--     `list-sources` Edge Function (FR-002, FR-006), with the service role.
--   - A public title's details are only ever what the film database answered (`verified`): a member
--     could write any words in a title through the API, and other families would read them.

-- --- Columns (FR-001) -------------------------------------------------------------------------------

alter table public.lists
  add column public boolean not null default false,
  add column public_name text check (char_length(public_name) between 1 and 40 and public_name = btrim(public_name)),
  add column public_about text check (char_length(public_about) between 1 and 120 and public_about = btrim(public_about)),
  add column public_at timestamptz,
  -- NC-14: set by hand (docs/operations.md › Taking a public list down): it can't be public again.
  add column public_blocked_at timestamptz,
  add column follows_source text check (follows_source in ('cocon', 'trakt')),
  -- The Cocon list's id, or Trakt's list id.
  add column follows_ref text check (char_length(follows_ref) between 1 and 64),
  -- "By {maker}": the list's "Shown as", or the Trakt member; null for Trakt's own lists.
  add column follows_maker text check (char_length(follows_maker) between 1 and 80),
  -- The language its titles are read in (NC-24): that of whoever followed a Trakt list, or made
  -- this one public.
  add column titles_language text not null default 'en' check (titles_language in ('en', 'fr', 'es')),
  add column synced_at timestamptz,
  -- A sync that failed goes behind the others the next night.
  add column sync_failed_at timestamptz,
  -- The list it followed isn't shared any more: shown once (FR-011, NC-20), then cleared.
  add column follow_ended_at timestamptz,
  add constraint lists_public_check check (not public or (type = 'movie' and public_name is not null and follows_source is null)),
  add constraint lists_follows_check check ((follows_source is null) = (follows_ref is null) and (follows_source is null or type = 'movie'));
create index lists_public on public.lists (public_at) where public;
create index lists_followers on public.lists (follows_source, follows_ref) where follows_source is not null;
-- FR-006: a family follows a list once. One a member keeps to themselves (Only me) doesn't stop the
-- others, who can't see it (NC-21).
create unique index lists_follow_once on public.lists
  (family_id, follows_source, follows_ref, (case when visibility = 'private' then created_by end)) nulls not distinct
  where follows_source is not null and deleted_at is null;

alter table public.list_titles
  -- The details are the film database's, as the `titles` function answered them.
  add column verified boolean not null default false,
  -- The film database didn't have it: not asked again for 7 days.
  add column verify_failed_at timestamptz,
  -- FR-006: when a sync brought it ("New in this list" for 7 days); null for what was there at first.
  add column new_at timestamptz;

-- --- Words (FR-012) -----------------------------------------------------------------------------------

-- Lower case, no accents, no look-alike forms ("ＳＨ" is "sh") or invisible characters: "Noël" is "noel".
create function public._plain_text(t text) returns text
language sql immutable set search_path = '' as $$
  select lower(regexp_replace(normalize(coalesce(t, ''), NFKD), '[\u0300-\u036f\u00ad\u034f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufe00-\ufe0f\ufeff]', '', 'g'))
$$;

-- One list per language, whole words only. Left out on purpose: words that are ordinary in another of
-- the three languages or in film titles (con, retard, negro, bite, Dick).
create table public.blocked_words (
  language text not null check (language in ('en', 'fr', 'es')),
  word text not null check (word ~ '^[a-z0-9]+$'),
  primary key (language, word)
);
alter table public.blocked_words enable row level security;
revoke all on public.blocked_words from anon, authenticated;
insert into public.blocked_words (language, word)
select 'en', unnest(array['fuck', 'fucker', 'fucking', 'fucked', 'motherfucker', 'shit', 'shitty', 'bullshit', 'cunt', 'pussy', 'cock', 'cocksucker', 'asshole',
  'bitch', 'slut', 'whore', 'wank', 'wanker', 'twat', 'porn', 'porno', 'hentai', 'milf', 'dildo', 'blowjob', 'handjob', 'cumshot', 'gangbang',
  'nigger', 'nigga', 'faggot', 'fag', 'kike', 'spic', 'chink', 'gook', 'wetback', 'paki', 'tranny', 'raghead', 'pedo', 'paedo'])
union all
select 'fr', unnest(array['putain', 'pute', 'putes', 'salope', 'salopard', 'salaud', 'connard', 'connasse', 'encule', 'enculer', 'enculeur', 'merde', 'merdique',
  'nique', 'niquer', 'batard', 'branler', 'branleur', 'couille', 'couilles', 'foutre', 'partouze', 'pedophile', 'negre', 'negresse', 'bougnoule',
  'bicot', 'youpin', 'youtre', 'tapette', 'tarlouze', 'tantouze', 'gouine'])
union all
select 'es', unnest(array['puta', 'putas', 'puto', 'putos', 'hijoputa', 'mierda', 'joder', 'jodido', 'gilipollas', 'cabron', 'cabrona', 'capullo', 'polla', 'follar',
  'follada', 'pendejo', 'pendeja', 'chingar', 'chingada', 'chingado', 'verga', 'culero', 'maricon', 'marica', 'bollera', 'sudaca', 'pedofilo']);

create function public._blocked_words(t text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from regexp_split_to_table(public._plain_text(t), '[^a-z0-9]+') w
    join public.blocked_words b on b.word = w or b.word || 's' = w
  )
$$;

-- For the Edge Function: which of these texts have a blocked word (Trakt's lists too, NC-15).
create function public.blocked_texts(p_texts text[]) returns boolean[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(public._blocked_words(t) order by i), '{}') from unnest(p_texts) with ordinality as x(t, i)
$$;

-- --- What members can't change --------------------------------------------------------------------

create function public._list_follow_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- SC-003: a followed list's name is its maker's. Writes with no member behind them are the sync's.
  if tg_op = 'UPDATE' and auth.uid() is not null and old.follows_source is not null and new.name is distinct from old.name then
    raise exception 'list_followed' using errcode = 'P0001';
  end if;
  -- FR-011, NC-18: a deleted list isn't public any more, and restoring it doesn't make it so again.
  if new.public and (new.deleted_at is not null or new.public_blocked_at is not null) then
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
create trigger lists_follow_rules before insert or update on public.lists
  for each row execute function public._list_follow_rules();

create function public._list_followed(lid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lists l where l.id = lid and l.follows_source is not null)
$$;
grant execute on function public._list_followed(uuid) to authenticated, cocon_assistant;

-- A title as TitleDetails (packages/schemas/movies.ts), the shape `title_cache` keeps.
create function public._title_details(t public.list_titles) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('tmdb_id', t.tmdb_id, 'kind', t.kind, 'title', t.title, 'year', t.year, 'runtime_min', t.runtime_min,
    'seasons', t.seasons, 'genres', to_jsonb(t.genres), 'top_cast', to_jsonb(t.top_cast), 'director', t.director,
    'overview', t.overview, 'poster_path', t.poster_path, 'trailer_youtube_key', t.trailer_youtube_key)
$$;

create function public._title_follow_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ignored text[] := array['updated_at', 'updated_by', 'created_by', 'deleted_by', 'verified', 'verify_failed_at', 'new_at'];
begin
  if auth.uid() is null then
    return new;
  end if;
  if public._list_followed(new.list_id) and (tg_op = 'INSERT' or (to_jsonb(new) - ignored) <> (to_jsonb(old) - ignored)) then
    raise exception 'list_followed' using errcode = 'P0001';
  end if;
  -- What a member writes is `verified` only when it is word for word what the film database answered.
  if tg_op = 'INSERT' or public._title_details(new) <> public._title_details(old) then
    new.verified := exists (
      select 1 from public.title_cache c
      where c.key in (select new.kind || ':' || new.tmdb_id || ':' || x from unnest(array['en', 'fr', 'es']) x)
        and c.body = public._title_details(new));
  end if;
  return new;
end;
$$;
create trigger list_titles_follow_rules before insert or update on public.list_titles
  for each row execute function public._title_follow_rules();

-- And in the policies, so a followed list stays closed whatever a trigger does.
alter policy "members add titles to the lists they see" on public.list_titles
  with check (family_id = public.my_family_id() and public._sees_list(list_id) and not public._list_followed(list_id));
alter policy "members change the titles of the lists they see" on public.list_titles
  with check (family_id = public.my_family_id() and public._sees_list(list_id) and not public._list_followed(list_id));
alter policy "members remove the deleted titles of the lists they see" on public.list_titles
  using (family_id = public.my_family_id() and public._sees_list(list_id) and deleted_at is not null and not public._list_followed(list_id));
alter policy "assistants add titles to the lists their member sees" on public.list_titles
  with check (family_id = public.my_family_id() and public.ai_allowed('lists') and public._sees_list(list_id) and not public._list_followed(list_id));
alter policy "assistants change the titles of the lists their member sees" on public.list_titles
  with check (family_id = public.my_family_id() and public._sees_list(list_id) and not public._list_followed(list_id));

-- FR-007: a followed list has no share link.
create function public._no_link_on_followed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public._list_followed(new.list_id) then
    raise exception 'list_not_shareable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger list_share_links_not_followed before insert on public.list_share_links
  for each row execute function public._no_link_on_followed();

-- --- Writing followed lists (FR-006, FR-011) --------------------------------------------------------

-- These writes are nobody's: with no member behind them, the row triggers keep the family given,
-- name no author and log nothing, so a maker's id never reaches a follower (or the other way round).
-- `_act_as(null)` clears the member and returns the claims to put back.
create function public._act_as(claims text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  was text := coalesce(current_setting('request.jwt.claims', true), '');
begin
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);
  return was;
end;
$$;

-- One message for a whole sync instead of one per title.
drop trigger list_titles_broadcast on public.list_titles;
create trigger list_titles_broadcast after insert or update or delete on public.list_titles
  for each row when (coalesce(current_setting('cocon.list_sync', true), '') <> 'on')
  execute function public._broadcast_change();

-- Makes a list's titles the given ones, in their order (the first shows first): adds, updates, and
-- removes the rest (soft: a title that comes back is the same row). `p_first`: nothing is "new".
-- `p_author`: who a copy's titles are added by; a followed list's have none. True when it changed.
create function public._set_list_titles(p_list uuid, p_titles jsonb, p_first boolean, p_author uuid default null) returns boolean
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
    new_at = case when t.deleted_at is null then t.new_at else excluded.new_at end, deleted_at = null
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

-- A public list's titles, as others read them: only the film database's words, newest first.
create function public._public_titles(p_list uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public._title_details(t) order by t.created_at desc, t.id), '[]')
  from (select * from public.list_titles x where x.list_id = p_list and x.deleted_at is null and x.verified
    order by x.created_at desc, x.id limit 500) t
$$;

-- Whether a follower's list misses something of the Cocon list it follows.
create function public._behind(l public.lists, s public.lists) returns boolean
language sql stable security definer set search_path = '' as $$
  select l.synced_at is null or (l.name, l.follows_maker) is distinct from (s.name, coalesce(s.public_name, l.follows_maker))
    or l.synced_at < (select max(t.updated_at) from public.list_titles t where t.list_id = s.id)
$$;

-- Brings a Cocon list's followers up to date: 50 of them, or one. It runs inside the maker's own
-- request, which must never time out however many follow: the others get it when they open the list,
-- or at night. A read-only family's list waits until it can be written again (`p_final`, when the
-- list stops being public: only those behind are written, read-only ones too).
create function public._sync_cocon_followers(p_source uuid, p_only uuid default null, p_final boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  src public.lists;
  titles jsonb;
  f record;
  was text;
begin
  -- One at a time per list: two changes at once would each write what they saw.
  perform pg_advisory_xact_lock(hashtextextended('follow:' || p_source, 0));
  select * into src from public.lists l where l.id = p_source;
  if src.id is null then
    return;
  end if;
  titles := public._public_titles(p_source);
  for f in
    select l.id, l.name, l.follows_maker from public.lists l
    where l.follows_source = 'cocon' and l.follows_ref = p_source::text and l.deleted_at is null and (p_only is null or l.id = p_only)
      and case when p_final then public._behind(l, src) else (select a.state from public.family_access(l.family_id) a) <> 'read_only' end
    order by l.id limit 50
  loop
    perform public._set_list_titles(f.id, titles, false);
    was := public._act_as(null);
    update public.lists l set name = src.name, follows_maker = src.public_name, synced_at = now() where l.id = f.id;
    perform public._act_as(was);
  end loop;
end;
$$;

-- SC-004: the list isn't shared any more: every follower keeps its titles as a list of their own.
create function public._end_follows(p_source text, p_ref text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
begin
  update public.lists l set follows_source = null, follows_ref = null, follows_maker = null, synced_at = null, follow_ended_at = now()
  where l.follows_source = p_source and l.follows_ref = p_ref;
  perform public._act_as(was);
end;
$$;

-- FR-011: followers read a Cocon list live.
create function public._public_titles_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lid uuid;
begin
  -- A sync's own writes: none of them is in a public list, or changes what one shows.
  if coalesce(current_setting('cocon.list_sync', true), '') = 'on' then
    return null;
  end if;
  for lid in select distinct c.list_id from changed c join public.lists l on l.id = c.list_id where l.public loop
    perform public._sync_cocon_followers(lid);
  end loop;
  return null;
end;
$$;
create trigger list_titles_public_added after insert on public.list_titles
  referencing new table as changed for each statement execute function public._public_titles_changed();
create trigger list_titles_public_changed after update on public.list_titles
  referencing new table as changed for each statement execute function public._public_titles_changed();

create function public._public_list_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    -- Gone for good with its family or its maker's account: the followers have what the last change gave them.
    perform public._end_follows('cocon', old.id::text);
    return old;
  end if;
  if old.public and not new.public then
    perform public._sync_cocon_followers(new.id, null, true);
    perform public._end_follows('cocon', new.id::text);
  elsif new.public and old.public and (new.name, new.public_name) is distinct from (old.name, old.public_name) then
    perform public._sync_cocon_followers(new.id);
  end if;
  return null;
end;
$$;
create trigger lists_public_changed after update of public, name, public_name, deleted_at, public_blocked_at on public.lists
  for each row when (old.public) execute function public._public_list_changed();
create trigger lists_public_gone before delete on public.lists
  for each row when (old.public) execute function public._public_list_changed();

-- --- Reading public lists (FR-003, FR-005, SC-002) ----------------------------------------------------

-- How many other families follow it.
create function public._follower_count(p_list uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(distinct l.family_id)::integer from public.lists l
  where l.follows_source = 'cocon' and l.follows_ref = p_list::text and l.deleted_at is null
$$;

-- What another family sees of a public list, without its titles.
create function public._public_list_head(l public.lists) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('source', 'cocon', 'ref', l.id, 'name', l.name, 'maker', l.public_name, 'about', l.public_about,
    'titles', (select count(*) from public.list_titles t where t.list_id = l.id and t.deleted_at is null and t.verified),
    'likes', null, 'follows', public._follower_count(l.id),
    'updated_at', (select greatest(l.public_at, max(t.updated_at)) from public.list_titles t where t.list_id = l.id and t.verified),
    'posters', (select coalesce(jsonb_agg(p.poster_path), '[]') from (select t.poster_path from public.list_titles t
      where t.list_id = l.id and t.deleted_at is null and t.verified and t.poster_path is not null order by t.created_at desc, t.id limit 5) p))
$$;

-- Lists to follow, Cocon's part: by most new follows in 7 days, or those a search finds. `p_words`:
-- every word in the name or the line ("ghibli kids"); `p_terms`: any of them, as whole words (the
-- season's, in three languages). Never our own (NC-23), and only with 5 titles or more (SC-005).
create function public.find_public_lists(p_words text[] default null, p_terms text[] default null, p_limit integer default 20) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public._public_list_head(x.l) order by x.recent desc, x.follows desc, (x.l).public_at desc), '[]')
  from (
    select l, public._follower_count(l.id) as follows,
      (select count(distinct f.family_id) from public.lists f where f.follows_source = 'cocon' and f.follows_ref = l.id::text
        and f.deleted_at is null and f.created_at > now() - interval '7 days') as recent
    from public.lists l
    where auth.uid() is not null and public.my_family_id() is not null and l.public and l.family_id <> public.my_family_id()
      and (select count(*) from public.list_titles t where t.list_id = l.id and t.deleted_at is null and t.verified) >= 5
      -- Called directly, past the function's own checks: no more than a search needs.
      and coalesce(cardinality(p_words), 0) <= 10 and coalesce(cardinality(p_terms), 0) <= 10
      and char_length(coalesce(array_to_string(p_words, ''), '') || coalesce(array_to_string(p_terms, ''), '')) <= 200
      and (p_words is null or not exists (select 1 from unnest(p_words) w
        where position(public._plain_text(w) in public._plain_text(l.name || ' ' || coalesce(l.public_about, ''))) = 0))
      and (p_terms is null or exists (select 1 from unnest(p_terms) w
        where regexp_replace(public._plain_text(l.name || ' ' || coalesce(l.public_about, '')), '[^a-z0-9]+', ' ', 'g') ~ ('\m' || regexp_replace(public._plain_text(w), '[^a-z0-9]+', ' ', 'g') || 's?\M')))
    order by recent desc, follows desc, l.public_at desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) x
$$;

-- One public list with its titles, or null when it isn't shared (any more).
create function public.public_list(p_ref uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public._public_list_head(l) || jsonb_build_object('items', public._public_titles(l.id))
  from public.lists l
  where auth.uid() is not null and public.my_family_id() is not null and l.id = p_ref and l.public
$$;

-- "{n} families follow it", for the family's own public lists they see.
create function public.public_list_followers() returns table (list_id uuid, follows integer)
language sql stable security definer set search_path = '' as $$
  select l.id, public._follower_count(l.id) from public.lists l
  where l.family_id = public.my_family_id() and l.public and public._sees_list(l.visibility, l.created_by)
$$;

-- --- What members do (FR-009 to FR-011) ---------------------------------------------------------------

-- The Public list card: on with its "Shown as" and line, changed, or off. Whoever sees the list. Off
-- works in a read-only family too, like Stop sharing (spec 106).
create function public.set_list_public(p_list uuid, p_public boolean, p_name text default null, p_about text default null, p_language text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.lists;
  was text;
begin
  select * into l from public.lists x where x.id = p_list and x.family_id = public.my_family_id() and x.deleted_at is null
    and public._sees_list(x.visibility, x.created_by);
  if auth.uid() is null or l.id is null or l.type <> 'movie' or l.follows_source is not null then
    raise exception 'list_not_found' using errcode = 'P0001';
  end if;
  if not p_public then
    was := public._act_as(null);
    update public.lists x set public = false, public_at = null where x.id = p_list;
    perform public._act_as(was);
    return;
  end if;
  if l.public_blocked_at is not null then
    raise exception 'list_blocked' using errcode = 'P0001';
  end if;
  if not l.public then
    -- FR-012: 20 a family, counted one at a time.
    perform pg_advisory_xact_lock(hashtextextended('public-lists:' || l.family_id, 0));
    if (select count(*) from public.lists x where x.family_id = l.family_id and x.public) >= 20 then
      raise exception 'too_many_public' using errcode = 'P0001';
    end if;
  end if;
  update public.lists x set public = true, public_name = nullif(btrim(p_name), ''), public_about = nullif(btrim(p_about), ''),
    titles_language = coalesce(p_language, x.titles_language), public_at = case when l.public then l.public_at else now() end
  where x.id = p_list;
end;
$$;

-- FR-010 "Make it ours": the followed list stays, unlinked, with its titles.
create function public.make_list_ours(p_list uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.lists l set follows_source = null, follows_ref = null, follows_maker = null, synced_at = null
  where auth.uid() is not null and l.id = p_list and l.family_id = public.my_family_id() and l.deleted_at is null
    and l.follows_source is not null and public._sees_list(l.visibility, l.created_by);
  if not found then
    raise exception 'list_not_found' using errcode = 'P0001';
  end if;
end;
$$;

-- FR-011, NC-20: "{name} isn’t shared any more…" shows once. True for whoever gets to show it (a
-- read-only family too: nothing of theirs changes).
create function public.take_follow_ended(p_list uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  mine boolean := auth.uid() is not null and public._sees_list(p_list);
  was text;
  n integer;
begin
  if not mine then
    return false;
  end if;
  was := public._act_as(null);
  update public.lists l set follow_ended_at = null where l.id = p_list and l.follow_ended_at is not null;
  get diagnostics n = row_count;
  perform public._act_as(was);
  return n > 0;
end;
$$;

-- --- The `list-sources` Edge Function (service role) ---------------------------------------------------

-- Trakt's answers, trimmed: lists for 6 hours, a list's titles for 24.
create table public.list_source_cache (
  key text primary key check (char_length(key) <= 200),
  body jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.list_source_cache enable row level security;
revoke all on public.list_source_cache from anon, authenticated;

-- As the member: who is calling, and whether they may. It shares the film database's 300 calls an
-- hour, and what makes many calls to Trakt or the film database counts for more.
create function public.list_sources_call(p_op text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ok boolean := public.titles_call();
begin
  if ok then
    update public.title_calls c set calls = c.calls + case when p_op in ('follow', 'copy', 'publish') then 14 when p_op = 'search' then 4 else 0 end
    where c.user_id = auth.uid();
  end if;
  return jsonb_build_object('allowed', ok, 'user', auth.uid());
end;
$$;

-- Follow or copy a list for a member (`p_user`, checked by the function): for Trakt with the name,
-- maker and titles the function read; for Cocon with the public list's own. Following again returns
-- the list they have, back from Recently deleted if it was there. Null: it isn't shared any more.
create function public.save_source_list(p_user uuid, p_mode text, p_source text, p_ref text, p_language text,
  p_name text default null, p_maker text default null, p_titles jsonb default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(jsonb_build_object('sub', p_user, 'role', 'authenticated')::text);
  fam uuid := public.my_family_id();
  src public.lists;
  lid uuid;
  gone boolean;
begin
  if fam is null or p_mode not in ('follow', 'copy') then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  perform public._assert_writable(fam);
  if p_source = 'cocon' then
    perform pg_advisory_xact_lock(hashtextextended('follow:' || p_ref, 0));
    select * into src from public.lists l where l.id::text = p_ref and l.public and (l.family_id <> fam or p_mode = 'copy');
    if src.id is null then
      perform public._act_as(was);
      return null;
    end if;
    p_name := src.name;
    p_maker := src.public_name;
    p_titles := public._public_titles(src.id);
  end if;
  if p_mode = 'follow' then
    perform pg_advisory_xact_lock(hashtextextended('follows:' || fam || p_source || p_ref, 0));
    select l.id, l.deleted_at is not null into lid, gone from public.lists l
    where l.family_id = fam and l.follows_source = p_source and l.follows_ref = p_ref and public._sees_list(l.visibility, l.created_by)
      and (l.deleted_at is null or l.deleted_at > now() - interval '30 days')
    order by l.deleted_at is not null, l.deleted_at desc limit 1;
    if lid is not null and not gone then
      perform public._act_as(was);
      return lid;
    end if;
  end if;
  if lid is not null then
    update public.lists l set deleted_at = null where l.id = lid;
  else
    insert into public.lists (family_id, type, name, visibility, follows_source, follows_ref, titles_language)
    values (fam, 'movie', p_name, 'family', case when p_mode = 'follow' then p_source end, case when p_mode = 'follow' then p_ref end, p_language)
    returning id into lid;
  end if;
  perform public._set_list_titles(lid, p_titles, true, case when p_mode = 'copy' then p_user end);
  if p_mode = 'follow' then
    perform public._act_as(null);
    update public.lists l set name = p_name, follows_maker = p_maker, synced_at = now() where l.id = lid;
  end if;
  perform public._act_as(was);
  return lid;
end;
$$;

-- What a sync needs to know of a followed list, when the member may see it.
create function public.followed_list(p_user uuid, p_list uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('source', l.follows_source, 'ref', l.follows_ref, 'language', l.titles_language, 'synced_at', l.synced_at,
    'writable', (select a.state from public.family_access(l.family_id) a) <> 'read_only')
  from public.lists l join public.members m on m.family_id = l.family_id and m.user_id = p_user
  where l.id = p_list and l.deleted_at is null and l.follows_source is not null and (l.visibility = 'family' or l.created_by = p_user)
$$;

-- FR-006: a Trakt list as it is now, for the families that follow it in that language: 100 at a time,
-- the longest waiting first. How many it wrote: 100 means there may be more.
create function public.sync_trakt_followers(p_ref text, p_language text, p_name text, p_maker text, p_titles jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
  f record;
  n integer := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended('follow:' || p_ref, 0));
  for f in
    select l.id from public.lists l
    where l.follows_source = 'trakt' and l.follows_ref = p_ref and l.titles_language = p_language and l.deleted_at is null
      and (select a.state from public.family_access(l.family_id) a) <> 'read_only'
    order by l.synced_at nulls first, l.id limit 100
  loop
    perform public._set_list_titles(f.id, p_titles, false);
    update public.lists l set name = p_name, follows_maker = p_maker, synced_at = now(), sync_failed_at = null where l.id = f.id;
    n := n + 1;
  end loop;
  perform public._act_as(was);
  return n;
end;
$$;

-- So one list that can't be synced never keeps the others waiting.
create function public.trakt_sync_failed(p_ref text, p_language text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
begin
  update public.lists l set sync_failed_at = now()
  where l.follows_source = 'trakt' and l.follows_ref = p_ref and l.titles_language = p_language and l.deleted_at is null;
  perform public._act_as(was);
end;
$$;

-- NC-19: Trakt has it no more.
create function public.end_trakt_follows(p_ref text) returns void
language sql security definer set search_path = '' as $$
  select public._end_follows('trakt', p_ref)
$$;

-- A followed Cocon list as it's opened: what it missed (more than 50 follow it, or it was read-only).
create function public.sync_cocon_follow(p_list uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ref uuid := (select s.id from public.lists l join public.lists s on s.id::text = l.follows_ref and s.public
    where l.id = p_list and l.follows_source = 'cocon' and l.deleted_at is null and public._behind(l, s));
begin
  if ref is not null then
    perform public._sync_cocon_followers(ref, p_list);
  end if;
end;
$$;

-- The nightly job: the Cocon followers left behind, 100 at a time (100: call again), then the Trakt
-- lists due.
create function public.sync_cocon_follows() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  f record;
  n integer := 0;
begin
  for f in
    select l.id, l.follows_ref from public.lists l join public.lists s on s.id::text = l.follows_ref and s.public
    where l.follows_source = 'cocon' and l.deleted_at is null
      and (select a.state from public.family_access(l.family_id) a) <> 'read_only' and public._behind(l, s)
    limit 100
  loop
    perform public._sync_cocon_followers(f.follows_ref::uuid, f.id);
    n := n + 1;
  end loop;
  return n;
end;
$$;
create function public.trakt_follows_due(p_limit integer) returns table (ref text, language text)
language sql stable security definer set search_path = '' as $$
  select l.follows_ref, l.titles_language from public.lists l
  where l.follows_source = 'trakt' and l.deleted_at is null and coalesce(greatest(l.synced_at, l.sync_failed_at) < now() - interval '20 hours', true)
    and (select a.state from public.family_access(l.family_id) a) <> 'read_only'
  group by 1, 2 order by min(greatest(l.synced_at, l.sync_failed_at)) nulls first limit p_limit
$$;

-- A public list's titles whose details aren't the film database's yet (added long ago, or written by
-- hand), then their details once the function has asked it.
create function public.unverified_titles(p_list uuid default null, p_limit integer default 500) returns table (list_id uuid, language text, tmdb_id integer, kind text)
language sql stable security definer set search_path = '' as $$
  -- At night, 100 of a list at most: one list never takes the place of the others.
  select x.list_id, x.titles_language, x.tmdb_id, x.kind from (
    select t.list_id, l.titles_language, t.tmdb_id, t.kind, t.created_at, row_number() over (partition by l.id order by t.created_at desc, t.id) as n
    from public.list_titles t join public.lists l on l.id = t.list_id
    where l.public and t.deleted_at is null and not t.verified and (p_list is null or l.id = p_list)
      and (t.verify_failed_at is null or t.verify_failed_at < now() - interval '7 days')) x
  where p_list is not null or x.n <= 100
  order by x.created_at desc limit p_limit
$$;
-- `p_asked`: every title asked about; one with no details in `p_titles` isn't in the film database.
create function public.verify_titles(p_list uuid, p_titles jsonb, p_asked jsonb default '[]') returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
begin
  perform set_config('cocon.list_sync', 'on', true);
  update public.list_titles t set verify_failed_at = now()
  from jsonb_to_recordset(p_asked) as a(tmdb_id integer, kind text)
  where t.list_id = p_list and t.tmdb_id = a.tmdb_id and t.kind = a.kind and not t.verified
    and not exists (select 1 from jsonb_to_recordset(p_titles) as x(tmdb_id integer, kind text) where x.tmdb_id = a.tmdb_id and x.kind = a.kind);
  perform set_config('cocon.list_sync', '', true);
  update public.list_titles t set title = x.title, year = x.year, runtime_min = x.runtime_min, seasons = x.seasons,
    genres = coalesce(x.genres, '{}'), top_cast = coalesce(x.top_cast, '{}'), director = x.director, overview = coalesce(x.overview, ''),
    poster_path = x.poster_path, trailer_youtube_key = x.trailer_youtube_key, verified = true
  from jsonb_to_recordset(p_titles) as x(tmdb_id integer, kind text, title text, year smallint, runtime_min smallint, seasons smallint,
    genres text[], top_cast text[], director text, overview text, poster_path text, trailer_youtube_key text)
  where t.list_id = p_list and t.tmdb_id = x.tmdb_id and t.kind = x.kind and not t.verified;
  perform public._act_as(was);
end;
$$;

-- As spec 109 left it, plus Trakt's answers.
create or replace function public.purge_deleted_titles() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  delete from public.list_titles t where t.deleted_at is not null and t.deleted_at < now() - interval '30 days';
  get diagnostics n = row_count;
  delete from public.title_cache c where c.fetched_at < now() - interval '7 days';
  delete from public.title_calls c where c.window_start < now() - interval '1 day';
  delete from public.list_source_cache c where c.fetched_at < now() - interval '1 day';
  return n;
end;
$$;

-- --- Who may call what ------------------------------------------------------------------------------

grant execute on function public.find_public_lists(text[], text[], integer), public.public_list(uuid), public.public_list_followers(),
  public.set_list_public(uuid, boolean, text, text, text), public.make_list_ours(uuid), public.take_follow_ended(uuid), public.list_sources_call(text)
  to authenticated;
do $$
declare
  f text;
begin
  foreach f in array array[
    'blocked_texts(text[])', 'save_source_list(uuid, text, text, text, text, text, text, jsonb)', 'followed_list(uuid, uuid)',
    'sync_trakt_followers(text, text, text, text, jsonb)', 'end_trakt_follows(text)', 'trakt_sync_failed(text, text)', 'sync_cocon_follow(uuid)', 'sync_cocon_follows()', 'trakt_follows_due(integer)',
    'unverified_titles(uuid, integer)', 'verify_titles(uuid, jsonb, jsonb)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end;
$$;
