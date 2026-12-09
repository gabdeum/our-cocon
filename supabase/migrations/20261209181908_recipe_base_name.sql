-- Spec 017 (2026-12-09): the base recipe's name among the versions. Null reads "Classic" in the
-- app's language; a family can name it ("Original", "Grandma's").
alter table public.recipes add column base_name text;
alter table public.recipes add constraint recipes_base_name_length check (base_name is null or char_length(btrim(base_name)) between 1 and 40);
-- Assistants name it too (MCP create_recipe and update_recipe), like the recipe's other details.
grant insert (base_name), update (base_name) on public.recipes to cocon_assistant;

-- The share page (spec 019) shows the name with the versions, so only when the link has them.
create or replace function public.shared_recipe(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  base jsonb := public._shared_recipe_base(p_token);
  r public.recipes;
  link public.share_links;
begin
  if base is null then
    return null;
  end if;
  select s.* into link from public.share_links s where s.token = p_token;
  select x.* into r from public.recipes x where x.id = link.recipe_id;
  -- Who made it and how only when there's no source to show instead.
  return jsonb_set(base, '{recipe}', (base -> 'recipe') || case
    when nullif(btrim(r.source_text), '') is not null then jsonb_build_object('source_text', r.source_text, 'source', r.source)
    else jsonb_build_object(
      'source_text', null,
      'source', r.source,
      'author_name', (select m.display_name from public.members m where m.user_id = r.created_by and m.family_id = r.family_id))
  end || jsonb_build_object('base_name', case when link.include_variants then r.base_name end));
end;
$$;
revoke execute on function public.shared_recipe(text) from public, anon, authenticated;
grant execute on function public.shared_recipe(text) to service_role;
