-- Spec 079: which features each family uses, for the check-in selector (081). Product data, apart
-- from PostHog. The app records what only it sees (cooking mode, a recipe or the calendar opened)
-- with an insert of its own; every write to recipes, groceries, events and reminders is recorded
-- here by a trigger, so the app and every assistant are covered in one place. An assistant's write
-- counts twice: for the feature and for `assistant` (FR-004). Nobody reads these from the client:
-- the notifier rolls them up each night (FR-005) and the selector reads the roll-up.

-- FR-001: the keys in packages/feedback/features.ts (a type test keeps the two the same).
create type public.usage_feature as enum ('recipes', 'groceries', 'cooking_mode', 'calendar', 'reminders', 'assistant');

-- FR-002.
create table public.feature_usage_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null default public.my_family_id() references public.families (id) on delete cascade,
  member_id uuid not null default public._my_member_id(),
  feature public.usage_feature not null,
  action text not null check (action ~ '^[a-z_]{1,40}$'),
  via text not null default 'app' check (via in ('app', 'assistant')),
  occurred_at timestamptz not null default now(),
  -- FR-008: a member who leaves or deletes their account takes their rows.
  foreign key (member_id, family_id) references public.members (id, family_id) on delete cascade
);
create index feature_usage_events_family_occurred on public.feature_usage_events (family_id, occurred_at);
alter table public.feature_usage_events enable row level security;
revoke all on public.feature_usage_events from anon, authenticated;
-- Members add their own app rows: only these two columns, the rest is filled in for them.
grant insert (feature, action) on public.feature_usage_events to authenticated;
create policy "members record their own use" on public.feature_usage_events for insert to authenticated
  with check (family_id = public.my_family_id() and member_id = public._my_member_id() and via = 'app');

-- The same use by the same member within 10 seconds is dropped (a screen shown twice, or a loop
-- calling the API): the table can't be flooded, and active days don't change.
create function public._usage_throttle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.feature_usage_events e
      where e.family_id = new.family_id and e.occurred_at > now() - interval '10 seconds'
        and e.member_id = new.member_id and e.feature = new.feature and e.action = new.action and e.via = new.via) then
    return null;
  end if;
  return new;
end;
$$;
create trigger feature_usage_events_throttle before insert on public.feature_usage_events
  for each row execute function public._usage_throttle();

