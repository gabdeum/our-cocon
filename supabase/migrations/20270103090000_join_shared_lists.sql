-- Spec 120: movie and recipe lists edited by link, and a shared list added to your own cocon.
-- 1. Edit is for recipe and movie lists too, shared only with the link.
-- 2. `joined_lists`: the lists a family added from someone's link. Nothing is copied: they're read
--    through the link each time, so what they can do is what the link says at that moment, and the
--    list goes when the link stops.
-- 3. A family puts its own recipes in a list it joined. They stay theirs: the list's family gets the
--    read-only copy a followed recipe is (spec 115), which follows its maker's changes. `lent` says
--    a row of a family's own list is one of those.
-- 4. The guests' changes to both, and the family's Undo.

-- --- Edit (FR-001) ---------------------------------------------------------------------------------------

-- As spec 117 left it, without the refusal for movies and recipes.
CREATE OR REPLACE FUNCTION public._stamp_list_share_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if new.access = 'edit' and (l.public or new.was_public or gift_mode) then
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
$function$;

-- --- Lists a family added from a link (FR-003) ---------------------------------------------------------------

create table public.joined_lists (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  link_id uuid not null references public.list_share_links (id) on delete cascade,
  -- Who this family is to the list, as a guest's browser id (`list_share_guests`): what they take on a
  -- gift list or change is theirs on all their devices.
  guest uuid not null default gen_random_uuid(),
  -- Who added it, or took it off since (`left_at`), and from where. Added again, it's the same guest.
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source text not null default 'app',
  left_at timestamptz,
  created_at timestamptz not null default now(),
  unique (family_id, link_id)
);
create index joined_lists_link on public.joined_lists (link_id);
-- Read and written only through the functions below: whose list it is never leaves the database.
alter table public.joined_lists enable row level security;
revoke all on public.joined_lists from anon, authenticated;

