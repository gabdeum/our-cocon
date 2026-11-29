-- Spec 079: which features each family uses, for the check-in selector (081). Product data, apart
-- from PostHog. One row per member, feature and day (the family's home day) they used it: the first
-- use that day adds it, every other use changes nothing, so the table grows with people and days,
-- not with clicks, and the selector's counts are always current. The app records what only it
-- sees (cooking mode, a recipe or the calendar opened) through `track_usage`; every write to
-- recipes, groceries, events and reminders is recorded by a trigger, so the app and every assistant
-- are covered in one place. An assistant's write also counts for `assistant` (FR-004).

-- FR-001: the keys in packages/feedback/features.ts (a type test keeps the two the same).
create type public.usage_feature as enum ('recipes', 'groceries', 'cooking_mode', 'calendar', 'reminders', 'assistant');

-- FR-002. Service role only: nobody reads it from the client.
create table public.feature_usage_days (
  family_id uuid not null references public.families (id) on delete cascade,
  member_id uuid not null,
  feature public.usage_feature not null,
  day date not null,
  primary key (family_id, feature, day, member_id),
  -- FR-008: a member who leaves or deletes their account takes their rows.
  foreign key (member_id, family_id) references public.members (id, family_id) on delete cascade
);
create index feature_usage_days_member on public.feature_usage_days (member_id);
alter table public.feature_usage_days enable row level security;
revoke all on public.feature_usage_days from anon, authenticated;

-- FR-005: the first and last day each family used each feature, kept after the days are purged,
-- so the selector knows a feature never used. Brought up to date by the nightly purge (never
-- during a write); `feature_usage_seen` adds the days since. Service role only.
create table public.feature_usage_features (
  family_id uuid not null references public.families (id) on delete cascade,
  feature public.usage_feature not null,
  first_day date not null,
  last_day date not null,
  primary key (family_id, feature)
);
alter table public.feature_usage_features enable row level security;
revoke all on public.feature_usage_features from anon, authenticated;

-- The caller used a feature today (home time zone, UTC without one). Only a member counts (not
-- the notifier, the nightly purge or the seed). Never fails what it records (FR-003): an error is
-- logged and dropped.
create function public._record_usage(p_feature public.usage_feature) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid;
  fam uuid;
  tz text;
begin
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

-- FR-003: the app's own record, for what only the app sees. Assistants record nothing themselves.
create function public.track_usage(p_feature public.usage_feature) returns void
language sql security definer set search_path = '' as $$
  select public._record_usage(p_feature) where p_feature <> 'assistant';
$$;
revoke all on function public.track_usage(public.usage_feature) from public, anon;
grant execute on function public.track_usage(public.usage_feature) to authenticated;

-- FR-004: a member's write to their own family, for the feature in the trigger's argument, and for
-- `assistant` too when an assistant made it (SC-002). Once per statement, not per row, so a bulk
-- write (a recipe's ingredients added to groceries) costs one record. `_record_usage` drops its own
-- errors, so this never fails the write.
create function public._track_usage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from changed c where c.family_id = public.my_family_id()) then
    perform public._record_usage(tg_argv[0]::public.usage_feature);
    if public._request_source() <> 'app' then
      perform public._record_usage('assistant');
    end if;
  end if;
  return null;
end;
$$;

create trigger recipes_usage_added after insert on public.recipes
  referencing new table as changed for each statement execute function public._track_usage('recipes');
create trigger recipes_usage_changed after update on public.recipes
  referencing new table as changed for each statement execute function public._track_usage('recipes');
create trigger grocery_items_usage_added after insert on public.grocery_items
  referencing new table as changed for each statement execute function public._track_usage('groceries');
create trigger grocery_items_usage_changed after update on public.grocery_items
  referencing new table as changed for each statement execute function public._track_usage('groceries');
create trigger events_usage_added after insert on public.events
  referencing new table as changed for each statement execute function public._track_usage('calendar');
create trigger events_usage_changed after update on public.events
  referencing new table as changed for each statement execute function public._track_usage('calendar');
create trigger reminders_usage_added after insert on public.reminders
  referencing new table as changed for each statement execute function public._track_usage('reminders');
create trigger reminders_usage_changed after update on public.reminders
  referencing new table as changed for each statement execute function public._track_usage('reminders');

revoke all on function public._record_usage(public.usage_feature), public._track_usage() from public, anon, authenticated, cocon_assistant;

-- FR-007: per feature, the days it was used between two days (inclusive) and the last of them.
-- Active days, not event counts, rank features.
create function public.feature_usage_score(p_family uuid, p_from date, p_to date)
returns table (feature public.usage_feature, active_days integer, last_used_day date)
language sql stable security definer set search_path = '' as $$
  select d.feature, count(distinct d.day)::integer, max(d.day)
  from public.feature_usage_days d
  where d.family_id = p_family and d.day between p_from and p_to
  group by d.feature
$$;
revoke all on function public.feature_usage_score(uuid, date, date) from public, anon, authenticated;
grant execute on function public.feature_usage_score(uuid, date, date) to service_role;

-- FR-005, for the selector (081): each feature the family has used, with its first and last day.
create function public.feature_usage_seen(p_family uuid)
returns table (feature public.usage_feature, first_day date, last_day date)
language sql stable security definer set search_path = '' as $$
  select u.feature, min(u.first_day), max(u.last_day)
  from (
    select f.feature, f.first_day, f.last_day from public.feature_usage_features f where f.family_id = p_family
    union all
    select d.feature, min(d.day), max(d.day) from public.feature_usage_days d where d.family_id = p_family group by d.feature
  ) u
  group by u.feature
$$;
revoke all on function public.feature_usage_seen(uuid) from public, anon, authenticated;
grant execute on function public.feature_usage_seen(uuid) to service_role;

-- FR-006, for the nightly purge (scripts/purge-deleted.ts): first brings each family's first and
-- last days up to date, then removes the days over 120 days old. Returns the days removed.
create function public.purge_feature_usage() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  gone integer;
begin
  insert into public.feature_usage_features (family_id, feature, first_day, last_day)
    select d.family_id, d.feature, min(d.day), max(d.day) from public.feature_usage_days d group by d.family_id, d.feature
    on conflict (family_id, feature) do update
      set first_day = least(feature_usage_features.first_day, excluded.first_day),
          last_day = greatest(feature_usage_features.last_day, excluded.last_day);
  delete from public.feature_usage_days where day < current_date - 120;
  get diagnostics gone = row_count;
  return gone;
end;
$$;
revoke all on function public.purge_feature_usage() from public, anon, authenticated;
grant execute on function public.purge_feature_usage() to service_role;