-- FR-005: one row per family, feature and day (the family's home time zone). Service role only.
create table public.feature_usage_daily (
  family_id uuid not null references public.families (id) on delete cascade,
  feature public.usage_feature not null,
  day date not null,
  active_members integer not null,
  events integer not null,
  primary key (family_id, feature, day)
);
alter table public.feature_usage_daily enable row level security;
revoke all on public.feature_usage_daily from anon, authenticated;

-- The last day rolled up for each family, so each run only does new work. Service role only.
create table public.feature_usage_rollups (
  family_id uuid primary key references public.families (id) on delete cascade,
  last_day date not null
);
alter table public.feature_usage_rollups enable row level security;
revoke all on public.feature_usage_rollups from anon, authenticated;

-- FR-004: a member's write, as `<feature>.<action>` (trigger arguments). Only a member's own
-- writes count (not the notifier, the nightly purge or the seed). Never fails the write it records:
-- an error is logged and dropped (FR-003).
create function public._track_usage() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid;
  fam uuid;
  src text;
begin
  select m.id, m.family_id into me, fam from public.members m where m.user_id = auth.uid();
  if me is null then
    return null;
  end if;
  src := public._request_source();
  insert into public.feature_usage_events (family_id, member_id, feature, action, via)
    select fam, me, f::public.usage_feature, tg_argv[1], case when src = 'app' then 'app' else 'assistant' end
    from unnest(case when src = 'app' then array[tg_argv[0]] else array[tg_argv[0], 'assistant'] end) f;
  return null;
exception when others then
  raise warning 'usage not recorded: %', sqlerrm;
  return null;
end;
$$;

create trigger recipes_usage_created after insert on public.recipes
  for each row execute function public._track_usage('recipes', 'created');
-- Saving a recipe or one of its lines; deleting and restoring it aren't edits.
create trigger recipes_usage_edited after update on public.recipes
  for each row when (old.deleted_at is not distinct from new.deleted_at)
  execute function public._track_usage('recipes', 'edited');
create trigger grocery_items_usage_added after insert on public.grocery_items
  for each row execute function public._track_usage('groceries', 'added');
create trigger grocery_items_usage_checked after update on public.grocery_items
  for each row when (not old.checked and new.checked)
  execute function public._track_usage('groceries', 'checked');
create trigger events_usage_created after insert on public.events
  for each row execute function public._track_usage('calendar', 'event_created');
create trigger reminders_usage_created after insert on public.reminders
  for each row execute function public._track_usage('reminders', 'created');
-- A Done closes an occurrence, for a one-off or a repeat alike (reminder_apply).
create trigger reminder_occurrences_usage_completed after insert on public.reminder_occurrences
  for each row when (new.status = 'done')
  execute function public._track_usage('reminders', 'completed');

-- FR-005 and FR-006, for the notifier each minute: every family whose day ended at 03:00 (home
-- time zone, UTC without one) gets the days since its last roll-up, at most 90, then loses the
-- events over 90 days old. A day is recomputed in full, so running it again changes nothing
-- (SC-004). Returns the number of families rolled up. `p_family`: tests only, so a fake clock
-- never touches the other families in the local database.
create function public.feature_usage_rollup(p_now timestamptz default now(), p_family uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  f record;
  done integer := 0;
begin
  for f in
    select fa.id as family_id, t.tz, t.target, greatest(r.last_day + 1, t.target - 89) as first_day
    from public.families fa
    left join public.family_calendar_settings s on s.family_id = fa.id
    left join public.feature_usage_rollups r on r.family_id = fa.id
    cross join lateral (select coalesce(s.home_time_zone, 'UTC') as tz) z
    cross join lateral (select z.tz, ((p_now at time zone z.tz) - interval '3 hours')::date - 1 as target) t
    where (r.last_day is null or r.last_day < t.target) and (p_family is null or fa.id = p_family)
  loop
    insert into public.feature_usage_daily (family_id, feature, day, active_members, events)
      select f.family_id, e.feature, (e.occurred_at at time zone f.tz)::date, count(distinct e.member_id), count(*)
      from public.feature_usage_events e
      where e.family_id = f.family_id
        and e.occurred_at >= (f.first_day::timestamp at time zone f.tz)
        and e.occurred_at < ((f.target + 1)::timestamp at time zone f.tz)
      group by e.feature, (e.occurred_at at time zone f.tz)::date
      on conflict (family_id, feature, day) do update set active_members = excluded.active_members, events = excluded.events;
    delete from public.feature_usage_events e where e.family_id = f.family_id and e.occurred_at < p_now - interval '90 days';
    insert into public.feature_usage_rollups (family_id, last_day) values (f.family_id, f.target)
      on conflict (family_id) do update set last_day = excluded.last_day;
    done := done + 1;
  end loop;
  return done;
end;
$$;
revoke all on function public.feature_usage_rollup(timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.feature_usage_rollup(timestamptz, uuid) to service_role;

-- FR-007: per feature, the days it was used between two days (inclusive) and the last of them.
-- Active days, not event counts, rank features.
create function public.feature_usage_score(p_family uuid, p_from date, p_to date)
returns table (feature public.usage_feature, active_days integer, last_used_day date)
language sql stable security definer set search_path = '' as $$
  select d.feature, count(*)::integer, max(d.day)
  from public.feature_usage_daily d
  where d.family_id = p_family and d.day between p_from and p_to and d.events > 0
  group by d.feature
$$;
revoke all on function public.feature_usage_score(uuid, date, date) from public, anon, authenticated;
grant execute on function public.feature_usage_score(uuid, date, date) to service_role;