create function public.join_shared_list(p_token text, p_guest uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
  link public.list_share_links := public._list_share_link(p_token, false);
  j public.joined_lists;
begin
  if auth.uid() is null or fam is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if link.id is null then
    raise exception 'not_shared' using errcode = 'P0001';
  end if;
  if link.family_id = fam then
    return jsonb_build_object('status', 'own', 'id', link.list_id);
  end if;
  perform public._assert_writable(fam);
  perform pg_advisory_xact_lock(hashtextextended('joined:' || fam, 0));
  select * into j from public.joined_lists x where x.family_id = fam and x.link_id = link.id;
  if j.id is null or j.left_at is not null then
    -- The ones the family sees: a link that ended doesn't count.
    if (select count(*) from public.joined_lists()) >= 100 then
      raise exception 'too_many_lists' using errcode = 'P0001';
    end if;
    insert into public.joined_lists as x (family_id, link_id, guest, created_by, source)
      values (fam, link.id, coalesce(p_guest, gen_random_uuid()), auth.uid(), public._request_source())
      on conflict (family_id, link_id) do update set left_at = null, updated_by = auth.uid(), source = excluded.source, created_at = now()
      returning * into j;
    perform public._tell_family(fam, 'joined_lists', j.id);
  end if;
  return jsonb_build_object('status', 'joined', 'id', j.id);
end;
$$;

create function public.leave_joined_list(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
begin
  if auth.uid() is null or fam is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  update public.joined_lists j set left_at = now(), updated_by = auth.uid(), source = public._request_source()
  where j.id = p_id and j.family_id = fam and j.left_at is null;
  if found then
    perform public._tell_family(fam, 'joined_lists', p_id);
  end if;
end;
$$;

-- A link that changes what it allows, or stops, tells the cocons that added its list (never who did it).
create function public._joined_link_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
begin
  perform public._tell_family(j.family_id, 'joined_lists', j.id) from public.joined_lists j where j.link_id = new.id and j.left_at is null;
  perform public._act_as(was);
  return null;
end;
$$;
create trigger joined_link_changed after update on public.list_share_links
  for each row when (old.access is distinct from new.access or old.stopped_at is distinct from new.stopped_at or old.expires_at is distinct from new.expires_at)
  execute function public._joined_link_changed();

-- The family's joined lists whose link still works. `ours`: which of the family's own recipes are in a
-- recipe list. Says of the list no more than its page does.
create function public.joined_lists() returns table (id uuid, token text, guest uuid, type text, name text, shared_by text[], access text,
  items integer, ours uuid[], created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select j.id, s.token, j.guest, l.type, l.name,
    case when l.public or s.was_public then array[coalesce(l.public_name, '')]
      else array(select split_part(m.display_name, ' ', 1) from public.members m where m.family_id = s.family_id and m.user_id is not null order by m.created_at, m.id limit 4) end,
    case when (select a.state from public.family_access(s.family_id) a) = 'read_only' then 'look' else s.access end,
    case l.type
      when 'recipe' then (select count(*) from public.list_recipes i join public.recipes r on r.id = i.recipe_id where i.list_id = l.id and r.deleted_at is null
        and not ((l.public or s.was_public) and (r.followed_from is not null or public._blocked_dish(r.name))))
      when 'movie' then (select count(*) from public.list_titles t where t.list_id = l.id and t.deleted_at is null and (t.verified or not (l.public or s.was_public)))
      when 'gift' then (select count(*) from public.gifts g where g.list_id = l.id and g.deleted_at is null and not ((l.public or s.was_public) and public._blocked_words(g.name)))
    end::integer,
    -- Lent, or the list's family saved its own copy since.
    array(select o.id from public.list_recipes i join public.recipes r on r.id = i.recipe_id join public.recipes o on o.id = coalesce(r.followed_from, r.saved_from)
      where l.type = 'recipe' and i.list_id = l.id and r.deleted_at is null and o.family_id = j.family_id),
    j.created_at
  from public.joined_lists j join public.list_share_links s on s.id = j.link_id join public.lists l on l.id = s.list_id
  where j.family_id = public.my_family_id() and j.left_at is null and s.stopped_at is null and (s.expires_at is null or s.expires_at > now())
    and l.deleted_at is null and (l.visibility = 'family' or l.public)
  order by j.created_at desc, j.id
$$;
revoke all on function public.join_shared_list(text, uuid), public.leave_joined_list(uuid), public.joined_lists() from public, anon;
grant execute on function public.join_shared_list(text, uuid), public.leave_joined_list(uuid), public.joined_lists() to authenticated;

-- --- Another family's recipe in a list of ours (FR-005) --------------------------------------------------------

alter table public.list_recipes add column lent boolean not null default false;

-- As spec 115 left it, except that a write with no member behind it may put a followed copy in a
-- family's own list: that's a recipe lent to it. A member can't, nor call theirs lent.
CREATE OR REPLACE FUNCTION public._recipe_on_recipe_list()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  l public.lists;
begin
  select * into l from public.lists x where x.id = new.list_id and x.type = 'recipe' and x.deleted_at is null;
  if l.id is null then
    raise exception 'not_a_recipe_list' using errcode = '23514';
  end if;
  if l.follows_source is not null and auth.uid() is not null then
    raise exception 'list_followed' using errcode = 'P0001';
  end if;
  if auth.uid() is not null then
    new.lent := false;
  end if;
  if l.follows_source is null and not new.lent and public._recipe_followed(new.recipe_id) then
    raise exception 'recipe_followed' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

-- As spec 115 left it, plus: a copy stays while it's lent to a list that's there, and its maker has it.
CREATE OR REPLACE FUNCTION public._retire_followed(p_family uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  was text := public._act_as(null);
  sync text := public._sync_flag('on');
begin
  update public.recipes r set deleted_at = now()
  where r.family_id = p_family and r.followed_from is not null and r.deleted_at is null
    and not exists (select 1 from public.list_recipes i join public.lists l on l.id = i.list_id
      where i.recipe_id = r.id and l.deleted_at is null and (l.follows_source is not null
        or i.lent and exists (select 1 from public.recipes s where s.id = r.followed_from and s.deleted_at is null)))
    and not exists (select 1 from public.cook_sessions k where k.recipe_id = r.id and k.status = 'in_progress');
  if found then
    perform public._tell_family(p_family, 'recipes', p_family);
  end if;
  perform public._sync_flag(sync);
  perform public._act_as(was);
end;
$function$;

-- Brings lent copies up to date: every copy of one recipe, or what's lent to one list. A copy that had
-- left comes back with its maker's recipe, or with the list.
create function public._refresh_lent(p_source uuid, p_list uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
  sync text := public._sync_flag('on');
  c record;
begin
  for c in
    select r.id, r.family_id, r.followed_maker, s from public.recipes r join public.recipes s on s.id = r.followed_from
    where (p_source is null or r.followed_from = p_source) and s.deleted_at is null
      and (r.deleted_at is not null or r.followed_version is distinct from s.updated_at)
      and exists (select 1 from public.list_recipes i join public.lists l on l.id = i.list_id
        where i.recipe_id = r.id and i.lent and l.deleted_at is null and (p_list is null or l.id = p_list))
    order by r.id for no key update of r
  loop
    perform public._write_recipe_copy(c.id, c.s, c.followed_maker);
    perform public._tell_family(c.family_id, 'recipes', c.id);
  end loop;
  perform public._sync_flag(sync);
  perform public._act_as(was);
end;
$$;

-- Its maker changed, deleted or restored a recipe they lent. Their own change is never refused for it.
create function public._lent_recipe_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c record;
begin
  if not exists (select 1 from public.recipes r join public.list_recipes i on i.recipe_id = r.id and i.lent where r.followed_from = old.id) then
    return null;
  end if;
  begin
    perform public._refresh_lent(old.id);
    for c in select distinct r.family_id, i.list_id from public.recipes r join public.list_recipes i on i.recipe_id = r.id and i.lent
      where r.followed_from = old.id order by 1, 2
    loop
      if not exists (select 1 from public.recipes s where s.id = old.id and s.deleted_at is null) then
        perform public._retire_followed(c.family_id);
      end if;
      perform public._list_share_ping_list(c.list_id);
    end loop;
  exception when others then
    raise warning 'Copies of a lent recipe couldn''t be brought up to date: %', sqlerrm;
  end;
  return null;
end;
$$;
-- At the end of the transaction, as `recipes_public_changed`: saving a recipe writes many rows.
create constraint trigger recipes_lent_changed after update on public.recipes deferrable initially deferred
  for each row when (new.followed_from is null) execute function public._lent_recipe_changed();
create trigger recipes_lent_gone after delete on public.recipes
  for each row when (old.followed_from is null) execute function public._lent_recipe_changed();

-- Taken out of the list, whoever did it: the copy leaves the family's recipes.
create function public._lent_taken_out() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid;
begin
  for fam in select distinct c.family_id from changed c where c.lent order by 1 loop
    perform public._retire_followed(fam);
  end loop;
  return null;
end;
$$;
create trigger list_recipes_lent_out after delete on public.list_recipes
  referencing old table as changed for each statement execute function public._lent_taken_out();

-- As spec 115 left it, for lists of ours with recipes lent to them too: deleted, the copies leave with
-- the list; restored, they're back and still their maker's.
CREATE OR REPLACE FUNCTION public._followed_list_changed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.deleted_at is not null then
    if new.type = 'recipe' then
      perform public._retire_followed(new.family_id);
    end if;
  elsif new.follows_source = 'cocon' then
    perform public._sync_cocon_followers(new.follows_ref::uuid, new.id)
    where exists (select 1 from public.lists s where s.id::text = new.follows_ref and s.public);
  elsif new.type = 'recipe' then
    perform public._own_recipes(array(select i.recipe_id from public.list_recipes i join public.recipes r on r.id = i.recipe_id
      where i.list_id = new.id and r.followed_from is not null and not i.lent), null, new.titles_language);
    perform public._refresh_lent(null, new.id);
  end if;
  return null;
end;
$function$;

-- As spec 115 left it, plus the photos of recipes lent to the family's lists.
CREATE OR REPLACE FUNCTION public.followed_photos(p_user uuid, p_bucket text, p_ids uuid[])
 RETURNS TABLE(path text, from_path text, pending boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with me as (select m.family_id from public.members m where m.user_id = p_user)
  select r.family_id || '/' || r.id || '/' || f, s.family_id || '/' || s.id || '/' || f, false
  from me join public.recipes r on r.family_id = me.family_id and r.id = any (p_ids) and r.followed_from is not null and r.deleted_at is null and p_bucket = 'recipe-photos'
    -- Not one its maker has deleted since, nor one others can't see.
    join public.recipes s on s.id = r.followed_from and s.deleted_at is null
      and (not public._blocked_dish(s.name) and exists (select 1 from public.list_recipes i join public.lists l on l.id = i.list_id and l.public where i.recipe_id = s.id)
        or exists (select 1 from public.list_recipes i join public.lists l on l.id = i.list_id and l.deleted_at is null where i.recipe_id = r.id and i.lent))
    cross join lateral (select x as f from public._recipe_files(r.id) x where cardinality(p_ids) = 1 or x = split_part(r.photo_path, '/', 3)) y
  union all
  select g.photo_path, s.family_id || '/' || s.id || '/' || split_part(g.photo_path, '/', 3), false
  from me join public.lists l on l.family_id = me.family_id and l.id = any (p_ids) and l.follows_source = 'cocon' and p_bucket = 'gift-photos'
    join public.lists s on s.id::text = l.follows_ref and s.public
    join public.gifts g on g.list_id = l.id and g.deleted_at is null and g.photo_path is not null
  where l.visibility = 'family' or l.created_by = p_user
  union all
  select c.to_path, c.from_path, true from me join public.photo_copies c on c.family_id = me.family_id
  where c.bucket = p_bucket and split_part(c.to_path, '/', 2) = any (select unnest(p_ids)::text)
$function$;

-- --- What people with the link change (FR-002, FR-005) --------------------------------------------------------------

-- Whether a title is on its list, and how a recipe is in one: what Undo puts back. `{"deleted": true}`, as
-- an item of a wish list, when it isn't.
create function public._title_state(t public.list_titles) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('deleted', t.id is null or t.deleted_at is not null)
$$;
create function public._list_recipe_state(p_list uuid, p_recipe uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('at', extract(epoch from i.created_at), 'lent', i.lent)
    from public.list_recipes i where i.list_id = p_list and i.recipe_id = p_recipe), '{"deleted": true}')
$$;

-- Puts a recipe in a list, or takes it out, as `_list_recipe_state` says it was. False when there's
-- no room, or the recipe is gone. Callers write as nobody, with the list's lock held.
create function public._set_list_recipe(l public.lists, p_recipe uuid, p_state jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_state ? 'deleted' then
    delete from public.list_recipes i where i.list_id = l.id and i.recipe_id = p_recipe;
    return true;
  end if;
  if (select count(*) from public.list_recipes i where i.list_id = l.id) >= 500 then
    return false;
  end if;
  -- A lent one saved since is the family's own now.
  insert into public.list_recipes (family_id, list_id, recipe_id, created_at, lent)
    select l.family_id, l.id, r.id, to_timestamp((p_state ->> 'at')::double precision), r.followed_from is not null
    from public.recipes r where r.id = p_recipe and r.family_id = l.family_id
      and (r.followed_from is null or (p_state ->> 'lent')::boolean)
    on conflict (list_id, recipe_id) do nothing;
  if not found then
    return false;
  end if;
  perform public._refresh_lent(null, l.id);
  return true;
end;
$$;

-- Whether this guest took it out in the run they're in: only then can they put it back.
create function public._guest_removed(p_list uuid, p_guest uuid, p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.list_guest_edits e where e.list_id = p_list and e.guest = p_guest and e.last_at > now() - interval '10 minutes'
    and e.after -> p_id::text = '{"deleted": true}'::jsonb)
$$;

-- A guest adds a title (`p_details`: the film database's own words, from the `shared-list` endpoint),
-- takes one out, or puts back what they just took out.
create function public.shared_list_title(p_token text, p_guest uuid, p_op text, p_title uuid default null, p_details jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_for_guest_edit(p_token, 'movie');
  l public.lists;
  t public.list_titles;
  d record;
  was jsonb;
begin
  select * into l from public.lists x where x.id = link.list_id;
  perform public._list_share_count_write(link.id);
  if p_op = 'add' then
    select * into d from jsonb_to_record(p_details) as x(tmdb_id integer, kind text, title text, year smallint, runtime_min smallint, seasons smallint,
      genres text[], top_cast text[], director text, overview text, poster_path text, trailer_youtube_key text);
    select * into t from public.list_titles x where x.list_id = l.id and x.tmdb_id = d.tmdb_id and x.kind = d.kind for update;
    if t.id is not null and t.deleted_at is null then
      return jsonb_build_object('status', 'ok', 'first', false);
    end if;
    if (select count(*) filter (where x.deleted_at is null) >= 500 or count(*) >= 2000 and t.id is null from public.list_titles x where x.list_id = l.id) then
      return jsonb_build_object('status', 'full');
    end if;
  else
    select * into t from public.list_titles x where x.id = p_title and x.list_id = l.id for update;
    -- Returned, not raised, so the try counts.
    if t.id is null or (t.deleted_at is not null) <> (p_op = 'restore') or p_op = 'restore' and not public._guest_removed(l.id, p_guest, t.id) then
      return jsonb_build_object('status', 'gone');
    end if;
  end if;
  was := public._title_state(t);
  if p_op = 'add' then
    insert into public.list_titles as x (family_id, list_id, tmdb_id, kind, title, year, runtime_min, seasons, genres, top_cast, director, overview,
      poster_path, trailer_youtube_key, verified, source)
    values (l.family_id, l.id, d.tmdb_id, d.kind, d.title, d.year, d.runtime_min, d.seasons, coalesce(d.genres, '{}'), coalesce(d.top_cast, '{}'), d.director,
      coalesce(d.overview, ''), d.poster_path, d.trailer_youtube_key, true, 'link')
    on conflict (list_id, tmdb_id, kind) do update set deleted_at = null, updated_by = null, title = excluded.title, year = excluded.year,
      runtime_min = excluded.runtime_min, seasons = excluded.seasons, genres = excluded.genres, top_cast = excluded.top_cast, director = excluded.director,
      overview = excluded.overview, poster_path = excluded.poster_path, trailer_youtube_key = excluded.trailer_youtube_key, verified = true
    returning * into t;
  elsif p_op in ('delete', 'restore') then
    update public.list_titles x set deleted_at = case when p_op = 'delete' then now() end, updated_by = null where x.id = t.id returning * into t;
  else
    raise exception 'bad_op' using errcode = '22023';
  end if;
  perform public._guest_changed_gift(l, p_guest, t.id, was, public._title_state(t));
  return jsonb_build_object('status', 'ok', 'first', p_op <> 'restore' and public._guest_edit_first(link.id, p_guest));
end;
$$;

-- A guest takes a recipe out of the list, or puts back the one they just took out. The recipe itself
-- stays whose it is.
create function public.shared_list_recipe_out(p_token text, p_guest uuid, p_recipe uuid, p_restore boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_for_guest_edit(p_token, 'recipe');
  l public.lists;
  was jsonb;
  back jsonb;
begin
  select * into l from public.lists x where x.id = link.list_id;
  perform public._list_share_count_write(link.id);
  was := public._list_recipe_state(l.id, p_recipe);
  if (was ? 'deleted') <> p_restore then
    return jsonb_build_object('status', 'gone');
  end if;
  if p_restore then
    select e.before -> p_recipe::text into back from public.list_guest_edits e
    where e.list_id = l.id and e.guest = p_guest and e.before ? p_recipe::text and public._guest_removed(l.id, p_guest, p_recipe) order by e.last_at desc limit 1;
    if back is null or back ? 'deleted' or not public._set_list_recipe(l, p_recipe, back) then
      return jsonb_build_object('status', 'gone');
    end if;
  else
    perform public._set_list_recipe(l, p_recipe, '{"deleted": true}');
  end if;
  perform public._guest_changed_gift(l, p_guest, p_recipe, was, public._list_recipe_state(l.id, p_recipe));
  return jsonb_build_object('status', 'ok', 'first', not p_restore and public._guest_edit_first(link.id, p_guest));
end;
$$;

-- `_followed_recipe` without the one the family saved: always the copy that follows its maker.
create function public._followed_copy(p_family uuid, s public.recipes, p_maker text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.recipes;
begin
  select * into c from public.recipes r where r.family_id = p_family and r.followed_from = s.id;
  if c.id is null then
    insert into public.recipes (family_id, name, followed_from, followed_maker) values (p_family, s.name, s.id, p_maker) returning * into c;
  end if;
  if c.deleted_at is not null or c.followed_version is distinct from s.updated_at or c.followed_maker is distinct from p_maker then
    perform public._write_recipe_copy(c.id, s, p_maker);
  end if;
  return c.id;
end;
$$;

-- FR-005: a family puts its own recipes in a list it joined. They stay its own; the list's family gets
-- a copy that follows them. 'ok' with how many weren't in it yet, or 'full'.
create function public.lend_recipes(p_joined uuid, p_recipes uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
  me text := coalesce(current_setting('request.jwt.claims', true), '');
  sync text;
  j public.joined_lists;
  link public.list_share_links;
  l public.lists;
  s public.recipes;
  maker text;
  copy uuid;
  ids uuid[] := '{}';
begin
  select * into j from public.joined_lists x where auth.uid() is not null and x.id = p_joined and x.family_id = fam and x.left_at is null;
  if j.id is null then
    raise exception 'not_shared' using errcode = 'P0001';
  end if;
  if cardinality(p_recipes) > 500 then
    raise exception 'list_full' using errcode = 'P0001';
  end if;
  perform public._assert_writable(fam);
  link := public._list_for_guest_edit((select x.token from public.list_share_links x where x.id = j.link_id), 'recipe');
  select * into l from public.lists x where x.id = link.list_id;
  perform public._list_share_count_write(link.id);
  -- Ours only, and never one another family made: that's theirs to give.
  if (select count(*) from public.list_recipes i where i.list_id = l.id)
    + (select count(*) from public.recipes r where r.id = any (p_recipes) and r.family_id = fam and r.deleted_at is null and r.followed_from is null
      and not exists (select 1 from public.list_recipes i join public.recipes c on c.id = i.recipe_id where i.list_id = l.id and r.id in (c.followed_from, c.saved_from))) > 500 then
    return jsonb_build_object('status', 'full');
  end if;
  select left(f.name, 80) into maker from public.families f where f.id = fam;
  perform public._act_as(null);
  perform public._lock_followed(l.family_id);
  sync := public._sync_flag('on');
  for s in select * from public.recipes r where r.id = any (p_recipes) and r.family_id = fam and r.deleted_at is null and r.followed_from is null order by r.id loop
    -- The family saved it and keeps that one in the list: it's theirs, and it's there. Saved but not in
    -- the list, it stays out: what they changed in it is theirs to show, so the list gets a fresh copy.
    continue when exists (select 1 from public.list_recipes i join public.recipes r on r.id = i.recipe_id
      where i.list_id = l.id and r.saved_from = s.id and r.deleted_at is null);
    copy := public._followed_copy(l.family_id, s, coalesce((select r.followed_maker from public.recipes r where r.family_id = l.family_id and r.followed_from = s.id), maker));
    if public._list_recipe_state(l.id, copy) ? 'deleted' then
      ids := ids || copy;
    end if;
  end loop;
  perform public._sync_flag(sync);
  insert into public.list_recipes (family_id, list_id, recipe_id, source, lent)
    select l.family_id, l.id, r.id, 'link', r.followed_from is not null from public.recipes r where r.id = any (ids);
  foreach copy in array ids loop
    perform public._guest_changed_gift(l, j.guest, copy, '{"deleted": true}', public._list_recipe_state(l.id, copy));
  end loop;
  if cardinality(ids) > 0 then
    perform public._tell_family(l.family_id, 'recipes', l.family_id);
    perform public._act_as(me);
    perform public._tell_family(fam, 'joined_lists', j.id);
  end if;
  perform public._act_as(me);
  return jsonb_build_object('status', 'ok', 'added', cardinality(ids));
end;
$$;

-- And takes its own out again, from the recipe's page. What it lent comes out whatever the link allows
-- now, and the list's family can't undo that: it's its maker's. One they saved since is a guest's change.
create function public.take_back_recipe(p_joined uuid, p_recipe uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  j public.joined_lists;
  l public.lists;
  me text := coalesce(current_setting('request.jwt.claims', true), '');
  answer jsonb;
  copy uuid;
  is_lent boolean;
begin
  select * into j from public.joined_lists x where auth.uid() is not null and x.id = p_joined and x.family_id = public.my_family_id() and x.left_at is null;
  select r.id, r.followed_from is not null into copy, is_lent from public.list_share_links s join public.list_recipes i on i.list_id = s.list_id join public.recipes r on r.id = i.recipe_id
    join public.recipes o on o.id = coalesce(r.followed_from, r.saved_from)
  where s.id = j.link_id and o.id = p_recipe and o.family_id = j.family_id;
  if copy is null then
    return jsonb_build_object('status', 'gone');
  end if;
  perform public._assert_writable(j.family_id);
  -- As nobody: the list's family is told of the change, not who made it.
  perform public._act_as(null);
  if is_lent then
    select x.* into l from public.lists x join public.list_share_links s on s.list_id = x.id where s.id = j.link_id for update of x;
    perform public._set_list_recipe(l, copy, '{"deleted": true}');
    answer := '{"status": "ok"}';
  else
    answer := public.shared_list_recipe_out((select s.token from public.list_share_links s where s.id = j.link_id), j.guest, copy);
  end if;
  perform public._act_as(me);
  perform public._tell_family(j.family_id, 'joined_lists', j.id);
  return answer - 'first';
end;
$$;

-- FR-002: one more question to the film database through this link, at most 300 an hour. True when allowed.
alter table public.list_share_writes add column searches_start timestamptz not null default now(), add column searches integer not null default 0;
create function public.shared_titles_call(p_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, true);
  w public.list_share_writes;
begin
  if link.access <> 'edit' or not exists (select 1 from public.lists l where l.id = link.list_id and l.type = 'movie') then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  insert into public.list_share_writes (link_id) values (link.id) on conflict (link_id) do nothing;
  select * into w from public.list_share_writes x where x.link_id = link.id for update;
  if w.searches_start <= now() - interval '1 hour' then
    update public.list_share_writes x set searches_start = now(), searches = 1 where x.link_id = link.id;
    return true;
  end if;
  if w.searches >= 300 then
    return false;
  end if;
  update public.list_share_writes x set searches = w.searches + 1 where x.link_id = link.id;
  return true;
end;
$$;

-- --- The page (FR-002, FR-005) -------------------------------------------------------------------------------

-- Where a lent recipe's photos are: its maker's folder. Null for a recipe of the family's own.
create function public._lent_folder(r public.recipes) returns text
language sql stable security definer set search_path = '' as $$
  select s.family_id || '/' || s.id || '/' from public.recipes s where s.id = r.followed_from and s.deleted_at is null
$$;

-- As spec 117 left it, plus the access level of movie and recipe lists, and whose a lent recipe is.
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
  -- Spec 109 FR-009: a movie list: its titles and whether the family watched each,
  -- never who or when.
  if l.type = 'movie' then
    return jsonb_build_object(
      'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', false, 'access', link.access, 'public', masked,
      'duration', link.duration, 'expires_at', link.expires_at,
      'titles', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', t.id, 'kind', t.kind, 'title', t.title, 'year', t.year, 'runtime_min', t.runtime_min,
          'seasons', t.seasons, 'genres', to_jsonb(t.genres), 'top_cast', to_jsonb(t.top_cast),
          'director', t.director, 'poster_path', t.poster_path,
          'watched', not masked and exists (select 1 from public.title_watches w
            where w.family_id = t.family_id and w.tmdb_id = t.tmdb_id and w.kind = t.kind)
          -- So a search to add says what's already in the list.
          ) || case when link.access = 'edit' then jsonb_build_object('tmdb_id', t.tmdb_id) else '{}'::jsonb end
          order by t.created_at desc, t.id), '[]')
        from public.list_titles t where t.list_id = l.id and t.deleted_at is null and (t.verified or not masked))
    );
  end if;
  -- Spec 114 FR-012: a recipe list: what a row shows. `shared_list_recipe` opens one.
  if l.type = 'recipe' then
    return jsonb_build_object(
      'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', false, 'access', link.access, 'public', masked,
      'duration', link.duration, 'expires_at', link.expires_at,
      'photo_prefix', l.family_id::text || '/',
      'recipes', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', r.id, 'name', r.name, 'total_minutes', r.total_minutes, 'serves', r.serves, 'photo_path', r.photo_path,
          'variant_count', (select count(*) from public.recipe_variants v where v.recipe_id = r.id)
        ) || case when r.followed_from is null then '{}'::jsonb
          else jsonb_build_object('from', r.followed_maker, 'photo_from', public._lent_folder(r) || split_part(r.photo_path, '/', 3)) end order by i.created_at desc, r.created_at desc, r.id), '[]')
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
$function$;

-- As spec 115 left it, plus a lent recipe: its maker's, with their photos.
CREATE OR REPLACE FUNCTION public.shared_list_recipe(p_token text, p_recipe uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  return jsonb_set(base, '{recipe}', (base -> 'recipe') || public._shared_recipe_source(r) || jsonb_build_object('base_name', r.base_name)
      || case when r.followed_from is null then '{}'::jsonb else jsonb_build_object('shared_by', r.followed_maker)
        || case when nullif(btrim(r.source_text), '') is null then jsonb_build_object('author_name', r.followed_maker, 'source', null) else '{}'::jsonb end end)
    || case when r.followed_from is null then '{}'::jsonb else jsonb_build_object('photo_from', public._lent_folder(r)) end;
end;
$function$;

-- --- The family's Undo (FR-006) --------------------------------------------------------------------------------------

-- As spec 117 left it, for movie and recipe lists too.
CREATE OR REPLACE FUNCTION public.undo_list_guest_edit(p_edit uuid, p_force boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  l public.lists;
  e public.list_guest_edits;
  g public.gifts;
  claims text;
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
  if l.type in ('movie', 'recipe') then
    if not coalesce(p_force, false) and (e.mixed or exists (select 1 from jsonb_each(e.after) a
        where a.value <> case l.type when 'recipe' then public._list_recipe_state(l.id, a.key::uuid)
          else coalesce((select public._title_state(x) from public.list_titles x where x.id = a.key::uuid and x.list_id = l.id), '{"deleted": true}') end)) then
      return 'changed';
    end if;
    -- Lent recipes go in and out with no member behind it, as they came.
    claims := public._act_as(null);
    for k, was in select b.key, b.value from jsonb_each(e.before) b order by b.key loop
      if l.type = 'movie' then
        update public.list_titles x set deleted_at = case when (was ->> 'deleted')::boolean then now() end
        where x.id = k::uuid and x.list_id = l.id and public._title_state(x) <> was;
      elsif public._list_recipe_state(l.id, k::uuid) <> was then
        perform public._set_list_recipe(l, k::uuid, was);
      end if;
    end loop;
    perform public._act_as(claims);
    update public.list_guest_edits x set before = x.before - array(select jsonb_object_keys(e.before)), after = x.after - array(select jsonb_object_keys(e.before))
    where x.list_id = l.id and x.started_at >= e.started_at;
    delete from public.list_guest_edits x where x.list_id = l.id and (x.id = e.id or x.before = '{}'::jsonb);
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
$function$;

-- --- Who may call what ------------------------------------------------------------------------------------------------------

revoke all on function public._joined_link_changed(), public._followed_copy(uuid, public.recipes, text), public._refresh_lent(uuid, uuid), public._lent_recipe_changed(), public._lent_taken_out(), public._title_state(public.list_titles),
  public._list_recipe_state(uuid, uuid), public._set_list_recipe(public.lists, uuid, jsonb), public._guest_removed(uuid, uuid, uuid),
  public._lent_folder(public.recipes) from public, anon, authenticated;
revoke all on function public.shared_list_title(text, uuid, text, uuid, jsonb), public.shared_list_recipe_out(text, uuid, uuid, boolean),
  public.shared_titles_call(text) from public, anon, authenticated;
grant execute on function public.shared_list_title(text, uuid, text, uuid, jsonb), public.shared_list_recipe_out(text, uuid, uuid, boolean),
  public.shared_titles_call(text) to service_role;
revoke all on function public.lend_recipes(uuid, uuid[]), public.take_back_recipe(uuid, uuid) from public, anon;
grant execute on function public.lend_recipes(uuid, uuid[]), public.take_back_recipe(uuid, uuid) to authenticated;
