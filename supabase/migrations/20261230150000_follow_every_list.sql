-- Spec 115, part A: following every kind of public list, and saving other families' recipes.
--   - What another family reads (FR-005): `find_public_lists`, `public_list` and `public_recipe` give a
--     list's items and nothing about its people (SC-001). Photo paths come out without the family's
--     folder; the `list-sources` function finds the real one with the service role (FR-006, NC-27).
--   - A followed recipe is a read-only copy in the family's own `recipes` (`followed_from`), so cooking,
--     groceries and search work unchanged (FR-010). One copy a family and recipe, whatever the lists.
--     Its photos aren't copied: its paths name files that exist only once the copy becomes the family's.
--   - Saved, copied, or kept when a list ends, the copy becomes the family's own (`saved_from`), and
--     `photo_copies` says which files the function still has to copy.
--   - `hidden_makers` (FR-015) is read by nobody: a maker's family id never leaves the database.

-- --- Columns ------------------------------------------------------------------------------------------

alter table public.recipes
  -- The other family's recipe this one follows, and who made it ("Shown as" of its list).
  add column followed_from uuid,
  add column followed_maker text check (char_length(followed_maker) between 1 and 80),
  -- The other recipe's `updated_at` when it was last copied.
  add column followed_version timestamptz,
  -- The other family's recipe this one was saved from: shown once, even if its list is followed (SC-005).
  add column saved_from uuid,
  add constraint recipes_followed_check check ((followed_from is null) = (followed_maker is null) and (followed_from is null or saved_from is null));
create unique index recipes_followed_once on public.recipes (family_id, followed_from) where followed_from is not null;
create index recipes_followers on public.recipes (followed_from) where followed_from is not null;
create index recipes_saved on public.recipes (family_id, saved_from) where saved_from is not null;

-- Recipe and wish lists can be public and followed. Notes and wish lists in Gift list mode never (SC-002).
-- Until part B, `set_list_public` still makes only movie lists public.
alter table public.lists drop constraint lists_public_check, drop constraint lists_follows_check;
alter table public.lists
  add constraint lists_public_check check (not public or (type in ('movie', 'recipe', 'gift') and public_name is not null and follows_source is null
    and (type <> 'gift' or settings -> 'gift_mode' is not distinct from 'false'::jsonb))),
  add constraint lists_follows_check check ((follows_source is null) = (follows_ref is null)
    and (follows_source is null or type = 'movie' or type in ('recipe', 'gift') and follows_source = 'cocon' and not auto_add));

