-- The activity feed names each entry with `_activity_kind`, which looks its rows up by key. The key
-- was an expression: under row security Postgres won't use an index on `_activity_key` (it can't know
-- the function keeps rows secret), so every entry read the family's whole log. Stored in a column,
-- the key is compared as a plain uuid, which may use the index. Who sees which row is unchanged.
alter table public.activity
  add column entry_key uuid generated always as (public._activity_key(payload, id)) stored;
create index activity_entry_key on public.activity (family_id, entry_key);

-- As spec 113 left it, reading `entry_key`.
create or replace function public._activity_kind(p_key uuid) returns text
language sql stable security invoker set search_path = '' as $$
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
        when (select bool_and(target_kind = 'lists') from logged) and exists (select 1 from logged where action = 'insert') then 'list_created' else 'other' end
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
    else 'other'
  end);
$$;
