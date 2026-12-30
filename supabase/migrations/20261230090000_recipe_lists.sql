-- Spec 114: recipe lists, a fourth kind of list, always for the whole family. `list_recipes` says
-- which recipes are in one: the list never owns a recipe, so deleting either never deletes the other.
-- A recipe in Recently deleted keeps its rows here, hidden, so restoring it brings it back to its
-- lists (FR-001). `auto_add` lists take every new recipe, whatever made it (FR-006). A list's link
-- opens its recipes with the fields a recipe's own link gives, checked on every read (FR-012).
-- Assistants read and change them with the Lists switch (FR-013, spec 111).

alter table public.lists drop constraint lists_type_check;
alter table public.lists add constraint lists_type_check check (type in ('classic', 'gift', 'movie', 'recipe'));
alter table public.lists add constraint lists_recipe_family check (type <> 'recipe' or visibility = 'family');
alter table public.lists add column auto_add boolean not null default false;
alter table public.lists add constraint lists_auto_add_recipes check (not auto_add or type = 'recipe');
grant insert (auto_add), update (auto_add) on public.lists to authenticated;
grant select (auto_add), insert (auto_add) on public.lists to cocon_assistant;

create table public.list_recipes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  list_id uuid not null,
  recipe_id uuid not null,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'app',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (list_id, recipe_id),
  -- SC-003: a list and a recipe of the same family.
  foreign key (list_id, family_id) references public.lists (id, family_id) on delete cascade,
  foreign key (recipe_id, family_id) references public.recipes (id, family_id) on delete cascade
);
create index list_recipes_recipe on public.list_recipes (recipe_id);

-- Not `live`: choosing 200 recipes is one change, sent once per list by `_list_recipes_changed`.
select public._family_table('public.list_recipes', live => false);
create trigger list_recipes_read_only before delete on public.list_recipes
  for each row execute function public._refuse_read_only_delete();
-- Nothing in a row changes: a recipe is in a list or it isn't.
revoke update on public.list_recipes from authenticated;
drop policy "members change their family's rows" on public.list_recipes;
grant select, delete on public.list_recipes to cocon_assistant;
grant insert (family_id, list_id, recipe_id) on public.list_recipes to cocon_assistant;
create policy "assistants read what's in their family's recipe lists" on public.list_recipes for select to cocon_assistant
  using (family_id = public.my_family_id() and public.ai_allowed('lists'));
create policy "assistants add recipes to their family's lists" on public.list_recipes for insert to cocon_assistant
  with check (family_id = public.my_family_id() and public.ai_allowed('lists'));
create policy "assistants take recipes out of their family's lists" on public.list_recipes for delete to cocon_assistant
  using (family_id = public.my_family_id() and public.ai_allowed('lists'));

create function public._recipe_on_recipe_list() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.lists l where l.id = new.list_id and l.type = 'recipe' and l.deleted_at is null) then
    raise exception 'not_a_recipe_list' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger list_recipes_on_recipe_list before insert on public.list_recipes
  for each row execute function public._recipe_on_recipe_list();

-- After each change: at most 500 in a list (the list's row is locked, so two people adding at once
-- are counted one after the other), one live message per list, and its shared page told.
create function public._list_recipes_changed() returns trigger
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
    perform realtime.send(
      jsonb_strip_nulls(jsonb_build_object('table', 'list_recipes', 'op', lower(tg_op), 'id', c.list_id, 'by', auth.uid(),
        'source', case when auth.uid() is not null then public._request_source() end)),
      'change', 'family:' || c.family_id, true);
    perform public._list_share_ping_list(c.list_id);
  end loop;
  return null;
end;
$$;
create trigger list_recipes_added after insert on public.list_recipes
  referencing new table as changed for each statement execute function public._list_recipes_changed();
create trigger list_recipes_removed after delete on public.list_recipes
  referencing old table as changed for each statement execute function public._list_recipes_changed();

