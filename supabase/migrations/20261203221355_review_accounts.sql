-- Spec 093: review accounts for the App Store, OpenAI, Anthropic and Google reviewers, and their
-- demo families. Also (decided with Gabriel while planning 093) every new family starts with an
-- example recipe.
--
-- A review account is one whose `raw_app_meta_data.review` is true. Only the service role writes app
-- metadata (scripts/review-families.ts), so nobody can flag their own account.

-- --- Who is a review account ------------------------------------------------------------------------

create function public._is_review_user(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select u.raw_app_meta_data ->> 'review' = 'true' from auth.users u where u.id = uid), false);
$$;
revoke all on function public._is_review_user(uuid) from public, anon, authenticated;
grant execute on function public._is_review_user(uuid) to supabase_auth_admin, service_role;

-- The demo families (FR-004), as `reset_review_family` records them. Explicit, so a real family a
-- review account joins never counts as one. Only the service role reads or writes it.
create table public.review_families (
  family_id uuid primary key references public.families (id) on delete cascade,
  platform text not null unique check (platform ~ '^[a-z]{2,20}$')
);
alter table public.review_families enable row level security;
revoke all on public.review_families from public, anon, authenticated;
grant select, insert, update, delete on public.review_families to service_role;

-- What the demo ids are made from, besides their names: secret, so nobody can work out a demo id and
-- take it first (ids are global keys; a clash would stop every nightly reset). One row, made here.
create table public.review_seed (
  one boolean primary key default true check (one),
  seed uuid not null default gen_random_uuid()
);
alter table public.review_seed enable row level security;
revoke all on public.review_seed from public, anon, authenticated;
insert into public.review_seed default values;

create function public._is_review_family(fam uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.review_families r where r.family_id = fam);
$$;
revoke all on function public._is_review_family(uuid) from public, anon, authenticated;
grant execute on function public._is_review_family(uuid) to service_role;

-- --- Auth hooks (FR-001, FR-002) ----------------------------------------------------------------------

