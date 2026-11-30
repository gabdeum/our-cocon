-- Spec 083: check-in emails (sent by the notifier, one-click unsubscribe through the
-- `checkin-unsubscribe` Edge Function), the app owner's override for their own household, and the
-- results views (service role only).

-- --- App admins (FR-005, build plan Q7) ----------------------------------------------------------

-- The app owner, set by hand in SQL (docs/operations.md). Not a family role. Nobody reads or writes
-- it through the API; `is_app_admin()` answers for the signed-in person, in the app only: never
-- for an AI assistant's token (`client_id`), even one the admin connected.
create table public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;

create function public.is_app_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}') ->> 'client_id' is null
    and exists (select 1 from public.app_admins a where a.user_id = auth.uid())
$$;
revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated, service_role;

-- --- Email opt-out (FR-003) ----------------------------------------------------------------------

-- Stops check-in emails only; the reminder and the push stay.
alter table public.members add column checkin_email_opt_out boolean not null default false;

-- The unsubscribe link's token: random, one per recipient, readable only by that member (082's
-- policy), so it can't be guessed. `unsubscribed_at`: the link was used from this email;
-- `unsubscribe_tracked_at`: the notifier sent `checkin_email_unsubscribed` for it.
alter table public.survey_recipients
  add column unsubscribe_token uuid not null default gen_random_uuid(),
  add column unsubscribed_at timestamptz,
  add column unsubscribe_tracked_at timestamptz;
create unique index survey_recipients_unsubscribe_token on public.survey_recipients (unsubscribe_token);
create index survey_recipients_unsubscribed on public.survey_recipients (instance_id) where unsubscribed_at is not null and unsubscribe_tracked_at is null;

-- --- Override (FR-006, FR-007) -------------------------------------------------------------------