-- FR-006: a new recipe joins every `auto_add` list with room, whoever made it: with an assistant's
-- Lists switch off too, and without an activity entry of its own (it's part of making the recipe).
-- Only inserts: editing, restoring or turning the switch on adds nothing.
create function public._recipe_joins_lists() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lid uuid;
begin
  if new.deleted_at is not null then
    return null;
  end if;
  for lid in
    select l.id from public.lists l
    where l.family_id = new.family_id and l.type = 'recipe' and l.auto_add and l.deleted_at is null
    order by l.id for no key update
  loop
    if (select count(*) from public.list_recipes i where i.list_id = lid) < 500 then
      perform set_config('cocon.auto_add', 'on', true);
      insert into public.list_recipes (family_id, list_id, recipe_id) values (new.family_id, lid, new.id) on conflict do nothing;
      perform set_config('cocon.auto_add', 'off', true);
    end if;
  end loop;
  return null;
end;
$$;
create trigger recipes_join_lists after insert on public.recipes
  for each row execute function public._recipe_joins_lists();

-- FR-005: Create list, its recipes and the switch in one call. Runs as the caller: RLS decides.
create function public.create_recipe_list(p_name text, p_recipes uuid[], p_auto_add boolean) returns uuid
language plpgsql set search_path = '' as $$
declare
  new_id uuid;
begin
  if cardinality(p_recipes) > 500 then
    raise exception 'list_full' using errcode = 'P0001';
  end if;
  insert into public.lists (family_id, type, name, auto_add)
    values (public.my_family_id(), 'recipe', p_name, coalesce(p_auto_add, false)) returning id into new_id;
  insert into public.list_recipes (family_id, list_id, recipe_id)
    select r.family_id, new_id, r.id from public.recipes r where r.id = any (p_recipes) and r.deleted_at is null;
  return new_id;
end;
$$;

-- FR-007, FR-009: what was ticked and unticked. Only the difference, so a recipe that joined
-- meanwhile (someone else's, or `auto_add`) stays. Returns how many rows changed.
create function public.change_list_recipes(p_list uuid, p_add uuid[], p_remove uuid[]) returns integer
language plpgsql set search_path = '' as $$
declare
  added integer;
  removed integer;
begin
  if not exists (select 1 from public.lists l where l.id = p_list and l.type = 'recipe' and l.deleted_at is null) then
    raise exception 'list_not_found' using errcode = 'P0002';
  end if;
  if cardinality(p_add) > 500 or cardinality(p_remove) > 500 then
    raise exception 'list_full' using errcode = 'P0001';
  end if;
  delete from public.list_recipes i where i.list_id = p_list and i.recipe_id = any (p_remove);
  get diagnostics removed = row_count;
  insert into public.list_recipes (family_id, list_id, recipe_id)
    select r.family_id, p_list, r.id from public.recipes r where r.id = any (p_add) and r.deleted_at is null
    on conflict (list_id, recipe_id) do nothing;
  get diagnostics added = row_count;
  return added + removed;
end;
$$;
grant execute on function public.create_recipe_list(text, uuid[], boolean), public.change_list_recipes(uuid, uuid[], uuid[])
  to authenticated, cocon_assistant;

-- --- Assistants: permission, activity and Undo (FR-013) --------------------------------------------

create trigger a_ai_permission before insert or update or delete on public.list_recipes
  for each row execute function public._check_ai_permission();
create trigger list_recipes_log_assistant after insert or update or delete on public.list_recipes
  for each row execute function public._log_assistant_write();

-- As spec 111 left it, plus `list_recipes`.
CREATE OR REPLACE FUNCTION public._check_ai_permission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ignored text[] := array['updated_at', 'updated_by', 'deleted_at', 'deleted_by'];
  edited boolean;
begin
  -- Spec 114: what `auto_add` puts in a list comes with the recipe, whatever the Lists switch says.
  if auth.jwt() ->> 'client_id' is null or tg_table_name = 'list_recipes' and coalesce(current_setting('cocon.auto_add', true), '') = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_table_name in ('grocery_items', 'grocery_recipes') then
    if not public.ai_allowed('groceries') then
      raise exception 'groceries' using errcode = '42501', hint = 'ai_not_allowed';
    end if;
  elsif tg_table_name in ('events', 'event_members', 'event_exceptions', 'event_surprise') then
    if not public.ai_allowed('events') then
      raise exception 'events' using errcode = '42501', hint = 'ai_not_allowed';
    end if;
  elsif tg_table_name in ('reminders', 'reminder_occurrences') then
    if not public.ai_allowed('reminders') then
      raise exception 'reminders' using errcode = '42501', hint = 'ai_not_allowed';
    end if;
  elsif tg_table_name in ('lists', 'gifts', 'list_titles', 'title_watches', 'list_recipes') then
    if not public.ai_allowed('lists') then
      raise exception 'lists' using errcode = '42501', hint = 'ai_not_allowed';
    end if;
  elsif tg_table_name = 'recipes' and tg_op = 'UPDATE' then
    if new.deleted_at is distinct from old.deleted_at and not public.ai_allowed('recipes_delete') then
      raise exception 'recipes_delete' using errcode = '42501', hint = 'ai_not_allowed';
    end if;
    -- A recipe's updated_at, touched when its rows change, is part of that change, not an edit.
    edited := (to_jsonb(new) - ignored) <> (to_jsonb(old) - ignored);
    if edited and not public.ai_allowed('recipes_edit') then
      raise exception 'recipes_edit' using errcode = '42501', hint = 'ai_not_allowed';
    end if;
  elsif not public.ai_allowed('recipes_edit') then
    raise exception 'recipes_edit' using errcode = '42501', hint = 'ai_not_allowed';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$function$
;

-- As spec 111 left it, plus `list_recipes`, named after its recipe.
CREATE OR REPLACE FUNCTION public._log_assistant_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  was jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  headers jsonb;
  call_id text;
  tool text;
  payload jsonb;
  event_id uuid;
  secret boolean;
  list_id uuid;
  list_name text;
  private_list boolean;
  watched_title text;
  listed_recipe text;
begin
  -- Spec 092: what deleting an account changes on its way (leaving events, nulled authors) isn't a
  -- write of theirs to log, and their account is already gone, so the log can't name them.
  if public._leaving() then
    return null;
  end if;
  if tg_op = 'UPDATE' and (r - 'updated_at' - 'updated_by') = (was - 'updated_at' - 'updated_by') then
    return null;
  end if;
  -- Spec 114: a recipe joining `auto_add` lists is part of making it, not a change of its own.
  if tg_table_name = 'list_recipes' and coalesce(current_setting('cocon.auto_add', true), '') = 'on' then
    return null;
  end if;
  if auth.jwt() ->> 'client_id' is null then
    if auth.uid() is not null then
      perform public._log_app_write(tg_op, tg_table_name, r, was);
    end if;
    return null;
  end if;
  begin
    headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    headers := null;
  end;
  call_id := headers ->> 'x-cocon-call';
  tool := headers ->> 'x-cocon-tool';
  -- The labels come from whoever holds the token, which can call the API directly. A call id only
  -- groups rows of one fresh call by this person and assistant, never undone: otherwise the row is
  -- an entry of its own, so nobody can hide a write in an undone or week-old entry, or another's.
  if call_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and exists (
    select 1 from public.activity a
    where a.family_id = (r ->> 'family_id')::uuid
      and (a.target_id = call_id::uuid and a.action in ('undo', 'restore')
        or public._activity_key(a.payload, a.id) = call_id::uuid
          and (a.actor_id is distinct from auth.uid() or a.source <> public._request_source() or a.created_at < now() - interval '10 minutes'))
  ) then
    call_id := null;
  end if;
  if tg_table_name in ('events', 'event_members', 'event_exceptions', 'event_surprise') then
    event_id := coalesce(r ->> 'event_id', r ->> 'id')::uuid;
    secret := case when tg_table_name = 'events' then r ->> 'visibility' <> 'family' or was ->> 'visibility' <> 'family'
      else coalesce((select e.visibility <> 'family' from public.events e where e.id = event_id), true) end;
  end if;
  if tg_table_name = 'lists' then
    list_id := (r ->> 'id')::uuid;
    list_name := r ->> 'name';
    private_list := r ->> 'visibility' <> 'family' or coalesce(was ->> 'visibility' <> 'family', false);
  elsif tg_table_name in ('gifts', 'list_titles', 'list_recipes') then
    list_id := (r ->> 'list_id')::uuid;
    select l.name, l.visibility <> 'family' into list_name, private_list from public.lists l where l.id = list_id;
    private_list := coalesce(private_list, true);
    if tg_table_name = 'list_recipes' then
      select x.name into listed_recipe from public.recipes x where x.id = (r ->> 'recipe_id')::uuid;
    end if;
  elsif tg_table_name = 'title_watches' then
    select t.title into watched_title from public.list_titles t
    where t.family_id = (r ->> 'family_id')::uuid and t.tmdb_id = (r ->> 'tmdb_id')::integer and t.kind = r ->> 'kind'
    order by t.deleted_at nulls first, t.created_at limit 1;
  end if;
  -- One entry never mixes rows people read under different rules (a private event's with a family
  -- event's, an event's with a recipe's, or two lists'), so nobody undoes a part they can't see.
  if call_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and exists (
    select 1 from public.activity a
    where a.family_id = (r ->> 'family_id')::uuid and public._activity_key(a.payload, a.id) = call_id::uuid
      and ((a.payload ? 'event_id') <> (event_id is not null) or coalesce((a.payload ->> 'secret')::boolean, false) <> coalesce(secret, false)
        or (a.payload ->> 'list_id') is distinct from list_id::text
        or (a.target_kind = 'title_watches') <> (tg_table_name = 'title_watches'))
  ) then
    call_id := null;
  end if;
  -- Empty labels are left out; `before` keeps its empty fields (Undo puts them back too).
  select coalesce(jsonb_object_agg(k, v), '{}') into payload
  from jsonb_each(jsonb_build_object(
    'recipe_id', coalesce(r ->> 'recipe_id', case when tg_table_name = 'recipes' then r ->> 'id' end),
    'event_id', event_id,
    'reminder_id', case when tg_table_name = 'reminders' then r ->> 'id' when tg_table_name = 'reminder_occurrences' then r ->> 'reminder_id' end,
    'list_id', list_id,
    'list_name', list_name,
    'private_list', case when private_list then true end,
    'tmdb_id', case when tg_table_name = 'title_watches' then r -> 'tmdb_id' end,
    'title_kind', case when tg_table_name = 'title_watches' then r ->> 'kind' end,
    'secret', case when secret then true end,
    'call_id', case when call_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then call_id end,
    'tool', case when tool ~ '^[a-z][a-z_]{0,39}$' then tool end,
    'name', case when tg_table_name in ('recipes', 'grocery_items', 'gifts') then r ->> 'name'
      when tg_table_name in ('events', 'reminders', 'list_titles') then r ->> 'title'
      when tg_table_name = 'title_watches' then watched_title
      when tg_table_name = 'list_recipes' then listed_recipe end,
    'after_hash', case when tg_op <> 'DELETE' then public._row_fingerprint(r) end,
    -- Going to Recently deleted: what makes an entry a delete (Restore), not its label.
    'deleted', case when tg_table_name in ('recipes', 'events', 'reminders', 'lists', 'gifts', 'list_titles') and tg_op = 'UPDATE'
      and was ->> 'deleted_at' is null and r ->> 'deleted_at' is not null then true end,
    -- A reminder ticked off for good (a one-off, or the last date): what makes complete_reminder's entry a tick.
    'completed', case when tg_table_name = 'reminders' and tg_op = 'UPDATE' and was ->> 'completed_at' is null and r ->> 'completed_at' is not null then true end,
    'before', was)) as e (k, v)
  where v <> 'null'::jsonb;
  -- The log keeps payloads under 64 KB. A change it couldn't undo (a variant's long change list) is
  -- refused rather than made without its `before`; the tool says it couldn't save.
  if octet_length(payload::text) > 60000 then
    raise exception 'too big to log for undo' using errcode = '54000';
  end if;
  insert into public.activity (family_id, actor_id, action, target_kind, target_id, payload)
  values ((r ->> 'family_id')::uuid, auth.uid(), lower(tg_op), tg_table_name, (r ->> 'id')::uuid, payload);
  return null;
end;
$function$
;

-- As spec 113 left it, plus a recipe list made with its recipes, and recipes added and taken out.
CREATE OR REPLACE FUNCTION public._activity_kind(p_key uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with logged as (
    select * from public.activity a
    where a.entry_key = p_key and a.action in ('insert', 'update', 'delete')
  )
  select coalesce((select payload ->> 'kind' from logged where source = 'app' order by seq limit 1), case (select payload ->> 'tool' from logged order by seq limit 1)
    when 'create_recipe' then 'recipe_created'
    when 'update_recipe' then 'recipe_edited'
    when 'delete_recipe' then
      case when (select bool_and(target_kind = 'recipes' and action = 'update' and coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'recipe_deleted' else 'other' end
    when 'add_groceries' then 'groceries_added'
    when 'add_recipe_to_groceries' then 'groceries_added'
    when 'check_grocery' then
      case when (select bool_and((payload -> 'before' ->> 'checked')::boolean) from logged where target_kind = 'grocery_items')
        then 'groceries_unticked' else 'groceries_ticked' end
    when 'remove_grocery' then 'groceries_removed'
    when 'clear_done_groceries' then 'groceries_cleared'
    when 'create_event' then 'event_created'
    when 'update_event' then 'event_edited'
    when 'delete_event' then
      case when exists (select 1 from logged where target_kind = 'events' and coalesce((payload ->> 'deleted')::boolean, false))
        then 'event_deleted' else 'event_date_deleted' end
    -- The label comes from whoever holds the token: each reminder kind is checked against the rows.
    when 'create_reminder' then
      case when exists (select 1 from logged where coalesce((payload ->> 'deleted')::boolean, false)) then 'other'
        when exists (select 1 from logged where target_kind = 'reminders' and action = 'insert') then 'reminder_created' else 'other' end
    when 'update_reminder' then
      case when exists (select 1 from logged where coalesce((payload ->> 'deleted')::boolean, false)) then 'other' else 'reminder_edited' end
    when 'complete_reminder' then
      case when exists (select 1 from logged where coalesce((payload ->> 'deleted')::boolean, false)) then 'other'
        when exists (select 1 from logged where target_kind = 'reminder_occurrences' and action = 'insert' or coalesce((payload ->> 'completed')::boolean, false))
          then 'reminder_completed' else 'other' end
    when 'snooze_reminder' then
      case when (select bool_and(target_kind = 'reminders' and action = 'update' and not coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'reminder_snoozed' else 'other' end
    when 'delete_reminder' then
      case when (select bool_and(target_kind = 'reminders' and action = 'update' and coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'reminder_deleted' else 'other' end
    -- Spec 111: the list tools, likewise.
    when 'create_list' then
      case when exists (select 1 from logged where coalesce((payload ->> 'deleted')::boolean, false)) then 'other'
        when (select bool_and(target_kind = 'lists' or target_kind = 'list_recipes' and action = 'insert') from logged)
          and exists (select 1 from logged where target_kind = 'lists' and action = 'insert') then 'list_created' else 'other' end
    when 'update_list' then
      case when (select bool_and(target_kind = 'lists' and action = 'update' and not coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'list_edited' else 'other' end
    when 'add_gifts' then
      case when (select bool_and(target_kind = 'gifts' and action = 'insert') from logged) then 'gifts_added' else 'other' end
    when 'update_gift' then
      case when (select bool_and(target_kind = 'gifts' and action = 'update' and not coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'gift_edited' else 'other' end
    -- Spec 113: tags on many items at once reads as an edit of the list.
    when 'tag_gifts' then
      case when (select bool_and(target_kind = 'gifts' and action = 'update' and not coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'list_edited' else 'other' end
    when 'remove_gift' then
      case when (select bool_and(target_kind = 'gifts' and action = 'update' and coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'gift_removed' else 'other' end
    when 'add_titles' then
      case when (select bool_and(target_kind = 'list_titles' and action in ('insert', 'update') and not coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'titles_added' else 'other' end
    when 'mark_watched' then
      case when (select bool_and(target_kind = 'title_watches' and action in ('insert', 'update')) from logged) then 'title_watched' else 'other' end
    when 'remove_title' then
      case when (select bool_and(target_kind = 'list_titles' and action = 'update' and coalesce((payload ->> 'deleted')::boolean, false)) from logged)
        then 'title_removed' else 'other' end
    -- Spec 114.
    when 'add_recipes_to_list' then
      case when (select bool_and(target_kind = 'list_recipes' and action = 'insert') from logged) then 'list_recipes_added' else 'other' end
    when 'remove_recipes_from_list' then
      case when (select bool_and(target_kind = 'list_recipes' and action = 'delete') from logged) then 'list_recipes_removed' else 'other' end
    else 'other'
  end);
$function$
;

-- As spec 111 left it, plus `list_recipes`. Undoing a new list leaves its rows with it in Recently
-- deleted, as a new recipe's stay with the recipe.
CREATE OR REPLACE FUNCTION public._undo_ai_change(p_key uuid, p_skip_changed boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  stamps constant text[] := array['id', 'family_id', 'created_by', 'created_at', 'source', 'updated_at', 'updated_by'];
  tables constant text[] := array['recipes', 'recipe_ingredients', 'recipe_steps', 'recipe_variants', 'grocery_items', 'grocery_recipes',
    'events', 'event_members', 'event_exceptions', 'event_surprise', 'reminders', 'reminder_occurrences',
    'lists', 'gifts', 'list_titles', 'title_watches', 'list_recipes'];
  restores constant text[] := array['recipe_deleted', 'event_deleted', 'reminder_deleted', 'gift_removed', 'title_removed'];
  kind text;
  started timestamptz;
  lasts interval;
  changed boolean;
  t record;
  cur jsonb;
  conflict jsonb;
  conflicts jsonb := '[]';
  safe jsonb := '[]';
  dropped uuid[] := '{}';
  cols text;
  done int := 0;
  s jsonb;
begin
  -- Two people pressing Undo at once: the second waits, then finds it undone.
  perform pg_advisory_xact_lock(hashtextextended(p_key::text, 0));
  select min(a.created_at) into started from public.activity a
    where public._activity_key(a.payload, a.id) = p_key and a.action in ('insert', 'update', 'delete') and a.source <> 'app';
  if started is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.activity a where a.target_id = p_key and a.action in ('undo', 'restore')) then
    raise exception 'already_undone' using errcode = '22023';
  end if;
  kind := public._activity_kind(p_key);
  lasts := case when kind = any (restores) then interval '30 days' else interval '7 days' end;
  if started < now() - lasts then
    raise exception 'expired' using errcode = '22023';
  end if;

  -- Each row once: how it was before the call’s first write, what the call left it as.
  for t in
    select a.target_kind as tbl, a.target_id as id,
      (array_agg(a.action order by a.seq))[1] as first_op,
      (array_agg(a.payload -> 'before' order by a.seq))[1] as before,
      (array_agg(a.action order by a.seq desc))[1] as last_op,
      (array_agg(a.payload ->> 'after_hash' order by a.seq desc))[1] as after_hash,
      max(a.created_at) as at,
      min(a.seq) as seq
    from public.activity a
    where public._activity_key(a.payload, a.id) = p_key and a.action in ('insert', 'update', 'delete') and a.source <> 'app'
      and a.target_id is not null
    group by a.target_kind, a.target_id
    order by min(a.seq)
  loop
    continue when not (t.tbl = any (tables));
    -- Added then removed in the same call: nothing to put back.
    continue when t.first_op = 'insert' and t.last_op = 'delete';
    execute format('select to_jsonb(r) from public.%I r where r.id = $1', t.tbl) into cur using t.id;
    -- Older entries (before this migration) have no fingerprint: changed if touched after the call.
    changed := cur is not null and coalesce(public._row_fingerprint(cur) <> t.after_hash, (cur ->> 'updated_at')::timestamptz > t.at);
    conflict := null;
    if t.last_op = 'delete' then
      if cur is not null then
        conflict := jsonb_build_object('kind', 'edited', 'by', cur ->> 'updated_by');
      end if;
    elsif cur is null then
      conflict := jsonb_build_object('kind', 'gone', 'by', null);
    elsif changed then
      conflict := case
        when t.tbl = 'grocery_items' and cur ->> 'deleted_at' is not null and (cur ->> 'deleted_at')::timestamptz > t.at
          then jsonb_build_object('kind', 'cleared', 'by', cur ->> 'deleted_by')
        when t.tbl = 'grocery_items' and (cur ->> 'checked')::boolean and (cur ->> 'checked_at')::timestamptz > t.at
          then jsonb_build_object('kind', 'ticked', 'by', cur ->> 'checked_by')
        else jsonb_build_object('kind', 'edited', 'by', cur ->> 'updated_by')
      end;
    elsif t.tbl = 'events' and t.first_op = 'insert' and public._event_changed_outside(t.id, p_key, t.at) is not null then
      -- Someone added to it since (a date, a share link): it stays.
      conflict := jsonb_build_object('kind', 'edited', 'by', public._event_changed_outside(t.id, p_key, t.at) ->> 'by');
    elsif t.tbl = 'grocery_items' and t.before is not null and t.before ->> 'deleted_at' is null
      and cur ->> 'deleted_at' is not null and (cur ->> 'deleted_at')::timestamptz < now() - interval '1 day' then
      -- Cleared over a day ago: the nightly purge is about to take it (spec 020), so it stays cleared.
      conflict := jsonb_build_object('kind', 'gone', 'by', null);
    end if;
    if conflict is not null then
      conflicts := conflicts || jsonb_build_array(conflict);
    else
      safe := safe || jsonb_build_array(jsonb_build_object('tbl', t.tbl, 'id', t.id, 'first_op', t.first_op, 'before', t.before, 'exists', cur is not null,
        'parent', case when t.tbl = 'list_recipes' then cur ->> 'list_id' else coalesce(cur ->> 'recipe_id', cur ->> 'event_id', cur ->> 'reminder_id') end, 'seq', t.seq,
        'step', case when t.first_op = 'insert' and t.tbl in ('events', 'reminders') then 3 when t.first_op = 'insert' then 0 when cur is not null then 1 else 2 end));
      if t.tbl in ('recipes', 'events', 'reminders', 'lists') and t.first_op = 'insert' then
        dropped := dropped || t.id;
      end if;
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('kind', c.kind, 'by', c.by, 'count', c.n) order by c.n desc), '[]') into conflicts
  from (select x ->> 'kind' as kind, x ->> 'by' as by, count(*) as n from jsonb_array_elements(conflicts) x group by 1, 2) c;

  if jsonb_array_length(safe) = 0 or (jsonb_array_length(conflicts) > 0 and not p_skip_changed) then
    -- `left`: what Undo the rest would still do (0: nothing, everything changed since).
    return jsonb_build_object('applied', false, 'kind', kind, 'done', 0, 'left', jsonb_array_length(safe), 'conflicts', conflicts);
  end if;

  for s in select x from jsonb_array_elements(safe) x order by (x ->> 'step')::int, (x ->> 'seq')::bigint loop
    if s ->> 'first_op' = 'insert' then
      -- What the call added goes. A new recipe’s own rows stay with it in Recently deleted, as do a
      -- new list, gift or title; a new event or reminder goes for good, with its rows.
      if s ->> 'tbl' in ('recipes', 'grocery_items', 'lists', 'gifts', 'list_titles') then
        execute format('update public.%I set deleted_at = now() where id = $1 and deleted_at is null', s ->> 'tbl') using (s ->> 'id')::uuid;
      elsif s ->> 'tbl' in ('events', 'reminders') then
        execute format('update public.%I set deleted_at = now() where id = $1 and deleted_at is null', s ->> 'tbl') using (s ->> 'id')::uuid;
        execute format('delete from public.%I where id = $1 and deleted_at is not null', s ->> 'tbl') using (s ->> 'id')::uuid;
      elsif s ->> 'tbl' = 'grocery_recipes' then
        -- Never removed by people (spec 022): it waits, unused, until the recipe is added again.
        continue;
      elsif (s ->> 'parent')::uuid = any (dropped) then
        continue;
      else
        execute format('delete from public.%I where id = $1', s ->> 'tbl') using (s ->> 'id')::uuid;
      end if;
    elsif (s ->> 'exists')::boolean then
      -- Changed: every field the member may change back as it was (who and when are stamped as this member).
      select string_agg(format('%I', attname), ', ' order by attnum) into cols
      from pg_attribute
      where attrelid = format('public.%I', s ->> 'tbl')::regclass and attnum > 0 and not attisdropped
        and attgenerated = '' and not (attname = any (stamps)) and (s -> 'before') ? attname
        and has_column_privilege(format('public.%I', s ->> 'tbl'), attname, 'UPDATE');
      if cols is not null then
        execute format('update public.%I t set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1) p) where t.id = $2',
          s ->> 'tbl', cols, cols, s ->> 'tbl') using s -> 'before', (s ->> 'id')::uuid;
      end if;
    else
      -- Removed (a step or variant a save left out, L37; who an event was for): back with its own id.
      select string_agg(format('%I', attname), ', ' order by attnum) into cols
      from pg_attribute
      where attrelid = format('public.%I', s ->> 'tbl')::regclass and attnum > 0 and not attisdropped
        and attgenerated = '' and (s -> 'before') ? attname;
      execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)',
        s ->> 'tbl', cols, cols, s ->> 'tbl') using s -> 'before';
    end if;
    done := done + 1;
  end loop;

  insert into public.activity (family_id, actor_id, action, target_kind, target_id, payload)
  values (public.my_family_id(), auth.uid(), case when kind = any (restores) then 'restore' else 'undo' end, 'activity', p_key,
    jsonb_build_object('kind', kind, 'skipped', (select coalesce(sum((c ->> 'count')::int), 0) from jsonb_array_elements(conflicts) c)));
  return jsonb_build_object('applied', true, 'kind', kind, 'done', done, 'conflicts', conflicts);
end;
$function$
;

-- As spec 113 left it: a list's recipes are named too.
CREATE OR REPLACE FUNCTION public.activity_entries(p_limit integer DEFAULT 20, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_actor uuid DEFAULT NULL::uuid, p_source text DEFAULT NULL::text, p_before_key uuid DEFAULT NULL::uuid)
 RETURNS TABLE(key uuid, actor_id uuid, source text, kind text, created_at timestamp with time zone, count integer, names text[], recipe_id uuid, recipe_name text, from_recipe_name text, event_id uuid, event_name text, event_when jsonb, event_secret boolean, reminder_id uuid, reminder_name text, list_id uuid, list_name text, undone_by uuid, undone_at timestamp with time zone, undo_action text, can_undo boolean, can_restore boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with logged as (
    select a.*, public._activity_key(a.payload, a.id) as k
    from public.activity a
    where a.action in ('insert', 'update', 'delete')
  ),
  entries as (
    select
      k,
      (array_agg(r.actor_id order by r.seq))[1] as actor_id,
      (array_agg(r.source::text order by r.seq))[1] as source,
      min(r.created_at) as created_at,
      count(distinct r.target_id) filter (where r.target_kind not in ('grocery_items', 'lists')) as others,
      count(distinct r.payload ->> 'name') filter (where r.target_kind = 'grocery_items') as items,
      coalesce((array_agg(distinct r.payload ->> 'name') filter (where r.target_kind = 'grocery_items'))[1:3],
        (array_agg(r.payload ->> 'name' order by r.seq) filter (where r.target_kind in ('gifts', 'list_titles', 'title_watches', 'list_recipes') and r.payload ? 'name'))[1:3]) as names,
      (array_agg((r.payload ->> 'recipe_id')::uuid order by r.seq)
        filter (where r.target_kind in ('recipes', 'recipe_ingredients', 'recipe_steps', 'recipe_variants')))[1] as recipe_id,
      (array_agg(r.payload ->> 'name' order by r.seq desc) filter (where r.target_kind = 'recipes'))[1] as logged_name,
      (array_agg((r.payload ->> 'recipe_id')::uuid order by r.seq) filter (where r.target_kind = 'grocery_items' and r.payload ? 'recipe_id'))[1] as from_recipe,
      (array_agg((r.payload ->> 'event_id')::uuid order by r.seq) filter (where r.payload ? 'event_id'))[1] as event_id,
      (array_agg(r.payload ->> 'name' order by r.seq) filter (where r.target_kind = 'events'))[1] as logged_event_name,
      coalesce(bool_or((r.payload ->> 'secret')::boolean), false) as event_secret,
      (array_agg(r.target_id order by r.seq) filter (where r.target_kind = 'events' and coalesce((r.payload ->> 'deleted')::boolean, false)))[1] as deleted_event,
      (array_agg((r.payload ->> 'reminder_id')::uuid order by r.seq) filter (where r.target_kind in ('reminders', 'reminder_occurrences')))[1] as reminder_id,
      (array_agg(r.payload ->> 'name' order by r.seq desc) filter (where r.target_kind = 'reminders'))[1] as logged_reminder_name,
      (array_agg(r.target_id order by r.seq) filter (where r.target_kind = 'reminders' and coalesce((r.payload ->> 'deleted')::boolean, false)))[1] as deleted_reminder,
      (array_agg((r.payload ->> 'list_id')::uuid order by r.seq) filter (where r.payload ? 'list_id'))[1] as list_id,
      (array_agg(r.payload ->> 'list_name' order by r.seq desc) filter (where r.payload ? 'list_name'))[1] as logged_list_name,
      (array_agg(r.target_id order by r.seq) filter (where r.target_kind = 'gifts' and coalesce((r.payload ->> 'deleted')::boolean, false)))[1] as deleted_gift,
      (array_agg(r.target_id order by r.seq) filter (where r.target_kind = 'list_titles' and coalesce((r.payload ->> 'deleted')::boolean, false)))[1] as deleted_title
    from logged r
    group by k
    having (p_actor is null or (array_agg(r.actor_id order by r.seq))[1] = p_actor)
      and (p_source is null
        or (p_source = 'ai' and (array_agg(r.source::text order by r.seq))[1] <> 'app')
        -- 'other': any assistant the app can't name (OC-Activity's "Other" pill).
        or (p_source = 'other' and (array_agg(r.source::text order by r.seq))[1] not in ('app', 'claude', 'chatgpt', 'gemini'))
        or (array_agg(r.source::text order by r.seq))[1] = p_source)
  ),
  page as (
    select * from entries e
    where p_before is null
      or e.created_at < p_before
      or (e.created_at = p_before and p_before_key is not null and e.k < p_before_key)
    order by e.created_at desc, e.k desc
    limit least(greatest(coalesce(p_limit, 20), 1), 100)
  )
  select
    p.k,
    p.actor_id,
    p.source,
    kind.v,
    p.created_at,
    case when p.items > 0 then p.items else p.others end::int,
    coalesce(p.names, '{}'),
    p.recipe_id,
    coalesce(rec.name, p.logged_name),
    fr.name,
    p.event_id,
    coalesce(ev.title, p.logged_event_name),
    case when ev.id is not null then jsonb_build_object('starts_on', ev.starts_on, 'time_type', ev.time_type, 'slots', ev.slots,
      'start_time', ev.start_time, 'end_time', ev.end_time) end,
    p.event_secret,
    p.reminder_id,
    coalesce(rem.title, p.logged_reminder_name),
    p.list_id,
    coalesce(lst.name, p.logged_list_name),
    u.actor_id,
    u.created_at,
    u.action,
    p.source <> 'app' and u.id is null and kind.v not in ('recipe_deleted', 'event_deleted', 'reminder_deleted', 'gift_removed', 'title_removed')
      and p.created_at > now() - interval '7 days',
    p.source <> 'app' and u.id is null and (kind.v = 'recipe_deleted' and rec.deleted_at is not null and rec.deleted_at > now() - interval '30 days'
      or kind.v = 'event_deleted' and dev.deleted_at is not null and dev.deleted_at > now() - interval '30 days'
      or kind.v = 'reminder_deleted' and drem.deleted_at is not null and drem.deleted_at > now() - interval '30 days'
      or kind.v = 'gift_removed' and dg.deleted_at is not null and dg.deleted_at > now() - interval '30 days'
      or kind.v = 'title_removed' and dt.deleted_at is not null and dt.deleted_at > now() - interval '30 days')
  from page p
  cross join lateral (select public._activity_kind(p.k) as v) kind
  left join public.recipes rec on rec.id = p.recipe_id
  left join public.recipes fr on fr.id = p.from_recipe
  left join public.events ev on ev.id = p.event_id
  left join public.events dev on dev.id = p.deleted_event
  left join public.reminders rem on rem.id = p.reminder_id
  left join public.reminders drem on drem.id = p.deleted_reminder
  left join public.lists lst on lst.id = p.list_id
  left join public.gifts dg on dg.id = p.deleted_gift
  left join public.list_titles dt on dt.id = p.deleted_title
  left join lateral (
    select a.id, a.actor_id, a.created_at, a.action from public.activity a
    where a.target_id = p.k and a.action in ('undo', 'restore')
    order by a.seq limit 1
  ) u on true
  order by p.created_at desc, p.k desc;
$function$
;


-- --- Shared by link (FR-012) -----------------------------------------------------------------------

-- As spec 109 left it: recipe lists are view only too.
CREATE OR REPLACE FUNCTION public._stamp_list_share_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if (select x.type from public.lists x where x.id = new.list_id) in ('movie', 'recipe') then
    new.can_edit := false;
  end if;
  if new.expires_at is not null and (tg_op = 'INSERT' or new.expires_at is distinct from old.expires_at)
    and (new.expires_at <= now() or new.expires_at > now() + interval '8 days') then
    raise exception 'bad_expiry' using errcode = '22023';
  end if;
  return new;
end;
$function$
;

-- As spec 113 left it, plus recipe lists.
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
  -- Spec 114 FR-012: a recipe list, view only: what a row shows. `shared_list_recipe` opens one.
  if l.type = 'recipe' then
    return jsonb_build_object(
      'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', false,
      'duration', link.duration, 'expires_at', link.expires_at,
      'photo_prefix', l.family_id::text || '/',
      'recipes', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', r.id, 'name', r.name, 'total_minutes', r.total_minutes, 'serves', r.serves, 'photo_path', r.photo_path,
          'variant_count', (select count(*) from public.recipe_variants v where v.recipe_id = r.id)
        ) order by i.created_at desc, r.created_at desc, r.id), '[]')
        from public.list_recipes i join public.recipes r on r.id = i.recipe_id
        where i.list_id = l.id and r.deleted_at is null)
    );
  end if;
  expired := public._gift_expire(l.id);
  gift_mode := public._gift_mode(l.id);
  surprise := not (jsonb_typeof(l.settings -> 'surprise') = 'boolean' and (l.settings ->> 'surprise')::boolean = false);
  return jsonb_build_object(
    'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', link.can_edit and gift_mode,
    'duration', link.duration, 'expires_at', link.expires_at,
    'settings', case when gift_mode then l.settings - 'delivery' else l.settings - '{delivery,ways,event_date}'::text[] end,
    'closed', public._gift_list_closed(l.id),
    'delivery', case when p_guest is null or not gift_mode then null else public._gift_delivery(l.id, p_guest) end,
    'photo_prefix', l.family_id::text || '/' || l.id::text || '/',
    'expired', expired,
    'gifts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'price_cents', g.price_cents, 'currency', g.currency,
        'shop_url', g.shop_url, 'shop_name', g.shop_name, 'photo_path', g.photo_path, 'note', g.note,
        'most_wanted', g.most_wanted, 'tags', to_jsonb(g.tags), 'chip_in', g.chip_in, 'position', g.position,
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
      where g.list_id = l.id and g.deleted_at is null)
  );
end;
$function$
;

-- What a shared recipe's page reads, whichever link opened it (specs 019 and 114).
create function public._shared_recipe_body(r public.recipes, p_tips boolean, p_variants boolean, p_by uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
declare
  keys text[];
  steps jsonb;
  variants jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name, 'body', s.body, 'timer_seconds', s.timer_seconds, 'timer_label', s.timer_label,
      'temp_check_c', s.temp_check_c, 'temp_check_text', s.temp_check_text,
      'tip', case when p_tips then s.tip end, 'photo_path', s.photo_path) order by s.position), '[]')
    into steps from public.recipe_steps s where s.recipe_id = r.id;

  -- Without tips, a variant's added steps lose theirs too.
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', v.id, 'name', v.name, 'kind', v.kind,
      'changes', case when p_tips then v.changes else (
        select coalesce(jsonb_agg(case when c ->> 'type' = 'add_step' then jsonb_set(c, '{step}', (c -> 'step') - 'tip') else c end order by o), '[]')
        from jsonb_array_elements(v.changes) with ordinality as e (c, o)) end) order by v.position), '[]')
    into variants from public.recipe_variants v where v.recipe_id = r.id and p_variants;

  select array_agg(distinct k) into keys from (
    select i.catalog_key as k from public.recipe_ingredients i where i.recipe_id = r.id and i.catalog_key is not null
    union all
    select coalesce(w ->> 'catalog_key', c -> 'ingredient' ->> 'catalog_key')
    from jsonb_array_elements(variants) v,
      jsonb_array_elements(v -> 'changes') c
      left join lateral jsonb_array_elements(case when c ->> 'type' = 'swap_ingredient' then c -> 'with' else '[]' end) w on true
  ) found where k is not null;

  return jsonb_build_object(
    'photo_prefix', r.family_id || '/' || r.id || '/',
    'recipe', jsonb_build_object(
      'name', r.name,
      'description', r.description,
      'serves', r.serves,
      'total_minutes', r.total_minutes,
      'prep_minutes', r.prep_minutes,
      'cuisine', r.cuisine,
      'best_months', to_jsonb(r.best_months),
      'photo_path', r.photo_path,
      'shared_by', (select m.display_name from public.members m where m.user_id = p_by and m.family_id = r.family_id),
      'ingredients', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', i.id, 'name', i.name, 'catalog_key', i.catalog_key, 'quantity', i.quantity, 'unit', i.unit,
          'size_word', i.size_word, 'weight_per_piece_g', i.weight_per_piece_g,
          'piece_noun_singular', i.piece_noun_singular, 'piece_noun_plural', i.piece_noun_plural,
          'prep_note', i.prep_note) order by i.position), '[]')
        from public.recipe_ingredients i where i.recipe_id = r.id),
      'steps', steps,
      'variants', variants,
      'facts', (select coalesce(jsonb_object_agg(f.catalog_key, jsonb_build_object(
          'name', f.name, 'plural', f.plural, 'density_g_per_ml', f.density_g_per_ml,
          'size_small_g', f.size_small_g, 'size_medium_g', f.size_medium_g, 'size_large_g', f.size_large_g,
          'default_size', f.default_size, 'noun_singular', f.noun_singular, 'noun_plural', f.noun_plural,
          'whole_only', f.whole_only)), '{}')
        from public._ingredient_facts(r.family_id) f where f.catalog_key = any (coalesce(keys, '{}')))
    )
  );