-- Files the `list-sources` function copies into the family's own folder, then forgets.
create table public.photo_copies (
  to_path text primary key,
  bucket text not null check (bucket in ('recipe-photos', 'gift-photos')),
  from_path text not null,
  family_id uuid not null references public.families (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index photo_copies_family on public.photo_copies (family_id);
create index photo_copies_oldest on public.photo_copies (created_at);
alter table public.photo_copies enable row level security;
revoke all on public.photo_copies from anon, authenticated;

-- FR-015: the cocons a family hid, and the lists it stopped following by doing so (Undo brings them back).
create table public.hidden_makers (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  maker_family_id uuid not null references public.families (id) on delete cascade,
  unfollowed uuid[] not null default '{}',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (family_id, maker_family_id)
);
create index hidden_makers_maker on public.hidden_makers (maker_family_id);
alter table public.hidden_makers enable row level security;
revoke all on public.hidden_makers from anon, authenticated;

create function public._maker_hidden(p_maker uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.hidden_makers h where h.family_id = public.my_family_id() and h.maker_family_id = p_maker)
$$;

-- --- What a sync writes says so once ------------------------------------------------------------------

-- On while a followed list is written: the rows' own messages and "the recipe changed" stamps wait, and
-- one message goes out at the end. Gives back what it was.
create function public._sync_flag(p_on text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  was text := coalesce(current_setting('cocon.list_sync', true), '');
begin
  perform set_config('cocon.list_sync', p_on, true);
  return was;
end;
$$;

-- The app drops a message without an id: when it's several recipes, the family's own id stands for them.
create function public._tell_family(p_family uuid, p_table text, p_id uuid) returns void
language sql security definer set search_path = '' as $$
  select realtime.send(jsonb_build_object('table', p_table, 'op', 'update', 'id', p_id, 'source', 'app'), 'change', 'family:' || p_family, true)
$$;

do $$
declare
  t record;
begin
  for t in select * from (values
    ('recipes_broadcast', 'recipes', '_broadcast_change'),
    ('recipe_steps_broadcast', 'recipe_steps', '_broadcast_change'),
    ('gifts_broadcast', 'gifts', '_broadcast_change'),
    ('recipe_ingredients_touch_recipe', 'recipe_ingredients', '_touch_parent_recipe'),
    ('recipe_steps_touch_recipe', 'recipe_steps', '_touch_parent_recipe'),
    ('recipe_variants_touch_recipe', 'recipe_variants', '_touch_parent_recipe')) x (name, tbl, fn) loop
    execute format('drop trigger %I on public.%I', t.name, t.tbl);
    execute format($f$create trigger %I after insert or update or delete on public.%I for each row
      when (coalesce(current_setting('cocon.list_sync', true), '') <> 'on') execute function public.%I()$f$, t.name, t.tbl, t.fn);
  end loop;
end;
$$;

-- --- What members and assistants can't change (FR-010, FR-012, SC-004) ----------------------------------

create function public._recipe_followed(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.recipes r where r.id = rid and r.followed_from is not null)
$$;
grant execute on function public._recipe_followed(uuid) to authenticated, cocon_assistant;
-- Assistants say whose list a followed one is; its key there (follows_ref) stays the app's.
grant select (follows_source, follows_maker) on public.lists to cocon_assistant;

-- A copy's photos come from its maker: nobody puts another file in its folder (the storage policies ask these).
create or replace function public._recipe_folder_deleted(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.recipes r
    where r.id::text = split_part(path, '/', 2) and r.family_id::text = split_part(path, '/', 1) and (r.deleted_at is not null or r.followed_from is not null)
  );
$$;
create or replace function public._gift_folder(path text, adding boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and exists (
    select 1 from public.lists l
    where l.family_id::text = split_part(path, '/', 1) and l.id::text = split_part(path, '/', 2)
      and l.family_id = public.my_family_id() and l.type = 'gift'
      and public._sees_list(l.visibility, l.created_by)
      and (not adding or (l.deleted_at is null and l.follows_source is null))
  );
$$;

create function public._recipe_follow_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Saved: the copy becomes a recipe this person added now (`_own_recipes`), after `_stamp_row`.
  if tg_op = 'UPDATE' and coalesce(current_setting('cocon.saved_by', true), '') <> '' then
    new.created_by := current_setting('cocon.saved_by', true)::uuid;
    new.updated_by := new.created_by;
    new.created_at := now();
  end if;
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.followed_from is not null then
      raise exception 'recipe_followed' using errcode = 'P0001';
    end if;
    new.saved_from := old.saved_from;
  else
    new.saved_from := null;
  end if;
  -- Where a recipe comes from is written only by the functions here.
  new.followed_from := null;
  new.followed_maker := null;
  new.followed_version := null;
  return new;
end;
$$;
create trigger recipes_z_follow_rules before insert or update on public.recipes
  for each row execute function public._recipe_follow_rules();

create function public._recipe_row_follow_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and public._recipe_followed(new.recipe_id) then
    raise exception 'recipe_followed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- And in the policies, so a followed recipe stays closed whatever a trigger does.
do $$
declare
  t text;
begin
  foreach t in array array['recipe_ingredients', 'recipe_steps', 'recipe_variants'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public._recipe_row_follow_rules()', t || '_follow_rules', t);
    execute format('alter policy "members add to their family" on public.%I with check (family_id = public.my_family_id() and not public._recipe_followed(recipe_id))', t);
    execute format('alter policy "members change their family''s rows" on public.%I with check (family_id = public.my_family_id() and not public._recipe_followed(recipe_id))', t);
    execute format('alter policy "members remove their family''s rows" on public.%I using (family_id = public.my_family_id() and not public._recipe_followed(recipe_id))', t);
  end loop;
end;
$$;
alter policy "members add to their family" on public.recipes with check (family_id = public.my_family_id() and followed_from is null);
alter policy "members change their family's rows" on public.recipes with check (family_id = public.my_family_id() and followed_from is null);
alter policy "members remove their family's deleted recipes" on public.recipes
  using (family_id = public.my_family_id() and deleted_at is not null and followed_from is null);

-- Its share link is its maker's list's.
create function public._no_link_on_followed_recipe() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public._recipe_followed(new.recipe_id) then
    raise exception 'recipe_followed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger share_links_not_followed before insert on public.share_links
  for each row execute function public._no_link_on_followed_recipe();

-- What's in a followed list, and that a followed recipe is only in followed lists: in one of the
-- family's own it would be shared under their name, and gone when its maker takes it out.
create or replace function public._recipe_on_recipe_list() returns trigger
language plpgsql security definer set search_path = '' as $$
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
  if l.follows_source is null and public._recipe_followed(new.recipe_id) then
    raise exception 'recipe_followed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
alter policy "members add to their family" on public.list_recipes with check (family_id = public.my_family_id() and not public._list_followed(list_id));
alter policy "members remove their family's rows" on public.list_recipes using (family_id = public.my_family_id() and not public._list_followed(list_id));
alter policy "assistants add recipes to their family's lists" on public.list_recipes
  with check (family_id = public.my_family_id() and public.ai_allowed('lists') and not public._list_followed(list_id));
alter policy "assistants take recipes out of their family's lists" on public.list_recipes
  using (family_id = public.my_family_id() and public.ai_allowed('lists') and not public._list_followed(list_id));

create function public._gift_follow_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and public._list_followed(new.list_id) then
    raise exception 'list_followed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger gifts_follow_rules before insert or update on public.gifts
  for each row execute function public._gift_follow_rules();
alter policy "members add gifts to the lists they see" on public.gifts
  with check (family_id = public.my_family_id() and public._sees_list(list_id) and not public._list_followed(list_id));
alter policy "members change the gifts of the lists they see" on public.gifts
  with check (family_id = public.my_family_id() and public._sees_list(list_id) and not public._list_followed(list_id));
alter policy "members remove the deleted gifts of the lists they see" on public.gifts
  using (family_id = public.my_family_id() and public._sees_list(list_id) and deleted_at is not null and not public._list_followed(list_id));
alter policy "assistants add gifts to the lists their member sees" on public.gifts
  with check (family_id = public.my_family_id() and public.ai_allowed('lists') and public._sees_list(list_id) and not public._list_followed(list_id));
alter policy "assistants change the gifts of the lists their member sees" on public.gifts
  with check (family_id = public.my_family_id() and public._sees_list(list_id) and not public._list_followed(list_id));

-- As spec 112 left it, plus: a followed wish list's settings (its mode) and a followed list's kind of
-- filling stay as they are.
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
  if new.public and (tg_op = 'INSERT' or not old.public or new.name is distinct from old.name
      or new.public_name is distinct from old.public_name or new.public_about is distinct from old.public_about)
    and (public._blocked_words(new.name) or public._blocked_words(new.public_name) or public._blocked_words(new.public_about)) then
    raise exception 'blocked_words' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- As spec 114 left it: a followed copy is no new recipe of the family's. A saved one is (`_own_recipes`).
create function public._add_to_auto_lists(p_family uuid, p_recipe uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  lid uuid;
begin
  for lid in
    select l.id from public.lists l
    where l.family_id = p_family and l.type = 'recipe' and l.auto_add and l.deleted_at is null
    order by l.id for no key update
  loop
    if (select count(*) from public.list_recipes i where i.list_id = lid) < 500 then
      perform set_config('cocon.auto_add', 'on', true);
      insert into public.list_recipes (family_id, list_id, recipe_id) values (p_family, lid, p_recipe) on conflict do nothing;
      perform set_config('cocon.auto_add', 'off', true);
    end if;
  end loop;
end;
$$;
create or replace function public._recipe_joins_lists() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is null and new.followed_from is null then
    perform public._add_to_auto_lists(new.family_id, new.id);
  end if;
  return null;
end;
$$;

-- --- What a public list shows (FR-005, NC-30) -------------------------------------------------------------

-- As `_blocked_words`, for the name of a dish: cock-a-leekie, and the British faggots. One pattern, since
-- a list's every recipe is checked each time the list is read.
create function public._blocked_dish_pattern() returns text
language sql stable security definer set search_path = '' as $$
  select '(^|[^a-z0-9])(' || string_agg(b.word, '|') || ')s?([^a-z0-9]|$)' from public.blocked_words b where b.word not in ('cock', 'faggot') and b.word ~ '^[a-z0-9]+$'
$$;
create function public._blocked_dish(t text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public._plain_text(t) ~ public._blocked_dish_pattern(), false)
$$;

-- The recipes others see of a list, newest in it first. One with a blocked word in its name is left out.
create function public._public_recipes(p_list uuid) returns table (recipe_id uuid, listed_at timestamptz, version timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, i.created_at, r.updated_at
  from public.list_recipes i join public.recipes r on r.id = i.recipe_id
  where i.list_id = p_list and r.deleted_at is null and r.followed_from is null
    and coalesce(public._plain_text(r.name) !~ (select public._blocked_dish_pattern()), true)
  order by i.created_at desc, r.id limit 500
$$;

-- The items others see of a wish list, in its order.
create function public._public_gifts(p_list uuid) returns setof public.gifts
language sql stable security definer set search_path = '' as $$
  select g.* from public.gifts g
  where g.list_id = p_list and g.deleted_at is null and not public._blocked_words(g.name)
  order by g.position, g.id limit 500
$$;

-- A photo's path as others get it: the family's folder reads as the recipe's or the list's own id.
create function public._masked_photo(path text, item uuid) returns text
language sql immutable set search_path = '' as $$
  select case when path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$' and split_part(path, '/', 2) = item::text
    then item || '/' || item || '/' || split_part(path, '/', 3) end
$$;

-- As spec 112 left it, for every kind: `count` (was `titles`), the kind, and the first photos.
create or replace function public._public_list_head(l public.lists) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  n integer;
  changed timestamptz;
  pictures jsonb := '[]';
begin
  if l.type = 'movie' then
    select count(*) filter (where t.deleted_at is null), max(t.updated_at) into n, changed
    from public.list_titles t where t.list_id = l.id and t.verified;
    select coalesce(jsonb_agg(p.poster_path), '[]') into pictures from (select t.poster_path from public.list_titles t
      where t.list_id = l.id and t.deleted_at is null and t.verified and t.poster_path is not null order by t.created_at desc, t.id limit 5) p;
  elsif l.type = 'recipe' then
    select count(*), max(greatest(x.listed_at, x.version)) into n, changed from public._public_recipes(l.id) x;
    select coalesce(jsonb_agg(p.path), '[]') into pictures from (select public._masked_photo(r.photo_path, r.id) as path
      from public._public_recipes(l.id) x join public.recipes r on r.id = x.recipe_id where r.photo_path is not null order by x.listed_at desc, r.id limit 5) p;
  else
    select count(*), max(g.updated_at) into n, changed from public._public_gifts(l.id) g;
    select coalesce(jsonb_agg(p.path), '[]') into pictures from (select public._masked_photo(g.photo_path, l.id) as path
      from public._public_gifts(l.id) g where g.photo_path is not null order by g.position, g.id limit 5) p;
  end if;
  return jsonb_build_object('type', l.type, 'source', 'cocon', 'ref', l.id, 'name', l.name, 'maker', l.public_name, 'about', l.public_about,
    'count', n, 'likes', null, 'follows', public._follower_count(l.id), 'updated_at', greatest(l.public_at, changed),
    'posters', case when l.type = 'movie' then pictures else '[]' end, 'photos', case when l.type = 'movie' then '[]' else pictures end);
end;
$$;

-- FR-007: enough in it to be listed: 5 titles, 3 recipes, 3 items.
create function public._enough_to_list(l public.lists) returns boolean
language sql stable security definer set search_path = '' as $$
  select case l.type
    when 'movie' then (select count(*) from public.list_titles t where t.list_id = l.id and t.deleted_at is null and t.verified) >= 5
    when 'recipe' then (select count(*) from public._public_recipes(l.id)) >= 3
    when 'gift' then (select count(*) from public._public_gifts(l.id)) >= 3
    else false end
$$;

-- As spec 112 left it, for one kind (`p_type`) or all, without the makers this family hid.
drop function public.find_public_lists(text[], text[], integer);
create function public.find_public_lists(p_words text[] default null, p_terms text[] default null, p_limit integer default 20, p_type text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public._public_list_head(x.l) order by x.recent desc, x.follows desc, (x.l).public_at desc), '[]')
  from (
    select l, public._follower_count(l.id) as follows,
      (select count(distinct f.family_id) from public.lists f where f.follows_source = 'cocon' and f.follows_ref = l.id::text
        and f.deleted_at is null and f.created_at > now() - interval '7 days') as recent
    from public.lists l
    where auth.uid() is not null and public.my_family_id() is not null and l.public and l.family_id <> public.my_family_id()
      and (p_type is null or l.type = p_type) and not public._maker_hidden(l.family_id)
      -- Called directly, past the function's own checks: no more than a search needs.
      and coalesce(cardinality(p_words), 0) <= 10 and coalesce(cardinality(p_terms), 0) <= 10
      and char_length(coalesce(array_to_string(p_words, ''), '') || coalesce(array_to_string(p_terms, ''), '')) <= 200
      and (p_words is null or not exists (select 1 from unnest(p_words) w
        where position(public._plain_text(w) in public._plain_text(l.name || ' ' || coalesce(l.public_about, ''))) = 0))
      and (p_terms is null or exists (select 1 from unnest(p_terms) w
        where regexp_replace(public._plain_text(l.name || ' ' || coalesce(l.public_about, '')), '[^a-z0-9]+', ' ', 'g') ~ ('\m' || regexp_replace(public._plain_text(w), '[^a-z0-9]+', ' ', 'g') || 's?\M')))
      and public._enough_to_list(l)
    order by recent desc, follows desc, l.public_at desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) x
$$;

-- One public list with its items, or null when it isn't shared (any more) or its maker is hidden.
create or replace function public.public_list(p_ref uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public._public_list_head(l) || jsonb_build_object('items', case l.type
    when 'movie' then public._public_titles(l.id)
    when 'recipe' then (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'total_minutes', r.total_minutes, 'serves', r.serves,
        'photo', public._masked_photo(r.photo_path, r.id)) order by x.listed_at desc, r.id), '[]')
      from public._public_recipes(l.id) x join public.recipes r on r.id = x.recipe_id)
    else (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'price_cents', g.price_cents, 'currency', g.currency,
        'shop_url', g.shop_url, 'shop_name', g.shop_name, 'tags', to_jsonb(g.tags), 'photo', public._masked_photo(g.photo_path, l.id)) order by g.position, g.id), '[]')
      from public._public_gifts(l.id) g) end)
  from public.lists l
  where auth.uid() is not null and public.my_family_id() is not null and l.id = p_ref and l.public and not public._maker_hidden(l.family_id)
$$;

-- The public list another family's recipe is read from: the last made public, when it's in several.
create function public._public_list_of(p_recipe uuid) returns public.lists
language sql stable security definer set search_path = '' as $$
  select l.* from public.list_recipes i join public.lists l on l.id = i.list_id
  where i.recipe_id = p_recipe and l.public and l.type = 'recipe' and l.family_id <> public.my_family_id() and not public._maker_hidden(l.family_id)
    and exists (select 1 from public._public_recipes(l.id) x where x.recipe_id = p_recipe)
  order by l.public_at desc, l.id limit 1
$$;

-- FR-009, FR-011: another family's recipe before saving, with the fields a shared recipe gives, or null.
-- Its maker is always "Shown as": no author, and no family id, not even in a photo's path.
create function public.public_recipe(p_recipe uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.lists;
  r public.recipes;
  recipe jsonb;
begin
  if auth.uid() is null or public.my_family_id() is null then
    return null;
  end if;
  l := public._public_list_of(p_recipe);
  if l.id is null then
    return null;
  end if;
  select * into r from public.recipes x where x.id = p_recipe;
  recipe := (public._shared_recipe_body(r, true, true, null) -> 'recipe') - 'shared_by'
    || jsonb_build_object('shared_by', null, 'source_text', nullif(btrim(r.source_text), ''), 'base_name', r.base_name);
  return jsonb_build_object('recipe', replace(recipe::text, r.family_id::text, r.id::text)::jsonb,
    'list', jsonb_build_object('ref', l.id, 'name', l.name, 'maker', l.public_name));
end;
$$;

-- For the Edge Function: the family folder of these recipes or wish lists, for those public right now (SC-003).
create function public.public_photo_folders(p_ids uuid[]) returns table (id uuid, family_id uuid)
language sql stable security definer set search_path = '' as $$
  select l.id, l.family_id from public.lists l where l.id = any (p_ids) and l.public and l.type = 'gift' and l.deleted_at is null
  union
  select i.recipe_id, i.family_id from public.list_recipes i join public.lists l on l.id = i.list_id join public.recipes r on r.id = i.recipe_id
  where i.recipe_id = any (p_ids) and l.public and l.type = 'recipe' and l.deleted_at is null and r.deleted_at is null and not public._blocked_dish(r.name)
$$;

-- --- Copies of recipes (FR-010, FR-011, FR-013) --------------------------------------------------------------

-- An ingredient's or step's id in a copy: always the same for the same original, so what points at it
-- (`{ing:<id>}` in a step, a variant's changes) can be rewritten without a table.
create function public._copy_id(p_copy uuid, p_original uuid) returns uuid
language sql immutable set search_path = '' as $$
  select extensions.uuid_generate_v5(p_copy, p_original::text)
$$;
create function public._copy_ids(p_text text, p_copy uuid) returns text
language plpgsql immutable set search_path = '' as $$
declare
  id text;
begin
  for id in select distinct m[1] from regexp_matches(p_text, '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})', 'g') m loop
    p_text := replace(p_text, id, public._copy_id(p_copy, id::uuid)::text);
  end loop;
  return p_text;
end;
$$;
-- A photo's path in a copy: the same file name in the copy's own folder (its file comes with `photo_copies`).
create function public._copy_photo(p_path text, p_original uuid, p_family uuid, p_copy uuid) returns text
language sql immutable set search_path = '' as $$
  select case when public._masked_photo(p_path, p_original) is not null then p_family || '/' || p_copy || '/' || split_part(p_path, '/', 3) end
$$;

-- Writes the copy of `s` as it is now: only the rows that differ.
create function public._write_recipe_copy(p_copy uuid, s public.recipes, p_maker text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid;
begin
  update public.recipes c set name = s.name, description = s.description, serves = s.serves, total_minutes = s.total_minutes,
    prep_minutes = s.prep_minutes, cuisine = s.cuisine, source_text = s.source_text, best_months = s.best_months,
    photo_path = public._copy_photo(s.photo_path, s.id, c.family_id, c.id), base_name = s.base_name,
    followed_maker = p_maker, followed_version = s.updated_at, deleted_at = null
  where c.id = p_copy returning c.family_id into fam;

  delete from public.recipe_ingredients c where c.recipe_id = p_copy and not exists (
    select 1 from public.recipe_ingredients i where i.recipe_id = s.id and public._copy_id(p_copy, i.id) = c.id);
  insert into public.recipe_ingredients as c (id, family_id, recipe_id, position, name, catalog_key, quantity, unit, size_word, weight_per_piece_g,
    piece_noun_singular, piece_noun_plural, prep_note)
  select public._copy_id(p_copy, i.id), fam, p_copy, i.position, i.name, i.catalog_key, i.quantity, i.unit, i.size_word, i.weight_per_piece_g,
    i.piece_noun_singular, i.piece_noun_plural, i.prep_note
  from public.recipe_ingredients i where i.recipe_id = s.id
  on conflict (id) do update set position = excluded.position, name = excluded.name, catalog_key = excluded.catalog_key, quantity = excluded.quantity,
    unit = excluded.unit, size_word = excluded.size_word, weight_per_piece_g = excluded.weight_per_piece_g,
    piece_noun_singular = excluded.piece_noun_singular, piece_noun_plural = excluded.piece_noun_plural, prep_note = excluded.prep_note
  where (c.position, c.name, c.catalog_key, c.quantity, c.unit, c.size_word, c.weight_per_piece_g, c.piece_noun_singular, c.piece_noun_plural, c.prep_note)
    is distinct from (excluded.position, excluded.name, excluded.catalog_key, excluded.quantity, excluded.unit, excluded.size_word,
      excluded.weight_per_piece_g, excluded.piece_noun_singular, excluded.piece_noun_plural, excluded.prep_note);

  delete from public.recipe_steps c where c.recipe_id = p_copy and not exists (
    select 1 from public.recipe_steps i where i.recipe_id = s.id and public._copy_id(p_copy, i.id) = c.id);
  insert into public.recipe_steps as c (id, family_id, recipe_id, position, name, body, timer_seconds, timer_label, temp_check_c, temp_check_text, tip, photo_path)
  select public._copy_id(p_copy, i.id), fam, p_copy, i.position, i.name, public._copy_ids(i.body, p_copy), i.timer_seconds, i.timer_label,
    i.temp_check_c, i.temp_check_text, i.tip, public._copy_photo(i.photo_path, s.id, fam, p_copy)
  from public.recipe_steps i where i.recipe_id = s.id
  on conflict (id) do update set position = excluded.position, name = excluded.name, body = excluded.body, timer_seconds = excluded.timer_seconds,
    timer_label = excluded.timer_label, temp_check_c = excluded.temp_check_c, temp_check_text = excluded.temp_check_text, tip = excluded.tip,
    photo_path = excluded.photo_path
  where (c.position, c.name, c.body, c.timer_seconds, c.timer_label, c.temp_check_c, c.temp_check_text, c.tip, c.photo_path)
    is distinct from (excluded.position, excluded.name, excluded.body, excluded.timer_seconds, excluded.timer_label, excluded.temp_check_c,
      excluded.temp_check_text, excluded.tip, excluded.photo_path);

  delete from public.recipe_variants c where c.recipe_id = p_copy and not exists (
    select 1 from public.recipe_variants i where i.recipe_id = s.id and public._copy_id(p_copy, i.id) = c.id);
  insert into public.recipe_variants as c (id, family_id, recipe_id, position, name, kind, changes)
  select public._copy_id(p_copy, i.id), fam, p_copy, i.position, i.name, i.kind, (
      select coalesce(jsonb_agg(case when x ->> 'type' = 'add_step' and jsonb_typeof(x -> 'step') = 'object'
          then jsonb_set(copied.c, '{step,photo_path}', coalesce(to_jsonb(public._copy_photo(x #>> '{step,photo_path}', s.id, fam, p_copy)), 'null'))
          else copied.c end order by o), '[]')
      from jsonb_array_elements(i.changes) with ordinality as e (x, o)
      cross join lateral (select public._copy_ids(x::text, p_copy)::jsonb as c) copied)
  from public.recipe_variants i where i.recipe_id = s.id
  on conflict (id) do update set position = excluded.position, name = excluded.name, kind = excluded.kind, changes = excluded.changes
  where (c.position, c.name, c.kind, c.changes) is distinct from (excluded.position, excluded.name, excluded.kind, excluded.changes);
end;
$$;

-- The family's recipe for another family's `s`: the one they saved, else its followed copy, made or
-- brought up to date. Callers write as nobody, with the sync flag on and the family's lock held.
create function public._followed_recipe(p_family uuid, s public.recipes, p_maker text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.recipes;
begin
  select * into c from public.recipes r where r.family_id = p_family and r.saved_from = s.id and r.deleted_at is null order by r.created_at limit 1;
  if c.id is not null then
    return c.id;
  end if;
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

-- One family's followed recipes at a time: two lists synced at once would each make the same copy.
create function public._lock_followed(p_family uuid) returns void
language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('followed:' || p_family, 0))
$$;

-- FR-013: a followed copy in none of the family's followed lists leaves, except while it's being
-- cooked. It waits hidden for 30 days: Undo on Unfollow, or its maker putting it back, finds it.
create function public._retire_followed(p_family uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
  sync text := public._sync_flag('on');
begin
  update public.recipes r set deleted_at = now()
  where r.family_id = p_family and r.followed_from is not null and r.deleted_at is null
    and not exists (select 1 from public.list_recipes i join public.lists l on l.id = i.list_id
      where i.recipe_id = r.id and l.deleted_at is null and l.follows_source is not null)
    and not exists (select 1 from public.cook_sessions k where k.recipe_id = r.id and k.status = 'in_progress');
  if found then
    perform public._tell_family(p_family, 'recipes', p_family);
  end if;
  perform public._sync_flag(sync);
  perform public._act_as(was);
end;
$$;

create function public._cook_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public._recipe_followed(new.recipe_id) then
    perform public._retire_followed(new.family_id);
  end if;
  return null;
end;
$$;
create trigger cook_sessions_ended after update of status on public.cook_sessions
  for each row when (old.status = 'in_progress' and new.status <> 'in_progress') execute function public._cook_ended();

-- Every photo a recipe names, as file names in its own folder.
create function public._recipe_files(p_recipe uuid) returns setof text
language sql stable security definer set search_path = '' as $$
  select distinct split_part(p, '/', 3) from (
    select r.photo_path as p from public.recipes r where r.id = p_recipe
    union all select s.photo_path from public.recipe_steps s where s.recipe_id = p_recipe
    union all select c #>> '{step,photo_path}' from public.recipe_variants v, jsonb_array_elements(v.changes) c where v.recipe_id = p_recipe and c ->> 'type' = 'add_step') x
  where public._masked_photo(p, p_recipe) is not null
$$;

-- "From The Martins", the source line of a recipe that has none (FR-011), in the language it's read in.
create function public._from_maker(p_maker text, p_language text) returns text
language sql immutable set search_path = '' as $$
  select case p_language when 'fr' then 'De ' when 'es' then 'De ' else 'From ' end || p_maker
$$;

-- Followed copies become the family's own: Save, Make a copy (`p_author`: who gets them, as new recipes),
-- Make it ours, or their list has ended. Same rows, so cooks, groceries and lists keep pointing at them.
create function public._own_recipes(p_ids uuid[], p_author uuid, p_language text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
  sync text := public._sync_flag('on');
  c record;
  told uuid;
begin
  insert into public.photo_copies (to_path, bucket, from_path, family_id)
  select r.family_id || '/' || r.id || '/' || f, 'recipe-photos', s.family_id || '/' || s.id || '/' || f, r.family_id
  from public.recipes r join public.recipes s on s.id = r.followed_from cross join lateral public._recipe_files(r.id) f
  where r.id = any (p_ids) on conflict do nothing;
  perform set_config('cocon.saved_by', coalesce(p_author::text, ''), true);
  for c in
    update public.recipes r set saved_from = r.followed_from, followed_from = null, followed_maker = null, followed_version = null, deleted_at = null,
      source_text = coalesce(nullif(btrim(r.source_text), ''), public._from_maker(r.followed_maker, p_language))
    where r.id = any (p_ids) and r.followed_from is not null returning r.id, r.family_id
  loop
    perform set_config('cocon.saved_by', '', true);
    if p_author is not null then
      perform public._add_to_auto_lists(c.family_id, c.id);
    end if;
    told := c.family_id;
  end loop;
  if told is not null then
    perform public._tell_family(told, 'recipes', case when cardinality(p_ids) = 1 then p_ids[1] else told end);
  end if;
  perform set_config('cocon.saved_by', '', true);
  perform public._sync_flag(sync);
  perform public._act_as(was);
end;
$$;

-- --- Followed lists' items --------------------------------------------------------------------------------------

-- Makes a followed recipe list's recipes those of the list it follows, in its order.
create function public._set_list_recipes(l public.lists, src public.lists) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
  sync text := public._sync_flag('on');
  s record;
  ids uuid[] := '{}';
  at timestamptz[] := '{}';
begin
  perform public._lock_followed(l.family_id);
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
  end loop;
  delete from public.list_recipes i where i.list_id = l.id and i.recipe_id <> all (ids);
  insert into public.list_recipes as i (family_id, list_id, recipe_id, created_at)
    select l.family_id, l.id, y.id, y.t from unnest(ids, at) as y (id, t)
    on conflict (list_id, recipe_id) do update set created_at = excluded.created_at where i.created_at <> excluded.created_at;
  perform public._sync_flag(sync);
  perform public._retire_followed(l.family_id);
  perform public._tell_family(l.family_id, 'recipes', l.family_id);
  perform public._tell_family(l.family_id, 'list_recipes', l.id);
  perform public._act_as(was);
end;
$$;

-- Makes a list's items those others see of a wish list: a followed one's, or a copy's (`p_author`).
create function public._set_list_gifts(l public.lists, src public.lists, p_author uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
  sync text := public._sync_flag('on');
begin
  insert into public.gifts as c (id, family_id, list_id, name, price_cents, currency, shop_url, shop_name, photo_path, tags, position, created_by)
  select public._copy_id(l.id, g.id), l.family_id, l.id, g.name, g.price_cents, g.currency, g.shop_url, g.shop_name,
    public._copy_photo(g.photo_path, src.id, l.family_id, l.id), g.tags, g.position, p_author
  from public._public_gifts(src.id) g
  on conflict (id) do update set name = excluded.name, price_cents = excluded.price_cents, currency = excluded.currency, shop_url = excluded.shop_url,
    shop_name = excluded.shop_name, photo_path = excluded.photo_path, tags = excluded.tags, position = excluded.position, deleted_at = null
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

-- A followed or copied wish list's photos become its own files.
create function public._own_gift_photos(p_list uuid, p_source uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.photo_copies (to_path, bucket, from_path, family_id)
  select g.photo_path, 'gift-photos', s.family_id || '/' || s.id || '/' || split_part(g.photo_path, '/', 3), g.family_id
  from public.gifts g join public.lists s on s.id = p_source
  where g.list_id = p_list and g.deleted_at is null and g.photo_path is not null
  on conflict do nothing
$$;

-- As spec 112 left it, for every kind. A recipe list is compared recipe by recipe, so what was taken out counts too.
create or replace function public._behind(l public.lists, s public.lists) returns boolean
language sql stable security definer set search_path = '' as $$
  select l.synced_at is null or (l.name, l.follows_maker) is distinct from (s.name, coalesce(s.public_name, l.follows_maker))
    or case s.type
      when 'movie' then l.synced_at < (select max(t.updated_at) from public.list_titles t where t.list_id = s.id)
      when 'gift' then l.synced_at < (select max(g.updated_at) from public.gifts g where g.list_id = s.id)
      else exists (
        select 1 from public._public_recipes(s.id) x
        full join (select r.id, coalesce(r.followed_from, r.saved_from) as original, r.followed_version, r.followed_from, r.deleted_at
          from public.list_recipes i join public.recipes r on r.id = i.recipe_id where i.list_id = l.id) c on c.original = x.recipe_id
        where x.recipe_id is null or c.id is null or c.deleted_at is not null or c.followed_from is not null and c.followed_version is distinct from x.version)
    end
$$;

-- As spec 112 left it, for every kind.
create or replace function public._sync_cocon_followers(p_source uuid, p_only uuid default null, p_final boolean default false) returns void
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
  if src.type = 'movie' then
    titles := public._public_titles(p_source);
  end if;
  for f in
    select l from public.lists l
    where l.follows_source = 'cocon' and l.follows_ref = p_source::text and l.deleted_at is null and (p_only is null or l.id = p_only)
      and case when p_final then public._behind(l, src) else (select a.state from public.family_access(l.family_id) a) <> 'read_only' end
    order by l.id limit 50
  loop
    -- The maker is waiting; whoever's left is brought up to date on opening the list, or at night.
    exit when clock_timestamp() > statement_timestamp() + interval '3 seconds';
    if src.type = 'recipe' then
      perform public._set_list_recipes(f.l, src);
    elsif src.type = 'gift' then
      perform public._set_list_gifts(f.l, src);
    else
      perform public._set_list_titles((f.l).id, titles, false);
    end if;
    was := public._act_as(null);
    update public.lists l set name = src.name, follows_maker = src.public_name, synced_at = now() where l.id = (f.l).id;
    perform public._act_as(was);
  end loop;
end;
$$;

-- What a followed list holds becomes the family's, before it's unlinked.
create function public._own_list_items(l public.lists, p_author uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if l.follows_source is distinct from 'cocon' then
    return;
  elsif l.type = 'recipe' then
    perform public._own_recipes(array(select i.recipe_id from public.list_recipes i join public.recipes r on r.id = i.recipe_id
      where i.list_id = l.id and r.followed_from is not null), p_author, l.titles_language);
  elsif l.type = 'gift' then
    perform public._own_gift_photos(l.id, l.follows_ref::uuid);
  end if;
end;
$$;

-- One follower keeps what it has as its own (FR-014). The list was `Following`, now it isn't.
create function public._end_follow(l public.lists) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
begin
  perform public._own_list_items(l);
  update public.lists x set follows_source = null, follows_ref = null, follows_maker = null, synced_at = null, follow_ended_at = now() where x.id = l.id;
  perform public._act_as(was);
end;
$$;

-- As spec 112 left it, plus recipes and photos. Stopping sharing is never held up by many followers: past
-- a few seconds the others stay as they are, their photos closed, and end when opened (`sync_cocon_follow`)
-- or at night. A list waiting in Recently deleted is unlinked as it is (`_followed_list_changed`).
create or replace function public._end_follows(p_source text, p_ref text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
  f record;
begin
  for f in select l from public.lists l where l.follows_source = p_source and l.follows_ref = p_ref and l.type <> 'movie'
    and l.deleted_at is null order by l.id loop
    exit when clock_timestamp() > statement_timestamp() + interval '3 seconds';
    perform public._end_follow(f.l);
  end loop;
  update public.lists l set follows_source = null, follows_ref = null, follows_maker = null, synced_at = null, follow_ended_at = now()
  where l.follows_source = p_source and l.follows_ref = p_ref and (l.type = 'movie' or l.deleted_at is not null);
  update public.lists l set synced_at = null where l.follows_source = p_source and l.follows_ref = p_ref;
  perform public._act_as(was);
end;
$$;

-- As spec 112 left it, plus: finishes the follow of a list that isn't public any more.
create or replace function public.sync_cocon_follow(p_list uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.lists;
  s public.lists;
begin
  select * into l from public.lists x where x.id = p_list and x.follows_source = 'cocon' and x.deleted_at is null for no key update;
  if l.id is null then
    return;
  end if;
  select * into s from public.lists x where x.id::text = l.follows_ref and x.public;
  if s.id is null then
    perform public._end_follow(l);
  elsif public._behind(l, s) then
    perform public._sync_cocon_followers(s.id, p_list);
  end if;
end;
$$;

-- As spec 112 left it, plus the ends left over; and it stops before a call may last no longer (recipes
-- take more writing than titles; the night's job calls again until there's nothing to do), and one list
-- never holds up the others.
create or replace function public.sync_cocon_follows() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  f record;
  n integer := 0;
begin
  for f in
    select l.id from public.lists l left join public.lists s on s.id::text = l.follows_ref and s.public
    where l.follows_source = 'cocon' and l.deleted_at is null and case when s.id is null then true
      else (select a.state from public.family_access(l.family_id) a) <> 'read_only' and public._behind(l, s) end
    limit 100
  loop
    exit when clock_timestamp() > statement_timestamp() + interval '3 seconds';
    begin
      perform public.sync_cocon_follow(f.id);
      n := n + 1;
    exception when others then
      raise warning 'A followed list couldn''t be brought up to date: %', sqlerrm;
    end;
  end loop;
  return n;
end;
$$;

-- Unfollow (its recipes leave with it) and Undo (they're back, as their maker has them now; or, when the
-- list ended meanwhile, as the family's own).
create function public._followed_list_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null then
    if new.type = 'recipe' and old.follows_source is not null then
      perform public._retire_followed(new.family_id);
    end if;
  elsif new.follows_source = 'cocon' then
    perform public._sync_cocon_followers(new.follows_ref::uuid, new.id)
    where exists (select 1 from public.lists s where s.id::text = new.follows_ref and s.public);
  elsif new.type = 'recipe' then
    perform public._own_recipes(array(select i.recipe_id from public.list_recipes i join public.recipes r on r.id = i.recipe_id
      where i.list_id = new.id and r.followed_from is not null), null, new.titles_language);
  end if;
  return null;
end;
$$;
create trigger lists_followed_changed after update of deleted_at on public.lists
  for each row when ((old.deleted_at is null) <> (new.deleted_at is null) and new.type in ('recipe', 'gift')) execute function public._followed_list_changed();

-- --- Followers read a public list live (FR-013) --------------------------------------------------------------------

-- The maker's own change is never refused because a follower's copy couldn't be written: that one catches
-- up when it's opened, or at night.
create function public._public_items_changed(p_lists uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  lid uuid;
begin
  if coalesce(current_setting('cocon.list_sync', true), '') = 'on' then
    return;
  end if;
  for lid in select l.id from public.lists l where l.id = any (p_lists) and l.public order by l.id loop
    begin
      perform public._sync_cocon_followers(lid);
    exception when others then
      raise warning 'Followers of a public list wait for tonight: %', sqlerrm;
    end;
  end loop;
end;
$$;

create function public._public_gifts_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._public_items_changed(array(select distinct c.list_id from changed c));
  return null;
end;
$$;
create trigger gifts_public_added after insert on public.gifts
  referencing new table as changed for each statement execute function public._public_gifts_changed();
create trigger gifts_public_changed after update on public.gifts
  referencing new table as changed for each statement execute function public._public_gifts_changed();

-- As spec 114 left it, plus the list's followers.
create or replace function public._list_recipes_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c record;
begin
  for c in select distinct x.family_id, x.list_id from changed x order by x.list_id loop
    if tg_op = 'INSERT' then
      perform 1 from public.lists l where l.id = c.list_id for no key update;
      if (select count(*) from public.list_recipes i where i.list_id = c.list_id) > 500 then
        raise exception 'list_full' using errcode = 'P0001';
      end if;
    end if;
    -- A sync tells the family once, at its end.
    continue when coalesce(current_setting('cocon.list_sync', true), '') = 'on';
    perform realtime.send(
      jsonb_strip_nulls(jsonb_build_object('table', 'list_recipes', 'op', lower(tg_op), 'id', c.list_id, 'by', auth.uid(),
        'source', case when auth.uid() is not null then public._request_source() end)),
      'change', 'family:' || c.family_id, true);
    perform public._list_share_ping_list(c.list_id);
  end loop;
  perform public._public_items_changed(array(select distinct x.list_id from changed x));
  return null;
end;
$$;

-- A recipe in a public list changed: its copies are written again, and only them. Saving a recipe
-- writes many rows; this runs once they're all in (at the end of the transaction), and each row but the
-- first finds the copies up to date.
create function public._public_recipe_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lists uuid[] := array(select i.list_id from public.list_recipes i join public.lists l on l.id = i.list_id and l.public where i.recipe_id = new.id order by 1);
  s public.recipes;
  c record;
  was text;
  sync text;
begin
  if cardinality(lists) = 0 then
    return null;
  end if;
  -- In or out of what others see: the lists themselves change.
  if (new.deleted_at is null) <> (old.deleted_at is null) or public._blocked_dish(new.name) <> public._blocked_dish(old.name) then
    perform public._public_items_changed(lists);
    return null;
  end if;
  select * into s from public.recipes r where r.id = new.id and r.deleted_at is null and not public._blocked_dish(r.name);
  if s.id is null then
    return null;
  end if;
  was := public._act_as(null);
  sync := public._sync_flag('on');
  begin
    for c in
      select r.id, r.family_id, r.followed_maker from public.recipes r
      where r.followed_from = s.id and r.deleted_at is null and r.followed_version is distinct from s.updated_at
        and (select a.state from public.family_access(r.family_id) a) <> 'read_only'
      order by r.id limit 50 for no key update
    loop
      perform public._write_recipe_copy(c.id, s, c.followed_maker);
      perform public._tell_family(c.family_id, 'recipes', c.id);
    end loop;
  exception when others then
    raise warning 'Copies of a public recipe wait for tonight: %', sqlerrm;
  end;
  perform public._sync_flag(sync);
  perform public._act_as(was);
  return null;
end;
$$;
create constraint trigger recipes_public_changed after update on public.recipes deferrable initially deferred
  for each row when (new.followed_from is null) execute function public._public_recipe_changed();

-- SC-005: a saved recipe deleted or restored: the followed lists it's in put it, or its copy, in place
-- the next time they're opened.
create function public._saved_recipe_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  f record;
begin
  for f in select l.id, s.id as source from public.lists l join public.lists s on s.id::text = l.follows_ref and s.public
    join public.list_recipes i on i.list_id = s.id and i.recipe_id = new.saved_from
    where l.family_id = new.family_id and l.follows_source = 'cocon' and l.type = 'recipe' and l.deleted_at is null order by l.id
  loop
    begin
      perform public._sync_cocon_followers(f.source, f.id);
    exception when others then
      raise warning 'A followed list waits for tonight: %', sqlerrm;
    end;
  end loop;
  return null;
end;
$$;
create trigger recipes_saved_changed after update of deleted_at on public.recipes
  for each row when (new.saved_from is not null and (old.deleted_at is null) <> (new.deleted_at is null)) execute function public._saved_recipe_changed();

-- --- What members do ---------------------------------------------------------------------------------------------------

-- As spec 112 left it, for every kind.
create or replace function public.make_list_ours(p_list uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.lists;
begin
  select * into l from public.lists x
  where auth.uid() is not null and x.id = p_list and x.family_id = public.my_family_id() and x.deleted_at is null
    and x.follows_source is not null and public._sees_list(x.visibility, x.created_by) for update;
  if l.id is null then
    raise exception 'list_not_found' using errcode = 'P0001';
  end if;
  perform public._assert_writable(l.family_id);
  perform public._own_list_items(l);
  update public.lists x set follows_source = null, follows_ref = null, follows_maker = null, synced_at = null where x.id = l.id;
end;
$$;

-- FR-015: hides whoever made this public list, for the whole family, and stops following their lists
-- (NC-39). The id is what Undo needs; it says nothing about the maker.
create function public.hide_maker(p_ref uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
  maker uuid;
  hid uuid;
  was text;
  gone uuid[];
begin
  select l.family_id into maker from public.lists l where l.id = p_ref and l.public and l.family_id <> fam;
  if auth.uid() is null or fam is null or maker is null then
    raise exception 'list_not_found' using errcode = 'P0001';
  end if;
  insert into public.hidden_makers (family_id, maker_family_id, created_by) values (fam, maker, auth.uid()) on conflict do nothing;
  select h.id into hid from public.hidden_makers h where h.family_id = fam and h.maker_family_id = maker;
  was := public._act_as(null);
  with x as (
    update public.lists l set deleted_at = now()
    where l.family_id = fam and l.follows_source = 'cocon' and l.deleted_at is null
      and l.follows_ref in (select s.id::text from public.lists s where s.family_id = maker)
    returning l.id)
  select coalesce(array_agg(x.id), '{}') into gone from x;
  update public.hidden_makers h set unfollowed = h.unfollowed || gone where h.id = hid;
  perform public._act_as(was);
  return hid;
end;
$$;

-- Undo (`p_hidden`: that one, with the lists they followed), or Show again (all of them).
create function public.show_makers(p_hidden uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
  back uuid[];
  was text;
begin
  if auth.uid() is null or fam is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if p_hidden is null then
    delete from public.hidden_makers h where h.family_id = fam;
    return;
  end if;
  delete from public.hidden_makers h where h.family_id = fam and h.id = p_hidden returning h.unfollowed into back;
  was := public._act_as(null);
  update public.lists l set deleted_at = null
  where l.id = any (back) and l.family_id = fam and l.deleted_at > now() - interval '30 days'
    and not exists (select 1 from public.lists o where o.family_id = fam and o.deleted_at is null and o.follows_source = l.follows_source and o.follows_ref = l.follows_ref);
  perform public._act_as(was);
end;
$$;

-- "{n} hidden · Show again".
create function public.hidden_makers_count() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.hidden_makers h where h.family_id = public.my_family_id()
$$;

-- --- The `list-sources` Edge Function (service role) ---------------------------------------------------------------------

-- As spec 112 left it, for every kind.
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
    perform public._act_as(null);
    update public.lists x set name = p_name, follows_maker = p_maker, synced_at = now() where x.id = l.id;
  end if;
  perform public._act_as(was);
  return l.id;
end;
$$;

-- As spec 112 left it, plus: a page's photos (`photos`) don't use up a member's calls.
create or replace function public.list_sources_call(p_op text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ok boolean;
begin
  if p_op = 'photos' and auth.uid() is not null and public.my_family_id() is not null then
    return jsonb_build_object('allowed', true, 'user', auth.uid());
  end if;
  ok := public.titles_call();
  if ok then
    update public.title_calls c set calls = c.calls + case when p_op in ('follow', 'copy', 'publish') then 14 when p_op in ('search', 'save_recipe') then 4 else 0 end
    where c.user_id = auth.uid();
  end if;
  return jsonb_build_object('allowed', ok, 'user', auth.uid());
end;
$$;

-- Make a copy: every recipe the family's own (one they saved already stays the one).
create function public._copy_recipe_list(l public.lists, src public.lists, p_author uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was text := public._act_as(null);
  sync text := public._sync_flag('on');
  s record;
  ids uuid[] := '{}';
  at timestamptz[] := '{}';
begin
  perform public._lock_followed(l.family_id);
  for s in select r, x.listed_at from public._public_recipes(src.id) x join public.recipes r on r.id = x.recipe_id loop
    ids := ids || case when src.family_id = l.family_id then (s.r).id else public._followed_recipe(l.family_id, s.r, src.public_name) end;
    at := at || s.listed_at;
  end loop;
  perform public._own_recipes(ids, p_author, l.titles_language);
  insert into public.list_recipes (family_id, list_id, recipe_id, created_at)
    select l.family_id, l.id, i, t from unnest(ids, at) as x (i, t) on conflict do nothing;
  perform public._sync_flag(sync);
  perform public._tell_family(l.family_id, 'list_recipes', l.id);
  perform public._act_as(was);
end;
$$;

-- FR-011: Save to our recipes. The family's own recipe, or null when it isn't shared any more. A followed
-- copy becomes theirs even then: it's already in their Recipes.
create function public.save_public_recipe(p_user uuid, p_recipe uuid, p_language text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me text := jsonb_build_object('sub', p_user, 'role', 'authenticated')::text;
  was text := public._act_as(me);
  fam uuid := public.my_family_id();
  l public.lists;
  s public.recipes;
  c public.recipes;
  sync text;
begin
  if fam is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  perform public._assert_writable(fam);
  perform public._lock_followed(fam);
  select * into c from public.recipes r where r.family_id = fam and r.saved_from = p_recipe and r.deleted_at is null order by r.created_at limit 1;
  if c.id is null then
    select * into c from public.recipes r where r.family_id = fam and r.followed_from = p_recipe and r.deleted_at is null;
    if c.id is null then
      l := public._public_list_of(p_recipe);
      select * into s from public.recipes r where r.id = p_recipe and l.id is not null;
      if s.id is null then
        perform public._act_as(was);
        return null;
      end if;
      perform public._act_as(null);
      sync := public._sync_flag('on');
      c.id := public._followed_recipe(fam, s, l.public_name);
      perform public._sync_flag(sync);
    end if;
    perform public._own_recipes(array[c.id], p_user, p_language);
    select * into c from public.recipes r where r.id = c.id;
    -- A recipe someone added, as any other: in the family's activity.
    perform public._act_as(me);
    perform public._log_app_write('INSERT', 'recipes', to_jsonb(c), null);
    perform public._record_usage('recipes');
  end if;
  perform public._act_as(was);
  return c.id;
end;
$$;

-- FR-006, NC-27: where the photos of a family's copies are: `path`, as their rows name it, and the real
-- one. For recipes, every photo of a single one, the header's of several. `pending`: theirs by now, its
-- file still to copy.
create function public.followed_photos(p_user uuid, p_bucket text, p_ids uuid[]) returns table (path text, from_path text, pending boolean)
language sql stable security definer set search_path = '' as $$
  with me as (select m.family_id from public.members m where m.user_id = p_user)
  select r.family_id || '/' || r.id || '/' || f, s.family_id || '/' || s.id || '/' || f, false
  from me join public.recipes r on r.family_id = me.family_id and r.id = any (p_ids) and r.followed_from is not null and r.deleted_at is null and p_bucket = 'recipe-photos'
    -- Not one its maker has deleted since, nor one others can't see.
    join public.recipes s on s.id = r.followed_from and s.deleted_at is null and not public._blocked_dish(s.name)
      and exists (select 1 from public.list_recipes i join public.lists l on l.id = i.list_id and l.public where i.recipe_id = s.id)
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
$$;

-- What's still to copy, oldest first: a family's (after a save), or anyone's (at night).
create function public.photo_copies_due(p_user uuid, p_limit integer) returns table (to_path text, bucket text, from_path text)
language sql security definer set search_path = '' as $$
  -- Not for a recipe or a list that's gone meanwhile.
  delete from public.photo_copies c where not exists (select 1 from public.recipes r where r.id::text = split_part(c.to_path, '/', 2))
    and not exists (select 1 from public.lists l where l.id::text = split_part(c.to_path, '/', 2));
  select c.to_path, c.bucket, c.from_path from public.photo_copies c
  where p_user is null or c.family_id = (select m.family_id from public.members m where m.user_id = p_user)
  order by c.created_at, c.to_path limit p_limit
$$;
create function public.photos_copied(p_paths text[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.photo_copies c where c.to_path = any (p_paths)
$$;

-- --- Who may call what ------------------------------------------------------------------------------------------------------

grant execute on function public.find_public_lists(text[], text[], integer, text), public.public_recipe(uuid), public.hide_maker(uuid),
  public.show_makers(uuid), public.hidden_makers_count() to authenticated;
do $$
declare
  f text;
begin
  foreach f in array array['public_photo_folders(uuid[])', 'save_public_recipe(uuid, uuid, text)', 'followed_photos(uuid, text, uuid[])',
    'photo_copies_due(uuid, integer)', 'photos_copied(text[])'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end;
$$;
