-- Spec 115 on dev: another family with a public recipe list and a public wish list, to find, follow,
-- save from and lose with one account. Your own lists go public from their share sheet; this script
-- makes the other family's. Run in the SQL editor (Supabase Studio) as postgres, one numbered part at a time.

-- 1. "The Martin cocon", with two public lists. A third has two recipes only, so it must never show
--    in Lists to follow (FR-007).
do $$
declare
  maker uuid := '11500000-0000-4000-8000-00000000000a';
  fam uuid := '11500000-0000-4000-8000-000000000001';
  baking uuid := '11500000-0000-4000-8000-0000000000c1';
  wishes uuid := '11500000-0000-4000-8000-0000000000c2';
  small uuid := '11500000-0000-4000-8000-0000000000c3';
  n int;
  x record;
begin
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', maker, 'authenticated', 'authenticated', 'spec-115-maker@example.com', now(), '{}', '{}', now(), now());
  insert into public.families (id, name, owner_id, created_by) values (fam, 'Never shown surname', maker, maker);
  insert into public.members (user_id, family_id, role, display_name, color, joined_at, created_by) values (maker, fam, 'owner', 'Never shown name', 'honey', now(), maker);
  insert into public.lists (id, family_id, type, name, visibility, created_by, public, public_name, public_about, public_at, settings) values
    (baking, fam, 'recipe', 'Our Christmas baking', 'family', maker, true, 'The Martin cocon', 'What we bake from the first of December.', now(), '{}'),
    (wishes, fam, 'gift', 'Baby''s first months', 'family', maker, true, 'The Martin cocon', null, now(), '{"gift_mode": false}'),
    (small, fam, 'recipe', 'Two recipes only', 'family', maker, true, 'The Martin cocon', null, now(), '{}');
  n := 0;
  for x in select * from (values
    ('Gingerbread biscuits', 'Crisp at the edges, soft inside.', 6, 45, 'Flour', 350, 'g', 'Mix {ing} with the spices, rest, cut and bake at {temp:180}.'),
    ('Spiced plum cake', null, 8, 70, 'Plums', 6, 'piece', 'Halve {ing} and press into the batter. Bake at {temp:170}.'),
    ('Orange shortbread', null, 4, 40, 'Butter', 200, 'g', 'Rub {ing} into the flour and sugar, chill, then bake at {temp:160}.'),
    ('Chestnut soup', 'For the evening after all that baking.', 4, 35, 'Chestnuts', 400, 'g', 'Simmer {ing} in stock, then blend.')
  ) as v (name, description, serves, minutes, ingredient, quantity, unit, step) loop
    n := n + 1;
    insert into public.recipes (id, family_id, name, description, serves, total_minutes, source_text, created_by)
    values (('11500000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, fam, x.name, x.description, x.serves, x.minutes, 'Grandma''s notebook', maker);
    insert into public.recipe_ingredients (id, family_id, recipe_id, position, name, quantity, unit)
    values (('11500000-0000-4000-8000-0000000002' || lpad(n::text, 2, '0'))::uuid, fam, ('11500000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, 0, x.ingredient, x.quantity, x.unit::public.unit);
    insert into public.recipe_steps (family_id, recipe_id, position, body, timer_seconds)
    values (fam, ('11500000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, 0, replace(x.step, '{ing}', '{ing:11500000-0000-4000-8000-0000000002' || lpad(n::text, 2, '0') || '}'), 600);
    insert into public.list_recipes (family_id, list_id, recipe_id)
    values (fam, baking, ('11500000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid);
    if n <= 2 then
      insert into public.list_recipes (family_id, list_id, recipe_id) values (fam, small, ('11500000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid);
    end if;
  end loop;
  -- The note never shows to other families.
  insert into public.gifts (family_id, list_id, name, price_cents, currency, shop_url, shop_name, tags, note, created_by) values
    (fam, wishes, 'Folding high chair', 8900, 'EUR', 'https://example.com/chair', 'Example shop', '{Kitchen}', 'NEVER SHOWN: ask Aunt Jo', maker),
    (fam, wishes, 'Muslin squares, pack of 6', 1800, 'EUR', null, null, '{Bedroom}', '', maker),
    (fam, wishes, 'Night light', 2450, 'EUR', null, null, '{Bedroom}', '', maker),
    (fam, wishes, 'Carrier', 12000, 'EUR', null, null, '{Outings}', '', maker);
  -- The link every public list has: what Share on a followed recipe sends.
  perform public._public_list_link(l.id) from public.lists l where l.family_id = fam and l.public;
end;
$$;

-- 2. After following "Our Christmas baking": its maker renames a recipe, adds one and takes one out.
--    Up to 50 followers get it at once: "Best gingerbread" and "Mulled apple juice" are there, "Chestnut soup" is gone.
update public.recipes set name = 'Best gingerbread' where id = '11500000-0000-4000-8000-000000000101';
insert into public.recipes (id, family_id, name, serves, total_minutes, created_by)
values ('11500000-0000-4000-8000-000000000105', '11500000-0000-4000-8000-000000000001', 'Mulled apple juice', 4, 20, '11500000-0000-4000-8000-00000000000a');
insert into public.list_recipes (family_id, list_id, recipe_id)
values ('11500000-0000-4000-8000-000000000001', '11500000-0000-4000-8000-0000000000c1', '11500000-0000-4000-8000-000000000105');
delete from public.list_recipes where list_id = '11500000-0000-4000-8000-0000000000c1' and recipe_id = '11500000-0000-4000-8000-000000000104';

-- 3. The maker stops sharing both. Your copies stay, as your own ("… isn't shared any more").
update public.lists set public = false, public_at = null where family_id = '11500000-0000-4000-8000-000000000001';

-- 4. What your family has from others: followed recipes, and the ones you saved.
select r.name, r.followed_maker, r.followed_from is not null as followed, r.saved_from is not null as saved
from public.recipes r where (r.followed_from is not null or r.saved_from is not null) and r.deleted_at is null order by r.name;

-- 5. Put everything back: the other family goes, with its lists and recipes. (Lists you followed stay
--    as your own; unfollow or delete them in the app.)
delete from public.families where id = '11500000-0000-4000-8000-000000000001';
delete from auth.users where id = '11500000-0000-4000-8000-00000000000a';