end;
$function$
;

revoke execute on function public._shared_recipe_body(public.recipes, boolean, boolean, uuid) from public, anon, authenticated, service_role;

create or replace function public._shared_recipe_base(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  link public.share_links;
  r public.recipes;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    return null;
  end if;
  select * into link from public.share_links s where s.token = p_token and s.stopped_at is null;
  if link.id is null then
    return null;
  end if;
  select * into r from public.recipes x where x.id = link.recipe_id and x.deleted_at is null;
  if r.id is null then
    return null;
  end if;
  return public._shared_recipe_body(r, link.include_tips, link.include_variants, link.created_by);
end;
$$;

-- What spec 051 adds: where the recipe comes from, or who made it and how when there's no source.
create function public._shared_recipe_source(r public.recipes) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when nullif(btrim(r.source_text), '') is not null then jsonb_build_object('source_text', r.source_text, 'source', r.source)
    else jsonb_build_object('source_text', null, 'source', r.source,
      'author_name', (select m.display_name from public.members m where m.user_id = r.created_by and m.family_id = r.family_id))
  end
$$;
revoke execute on function public._shared_recipe_source(public.recipes) from public, anon, authenticated, service_role;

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
  return jsonb_set(base, '{recipe}', (base -> 'recipe') || public._shared_recipe_source(r)
    || jsonb_build_object('base_name', case when link.include_variants then r.base_name end));
end;
$$;

-- One recipe of a shared recipe list, with the fields its own link would give. Null (SC-004) when
-- the link isn't live, or the recipe isn't in that list any more or was deleted.
create function public.shared_list_recipe(p_token text, p_recipe uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, false);
  r public.recipes;
  base jsonb;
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
  base := public._shared_recipe_body(r, true, true, link.created_by);
  return jsonb_set(base, '{recipe}', (base -> 'recipe') || public._shared_recipe_source(r) || jsonb_build_object('base_name', r.base_name));
end;
$$;
revoke execute on function public.shared_list_recipe(text, uuid) from public, anon, authenticated;
grant execute on function public.shared_list_recipe(text, uuid) to service_role;
