-- Spec 116: More recipes, searching other families' recipes.
--   - `public_recipe_index` has one row per recipe that others can find: in a public recipe list with
--     enough in it (115 FR-007), not deleted, without a blocked word. Triggers keep it up to date, and
--     nobody reads it: `find_public_recipes` answers with what 115 FR-005 lets others see.
--   - An ingredient is found by its catalog entry's names in every language (078). The index holds the
--     entry's key, and a search turns its words into keys: a new catalog needs nothing rebuilt.
--   - `public_recipe_saves`: which families saved a recipe in the last week, for "Popular this week".

-- --- The index ------------------------------------------------------------------------------------------

-- Lower case, no accents, words of letters and digits, with a space on each side: ' oeufs a l ail '.
create function public._search_text(t text) returns text
language sql immutable set search_path = '' as $$
  select ' ' || btrim(regexp_replace(replace(replace(replace(public._plain_text(t), 'œ', 'oe'), 'æ', 'ae'), 'ß', 'ss'), '[^a-z0-9]+', ' ', 'g')) || ' '
$$;
create function public._search_words(t text) returns text[]
language sql immutable set search_path = '' as $$
  select array_remove(regexp_split_to_array(btrim(public._search_text(t)), ' '), '')
$$;
-- The singular of a searched word, roughly as `singularWord` (packages/schemas/ingredient-text.ts) stored
-- the catalog's names: a search gets it beside the word as typed.
create function public._search_singular(w text) returns text
language sql immutable set search_path = '' as $$
  select case
    when char_length(w) <= 3 or w ~ '(ss|us|is)$' then w
    when w ~ '.ies$' then left(w, -3) || 'y'
    when w ~ '(oes|sses|shes|ches|xes|zes)$' then left(w, -2)
    when w ~ '(s|eaux|oux)$' then left(w, -1)
    else w end
$$;

