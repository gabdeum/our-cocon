-- Spec 081: founder households get a check-in every 14 days, built by the notifier (apps/notifier
-- `checkins` job) from the features they used most (079), never asking a question set twice.
-- The questions themselves live in packages/feedback; an instance keeps a copy of the ones it asks
-- (`snapshot`), so the form shows them as they were even after a module changes (FR-012).

-- FR-009: one household's check-in. Members read their own (082's form); only the notifier writes.
create table public.survey_instances (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  -- [{feature, scenario, version}], in the order asked.
  sets jsonb not null check (jsonb_typeof(sets) = 'array' and jsonb_array_length(sets) between 1 and 2),
  -- packages/feedback `CheckinSnapshot`: those sets' questions in every language, and the closing one.
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  status text not null default 'open' check (status in ('open', 'completed', 'expired')),
  -- `override`: created by 083's admin override.
  source text not null default 'auto' check (source in ('auto', 'override')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  check (expires_at > created_at)
);
-- One open check-in per household at a time.
create unique index survey_instances_one_open on public.survey_instances (family_id) where status = 'open';
create index survey_instances_family_created on public.survey_instances (family_id, created_at desc);
alter table public.survey_instances enable row level security;
revoke all on public.survey_instances from anon, authenticated;
grant select on public.survey_instances to authenticated;
create policy survey_instances_select on public.survey_instances for select to authenticated using (family_id = public.my_family_id());

-- FR-008: the sets a household has answered (082, on the first answer), or that expired twice
-- unanswered (FR-013). Never asked again; a new version of a set is a new set (FR-006).
-- Service role only.
create table public.survey_coverage (
  family_id uuid not null references public.families (id) on delete cascade,
  feature public.usage_feature not null,
  scenario text not null check (scenario in ('heavy', 'light', 'lapsed', 'never_used')),
  version integer not null check (version >= 1),
  covered_at timestamptz not null default now(),
  instance_id uuid references public.survey_instances (id) on delete set null,
  primary key (family_id, feature, scenario, version)
);
create index survey_coverage_instance on public.survey_coverage (instance_id);
alter table public.survey_coverage enable row level security;
revoke all on public.survey_coverage from anon, authenticated;

-- The last home day the selector looked at each household, so a day with nothing to ask is tried
-- once (FR-011 step 6), and a 09:00 the notifier missed is caught up later that day. Service role only.
create table public.survey_checks (
  family_id uuid primary key references public.families (id) on delete cascade,
  checked_on date not null
);
alter table public.survey_checks enable row level security;
revoke all on public.survey_checks from anon, authenticated;

-- FR-010: the households due a check-in at `p_now`. Founders (joined, not left), from 09:00 home
-- time (UTC without a home time zone), not looked at yet today, with no open check-in, and either
-- 14 home days since the last one or, never asked, 3 days since joining.
create function public.checkin_due_families(p_now timestamptz)
returns table (family_id uuid, time_zone text, today date)
language sql stable security definer set search_path = '' as $$
  with f as (
    select fa.id, fa.founders_joined_at, coalesce(s.home_time_zone, 'UTC') as tz
    from public.families fa
    left join public.family_calendar_settings s on s.family_id = fa.id
    where fa.founders_joined_at is not null and fa.founders_left_at is null
  ), l as (
    select f.*, (p_now at time zone f.tz) as local from f
  )
  select l.id, l.tz, l.local::date
  from l
  where l.local::time >= time '09:00'
    and not exists (select 1 from public.survey_checks c where c.family_id = l.id and c.checked_on >= l.local::date)
    and not exists (select 1 from public.survey_instances i where i.family_id = l.id and i.status = 'open' and i.expires_at > p_now)
    and coalesce(
      (select max(i.created_at at time zone l.tz)::date from public.survey_instances i where i.family_id = l.id) <= l.local::date - 14,
      l.founders_joined_at <= p_now - interval '3 days'
    )
$$;
revoke all on function public.checkin_due_families(timestamptz) from public, anon, authenticated;
grant execute on function public.checkin_due_families(timestamptz) to service_role;

-- FR-009/FR-013: open check-ins past their 7 days expire. A set nobody answered can be asked once
-- more; when it expires unanswered a second time, it counts as covered anyway. Returns how many
-- expired. (082 also removes their check-in reminders here.)
create function public.expire_survey_instances(p_now timestamptz) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  gone integer;
begin
  with expired as (
    update public.survey_instances set status = 'expired'
    where status = 'open' and expires_at <= p_now
    returning id, family_id, sets
  ), twice as (
    insert into public.survey_coverage (family_id, feature, scenario, version, covered_at, instance_id)
    select e.family_id, (s ->> 'feature')::public.usage_feature, s ->> 'scenario', (s ->> 'version')::integer, p_now, e.id
    from expired e
    cross join lateral jsonb_array_elements(e.sets) s
    where exists (
      select 1 from public.survey_instances i
      where i.family_id = e.family_id and i.id <> e.id and i.status = 'expired'
        and i.sets @> jsonb_build_array(jsonb_build_object('feature', s -> 'feature', 'scenario', s -> 'scenario', 'version', s -> 'version'))
    )
    on conflict do nothing
  )
  select count(*) into gone from expired;
  return gone;
end;
$$;
revoke all on function public.expire_survey_instances(timestamptz) from public, anon, authenticated;
grant execute on function public.expire_survey_instances(timestamptz) to service_role;

-- FR-009: a new check-in for a household, open for 7 days. Returns its id.
create function public.create_survey_instance(p_family uuid, p_sets jsonb, p_snapshot jsonb, p_source text, p_now timestamptz)
returns uuid
language sql security definer set search_path = '' as $$
  insert into public.survey_instances (family_id, sets, snapshot, source, created_at, expires_at)
  values (p_family, p_sets, p_snapshot, p_source, p_now, p_now + interval '7 days')
  returning id
$$;
revoke all on function public.create_survey_instance(uuid, jsonb, jsonb, text, timestamptz) from public, anon, authenticated;
grant execute on function public.create_survey_instance(uuid, jsonb, jsonb, text, timestamptz) to service_role;

-- The selector looked at a household on its home day `p_day`, whatever it found.
create function public.mark_survey_checked(p_family uuid, p_day date) returns void
language sql security definer set search_path = '' as $$
  insert into public.survey_checks (family_id, checked_on) values (p_family, p_day)
  on conflict (family_id) do update set checked_on = greatest(survey_checks.checked_on, excluded.checked_on)
$$;
revoke all on function public.mark_survey_checked(uuid, date) from public, anon, authenticated;
grant execute on function public.mark_survey_checked(uuid, date) to service_role;

-- 079's nightly purge, made safe against a family deleted while it runs (seen with 081's tests
-- running beside it): the statement that writes the first and last days locks the families it
-- reads (`for key share`), so a family deleted meanwhile is left out instead of failing the
-- foreign key. Otherwise unchanged.
create or replace function public.purge_feature_usage() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  gone integer;
begin
  insert into public.feature_usage_features (family_id, feature, first_day, last_day)
    select d.family_id, d.feature, min(d.day), max(d.day) from public.feature_usage_days d
    where d.family_id in (
      select f.id from public.families f
      where exists (select 1 from public.feature_usage_days u where u.family_id = f.id)
      for key share
    )
    group by d.family_id, d.feature
    on conflict (family_id, feature) do update
      set first_day = least(feature_usage_features.first_day, excluded.first_day),
          last_day = greatest(feature_usage_features.last_day, excluded.last_day);
  delete from public.feature_usage_days where day < current_date - 120;
  get diagnostics gone = row_count;
  return gone;
end;
$$;