-- `feature.scenario` keys, at most 12.
create function public._forced_sets_ok(v jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(v) = 'array' and jsonb_array_length(v) <= 12
    and not exists (select 1 from jsonb_array_elements(v) x
      where jsonb_typeof(x) <> 'string' or (x #>> '{}') !~ '^[a-z_]{1,40}\.(heavy|light|lapsed|never_used)$')
$$;

-- Exactly {reminder, push, email}, each true or false.
create function public._checkin_channels_ok(v jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(v) = 'object'
    and (select array_agg(k order by k) from jsonb_object_keys(v) k) = array['email', 'push', 'reminder']
    and jsonb_typeof(v -> 'reminder') = 'boolean' and jsonb_typeof(v -> 'push') = 'boolean' and jsonb_typeof(v -> 'email') = 'boolean'
$$;

-- One row per household with an override; while it exists, the household's check-ins are
-- `source = 'override'` (FR-012) and stay out of the results. Only an app admin reads or writes it,
-- and only for their own household.
create table public.survey_overrides (
  family_id uuid primary key references public.families (id) on delete cascade,
  paused boolean not null default false,
  -- Null: the usual 14 days.
  cadence_days integer check (cadence_days between 1 and 60),
  ignore_coverage boolean not null default false,
  forced_sets jsonb not null default '[]' check (public._forced_sets_ok(forced_sets)),
  channels jsonb not null default '{"reminder": true, "push": true, "email": true}' check (public._checkin_channels_ok(channels)),
  -- FR-009: "Send a check-in now"; the notifier's next minute makes it and clears this.
  send_requested_at timestamptz,
  updated_by uuid references public.members (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.survey_overrides enable row level security;
revoke all on public.survey_overrides from anon, authenticated;
grant select, insert, update, delete on public.survey_overrides to authenticated;
create policy survey_overrides_admin on public.survey_overrides for all to authenticated
  using (public.is_app_admin() and family_id = public.my_family_id())
  with check (public.is_app_admin() and family_id = public.my_family_id());

create function public._stamp_survey_override() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := public._my_member_id();
  return new;
end;
$$;
create trigger survey_overrides_stamp before insert or update on public.survey_overrides
  for each row execute function public._stamp_survey_override();

-- 081 FR-010 with the override (L177): `paused` is never due, `cadence_days` replaces 14, and a
-- "Send now" request is due at once (whatever the time, the day's check, the cadence or the pause).
-- Also says how to pick: the source, coverage ignored, the sets asked first. The return type
-- changes, so it's made again.
drop function public.checkin_due_families(timestamptz);
create function public.checkin_due_families(p_now timestamptz)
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
revoke all on function public.checkin_due_families(timestamptz) from public, anon, authenticated;
grant execute on function public.checkin_due_families(timestamptz) to service_role;

-- The notifier handled a household's override: the request and the sets asked first are used up.
create function public.survey_override_used(p_family uuid) returns void
language sql security definer set search_path = '' as $$
  update public.survey_overrides set send_requested_at = null, forced_sets = '[]' where family_id = p_family
$$;
revoke all on function public.survey_override_used(uuid) from public, anon, authenticated;
grant execute on function public.survey_override_used(uuid) to service_role;

-- As in 082, plus FR-012: a household with an override always gets `source = 'override'`, and with
-- the reminder channel off (FR-007) its members are asked without a reminder.
create or replace function public.create_survey_instance(p_family uuid, p_sets jsonb, p_snapshot jsonb, p_source text, p_now timestamptz)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  made uuid;
  tz text := coalesce((select s.home_time_zone from public.family_calendar_settings s where s.family_id = p_family), 'UTC');
  o public.survey_overrides;
  today timestamptz;
begin
  select * into o from public.survey_overrides x where x.family_id = p_family;
  if o.family_id is not null then
    p_source := 'override';
  end if;
  insert into public.survey_instances (family_id, sets, snapshot, source, created_at, expires_at)
  values (p_family, p_sets, p_snapshot, p_source, p_now, p_now + interval '7 days')
  returning id into made;
  today := (p_now at time zone tz)::date::timestamp at time zone tz;
  insert into public.survey_recipients (instance_id, family_id, member_id)
    select made, p_family, m.id from public.members m where m.family_id = p_family and m.user_id is not null;
  if coalesce((o.channels ->> 'reminder')::boolean, true) then
    perform set_config('cocon.checkin_write', 'on', true);
    insert into public.reminders (family_id, title, notes, assignee_id, due_at, has_time, repeat_rule, rollover, source, created_by, kind, survey_instance_id)
      select p_family, '2-minute check-in', null, r.member_id, today, false, null, 'none', 'app', null, 'checkin', made
      from public.survey_recipients r where r.instance_id = made;
    perform set_config('cocon.checkin_write', '', true);
  end if;
  return made;
end;
$$;

-- As in 082, plus FR-007: no pushes for an override check-in with the push channel off.
create or replace function public.checkin_push_candidates(p_now timestamptz)
returns table (instance_id uuid, family_id uuid, member_id uuid, kind text, due_at timestamptz, time_zone text, snapshot jsonb, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with c as (
    select r.instance_id, r.family_id, r.member_id, r.status, r.pushed_at, r.followed_up_at, i.created_at, i.expires_at, i.snapshot,
      coalesce(s.home_time_zone, 'UTC') as tz
    from public.survey_recipients r
    join public.survey_instances i on i.id = r.instance_id
    join public.families f on f.id = r.family_id
    left join public.family_calendar_settings s on s.family_id = r.family_id
    left join public.survey_overrides o on o.family_id = r.family_id
    where i.status = 'open' and i.expires_at > p_now and r.status in ('pending', 'in_progress')
      and f.founders_joined_at is not null and f.founders_left_at is null
      and (r.pushed_at is null or r.followed_up_at is null)
      and not (i.source = 'override' and coalesce((o.channels ->> 'push')::boolean, true) = false)
  ), d as (
    select c.*, (((c.created_at at time zone c.tz)::date + 3) + time '18:00') at time zone c.tz as follow_up_at from c
  )
  select d.instance_id, d.family_id, d.member_id, 'created', d.created_at, d.tz, d.snapshot, d.expires_at
    from d where d.pushed_at is null and d.status = 'pending' and d.follow_up_at > p_now
  union all
  select d.instance_id, d.family_id, d.member_id, 'follow_up', d.follow_up_at, d.tz, d.snapshot, d.expires_at
    from d where d.followed_up_at is null and d.follow_up_at <= p_now
$$;

-- --- Emails (FR-001, FR-004) ---------------------------------------------------------------------

-- Who gets a check-in's email at `p_now`: each member asked who hasn't started it, has an email
-- address, hasn't stopped check-in emails, and isn't in an override household with the email
-- channel off. Once only (`emailed_at`). With what the email says: their name, their language (the
-- app's setting, else their newest phone's, else their account's), the check-in, its last day, and
-- the unsubscribe token.
create function public.checkin_email_candidates(p_now timestamptz)
returns table (instance_id uuid, family_id uuid, member_id uuid, email text, name text, language text, device_lang text,
  snapshot jsonb, expires_at timestamptz, time_zone text, unsubscribe_token uuid)
language sql stable security definer set search_path = '' as $$
  select r.instance_id, r.family_id, r.member_id, u.email::text, m.display_name, m.language,
    coalesce(
      (select d.prefs ->> 'lang' from public.push_devices d where d.member_id = m.id and d.disabled_at is null order by d.last_seen_at desc limit 1),
      u.raw_user_meta_data ->> 'lang'
    ),
    i.snapshot, i.expires_at, coalesce(s.home_time_zone, 'UTC'), r.unsubscribe_token
  from public.survey_recipients r
  join public.survey_instances i on i.id = r.instance_id
  join public.families f on f.id = r.family_id
  join public.members m on m.id = r.member_id
  join auth.users u on u.id = m.user_id
  left join public.family_calendar_settings s on s.family_id = r.family_id
  left join public.survey_overrides o on o.family_id = r.family_id
  where i.status = 'open' and i.expires_at > p_now and r.status = 'pending' and r.emailed_at is null
    and f.founders_joined_at is not null and f.founders_left_at is null
    and not m.checkin_email_opt_out
    and nullif(btrim(u.email), '') is not null
    and not (i.source = 'override' and coalesce((o.channels ->> 'email')::boolean, true) = false)
$$;
revoke all on function public.checkin_email_candidates(timestamptz) from public, anon, authenticated;
grant execute on function public.checkin_email_candidates(timestamptz) to service_role;

-- FR-003: the email's "Stop check-in emails" (the `checkin-unsubscribe` Edge Function, with the
-- service role). Returns the member's language setting for the page it shows, or null for a token
-- that isn't one.
create function public.checkin_unsubscribe(p_token uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  who uuid;
  lang text;
begin
  update public.survey_recipients set unsubscribed_at = coalesce(unsubscribed_at, now())
    where unsubscribe_token = p_token
    returning member_id into who;
  if who is null then
    return null;
  end if;
  update public.members set checkin_email_opt_out = true where id = who returning language into lang;
  return lang;
end;
$$;
revoke all on function public.checkin_unsubscribe(uuid) from public, anon, authenticated;
grant execute on function public.checkin_unsubscribe(uuid) to service_role;

-- --- Admin actions (FR-009, FR-011) --------------------------------------------------------------

-- FR-009: "Send a check-in now". Expires my household's open check-in, then asks the notifier for a
-- new one (its next minute). Makes the override row if there's none, so it's tagged (FR-012).
create function public.admin_send_checkin_now() returns void
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
begin
  if not public.is_app_admin() or fam is null then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if not exists (select 1 from public.families f where f.id = fam and f.founders_joined_at is not null and f.founders_left_at is null) then
    raise exception 'not_a_founder';
  end if;
  update public.survey_instances set expires_at = greatest(now(), created_at + interval '1 microsecond')
    where family_id = fam and status = 'open';
  perform public.expire_survey_instances(now() + interval '1 microsecond');
  insert into public.survey_overrides (family_id, send_requested_at) values (fam, now())
    on conflict (family_id) do update set send_requested_at = excluded.send_requested_at;
  delete from public.survey_checks where family_id = fam;
end;
$$;

-- FR-011: "Reset our check-in history". My household's check-ins, answers, coverage and the day's
-- check go; the override settings stay.
create function public.admin_reset_checkins() returns void
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
begin
  if not public.is_app_admin() or fam is null then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  perform set_config('cocon.checkin_write', 'on', true);
  delete from public.reminders where family_id = fam and kind = 'checkin';
  delete from public.survey_coverage where family_id = fam;
  delete from public.survey_responses where family_id = fam;
  delete from public.survey_recipients where family_id = fam;
  delete from public.survey_instances where family_id = fam;
  delete from public.survey_checks where family_id = fam;
  perform set_config('cocon.checkin_write', '', true);
end;
$$;
revoke all on function public.admin_send_checkin_now(), public.admin_reset_checkins() from public, anon;
grant execute on function public.admin_send_checkin_now(), public.admin_reset_checkins() to authenticated;
revoke all on function public._stamp_survey_override() from public, anon, authenticated;
-- The override's checks run as whoever writes it.
revoke all on function public._forced_sets_ok(jsonb), public._checkin_channels_ok(jsonb) from public, anon;
grant execute on function public._forced_sets_ok(jsonb), public._checkin_channels_ok(jsonb) to authenticated, service_role;

-- --- Results (FR-013, FR-014) --------------------------------------------------------------------
-- Read in the SQL console (or with the service role), never through the client API. Override
-- households' check-ins are left out (SC-004).

-- Every question asked in a real check-in, as last asked, with its set (none for the closing one).
create view public._checkin_questions with (security_invoker = true) as
  select distinct on (x.question ->> 'id')
    x.question ->> 'id' as question_id, x.set_json ->> 'feature' as feature, x.set_json ->> 'scenario' as scenario,
    (x.set_json ->> 'version')::integer as version, x.question ->> 'type' as type
  from public.survey_instances i
  cross join lateral (
    select st as set_json, qq as question from jsonb_array_elements(i.snapshot -> 'sets') st cross join lateral jsonb_array_elements(st -> 'questions') qq
    union all select null::jsonb, i.snapshot -> 'closing'
  ) x
  where i.source <> 'override' and x.question ->> 'id' is not null
  order by x.question ->> 'id', i.created_at desc;

-- Real answers (skipped questions left out).
create view public._checkin_answers with (security_invoker = true) as
  select r.question_id, r.value, r.answered_at
  from public.survey_responses r
  join public.survey_instances i on i.id = r.instance_id
  where i.source <> 'override' and r.value is not null;

-- Per question: how many answered, the average rating, and how many picked each option (`other`
-- for a typed one; `yes` / `no` for yes/no).
create view public.checkin_results_by_question with (security_invoker = true) as
  with picks as (
    select a.question_id, p.pick
    from public._checkin_answers a
    join public._checkin_questions q on q.question_id = a.question_id and q.type in ('single_choice', 'multi_choice', 'top_n', 'yes_no')
    cross join lateral (
      select case when a.value = 'true'::jsonb then 'yes' else 'no' end where jsonb_typeof(a.value) = 'boolean'
      union all select a.value #>> '{}' where jsonb_typeof(a.value) = 'string'
      union all select x #>> '{}' from jsonb_array_elements(case jsonb_typeof(a.value) when 'array' then a.value when 'object' then coalesce(a.value -> 'ids', '[]'::jsonb) else '[]'::jsonb end) x
      union all select 'other' where jsonb_typeof(a.value) = 'object' and a.value ? 'other'
    ) p(pick)
  )
  select q.question_id, q.feature, q.scenario, q.version, q.type,
    (select count(*) from public._checkin_answers a where a.question_id = q.question_id) as answers,
    case when q.type = 'rating_5' then
      (select round(avg((a.value #>> '{}')::numeric), 2) from public._checkin_answers a where a.question_id = q.question_id and jsonb_typeof(a.value) = 'number')
    end as average,
    case when q.type in ('single_choice', 'multi_choice', 'top_n', 'yes_no') then
      coalesce((select jsonb_object_agg(c.pick, c.n) from (select p.pick, count(*) as n from picks p where p.question_id = q.question_id group by p.pick) c), '{}'::jsonb)
    end as option_counts
  from public._checkin_questions q;

-- What people wrote (text answers and "Other…"), with no member or household, to read them anonymously.
create view public.checkin_text_answers with (security_invoker = true) as
  select a.question_id, q.feature, a.answered_at,
    case when jsonb_typeof(a.value) = 'string' then a.value #>> '{}' else a.value ->> 'other' end as value
  from public._checkin_answers a
  join public._checkin_questions q on q.question_id = a.question_id
  where (q.type in ('short_text', 'long_text') and jsonb_typeof(a.value) = 'string' and btrim(a.value #>> '{}') <> '')
    or (jsonb_typeof(a.value) = 'object' and a.value ? 'other');

-- Per week the check-ins were made: members asked, who opened it (answered something or sent it),
-- sent it, and skipped it.
create view public.checkin_response_rate with (security_invoker = true) as
  select date_trunc('week', i.created_at)::date as week,
    count(*) as sent,
    count(*) filter (where r.status in ('in_progress', 'done')
      or exists (select 1 from public.survey_responses x where x.instance_id = r.instance_id and x.member_id = r.member_id)) as opened,
    count(*) filter (where r.status = 'done') as done,
    count(*) filter (where r.status = 'skipped') as skipped
  from public.survey_recipients r
  join public.survey_instances i on i.id = r.instance_id
  where i.source <> 'override'
  group by 1;

revoke all on public._checkin_questions, public._checkin_answers, public.checkin_results_by_question,
  public.checkin_text_answers, public.checkin_response_rate from public, anon, authenticated;
grant select on public._checkin_questions, public._checkin_answers, public.checkin_results_by_question,
  public.checkin_text_answers, public.checkin_response_rate to service_role;