create table public.public_recipe_index (
  recipe_id uuid primary key references public.recipes (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  -- The one list it's shown from, when it's in several (FR-004).
  list_id uuid not null references public.lists (id) on delete cascade,
  name text not null,
  -- The words of its name and ingredients, and '#leek' for an ingredient the catalog knows.
  words tsvector not null
);
create index public_recipe_index_words on public.public_recipe_index using gin (words);
create index public_recipe_index_list on public.public_recipe_index (list_id);
create index public_recipe_index_family on public.public_recipe_index (family_id);
alter table public.public_recipe_index enable row level security;
revoke all on public.public_recipe_index from anon, authenticated;

create table public.public_recipe_saves (
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (recipe_id, family_id)
);
create index public_recipe_saves_family on public.public_recipe_saves (family_id);
create index public_recipe_saves_recent on public.public_recipe_saves (saved_at);
alter table public.public_recipe_saves enable row level security;
revoke all on public.public_recipe_saves from anon, authenticated;

-- Writes these recipes' rows again: in the index when a list others can find has them, out otherwise.
create function public._index_public_recipes(p_recipes uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(cardinality(p_recipes), 0) = 0 then
    return;
  end if;
  -- One change at a time for a family: two at once would each miss the other's.
  perform pg_advisory_xact_lock(hashtextextended('public_recipe_index:' || (select r.family_id from public.recipes r where r.id = p_recipes[1]), 0));
  with found as materialized (
    select distinct on (x.recipe_id) x.recipe_id, l.family_id, l.id as list_id
    from public.lists l cross join lateral public._public_recipes(l.id) x
    where l.id in (select i.list_id from public.list_recipes i where i.recipe_id = any (p_recipes))
      and l.public and l.type = 'recipe' and l.deleted_at is null and public._enough_to_list(l) and x.recipe_id = any (p_recipes)
    order by x.recipe_id, l.public_at desc, l.id
  ), gone as (
    delete from public.public_recipe_index s where s.recipe_id = any (p_recipes) and not exists (select 1 from found f where f.recipe_id = s.recipe_id)
  )
  insert into public.public_recipe_index as s (recipe_id, family_id, list_id, name, words)
  select f.recipe_id, f.family_id, f.list_id, public._search_text(r.name),
    array_to_tsvector(public._search_words(r.name || ' ' || coalesce((select string_agg(i.name, ' ') from public.recipe_ingredients i where i.recipe_id = r.id), ''))
      || array(select '#' || i.catalog_key from public.recipe_ingredients i where i.recipe_id = r.id and i.catalog_key is not null))
  from found f join public.recipes r on r.id = f.recipe_id
  order by f.recipe_id
  on conflict (recipe_id) do update set family_id = excluded.family_id, list_id = excluded.list_id, name = excluded.name, words = excluded.words;
-- The maker's own change is never refused for this. A search checks again what it's about to show.
exception when others then
  raise warning 'A public recipe waits for its next change to be found: %', sqlerrm;
end;
$$;

-- The same for a list that changed: these recipes, and the others when the list now has enough in it
-- to be found, or no longer has.
create function public._index_public_list(p_list uuid, p_recipes uuid[] default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare
  ready boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('public_recipe_index:' || (select l.family_id from public.lists l where l.id = p_list), 0));
  ready := coalesce((select l.public and l.type = 'recipe' and l.deleted_at is null and public._enough_to_list(l) from public.lists l where l.id = p_list), false);
  perform public._index_public_recipes(p_recipes || case
    when ready then array(select i.recipe_id from public.list_recipes i where i.list_id = p_list
      and not exists (select 1 from public.public_recipe_index s where s.recipe_id = i.recipe_id))
    else array(select s.recipe_id from public.public_recipe_index s where s.list_id = p_list) end);
end;
$$;

-- --- What changes it ---------------------------------------------------------------------------------------

-- No column list: `public` also changes through the rules on lists (deleted, Only me, taken down).
create function public._public_list_indexed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._index_public_list(new.id);
  return null;
end;
$$;
create trigger lists_public_indexed after update on public.lists
  for each row when (new.type = 'recipe' and old.public is distinct from new.public) execute function public._public_list_indexed();

create function public._list_recipes_indexed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c record;
begin
  for c in select x.list_id, array_agg(x.recipe_id) as recipes from changed x join public.lists l on l.id = x.list_id and l.public group by x.list_id order by x.list_id loop
    perform public._index_public_list(c.list_id, c.recipes);
  end loop;
  return null;
end;
$$;
create trigger list_recipes_added_indexed after insert on public.list_recipes
  referencing new table as changed for each statement execute function public._list_recipes_indexed();
create trigger list_recipes_removed_indexed after delete on public.list_recipes
  referencing old table as changed for each statement execute function public._list_recipes_indexed();

-- A new name, deleted, or restored: the list may gain or lose the 3 it needs.
create function public._public_recipe_indexed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lid uuid;
begin
  for lid in select l.id from public.list_recipes i join public.lists l on l.id = i.list_id and l.public where i.recipe_id = new.id order by 1 loop
    perform public._index_public_list(lid, array[new.id]);
  end loop;
  return null;
end;
$$;
create trigger recipes_public_indexed after update on public.recipes
  for each row when (new.followed_from is null and (new.name is distinct from old.name or (new.deleted_at is null) <> (old.deleted_at is null)))
  execute function public._public_recipe_indexed();

create function public._recipe_ingredients_indexed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._index_public_recipes(array(select distinct s.recipe_id from changed x join public.public_recipe_index s on s.recipe_id = x.recipe_id));
  return null;
end;
$$;
create trigger recipe_ingredients_added_indexed after insert on public.recipe_ingredients
  referencing new table as changed for each statement execute function public._recipe_ingredients_indexed();
create trigger recipe_ingredients_changed_indexed after update on public.recipe_ingredients
  referencing new table as changed for each statement execute function public._recipe_ingredients_indexed();
create trigger recipe_ingredients_removed_indexed after delete on public.recipe_ingredients
  referencing old table as changed for each statement execute function public._recipe_ingredients_indexed();

-- Someone saved it (`_own_recipes` names them), alone or with a copy of its list. A followed list that
-- ends, or that a family makes theirs, isn't a save.
create function public._public_recipe_saved() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('cocon.saved_by', true), '') <> '' then
    insert into public.public_recipe_saves as s (recipe_id, family_id)
      select r.id, new.family_id from public.recipes r where r.id = new.saved_from
      on conflict (recipe_id, family_id) do update set saved_at = now();
  end if;
  return null;
end;
$$;
create trigger recipes_public_saved after update on public.recipes
  for each row when (old.saved_from is null and new.saved_from is not null) execute function public._public_recipe_saved();

-- As spec 112 left it (the nightly job), plus the saves of more than a week ago, and every public recipe
-- list looked at again, for a change the index missed.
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
  delete from public.public_recipe_saves s where s.saved_at < now() - interval '7 days';
  delete from public.public_recipe_index s where not exists (select 1 from public.list_recipes i where i.list_id = s.list_id and i.recipe_id = s.recipe_id);
  perform public._index_public_list(l.id) from public.lists l
    where l.type = 'recipe' and (l.public or exists (select 1 from public.public_recipe_index s where s.list_id = l.id));
  return n;
end;
$$;

-- --- The search (FR-003 to FR-005, FR-008) -----------------------------------------------------------------

-- 30 a minute for each member, beside the 300 calls an hour of `titles_call`.
alter table public.title_calls
  add column recipe_searches integer not null default 0,
  add column recipe_searches_from timestamptz not null default now();
create function public._may_search_recipes() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  ok boolean;
begin
  insert into public.title_calls (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  update public.title_calls c set
    recipe_searches = case when c.recipe_searches_from <= now() - interval '1 minute' then 1 else c.recipe_searches + 1 end,
    recipe_searches_from = case when c.recipe_searches_from <= now() - interval '1 minute' then now() else c.recipe_searches_from end
  where c.user_id = auth.uid() and (c.recipe_searches_from <= now() - interval '1 minute' or c.recipe_searches < 30)
  returning true into ok;
  return coalesce(ok, false);
end;
$$;

-- What a search asks of the index: every word, as the start of a word in the name or an ingredient, or as
-- a name of an ingredient in the catalog, whichever language it's in (SC-004). In the catalog a whole word
-- comes first ("pois" is peas, not poisson) and only longer words are completed. Null: nothing to look for.
create function public._recipe_query(p_words text[]) returns tsquery
language sql stable security definer set search_path = '' as $$
  select string_agg('(' || quote_literal(w.word) || ':* | ' || quote_literal(w.one) || ':*' || coalesce((
      select string_agg(' | ' || quote_literal('#' || k.key), '') from (
        select distinct n.key from (
          select c.ingredient_key as key, position(' ' || w.one || ' ' in ' ' || c.name_norm || ' ') > 0 as whole
          from public.catalog_names c where position(' ' || w.one || case when char_length(w.one) > 3 then '' else ' ' end in ' ' || c.name_norm || ' ') > 0) n
        where n.whole or not exists (select 1 from public.catalog_names c where position(' ' || w.one || ' ' in ' ' || c.name_norm || ' ') > 0)) k), '') || ')', ' & ')::tsquery
  from (select distinct u.word, public._search_singular(u.word) as one from unnest(p_words) u (word)) w
$$;

-- Without a query, "Popular this week": saved by the most families in 7 days, then from the lists most
-- families follow. With one, the best name matches first. 20 at a time. `allowed` false: too many searches.
create function public.find_public_recipes(p_query text default null, p_offset integer default 0) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
  -- Small words say nothing of a recipe: "gratin de poireaux" finds "Gratin aux poireaux" too.
  small constant text[] := array['a', 'al', 'and', 'au', 'aux', 'con', 'd', 'de', 'del', 'des', 'du', 'el', 'en', 'et', 'l', 'la', 'las', 'le', 'les', 'los', 'of', 'un', 'una', 'une', 'with', 'y'];
  every text[];
  words text[];
  phrase text;
  q tsquery;
begin
  if auth.uid() is null or fam is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if not public._may_search_recipes() then
    return jsonb_build_object('allowed', false);
  end if;
  if nullif(btrim(p_query), '') is null then
    return (
      with followed as (
        select f.follows_ref, count(distinct f.family_id) as n from public.lists f where f.follows_source = 'cocon' and f.deleted_at is null group by f.follows_ref
      ), saved as (
        select s.recipe_id, count(*) as n from public.public_recipe_saves s where s.saved_at > now() - interval '7 days' group by s.recipe_id
      ), page as (
        select s.recipe_id, l.public_name as maker, row_number() over (order by coalesce(v.n, 0) desc, coalesce(f.n, 0) desc, l.public_at desc, s.recipe_id) as at
        from public.public_recipe_index s
        join public.lists l on l.id = s.list_id and l.public and l.deleted_at is null
        join public.recipes r on r.id = s.recipe_id and r.deleted_at is null and r.followed_from is null
        left join saved v on v.recipe_id = s.recipe_id left join followed f on f.follows_ref = l.id::text
        where s.family_id <> fam and exists (select 1 from public.list_recipes i where i.list_id = s.list_id and i.recipe_id = s.recipe_id) and not exists (select 1 from public.hidden_makers h where h.family_id = fam and h.maker_family_id = s.family_id)
        order by at limit 20
      )
      select jsonb_build_object('allowed', true, 'total', count(*), 'recipes', coalesce(jsonb_agg(public._public_recipe_row(p.recipe_id, p.maker) order by p.at), '[]')) from page p
    );
  end if;
  every := (public._search_words(left(p_query, 100)))[1:10];
  words := array(select w from unnest(every) w where w <> all (small));
  if cardinality(words) = 0 then
    words := every;
  end if;
  phrase := ' ' || array_to_string(every, ' ') || ' ';
  q := public._recipe_query(words);
  return (
    with hits as materialized (
      select s.recipe_id, s.name, l.public_name as maker
      from public.public_recipe_index s
      join public.lists l on l.id = s.list_id and l.public and l.deleted_at is null
      join public.recipes r on r.id = s.recipe_id and r.deleted_at is null and r.followed_from is null
      where s.words @@ q and s.family_id <> fam and exists (select 1 from public.list_recipes i where i.list_id = s.list_id and i.recipe_id = s.recipe_id)
        and not exists (select 1 from public.hidden_makers h where h.family_id = fam and h.maker_family_id = s.family_id)
    ), page as (
      select h.recipe_id, h.maker, row_number() over (order by case
          when h.name = phrase then 0
          when starts_with(h.name, phrase) then 1
          when not exists (select 1 from unnest(words) w where position(' ' || w || ' ' in h.name) = 0) then 2
          when not exists (select 1 from unnest(words) w where position(' ' || public._search_singular(w) in h.name) = 0) then 3
          else 4 end, char_length(h.name), h.name, h.recipe_id) as at
      from hits h
      order by at limit 20 offset least(greatest(coalesce(p_offset, 0), 0), 480)
    )
    select jsonb_build_object('allowed', true, 'total', (select count(*) from hits), 'recipes', coalesce(jsonb_agg(public._public_recipe_row(p.recipe_id, p.maker) order by p.at), '[]')) from page p
  );
end;
$$;

-- What others see of a recipe in a row (115 FR-005): no family id, member or author's name (SC-002).
create function public._public_recipe_row(p_recipe uuid, p_maker text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'name', r.name, 'total_minutes', r.total_minutes, 'serves', r.serves, 'photo', public._masked_photo(r.photo_path, r.id), 'maker', p_maker)
  from public.recipes r where r.id = p_recipe
$$;

-- As spec 115 left it; whether a list has enough in it is only asked until there are enough lists.
create or replace function public.find_public_lists(p_words text[] default null, p_terms text[] default null, p_limit integer default 20, p_type text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public._public_list_head(x.l) order by x.recent desc, x.follows desc, (x.l).public_at desc), '[]')
  from (
    select y.* from (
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
      order by recent desc, follows desc, l.public_at desc
      offset 0
    ) y
    where public._enough_to_list(y.l)
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) x
$$;

-- --- Who may call what, and the lists that are public already ------------------------------------------------

do $$
declare
  f text;
  lid uuid;
begin
  foreach f in array array['_search_text(text)', '_search_words(text)', '_search_singular(text)', '_index_public_recipes(uuid[])', '_index_public_list(uuid, uuid[])', '_public_list_indexed()',
    '_list_recipes_indexed()', '_public_recipe_indexed()', '_recipe_ingredients_indexed()', '_public_recipe_saved()', '_may_search_recipes()', '_recipe_query(text[])',
    '_public_recipe_row(uuid, text)', 'find_public_recipes(text, integer)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
  grant execute on function public.find_public_recipes(text, integer) to authenticated;
  for lid in select l.id from public.lists l where l.public and l.type = 'recipe' order by l.id loop
    perform public._index_public_list(lid);
  end loop;
end;
$$;