-- As in spec 023 (an assistant's token gets the cocon_assistant role), plus FR-001: a review
-- account's tokens, app and assistant, carry `review: true`, so the app and the MCP server send
-- nothing to PostHog and usage isn't recorded.
create or replace function public.access_token_hook(event jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  result jsonb := event;
begin
  if event -> 'claims' ? 'client_id' then
    result := jsonb_set(result, '{claims,role}', '"cocon_assistant"');
  end if;
  if public._is_review_user((event ->> 'user_id')::uuid) then
    result := jsonb_set(result, '{claims,review}', 'true');
  end if;
  return result;
end;
$$;

-- FR-002: a password signs in a review account only. For one, GoTrue decides as usual (a wrong
-- password is its `invalid_credentials`); everyone else is refused, even with the right password
-- (a password set through the API, spec 023).
create or replace function public.password_attempt_hook(event jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select case
    when public._is_review_user((event ->> 'user_id')::uuid) then jsonb_build_object('decision', 'continue')
    else jsonb_build_object('decision', 'reject', 'message', 'Sign in with an email link or Google.', 'should_logout_user', false)
  end;
$$;

-- --- Left out of usage, check-ins, Founders' places and results (FR-007) --------------------------

-- As in spec 079, but nothing for a review account's token.
create or replace function public._record_usage(p_feature public.usage_feature) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid;
  fam uuid;
  tz text;
begin
  if coalesce(auth.jwt() ->> 'review', '') = 'true' then
    return;
  end if;
  select m.id, m.family_id into me, fam from public.members m where m.user_id = auth.uid();
  if me is null then
    return;
  end if;
  select s.home_time_zone into tz from public.family_calendar_settings s where s.family_id = fam;
  insert into public.feature_usage_days (family_id, member_id, feature, day)
    values (fam, me, p_feature, (now() at time zone coalesce(tz, 'UTC'))::date)
    on conflict do nothing;
exception when others then
  raise warning 'usage not recorded: %', sqlerrm;
end;
$$;

-- As in spec 083, but never a review family: no check-in, so no reminder, push or email either.
create or replace function public.checkin_due_families(p_now timestamptz)
returns table (family_id uuid, time_zone text, today date, source text, ignore_coverage boolean, forced_sets jsonb, requested boolean)
language sql stable security definer set search_path = '' as $$
  with f as (
    select fa.id, fa.founders_joined_at, coalesce(s.home_time_zone, 'UTC') as tz,
      o.family_id is not null as overridden,
      coalesce(o.paused, false) as paused,
      coalesce(o.cadence_days, 14) as cadence,
      coalesce(o.ignore_coverage, false) as ignore_coverage,
      coalesce(o.forced_sets, '[]'::jsonb) as forced_sets,
      o.send_requested_at is not null as requested
    from public.families fa
    left join public.family_calendar_settings s on s.family_id = fa.id
    left join public.survey_overrides o on o.family_id = fa.id
    where fa.founders_joined_at is not null and fa.founders_left_at is null
      and not public._is_review_family(fa.id)
  ), l as (
    select f.*, (p_now at time zone f.tz) as local from f
  )
  select l.id, l.tz, l.local::date, case when l.overridden then 'override' else 'auto' end, l.ignore_coverage, l.forced_sets, l.requested
  from l
  where not exists (select 1 from public.survey_instances i where i.family_id = l.id and i.status = 'open' and i.expires_at > p_now)
    and (l.requested or (
      not l.paused
      and l.local::time >= time '09:00'
      and not exists (select 1 from public.survey_checks c where c.family_id = l.id and c.checked_on >= l.local::date)
      and coalesce(
        (select max(i.created_at at time zone l.tz)::date from public.survey_instances i where i.family_id = l.id) <= l.local::date - l.cadence,
        l.founders_joined_at <= p_now - interval '3 days'
      )
    ))
$$;

-- Spec 080 FR-004, but a place a review account took doesn't count.
create or replace function public.founders_places_left() returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0, public.founders_cap() - count(*)::int) from public.founders_places p
  where p.taken_by is null or not public._is_review_user(p.taken_by);
$$;

-- As in spec 088, but a review family joins without taking a place: it shows as in the circle, never
-- counts toward the 100, and never gets a check-in (checkin_due_families).
create or replace function public._take_founders_place(fam uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  joined int;
begin
  if public._is_review_family(fam) then
    update public.families set founders_joined_at = coalesce(founders_joined_at, now()), founders_left_at = null where id = fam;
    return public.founders_places_left();
  end if;
  perform pg_advisory_xact_lock(hashtext('founders_circle'));
  if exists (select 1 from public.founders_places where family_id = fam) then
    return public.founders_places_left();
  end if;
  select count(*)::int into joined from public.founders_places p where p.taken_by is null or not public._is_review_user(p.taken_by);
  if joined >= public.founders_cap() then
    raise exception 'founders_full';
  end if;
  insert into public.founders_places (family_id, taken_by) values (fam, auth.uid());
  update public.families set founders_joined_at = now() where id = fam;
  return public.founders_cap() - joined - 1;
end;
$$;

-- Spec 083's results, without review families (and, as before, without override households).
create or replace view public._checkin_answers with (security_invoker = true) as
  select r.question_id, r.value, r.answered_at
  from public.survey_responses r
  join public.survey_instances i on i.id = r.instance_id
  where i.source <> 'override' and r.value is not null and not public._is_review_family(i.family_id);

create or replace view public.checkin_response_rate with (security_invoker = true) as
  select date_trunc('week', i.created_at)::date as week,
    count(*) as sent,
    count(*) filter (where r.status in ('in_progress', 'done')
      or exists (select 1 from public.survey_responses x where x.instance_id = r.instance_id and x.member_id = r.member_id)) as opened,
    count(*) filter (where r.status = 'done') as done,
    count(*) filter (where r.status = 'skipped') as skipped
  from public.survey_recipients r
  join public.survey_instances i on i.id = r.instance_id
  where i.source <> 'override' and not public._is_review_family(i.family_id)
  group by 1;

-- --- Seeding recipes ------------------------------------------------------------------------------

-- A stable id for demo content: the same `key` in the same namespace always gives the same id, so a
-- reset keeps every link (and what an assistant remembers) working. A valid version-4 uuid, which
-- the MCP server's id check needs.
create function public._demo_id(ns text, key text) returns uuid
language sql immutable set search_path = '' as $$
  select (substr(h, 1, 12) || '4' || substr(h, 14, 3) || '8' || substr(h, 18, 15))::uuid
  from (select md5('cocon-demo:' || ns || ':' || key) as h) x;
$$;
revoke all on function public._demo_id(text, text) from public, anon, authenticated;

-- Saves a recipe written as JSON: {id, name, description, serves, total_minutes, prep_minutes,
-- cuisine, source_text, best_months, ingredients: [{id, name, catalog_key, quantity, unit, size_word,
-- weight_per_piece_g, piece_noun_singular, piece_noun_plural, prep_note}], steps: [{id, name, body,
-- timer_seconds, timer_label, tip}], variants: [{id, name, kind, changes}]}. Every `%key%` in it
-- becomes `_demo_id(ns, key)`, so steps say `{ing:%quiche:leek%}`. Returns the recipe's id.
create function public._seed_recipe(fam uuid, ns text, author uuid, src text, recipe jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  t text := recipe::text;
  m text[];
  r jsonb;
  rid uuid;
begin
  for m in select distinct regexp_matches(recipe::text, '%([a-z0-9_:-]+)%', 'g') loop
    t := replace(t, '%' || m[1] || '%', public._demo_id(ns, m[1])::text);
  end loop;
  r := t::jsonb;
  rid := (r ->> 'id')::uuid;
  insert into public.recipes (id, family_id, name, description, serves, total_minutes, prep_minutes, cuisine, source_text, best_months,
    created_by, updated_by, source)
  values (rid, fam, r ->> 'name', r ->> 'description', (r ->> 'serves')::int, (r ->> 'total_minutes')::int, (r ->> 'prep_minutes')::int,
    r ->> 'cuisine', r ->> 'source_text', coalesce((select array_agg(x::int) from jsonb_array_elements_text(r -> 'best_months') x), '{}'),
    author, author, src);
  insert into public.recipe_ingredients (id, family_id, recipe_id, position, name, catalog_key, quantity, unit, size_word, weight_per_piece_g,
    piece_noun_singular, piece_noun_plural, prep_note, created_by, updated_by, source)
  select i.id, fam, rid, (o - 1)::int, i.name, i.catalog_key, i.quantity, i.unit::public.unit, i.size_word::public.size_word, i.weight_per_piece_g,
    i.piece_noun_singular, i.piece_noun_plural, i.prep_note, author, author, src
  from jsonb_array_elements(r -> 'ingredients') with ordinality as e (j, o)
  cross join lateral jsonb_to_record(e.j) as i (id uuid, name text, catalog_key text, quantity numeric, unit text, size_word text,
    weight_per_piece_g numeric, piece_noun_singular text, piece_noun_plural text, prep_note text);
  insert into public.recipe_steps (id, family_id, recipe_id, position, name, body, timer_seconds, timer_label, tip, created_by, updated_by, source)
  select s.id, fam, rid, (o - 1)::int, s.name, s.body, s.timer_seconds, s.timer_label, s.tip, author, author, src
  from jsonb_array_elements(r -> 'steps') with ordinality as e (j, o)
  cross join lateral jsonb_to_record(e.j) as s (id uuid, name text, body text, timer_seconds int, timer_label text, tip text);
  insert into public.recipe_variants (id, family_id, recipe_id, position, name, kind, changes, created_by, updated_by, source)
  select v.id, fam, rid, (o - 1)::int, v.name, v.kind::public.variant_kind, v.changes, author, author, src
  from jsonb_array_elements(coalesce(r -> 'variants', '[]')) with ordinality as e (j, o)
  cross join lateral jsonb_to_record(e.j) as v (id uuid, name text, kind text, changes jsonb);
  return rid;
end;
$$;
revoke all on function public._seed_recipe(uuid, text, uuid, text, jsonb) from public, anon, authenticated;

-- The example recipe every family starts with: Gabriel's creamy gochujang pasta, as saved in his
-- family. Not in the catalog: the fennel sausage (so no weight, as saved) and gochujang.
create function public._example_recipe() returns jsonb
language sql immutable set search_path = '' as $$
  select $json${
    "id": "%pasta%",
    "name": "Creamy Gochujang Pasta with Fennel Sausage",
    "description": "Gabriel’s favorite pasta, finished with Parmesan and fresh chives.",
    "serves": 2, "total_minutes": 30, "prep_minutes": 15, "source_text": "Whoogy’s",
    "ingredients": [
      {"id": "%pasta:pasta%", "name": "Pasta", "catalog_key": "pasta", "quantity": 300, "unit": "g"},
      {"id": "%pasta:sausage%", "name": "Fennel sausage", "quantity": 1, "unit": "piece", "size_word": "large"},
      {"id": "%pasta:cream%", "name": "Heavy cream", "catalog_key": "heavy_cream", "quantity": 100, "unit": "ml"},
      {"id": "%pasta:gochujang%", "name": "Gochujang", "quantity": 1, "unit": "tsp"},
      {"id": "%pasta:shallot%", "name": "Shallot", "catalog_key": "shallot", "quantity": 1, "unit": "piece", "weight_per_piece_g": 40},
      {"id": "%pasta:garlic%", "name": "Garlic", "catalog_key": "garlic", "quantity": 1, "unit": "piece", "weight_per_piece_g": 5,
        "piece_noun_singular": "clove of garlic", "piece_noun_plural": "cloves of garlic"},
      {"id": "%pasta:wine%", "name": "White wine", "catalog_key": "white_wine", "quantity": 80, "unit": "ml"},
      {"id": "%pasta:parmesan%", "name": "Parmesan", "catalog_key": "parmesan", "prep_note": "to taste"},
      {"id": "%pasta:salt%", "name": "Salt", "catalog_key": "salt", "prep_note": "to taste"},
      {"id": "%pasta:pepper%", "name": "Black pepper", "catalog_key": "black_pepper", "prep_note": "to taste"},
      {"id": "%pasta:oil%", "name": "Olive oil", "catalog_key": "olive_oil"},
      {"id": "%pasta:chives%", "name": "Fresh chives", "catalog_key": "chives", "prep_note": "to taste"}
    ],
    "steps": [
      {"id": "%pasta:s1%", "name": "Heat the water and saucier",
        "body": "Bring a large pot of water to a boil. Heat a saucier over medium-high heat.",
        "tip": "Choose a large saucier so you have room to toss the pasta with the sauce at the end."},
      {"id": "%pasta:s2%", "name": "Prep the ingredients",
        "body": "Finely dice {ing:%pasta:shallot%}, grate {ing:%pasta:garlic%} and remove the casing from {ing:%pasta:sausage%}. Finely grate {ing:%pasta:parmesan%} and snip {ing:%pasta:chives%}. Set each aside.",
        "tip": "Check the sausage label for fennel. If you’re using plain sausage, lightly crush some fennel seeds and add them as the meat browns."},
      {"id": "%pasta:s3%", "name": "Brown the sausage",
        "body": "Add a drizzle of {ing:%pasta:oil%} to the saucier. Press the sausage into the pan, then break it into small crumbles as it cooks. Brown for about 6 minutes, until cooked through.",
        "timer_seconds": 360, "timer_label": "Check the sausage",
        "tip": "Give the sausage a minute or two undisturbed before breaking it up. The brown crust adds flavor to the sauce."},
      {"id": "%pasta:s4%", "name": "Start the pasta",
        "body": "When the water boils, add {ing:%pasta:salt%}, then stir in {ing:%pasta:pasta%}. Set the app timer for the package’s al dente time minus 1 minute. Make the sauce while the pasta cooks."},
      {"id": "%pasta:s5%", "name": "Soften the shallot and garlic",
        "body": "Lower the heat to medium. Stir the shallot into the sausage and cook for 3 minutes, adding the garlic for the final 30 seconds.",
        "timer_seconds": 180, "timer_label": "Check the aromatics",
        "tip": "If the edges start to catch, lift the saucier off the heat and stir in a small splash of pasta water. Resume over lower heat once the sizzling settles."},
      {"id": "%pasta:s6%", "name": "Reduce the wine",
        "body": "Pour in {ing:%pasta:wine%} and scrape up the browned bits. Let it bubble until the wine has reduced to a thin glaze."},
      {"id": "%pasta:s7%", "name": "Make the gochujang cream",
        "body": "Lower the heat to medium-low. Stir in {ing:%pasta:cream%}, {ing:%pasta:gochujang%} and {ing:%pasta:pepper%}. Simmer gently for about 2 minutes, until the sauce lightly coats a spoon.",
        "timer_seconds": 120, "timer_label": "Check the cream sauce",
        "tip": "Taste once the gochujang is fully mixed in. For more heat, stir in a little more and taste again."},
      {"id": "%pasta:s8%", "name": "Finish cooking the pasta",
        "body": "When the pasta is just shy of al dente, lift it straight into the saucier with a slotted spoon or tongs. Add a splash of pasta water and toss over medium heat until al dente.",
        "tip": "The starch in the cooking water helps the sauce cling to the pasta. Add it a splash at a time until the sauce looks glossy."},
      {"id": "%pasta:s9%", "name": "Melt in the Parmesan",
        "body": "Once the pasta is al dente, take the saucier off the heat. Gradually toss in the grated Parmesan until melted.",
        "tip": "Residual heat melts finely grated Parmesan gently. Adding it while the sauce is bubbling can make the cheese clump."},
      {"id": "%pasta:s10%", "name": "Garnish and serve",
        "body": "Divide the pasta between bowls. Sprinkle with the chives, finish with a drizzle of olive oil and serve right away."}
    ]
  }$json$::jsonb;
$$;
revoke all on function public._example_recipe() from public, anon, authenticated;

-- As in spec 084, plus the example recipe: when the person who made the family finishes onboarding
-- for the first time, it starts with one recipe. Its writes aren't the person's own: nothing goes to
-- the activity log or to their usage (the feed and check-in coverage start empty). Only on the
-- create path, once (its id is fixed per family).
create or replace function public.set_onboarding_step(step text, completed boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public._require_user();
  m public.members;
  used boolean;
  today date;
begin
  select * into m from public.members where user_id = me for update;
  if not found then
    raise exception 'not_in_family' using errcode = '42501';
  end if;
  update public.members
    set onboarding_step = step,
        onboarding_completed_at = case when completed then coalesce(onboarding_completed_at, now()) else onboarding_completed_at end
    where id = m.id;
  if completed and m.onboarding_completed_at is null
     and exists (select 1 from public.families f where f.id = m.family_id and f.created_by = me)
     and not exists (select 1 from public.recipes r where r.id = public._demo_id(m.family_id::text, 'pasta')) then
    today := (now() at time zone coalesce((select s.home_time_zone from public.family_calendar_settings s where s.family_id = m.family_id), 'UTC'))::date;
    used := exists (select 1 from public.feature_usage_days u where u.member_id = m.id and u.feature = 'recipes' and u.day = today);
    perform public._seed_recipe(m.family_id, m.family_id::text, me, 'app', public._example_recipe());
    -- What the triggers logged for it, in this transaction (`now()` is its start).
    delete from public.activity a where a.family_id = m.family_id and a.actor_id = me and a.created_at = now()
      and a.target_kind in ('recipes', 'recipe_ingredients', 'recipe_steps', 'recipe_variants');
    if not used then
      delete from public.feature_usage_days u where u.member_id = m.id and u.feature = 'recipes' and u.day = today;
    end if;
  end if;
end;
$$;

-- --- Demo families (FR-004 – FR-006) ---------------------------------------------------------------

-- The demo family's other recipes. Each platform's family has its own copy (ids from its namespace).
create function public._review_recipes() returns jsonb
language sql immutable set search_path = '' as $$
  select $json$[
  {
    "id": "%quiche%", "name": "Leek & bacon quiche", "description": "Silky custard, sweet leeks and a crisp, buttery crust.",
    "serves": 6, "total_minutes": 70, "prep_minutes": 20, "cuisine": "french", "best_months": [10, 11, 12, 1, 2, 3],
    "ingredients": [
      {"id": "%quiche:pastry%", "name": "Shortcrust pastry", "catalog_key": "shortcrust_pastry", "quantity": 1, "unit": "piece", "weight_per_piece_g": 230,
        "piece_noun_singular": "sheet of shortcrust pastry", "piece_noun_plural": "sheets of shortcrust pastry"},
      {"id": "%quiche:butter%", "name": "Butter", "catalog_key": "butter", "quantity": 20, "unit": "g"},
      {"id": "%quiche:leek%", "name": "Leeks", "catalog_key": "leek", "quantity": 2, "unit": "piece", "weight_per_piece_g": 150},
      {"id": "%quiche:lardons%", "name": "Bacon lardons", "catalog_key": "lardons", "quantity": 200, "unit": "g"},
      {"id": "%quiche:egg%", "name": "Eggs", "catalog_key": "egg", "quantity": 3, "unit": "piece", "size_word": "large", "weight_per_piece_g": 50},
      {"id": "%quiche:cream%", "name": "Heavy cream", "catalog_key": "heavy_cream", "quantity": 300, "unit": "ml"},
      {"id": "%quiche:gruyere%", "name": "Gruyère", "catalog_key": "gruyere", "quantity": 100, "unit": "g", "prep_note": "grated"},
      {"id": "%quiche:nutmeg%", "name": "Nutmeg", "catalog_key": "nutmeg", "quantity": 1, "unit": "pinch"}
    ],
    "steps": [
      {"id": "%quiche:s1%", "name": "Preheat and line",
        "body": "Preheat the oven to {temp:180}. Line a 23 cm (9 in) tart pan with {ing:%quiche:pastry%} and prick the base with a fork.",
        "tip": "Chill the lined pan for 10 minutes so the edges don’t shrink."},
      {"id": "%quiche:s2%", "name": "Blind bake", "body": "Bake the empty crust for 12 minutes until pale golden.", "timer_seconds": 720, "timer_label": "Blind bake"},
      {"id": "%quiche:s3%", "name": "Cook the filling",
        "body": "Melt {ing:%quiche:butter%} in a large pan over medium heat. Add {ing:%quiche:leek%}, finely sliced, and cook until soft. Add {ing:%quiche:lardons%} and cook 5 minutes until golden.",
        "timer_seconds": 480, "timer_label": "Soften leeks"},
      {"id": "%quiche:s4%", "name": "Mix the custard",
        "body": "Whisk {ing:%quiche:egg%} with {ing:%quiche:cream%} and {ing:%quiche:nutmeg%}. Season, then stir in half of the {ing:%quiche:gruyere%}."},
      {"id": "%quiche:s5%", "name": "Bake",
        "body": "Spread the filling in the crust, pour over the custard and top with the rest of the cheese. Bake for 35 minutes.",
        "timer_seconds": 2100, "timer_label": "Bake", "tip": "If the top browns too fast, cover it loosely with foil."}
    ],
    "variants": [
      {"id": "%quiche:v1%", "name": "Vegetarian", "kind": "version", "changes": [
        {"type": "swap_ingredient", "ingredient_id": "%quiche:lardons%",
         "with": [{"id": "%quiche:mushroom%", "name": "Mushrooms", "quantity": 250, "unit": "g", "prep_note": "sliced"}]}]}
    ]
  },
  {
    "id": "%chicken%", "name": "Sheet-pan lemon chicken and potatoes", "description": "One tray, crispy skin, and almost no washing up.",
    "serves": 4, "total_minutes": 55, "prep_minutes": 10,
    "ingredients": [
      {"id": "%chicken:thigh%", "name": "Chicken thighs", "catalog_key": "chicken_thigh", "quantity": 8, "unit": "piece", "weight_per_piece_g": 115, "prep_note": "bone-in, skin on"},
      {"id": "%chicken:potato%", "name": "Potatoes", "catalog_key": "potato", "quantity": 800, "unit": "g", "prep_note": "cut in chunks"},
      {"id": "%chicken:lemon%", "name": "Lemon", "catalog_key": "lemon", "quantity": 1, "unit": "piece", "weight_per_piece_g": 100, "prep_note": "sliced"},
      {"id": "%chicken:garlic%", "name": "Garlic", "catalog_key": "garlic", "quantity": 4, "unit": "piece", "weight_per_piece_g": 5,
        "piece_noun_singular": "clove of garlic", "piece_noun_plural": "cloves of garlic", "prep_note": "smashed"},
      {"id": "%chicken:oil%", "name": "Olive oil", "catalog_key": "olive_oil", "quantity": 3, "unit": "tbsp"},
      {"id": "%chicken:thyme%", "name": "Thyme", "catalog_key": "thyme", "prep_note": "a few sprigs"},
      {"id": "%chicken:salt%", "name": "Salt", "catalog_key": "salt", "prep_note": "to taste"}
    ],
    "steps": [
      {"id": "%chicken:s1%", "name": "Heat the oven", "body": "Preheat the oven to {temp:220}."},
      {"id": "%chicken:s2%", "name": "Fill the tray",
        "body": "Toss {ing:%chicken:potato%}, {ing:%chicken:lemon%} and {ing:%chicken:garlic%} with {ing:%chicken:oil%} and {ing:%chicken:salt%} on a large tray. Nestle {ing:%chicken:thigh%} on top, skin up, with {ing:%chicken:thyme%}."},
      {"id": "%chicken:s3%", "name": "Roast", "body": "Roast until the skin is deep golden and the potatoes are crisp at the edges.",
        "timer_seconds": 2700, "timer_label": "Roast", "tip": "Don’t crowd the tray: use two if you need to, or nothing gets crisp."}
    ],
    "variants": [
      {"id": "%chicken:v1%", "name": "Add broccoli", "kind": "option", "changes": [
        {"type": "add_ingredient", "ingredient": {"id": "%chicken:broccoli%", "name": "Broccoli", "catalog_key": "broccoli", "quantity": 1, "unit": "piece",
          "piece_noun_singular": "head of broccoli", "piece_noun_plural": "heads of broccoli", "prep_note": "in florets"}},
        {"type": "add_step", "step_id": "%chicken:s3%", "place": "after", "step": {"name": "Add the broccoli",
          "body": "Scatter {ing:%chicken:broccoli%} around the chicken and roast 10 more minutes.", "timer_seconds": 600, "timer_label": "Broccoli"}}]}
    ]
  },
  {
    "id": "%salmon%", "name": "Honey-soy salmon with rice", "description": "Sticky glazed salmon, ready in 25 minutes.",
    "serves": 4, "total_minutes": 25, "prep_minutes": 5, "cuisine": "japanese",
    "ingredients": [
      {"id": "%salmon:rice%", "name": "Rice", "catalog_key": "rice", "quantity": 300, "unit": "g"},
      {"id": "%salmon:salmon%", "name": "Salmon fillets", "catalog_key": "salmon", "quantity": 4, "unit": "piece", "weight_per_piece_g": 170,
        "piece_noun_singular": "salmon fillet", "piece_noun_plural": "salmon fillets"},
      {"id": "%salmon:soy%", "name": "Soy sauce", "catalog_key": "soy_sauce", "quantity": 3, "unit": "tbsp"},
      {"id": "%salmon:honey%", "name": "Honey", "catalog_key": "honey", "quantity": 2, "unit": "tbsp"},
      {"id": "%salmon:ginger%", "name": "Fresh ginger", "catalog_key": "ginger", "quantity": 10, "unit": "g", "prep_note": "grated"},
      {"id": "%salmon:lime%", "name": "Lime", "catalog_key": "lime", "quantity": 1, "unit": "piece", "weight_per_piece_g": 67}
    ],
    "steps": [
      {"id": "%salmon:s1%", "name": "Cook the rice", "body": "Cook {ing:%salmon:rice%} as the packet says.", "timer_seconds": 900, "timer_label": "Rice"},
      {"id": "%salmon:s2%", "name": "Make the glaze", "body": "Stir {ing:%salmon:soy%}, {ing:%salmon:honey%} and {ing:%salmon:ginger%} together."},
      {"id": "%salmon:s3%", "name": "Cook the salmon",
        "body": "Sear {ing:%salmon:salmon%} skin side down for 4 minutes, turn, pour in the glaze and let it bubble until sticky. Squeeze over {ing:%salmon:lime%}.",
        "timer_seconds": 240, "timer_label": "Sear salmon"}
    ]
  },
  {
    "id": "%tacos%", "name": "Black bean tacos", "description": "Smoky beans, avocado and lime. Everyone builds their own.",
    "serves": 4, "total_minutes": 20, "prep_minutes": 10, "cuisine": "mexican",
    "ingredients": [
      {"id": "%tacos:beans%", "name": "Black beans", "catalog_key": "black_beans", "quantity": 480, "unit": "g", "prep_note": "drained"},
      {"id": "%tacos:onion%", "name": "Onion", "catalog_key": "onion", "quantity": 1, "unit": "piece", "weight_per_piece_g": 120, "prep_note": "diced"},
      {"id": "%tacos:cumin%", "name": "Ground cumin", "catalog_key": "cumin", "quantity": 1, "unit": "tsp"},
      {"id": "%tacos:paprika%", "name": "Smoked paprika", "catalog_key": "paprika", "quantity": 1, "unit": "tsp"},
      {"id": "%tacos:tortilla%", "name": "Tortillas", "catalog_key": "tortilla", "quantity": 8, "unit": "piece", "weight_per_piece_g": 45},
      {"id": "%tacos:avocado%", "name": "Avocados", "catalog_key": "avocado", "quantity": 2, "unit": "piece", "weight_per_piece_g": 200, "prep_note": "sliced"},
      {"id": "%tacos:sour_cream%", "name": "Sour cream", "catalog_key": "sour_cream", "quantity": 120, "unit": "g"},
      {"id": "%tacos:cilantro%", "name": "Cilantro", "catalog_key": "cilantro", "prep_note": "to serve"}
    ],
    "steps": [
      {"id": "%tacos:s1%", "name": "Cook the beans",
        "body": "Soften {ing:%tacos:onion%} in a little oil, then add {ing:%tacos:cumin%}, {ing:%tacos:paprika%} and {ing:%tacos:beans%}. Mash lightly and cook 5 minutes.",
        "timer_seconds": 300, "timer_label": "Beans"},
      {"id": "%tacos:s2%", "name": "Warm and build",
        "body": "Warm {ing:%tacos:tortilla%} in a dry pan. Fill with the beans, {ing:%tacos:avocado%}, {ing:%tacos:sour_cream%} and {ing:%tacos:cilantro%}."}
    ]
  },
  {
    "id": "%shakshuka%", "name": "Shakshuka", "description": "Eggs poached in a spiced tomato and pepper sauce.",
    "serves": 2, "total_minutes": 30, "prep_minutes": 10, "cuisine": "middle_eastern",
    "ingredients": [
      {"id": "%shakshuka:onion%", "name": "Onion", "catalog_key": "onion", "quantity": 1, "unit": "piece", "weight_per_piece_g": 120, "prep_note": "sliced"},
      {"id": "%shakshuka:pepper%", "name": "Red bell pepper", "catalog_key": "bell_pepper", "quantity": 1, "unit": "piece", "weight_per_piece_g": 120, "prep_note": "sliced"},
      {"id": "%shakshuka:garlic%", "name": "Garlic", "catalog_key": "garlic", "quantity": 2, "unit": "piece", "weight_per_piece_g": 5,
        "piece_noun_singular": "clove of garlic", "piece_noun_plural": "cloves of garlic"},
      {"id": "%shakshuka:cumin%", "name": "Ground cumin", "catalog_key": "cumin", "quantity": 1, "unit": "tsp"},
      {"id": "%shakshuka:tomatoes%", "name": "Canned tomatoes", "catalog_key": "canned_tomatoes", "quantity": 400, "unit": "g"},
      {"id": "%shakshuka:egg%", "name": "Eggs", "catalog_key": "egg", "quantity": 4, "unit": "piece", "weight_per_piece_g": 44},
      {"id": "%shakshuka:parsley%", "name": "Parsley", "catalog_key": "parsley", "prep_note": "to serve"}
    ],
    "steps": [
      {"id": "%shakshuka:s1%", "name": "Make the sauce",
        "body": "Soften {ing:%shakshuka:onion%} and {ing:%shakshuka:pepper%} in oil. Add {ing:%shakshuka:garlic%} and {ing:%shakshuka:cumin%}, then {ing:%shakshuka:tomatoes%}. Simmer 10 minutes.",
        "timer_seconds": 600, "timer_label": "Simmer sauce"},
      {"id": "%shakshuka:s2%", "name": "Poach the eggs",
        "body": "Make four wells and crack in {ing:%shakshuka:egg%}. Cover and cook until the whites are set. Scatter {ing:%shakshuka:parsley%}.",
        "timer_seconds": 420, "timer_label": "Eggs", "tip": "Take the lid off once the whites set if you like runny yolks."}
    ]
  },
  {
    "id": "%soup%", "name": "Creamy tomato soup", "description": "A weeknight soup with grilled cheese energy.",
    "serves": 4, "total_minutes": 35, "prep_minutes": 10, "best_months": [9, 10, 11, 12, 1, 2, 3],
    "ingredients": [
      {"id": "%soup:onion%", "name": "Onion", "catalog_key": "onion", "quantity": 1, "unit": "piece", "weight_per_piece_g": 120, "prep_note": "chopped"},
      {"id": "%soup:garlic%", "name": "Garlic", "catalog_key": "garlic", "quantity": 2, "unit": "piece", "weight_per_piece_g": 5,
        "piece_noun_singular": "clove of garlic", "piece_noun_plural": "cloves of garlic"},
      {"id": "%soup:tomatoes%", "name": "Canned tomatoes", "catalog_key": "canned_tomatoes", "quantity": 800, "unit": "g"},
      {"id": "%soup:stock%", "name": "Vegetable stock", "catalog_key": "vegetable_stock", "quantity": 500, "unit": "ml"},
      {"id": "%soup:cream%", "name": "Heavy cream", "catalog_key": "heavy_cream", "quantity": 100, "unit": "ml"},
      {"id": "%soup:basil%", "name": "Basil", "catalog_key": "basil", "prep_note": "to serve"}
    ],
    "steps": [
      {"id": "%soup:s1%", "name": "Soften", "body": "Cook {ing:%soup:onion%} and {ing:%soup:garlic%} in a little butter until soft."},
      {"id": "%soup:s2%", "name": "Simmer", "body": "Add {ing:%soup:tomatoes%} and {ing:%soup:stock%}. Simmer 20 minutes.", "timer_seconds": 1200, "timer_label": "Simmer"},
      {"id": "%soup:s3%", "name": "Blend", "body": "Blend until smooth, stir in {ing:%soup:cream%} and top with {ing:%soup:basil%}."}
    ]
  },
  {
    "id": "%curry%", "name": "Chickpea and spinach coconut curry", "description": "Pantry-friendly, mild enough for kids.",
    "serves": 4, "total_minutes": 30, "prep_minutes": 10, "cuisine": "indian",
    "ingredients": [
      {"id": "%curry:onion%", "name": "Onion", "catalog_key": "onion", "quantity": 1, "unit": "piece", "weight_per_piece_g": 120, "prep_note": "diced"},
      {"id": "%curry:ginger%", "name": "Fresh ginger", "catalog_key": "ginger", "quantity": 15, "unit": "g", "prep_note": "grated"},
      {"id": "%curry:paste%", "name": "Curry paste", "catalog_key": "curry_paste", "quantity": 2, "unit": "tbsp"},
      {"id": "%curry:chickpeas%", "name": "Chickpeas", "catalog_key": "chickpeas", "quantity": 480, "unit": "g", "prep_note": "drained"},
      {"id": "%curry:coconut%", "name": "Coconut milk", "catalog_key": "coconut_milk", "quantity": 400, "unit": "ml"},
      {"id": "%curry:spinach%", "name": "Spinach", "catalog_key": "spinach", "quantity": 150, "unit": "g"},
      {"id": "%curry:rice%", "name": "Rice", "catalog_key": "rice", "quantity": 300, "unit": "g", "prep_note": "to serve"}
    ],
    "steps": [
      {"id": "%curry:s1%", "name": "Start the rice", "body": "Cook {ing:%curry:rice%} as the packet says.", "timer_seconds": 900, "timer_label": "Rice"},
      {"id": "%curry:s2%", "name": "Build the curry",
        "body": "Soften {ing:%curry:onion%} with {ing:%curry:ginger%}, stir in {ing:%curry:paste%} for a minute, then add {ing:%curry:chickpeas%} and {ing:%curry:coconut%}. Simmer 10 minutes.",
        "timer_seconds": 600, "timer_label": "Simmer curry"},
      {"id": "%curry:s3%", "name": "Wilt the spinach", "body": "Stir in {ing:%curry:spinach%} until it wilts."}
    ]
  }
  ]$json$::jsonb;
$$;
revoke all on function public._review_recipes() from public, anon, authenticated;

-- FR-004 – FR-006: makes one platform's demo family ("The Martins") when it's missing, and puts its
-- content back as new, dated from today in Paris. Runs nightly with the service role (scripts/
-- review-families.ts, which makes the accounts first). Never touches the accounts, their sessions or
-- their assistant grants. One transaction: a reviewer never sees half a reset.
create function public.reset_review_family(p_platform text, p_owner uuid, p_alex uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  ns text := 'review-' || p_platform || ':' || (select r.seed from public.review_seed r);
  fam uuid := public._demo_id(ns, 'family');
  camille uuid := public._demo_id(ns, 'camille');
  alex uuid := public._demo_id(ns, 'alex');
  lea uuid := public._demo_id(ns, 'lea');
  tz constant text := 'Europe/Paris';
  d date := (now() at time zone 'Europe/Paris')::date;
  wed date;
  fri date;
  call uuid := gen_random_uuid();
  rec jsonb;
begin
  if p_platform is null or p_platform !~ '^[a-z]{2,20}$' then
    raise exception 'invalid_platform' using errcode = '22023';
  end if;
  if not (public._is_review_user(p_owner) and public._is_review_user(p_alex)) or p_owner = p_alex then
    raise exception 'not_review_accounts' using errcode = '42501';
  end if;
  wed := d + ((3 - extract(dow from d)::int + 7) % 7);
  fri := d + ((5 - extract(dow from d)::int + 7) % 7);
  perform pg_advisory_xact_lock(hashtext('review-family:' || p_platform));

  -- The family and its three members, as new (a reviewer may have renamed, removed or left).
  -- A family a reviewer made of their own goes; elsewhere they're only taken out.
  delete from public.families where owner_id in (p_owner, p_alex) and id <> fam;
  delete from public.members where user_id in (p_owner, p_alex) and family_id <> fam;
  insert into public.families (id, name, owner_id, created_by)
    values (fam, 'The Martins', p_owner, p_owner)
    on conflict (id) do update set name = excluded.name, owner_id = excluded.owner_id, founders_joined_at = null, founders_left_at = null,
      founders_invite_dismissals = 0;
  insert into public.review_families (family_id, platform) values (fam, p_platform)
    on conflict (platform) do update set family_id = excluded.family_id;
  delete from public.members where family_id = fam and id not in (camille, alex, lea);
  delete from public.members where id in (camille, alex) and user_id is distinct from case id when camille then p_owner else p_alex end;
  insert into public.members (id, user_id, family_id, role, display_name, color, managed_by, language, onboarding_step, onboarding_completed_at, joined_at, created_by)
  values
    (camille, p_owner, fam, 'owner', 'Camille', 'honey', null, 'en', null, now(), now() - interval '60 days', p_owner),
    (alex, p_alex, fam, 'editor', 'Alex', 'sky', null, 'en', null, now(), now() - interval '59 days', p_owner),
    (lea, null, fam, 'editor', 'Léa', 'mint', camille, 'en', null, now(), now() - interval '59 days', p_owner)
  on conflict (id) do update set user_id = excluded.user_id, role = excluded.role, display_name = excluded.display_name, color = excluded.color,
    managed_by = excluded.managed_by, language = excluded.language, onboarding_step = null, onboarding_completed_at = coalesce(public.members.onboarding_completed_at, now()),
    checkin_email_opt_out = false;
  insert into public.family_settings (family_id, store_profile, units, created_by, updated_by)
    values (fam, 'us', 'imperial', p_owner, p_owner)
    on conflict (family_id) do update set store_profile = 'us', units = 'imperial', round_to_packs = true, keep_awake = true, has_scale = true, has_thermometer = true;
  insert into public.family_calendar_settings (family_id, home_time_zone, created_by, updated_by)
    values (fam, tz, p_owner, p_owner)
    on conflict (family_id) do update set home_time_zone = tz;

  -- Content out (rows that hang off these go with them).
  delete from public.activity where family_id = fam;
  delete from public.cook_sessions where family_id = fam;
  delete from public.grocery_items where family_id = fam;
  delete from public.recipes where family_id = fam;
  delete from public.events where family_id = fam;
  delete from public.reminders where family_id = fam;
  delete from public.feature_usage_days where family_id = fam;
  -- And what a reviewer may have left for the next one: links, invites, their own settings.
  delete from public.grocery_share_links where family_id = fam;
  delete from public.event_share_links where family_id = fam;
  delete from public.invites where family_id = fam;
  delete from public.family_ingredients where family_id = fam;
  delete from public.grocery_recipes where family_id = fam;
  delete from public.member_recipe_settings where family_id = fam;
  delete from public.member_calendar_settings where family_id = fam;

  -- Recipes: the example pasta (saved by Camille) and seven more (Alex saved the tacos through ChatGPT).
  perform public._seed_recipe(fam, ns, p_owner, 'app', public._example_recipe());
  for rec in select * from jsonb_array_elements(public._review_recipes()) loop
    perform public._seed_recipe(fam, ns, case when rec ->> 'id' = '%tacos%' then p_alex else p_owner end,
      case when rec ->> 'id' = '%tacos%' then 'chatgpt' else 'app' end, rec);
  end loop;

  -- Groceries: 15 across the aisles, 3 ticked; the last three added by Alex through ChatGPT.
  insert into public.grocery_items (id, family_id, name, catalog_key, quantity, unit, checked, checked_by, checked_at, created_by, updated_by, source, created_at)
  select public._demo_id(ns, 'grocery:' || g.k), fam, g.name, g.k, g.q, g.u::public.unit, g.done,
    case when g.done then p_owner end, case when g.done then now() - interval '1 hour' end,
    case when g.ai then p_alex else p_owner end, case when g.ai then p_alex else p_owner end,
    case when g.ai then 'chatgpt' else 'app' end, now() - (g.n || ' minutes')::interval
  from (values
    (1, 'milk', 'Milk', 2, 'l', false, false), (2, 'egg', 'Eggs', 12, 'piece', false, false), (3, 'butter', 'Butter', 250, 'g', true, false),
    (4, 'yogurt', 'Yogurt', 500, 'g', false, false), (5, 'banana', 'Bananas', 6, 'piece', false, false), (6, 'apple', 'Apples', 4, 'piece', true, false),
    (7, 'tomato', 'Tomatoes', 500, 'g', false, false), (8, 'carrot', 'Carrots', 1, 'kg', false, false), (9, 'sourdough', 'Sourdough loaf', 1, 'piece', true, false),
    (10, 'pasta', 'Pasta', 500, 'g', false, false), (11, 'coffee', 'Coffee', 250, 'g', false, false), (12, 'olive_oil', 'Olive oil', 1, 'l', false, false),
    (13, 'chicken_thigh', 'Chicken thighs', 8, 'piece', false, true), (14, 'lime', 'Limes', 4, 'piece', false, true), (15, 'cheddar', 'Cheddar', 200, 'g', false, true)
  ) as g (n, k, name, q, u, done, ai);

  -- Calendar: 12 plans over the next two weeks. Léa (no app) is taken by Camille or Alex. The surprise
  -- is kept from Alex: only someone with the app can have one kept from them (spec 043).
  insert into public.events (id, family_id, title, category, location, notes, starts_on, ends_on, time_type, slots, start_time, end_time,
    recurrence, responsible_member_id, visibility, created_by, updated_by, source)
  select public._demo_id(ns, 'event:' || e.k), fam, e.title, e.category, e.location, e.notes, d + e.day, d + e.day + e.days, e.time_type, e.slots,
    e.start_time, e.end_time, e.recurrence::jsonb, e.responsible, e.visibility, e.author, e.author, e.src
  from (values
    ('swim', 'Swimming', 'sport', 'City pool', E'Bring:\n- [ ] Goggles\n- [ ] Towel', wed - d, 0, 'slot', array['afternoon'], null, null,
      '{"freq":"weekly","ends":{"type":"never"}}', camille, 'family', p_owner, 'app'),
    ('teacher', 'Parent-teacher meeting', 'school', 'Jules Ferry school', null, 1, 0, 'custom', array[]::text[], '17:30', '18:15', null, null, 'family', p_owner, 'app'),
    ('dentist', 'Dentist', 'health', 'Rue Oberkampf 12', 'Ask about the crown', 2, 0, 'custom', array[]::text[], '14:30', '15:30', null, null, 'private', p_alex, 'app'),
    ('market', 'Farmers'' market', 'home', 'Place d''Aligre', 'Get eggs and flowers', 3, 0, 'slot', array['morning'], null, null, null, null, 'family', p_alex, 'chatgpt'),
    ('yoga', 'Yoga', 'sport', 'Studio Lumière', null, 4, 0, 'slot', array['early_morning'], null, null, null, null, 'family', p_owner, 'app'),
    ('dinner', 'Dinner with the Nguyens', 'social', 'Their place', 'We bring dessert', 5, 0, 'slot', array['evening'], null, null, null, null, 'family', p_owner, 'app'),
    ('piano', 'Piano lesson', 'school', 'Music school', null, 6, 0, 'custom', array[]::text[], '16:00', '17:00', null, alex, 'family', p_alex, 'app'),
    ('plumber', 'Plumber visit', 'home', null, 'Kitchen sink', 7, 0, 'custom', array[]::text[], '09:00', '11:00', null, null, 'family', p_alex, 'app'),
    ('play', 'School play', 'school', 'Jules Ferry school', null, 8, 0, 'custom', array[]::text[], '18:00', '19:00', null, camille, 'family', p_owner, 'app'),
    ('party', 'Alex''s surprise birthday dinner', 'birthday', 'Chez Janou', E'Table for 6 at 20:00\n- [ ] Cake\n- [ ] Card from Léa', 9, 0, 'slot', array['evening'], null, null, null, null, 'surprise', p_owner, 'app'),
    ('offsite', 'Work offsite', 'work', 'Lyon', null, 10, 0, 'all_day', array[]::text[], null, null, null, null, 'family', p_owner, 'app'),
    ('coast', 'Weekend at the coast', 'travel', 'Étretat', 'Train at 08:12', 11, 1, 'all_day', array[]::text[], null, null, null, camille, 'family', p_owner, 'app')
  ) as e (k, title, category, location, notes, day, days, time_type, slots, start_time, end_time, recurrence, responsible, visibility, author, src);

  insert into public.event_members (family_id, event_id, who, member_id, created_by, updated_by)
  select fam, public._demo_id(ns, 'event:' || m.k), m.who, m.member, p_owner, p_owner
  from (values
    ('swim', 'member', lea), ('teacher', 'member', camille), ('teacher', 'member', alex), ('dentist', 'member', alex),
    ('market', 'everyone', null), ('yoga', 'member', camille), ('dinner', 'everyone', null), ('piano', 'member', lea),
    ('plumber', 'member', alex), ('play', 'member', lea), ('play', 'member', alex), ('party', 'everyone', null),
    ('offsite', 'member', camille), ('coast', 'everyone', null)
  ) as m (k, who, member);

  insert into public.event_surprise (family_id, event_id, hidden_from, cover_title, cover_note, created_by, updated_by)
  values (fam, public._demo_id(ns, 'event:party'), array[alex], 'Dinner out', 'Table at Chez Janou at 20:00.', p_owner, p_owner);

  -- Reminders: 6, one overdue and one every Friday.
  insert into public.reminders (id, family_id, title, notes, assignee_id, due_at, has_time, repeat_rule, repeat_from, next_due_at, rollover,
    created_by, updated_by, source)
  select public._demo_id(ns, 'reminder:' || r.k), fam, r.title, r.notes, r.assignee,
    (r.day + r.at)::timestamp at time zone tz, r.has_time, r.rule::jsonb, case when r.rule is not null then r.day end,
    case when r.rule is not null then ((r.day + 7) + r.at)::timestamp at time zone tz end, r.rollover, r.author, r.author, r.src
  from (values
    ('babysitter', 'Pay the babysitter', 'Transfer before 18:00.', camille, fri, time '00:00', false, '{"freq":"weekly","ends":{"type":"never"}}', 'day', p_owner, 'app'),
    ('insurance', 'Renew the car insurance', null, alex, d - 2, time '00:00', false, null, 'day', p_alex, 'app'),
    ('plants', 'Water the plants', E'- [ ] Fern\n- [x] Basil', null, d, time '00:00', false, null, 'day', p_owner, 'app'),
    ('flu', 'Book Léa''s flu shot', null, camille, d + 1, time '09:00', true, null, 'hour', p_alex, 'chatgpt'),
    ('library', 'Return the library books', null, camille, d + 3, time '00:00', false, null, 'day', p_owner, 'app'),
    ('grandma', 'Call Grandma', null, alex, d + 5, time '18:00', true, null, 'hour', p_owner, 'app')
  ) as r (k, title, notes, assignee, day, at, has_time, rule, rollover, author, src);

  -- The activity feed: what Alex asked ChatGPT for this morning (spec 026's assistant entries).
  insert into public.activity (family_id, actor_id, source, action, target_kind, target_id, payload, created_at)
  select fam, p_alex, 'chatgpt', 'insert', 'grocery_items', g.id,
    jsonb_build_object('call_id', call, 'tool', 'add_groceries', 'name', g.name, 'after_hash', public._row_fingerprint(to_jsonb(g))),
    now() - interval '3 hours'
  from public.grocery_items g where g.family_id = fam and g.source = 'chatgpt';
  insert into public.activity (family_id, actor_id, source, action, target_kind, target_id, payload, created_at)
  select fam, p_alex, 'chatgpt', 'insert', 'recipes', r.id,
    jsonb_build_object('call_id', gen_random_uuid(), 'tool', 'create_recipe', 'recipe_id', r.id, 'name', r.name, 'after_hash', public._row_fingerprint(to_jsonb(r))),
    now() - interval '1 day'
  from public.recipes r where r.family_id = fam and r.source = 'chatgpt';
  insert into public.activity (family_id, actor_id, source, action, target_kind, target_id, payload, created_at)
  select fam, p_alex, 'chatgpt', 'insert', 'events', e.id,
    jsonb_build_object('call_id', gen_random_uuid(), 'tool', 'create_event', 'event_id', e.id, 'name', e.title, 'after_hash', public._row_fingerprint(to_jsonb(e))),
    now() - interval '2 hours'
  from public.events e where e.family_id = fam and e.source = 'chatgpt';
  insert into public.activity (family_id, actor_id, source, action, target_kind, target_id, payload, created_at)
  select fam, p_alex, 'chatgpt', 'insert', 'reminders', r.id,
    jsonb_build_object('call_id', gen_random_uuid(), 'tool', 'create_reminder', 'name', r.title, 'after_hash', public._row_fingerprint(to_jsonb(r))),
    now() - interval '90 minutes'
  from public.reminders r where r.family_id = fam and r.source = 'chatgpt';
  return fam;
end;
$$;
revoke all on function public.reset_review_family(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.reset_review_family(text, uuid, uuid) to service_role;
