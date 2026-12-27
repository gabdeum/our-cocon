-- Spec 023 FR-007: an assistant can give a recipe its photo from an image address (create_recipe and
-- update_recipe), as spec 113 FR-008 does for wish lists. The file goes to the recipe's own folder,
-- like the app's (spec 014), and the table's check (below) keeps `photo_path` in that folder. A photo it
-- replaces stays stored, so Undo can bring it back: assistants never remove or overwrite a file.
grant insert (photo_path), update (photo_path) on public.recipes to cocon_assistant;

-- 032-later L64: a photo is exactly <family>/<recipe>/<uuid>.jpg or .webp, the shape the app and the
-- schemas read, not anything that starts so ("<family>/<recipe>/../x"). `not valid`: rows from before
-- aren't read again; every new or changed row is checked.
alter table public.recipes drop constraint recipes_photo_own_folder;
alter table public.recipes add constraint recipes_photo_own_folder check (
  photo_path is null or photo_path ~ ('^' || family_id::text || '/' || id::text || '/[0-9a-f-]{36}\.(jpg|webp)$')) not valid;
alter table public.recipe_steps drop constraint recipe_steps_photo_own_folder;
alter table public.recipe_steps add constraint recipe_steps_photo_own_folder check (
  photo_path is null or photo_path ~ ('^' || family_id::text || '/' || recipe_id::text || '/[0-9a-f-]{36}\.(jpg|webp)$')) not valid;

grant execute on function public._recipe_folder_deleted(text), public.my_family_writable() to cocon_assistant;
create policy "assistants read their family's recipe photos" on storage.objects for select to cocon_assistant using (
  bucket_id = 'recipe-photos' and public.ai_allowed('recipes_edit')
  and name ~ ('^' || public.my_family_id()::text || '/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$'));
create policy "assistants add their family's recipe photos" on storage.objects for insert to cocon_assistant with check (
  bucket_id = 'recipe-photos' and public.ai_allowed('recipes_edit')
  and name ~ ('^' || public.my_family_id()::text || '/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$')
  and not public._recipe_folder_deleted(name) and public.my_family_writable());

-- As spec 111 left it, except that a photo may also be fetched for a recipe: with Lists off and
-- recipes on, an assistant still can't read shop pages, but can fetch a recipe's picture.
create or replace function public.gift_preview_call(p_photo boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c public.gift_preview_calls;
begin
  if me is null or public.my_family_id() is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if not (public.ai_allowed('lists') or (coalesce(p_photo, false) and public.ai_allowed('recipes_edit'))) then
    raise exception 'lists' using errcode = '42501', hint = 'ai_not_allowed';
  end if;
  insert into public.gift_preview_calls (user_id) values (me) on conflict (user_id) do nothing;
  select * into c from public.gift_preview_calls x where x.user_id = me for update;
  if c.window_start <= now() - interval '1 hour' then
    update public.gift_preview_calls x set window_start = now(), pages = 0, photos = 0 where x.user_id = me;
    c.pages := 0;
    c.photos := 0;
  end if;
  if (case when p_photo then c.photos else c.pages end) >= 30 then
    return false;
  end if;
  update public.gift_preview_calls x
  set pages = c.pages + (case when p_photo then 0 else 1 end), photos = c.photos + (case when p_photo then 1 else 0 end)
  where x.user_id = me;
  return true;
end;
$$;
