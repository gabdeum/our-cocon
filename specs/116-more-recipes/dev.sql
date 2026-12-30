-- Spec 116 on dev: run part 1 of specs/115-public-lists/dev.sql first ("The Martin cocon" and its
-- public recipe list). Its ingredients were written by hand, so they lack the catalog match the app
-- and assistants save with a recipe, the one that lets "beurre" find "Butter". This adds it.
-- Run in the SQL editor (Supabase Studio) as postgres.
update public.recipe_ingredients i set catalog_key = c.ingredient_key
from public.catalog_names c
where i.family_id = '11500000-0000-4000-8000-000000000001' and c.lang = 'en'
  and c.name_norm in (lower(i.name), rtrim(lower(i.name), 's')) and i.catalog_key is null;

-- What a search can find: never "Two recipes only", nor a recipe outside a public list.
select name, words from public.public_recipe_index order by name;
