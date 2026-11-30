-- Spec 082: each check-in (081) reaches every founder member who has the app as a special reminder
-- (`reminders.kind = 'checkin'`). Tapping it opens the form, which saves each answer as the member
-- moves on (`survey_responses`); sending it completes their reminder. Who was asked and how far they
-- got is `survey_recipients`. Expiry (and leaving the circle) removes the reminders for good (Q6).

-- --- Check-in reminders (FR-001) ------------------------------------------------------------------

alter table public.survey_instances
  add constraint survey_instances_id_family unique (id, family_id),
  -- FR-014: the first member to send it, for the entitlements spec (+1 month per check-in).
  add column first_completed_at timestamptz,
  add column first_completed_by uuid references public.members (id) on delete set null;

alter table public.reminders
  add column kind text not null default 'task' check (kind in ('task', 'checkin')),
  add column survey_instance_id uuid references public.survey_instances (id) on delete cascade,
  add constraint reminders_checkin_instance check ((kind = 'checkin') = (survey_instance_id is not null));
create unique index reminders_checkin_member on public.reminders (survey_instance_id, assignee_id) where kind = 'checkin';

-- A check-in reminder is the database's: members can only snooze theirs ("Later", FR-005). Ticking,
-- editing and deleting go through the functions below (`cocon.checkin_write`), and assistants never
-- touch one. Security definer: assistants can't use the auth schema themselves. Nobody makes one by
-- hand or turns a task into one.
create function public._guard_checkin_reminder() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  stamps constant text[] := array['updated_at', 'updated_by', 'snoozed_until'];
begin
  if auth.uid() is null or current_setting('cocon.checkin_write', true) = 'on' then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    if new.kind <> 'task' or new.survey_instance_id is not null then
      raise exception 'checkin_reminder' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.kind = 'checkin' then
      raise exception 'checkin_reminder' using errcode = '42501';
    end if;
    return old;
  end if;
  if new.kind is distinct from old.kind or new.survey_instance_id is distinct from old.survey_instance_id
    or old.kind = 'checkin' and (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}') ->> 'client_id' is not null or old.assignee_id is distinct from public._my_member_id()
      or (to_jsonb(new) - stamps) <> (to_jsonb(old) - stamps)) then
    raise exception 'checkin_reminder' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger reminders_checkin_guard before insert or update or delete on public.reminders
  for each row execute function public._guard_checkin_reminder();

-- Each check-in reminder is its member's alone: nobody else in the family reads or snoozes it (lists,
-- live changes or the API), and no assistant sees one. The notifier and the functions below run
-- as the owner, so they aren't held by this.
create policy reminders_checkin_owner on public.reminders as restrictive for all to authenticated, cocon_assistant
  using (kind = 'task' or (assignee_id = public._my_member_id() and coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}') ->> 'client_id' is null))
  with check (kind = 'task' or (assignee_id = public._my_member_id() and coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}') ->> 'client_id' is null));

-- Nor does a check-in ever get dates of its own (ticked or missed): it's sent or skipped instead.
create function public._guard_checkin_occurrence() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('cocon.checkin_write', true), '') <> 'on'
    and exists (select 1 from public.reminders r where r.id = new.reminder_id and r.kind = 'checkin') then
    raise exception 'checkin_reminder' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger reminder_occurrences_checkin_guard before insert or update on public.reminder_occurrences
  for each row execute function public._guard_checkin_occurrence();

-- Check-ins stay out of the activity log: the log trigger only sees tasks.
drop trigger reminders_log_assistant on public.reminders;
create trigger reminders_log_assistant after insert or update on public.reminders
  for each row when (new.kind = 'task') execute function public._log_assistant_write();
create trigger reminders_log_assistant_delete after delete on public.reminders
  for each row when (old.kind = 'task') execute function public._log_assistant_write();

-- And out of 079's usage: snoozing or answering a check-in isn't using reminders.
create or replace function public._track_usage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from changed c where c.family_id = public.my_family_id() and coalesce(to_jsonb(c) ->> 'kind', 'task') <> 'checkin') then
    perform public._record_usage(tg_argv[0]::public.usage_feature);
    if public._request_source() <> 'app' then
      perform public._record_usage('assistant');
    end if;
  end if;
  return null;
end;
$$;

-- --- Recipients and answers (FR-002, FR-011) -----------------------------------------------------

-- FR-002: one row per member with an account when the check-in is made. Service role and the
-- functions below write it; a member reads their own.
create table public.survey_recipients (
  instance_id uuid not null,
  family_id uuid not null,
  member_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'done', 'skipped')),
  pushed_at timestamptz,
  -- FR-016: the day-3 push went out (once only).
  followed_up_at timestamptz,
  emailed_at timestamptz,
  completed_at timestamptz,
  primary key (instance_id, member_id),
  foreign key (instance_id, family_id) references public.survey_instances (id, family_id) on delete cascade,
  -- Q11: deleting a member takes their part with them.
  foreign key (member_id, family_id) references public.members (id, family_id) on delete cascade
);
create index survey_recipients_member on public.survey_recipients (member_id);
create index survey_recipients_open on public.survey_recipients (instance_id) where status in ('pending', 'in_progress');
alter table public.survey_recipients enable row level security;
revoke all on public.survey_recipients from anon, authenticated;
grant select on public.survey_recipients to authenticated;
create policy survey_recipients_select on public.survey_recipients for select to authenticated
  using (family_id = public.my_family_id() and member_id = public._my_member_id());

-- FR-011: one answer per member and question. `value` null: the question was skipped (seen, not
-- answered), so reopening the form carries on after it. A member reads only their own answers.
create table public.survey_responses (
  instance_id uuid not null,
  member_id uuid not null,
  family_id uuid not null,
  question_id text not null check (char_length(question_id) between 1 and 200),
  value jsonb,
  answered_at timestamptz not null default now(),
  primary key (instance_id, member_id, question_id),
  foreign key (instance_id, member_id) references public.survey_recipients (instance_id, member_id) on delete cascade
);
alter table public.survey_responses enable row level security;
revoke all on public.survey_responses from anon, authenticated;
grant select on public.survey_responses to authenticated;
create policy survey_responses_select on public.survey_responses for select to authenticated
  using (family_id = public.my_family_id() and member_id = public._my_member_id());

-- --- Making one (FR-003) -------------------------------------------------------------------------

-- As in 081, plus a recipient and a reminder for each member with the app: "2-minute check-in", for
-- them, due today (home time, UTC without one), no time, no repeat, no nudges.
create or replace function public.create_survey_instance(p_family uuid, p_sets jsonb, p_snapshot jsonb, p_source text, p_now timestamptz)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  made uuid;
  tz text := coalesce((select s.home_time_zone from public.family_calendar_settings s where s.family_id = p_family), 'UTC');
  today timestamptz;
begin
  insert into public.survey_instances (family_id, sets, snapshot, source, created_at, expires_at)
  values (p_family, p_sets, p_snapshot, p_source, p_now, p_now + interval '7 days')
  returning id into made;
  today := (p_now at time zone tz)::date::timestamp at time zone tz;
  insert into public.survey_recipients (instance_id, family_id, member_id)
    select made, p_family, m.id from public.members m where m.family_id = p_family and m.user_id is not null;
  perform set_config('cocon.checkin_write', 'on', true);
  insert into public.reminders (family_id, title, notes, assignee_id, due_at, has_time, repeat_rule, rollover, source, created_by, kind, survey_instance_id)
    select p_family, '2-minute check-in', null, r.member_id, today, false, null, 'none', 'app', null, 'checkin', made
    from public.survey_recipients r where r.instance_id = made;
  perform set_config('cocon.checkin_write', '', true);
  return made;
end;
$$;

-- --- Answering (FR-011, FR-012) ------------------------------------------------------------------

-- Whether `v` is an answer to question `q` (packages/feedback `answerSchema`): a rating 1–5, an
-- option id or `{"other": text}`, option ids or `{"ids": [...], "other": text}`, at most `max` for
-- top_n, a yes/no, or text up to 200 / 1000 characters.
create function public._checkin_answer_ok(q jsonb, v jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  t text := q ->> 'type';
  ids jsonb;
  other jsonb;
begin
  if t = 'rating_5' then
    return coalesce(jsonb_typeof(v) = 'number' and v::text in ('1', '2', '3', '4', '5'), false);
  elsif t = 'yes_no' then
    return coalesce(jsonb_typeof(v) = 'boolean', false);
  elsif t in ('short_text', 'long_text') then
    return coalesce(jsonb_typeof(v) = 'string' and char_length(v #>> '{}') <= case t when 'short_text' then 200 else 1000 end, false);
  elsif t = 'single_choice' then
    if jsonb_typeof(v) = 'object' then
      return coalesce(coalesce((q ->> 'other')::boolean, false) and (select array_agg(k) from jsonb_object_keys(v) k) = array['other']
        and jsonb_typeof(v -> 'other') = 'string' and char_length(btrim(v ->> 'other')) between 1 and 200, false);
    end if;
    return coalesce(jsonb_typeof(v) = 'string' and exists (select 1 from jsonb_array_elements(q -> 'options') o where o ->> 'id' = v #>> '{}'), false);
  elsif t in ('multi_choice', 'top_n') then
    ids := case when jsonb_typeof(v) = 'object' then v -> 'ids' else v end;
    if jsonb_typeof(v) = 'object' then
      other := v -> 'other';
      if t <> 'multi_choice' or not coalesce((q ->> 'other')::boolean, false) or not (v ?& array['ids', 'other'])
        or exists (select 1 from jsonb_object_keys(v) k where k not in ('ids', 'other'))
        or jsonb_typeof(other) is distinct from 'string' or char_length(btrim(other #>> '{}')) not between 1 and 200 then
        return false;
      end if;
    end if;
    return coalesce(jsonb_typeof(ids) = 'array'
      and jsonb_array_length(ids) between case when other is null then 1 else 0 end and case when t = 'top_n' then coalesce((q ->> 'max')::integer, 2) else 50 end
      and (select count(distinct x) from jsonb_array_elements(ids) x) = jsonb_array_length(ids)
      and not exists (select 1 from jsonb_array_elements(ids) x
        where jsonb_typeof(x) <> 'string' or not exists (select 1 from jsonb_array_elements(q -> 'options') o where o ->> 'id' = x #>> '{}')), false);
  end if;
  return false;
end;
$$;

-- My open part of an open check-in, locked, or an error the form understands.
create function public._my_checkin(p_instance uuid) returns public.survey_recipients
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public._my_member_id();
  mine public.survey_recipients;
begin
  select r.* into mine from public.survey_recipients r
    join public.survey_instances i on i.id = r.instance_id
    where r.instance_id = p_instance and r.member_id = me and i.family_id = public.my_family_id()
      and i.status = 'open' and i.expires_at > now()
    for update of r;
  if mine.instance_id is null then
    raise exception 'checkin_closed' using errcode = 'P0002';
  end if;
  return mine;
end;
$$;

-- FR-011: saves one answer (null = skipped) and marks me as started. FR-012 (L176): my first real
-- answer in a set covers it for the household.
create function public.save_checkin_answer(p_instance uuid, p_question text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mine public.survey_recipients := public._my_checkin(p_instance);
  snap jsonb := (select i.snapshot from public.survey_instances i where i.id = p_instance);
  v_q jsonb;
  v_set jsonb;
begin
  if mine.status in ('done', 'skipped') then
    raise exception 'checkin_closed' using errcode = 'P0002';
  end if;
  select x.set_json, x.question into v_set, v_q from (
    select st as set_json, qq as question from jsonb_array_elements(snap -> 'sets') st cross join lateral jsonb_array_elements(st -> 'questions') qq
    union all select null, snap -> 'closing'
  ) x where x.question ->> 'id' = p_question limit 1;
  if v_q is null then
    raise exception 'unknown_question' using errcode = '22023';
  end if;
  if p_value = 'null'::jsonb then
    p_value := null;
  end if;
  if p_value is not null and public._checkin_answer_ok(v_q, p_value) is not true then
    raise exception 'bad_answer' using errcode = '22023';
  end if;
  insert into public.survey_responses (instance_id, member_id, family_id, question_id, value, answered_at)
    values (p_instance, mine.member_id, mine.family_id, p_question, p_value, now())
    on conflict (instance_id, member_id, question_id) do update set value = excluded.value, answered_at = excluded.answered_at;
  update public.survey_recipients set status = 'in_progress'
    where instance_id = p_instance and member_id = mine.member_id and status = 'pending';
  if p_value is not null and v_set is not null then
    insert into public.survey_coverage (family_id, feature, scenario, version, covered_at, instance_id)
      values (mine.family_id, (v_set ->> 'feature')::public.usage_feature, v_set ->> 'scenario', (v_set ->> 'version')::integer, now(), p_instance)
      on conflict do nothing;
  end if;
end;
$$;

-- FR-009: done when everyone asked has sent or skipped it.
create function public._finish_survey_instance(p_instance uuid) returns void
language sql security definer set search_path = '' as $$
  update public.survey_instances i set status = 'completed'
  where i.id = p_instance and i.status = 'open'
    and not exists (select 1 from public.survey_recipients r where r.instance_id = i.id and r.status in ('pending', 'in_progress'))
$$;

-- Completes (or reopens) my check-in reminder, past the guard.
create function public._close_my_checkin_reminder(p_instance uuid, p_member uuid, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('cocon.checkin_write', 'on', true);
  update public.reminders set completed_at = case when p_done then now() end, snoozed_until = case when p_done then null else snoozed_until end
    where survey_instance_id = p_instance and kind = 'checkin' and assignee_id = p_member;
  perform set_config('cocon.checkin_write', '', true);
end;
$$;

-- FR-006, FR-014: Send. I'm done, my reminder is completed; the first to send it in the household is
-- kept on the check-in (returns true then).
create function public.submit_checkin(p_instance uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  mine public.survey_recipients := public._my_checkin(p_instance);
  first boolean;
begin
  if mine.status = 'skipped' then
    raise exception 'checkin_closed' using errcode = 'P0002';
  end if;
  if mine.status = 'done' then
    return false;
  end if;
  update public.survey_recipients set status = 'done', completed_at = now()
    where instance_id = p_instance and member_id = mine.member_id;
  perform public._close_my_checkin_reminder(p_instance, mine.member_id, true);
  update public.survey_instances set first_completed_at = now(), first_completed_by = mine.member_id
    where id = p_instance and first_completed_at is null;
  first := found;
  perform public._finish_survey_instance(p_instance);
  return first;
end;
$$;

-- FR-005: Skip from the reminder: no answers sent, the reminder goes.
create function public.skip_checkin(p_instance uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mine public.survey_recipients := public._my_checkin(p_instance);
begin
  if mine.status not in ('pending', 'in_progress') then
    raise exception 'checkin_closed' using errcode = 'P0002';
  end if;
  update public.survey_recipients set status = 'skipped' where instance_id = p_instance and member_id = mine.member_id;
  perform public._close_my_checkin_reminder(p_instance, mine.member_id, true);
  perform public._finish_survey_instance(p_instance);
end;
$$;

-- The Skip toast's Undo: back as it was (started if I'd answered something), the reminder and the
-- check-in open again, while it hasn't expired.
create function public.unskip_checkin(p_instance uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public._my_member_id();
begin
  -- My skip may have been the last one out.
  update public.survey_instances i set status = 'open'
    where i.id = p_instance and i.family_id = public.my_family_id() and i.status = 'completed' and i.expires_at > now()
      and exists (select 1 from public.survey_recipients r where r.instance_id = i.id and r.member_id = me and r.status = 'skipped');
  update public.survey_recipients r
    set status = case when exists (select 1 from public.survey_responses x where x.instance_id = r.instance_id and x.member_id = r.member_id) then 'in_progress' else 'pending' end
    from public.survey_instances i
    where r.instance_id = p_instance and r.member_id = me and r.status = 'skipped'
      and i.id = r.instance_id and i.family_id = public.my_family_id() and i.status = 'open' and i.expires_at > now();
  if not found then
    raise exception 'checkin_closed' using errcode = 'P0002';
  end if;
  perform public._close_my_checkin_reminder(p_instance, me, false);
end;
$$;

revoke all on function public._checkin_answer_ok(jsonb, jsonb), public._my_checkin(uuid), public._finish_survey_instance(uuid),
  public._close_my_checkin_reminder(uuid, uuid, boolean), public._guard_checkin_reminder(), public._guard_checkin_occurrence() from public, anon, authenticated;
revoke all on function public.save_checkin_answer(uuid, text, jsonb), public.submit_checkin(uuid), public.skip_checkin(uuid), public.unskip_checkin(uuid)
  from public, anon;
grant execute on function public.save_checkin_answer(uuid, text, jsonb), public.submit_checkin(uuid), public.skip_checkin(uuid), public.unskip_checkin(uuid)
  to authenticated;

-- --- Expiry (FR-008, Q6, L176) -------------------------------------------------------------------

-- As in 081, then: whoever hadn't answered is skipped, and the expired check-ins' reminders are
-- removed for good (never in Recently deleted).
create or replace function public.expire_survey_instances(p_now timestamptz) returns integer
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
  update public.survey_recipients r set status = 'skipped'
    from public.survey_instances i
    where i.id = r.instance_id and i.status = 'expired' and r.status in ('pending', 'in_progress');
  perform set_config('cocon.checkin_write', 'on', true);
  delete from public.reminders r using public.survey_instances i
    where r.kind = 'checkin' and r.survey_instance_id = i.id and i.status = 'expired';
  perform set_config('cocon.checkin_write', '', true);
  return gone;
end;
$$;

-- As in 080, plus FR-008: leaving the circle closes the open check-in at once.
create or replace function public.leave_founders_circle() returns int
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
  joined timestamptz;
begin
  if fam is null then
    raise exception 'not_in_family';
  end if;
  update public.families set founders_left_at = now()
    where id = fam and founders_joined_at is not null and founders_left_at is null
    returning founders_joined_at into joined;
  if joined is null then
    raise exception 'not_a_founder';
  end if;
  update public.survey_instances set expires_at = greatest(now(), created_at + interval '1 microsecond')
    where family_id = fam and status = 'open';
  perform public.expire_survey_instances(now() + interval '1 microsecond');
  return floor(extract(epoch from now() - joined) / 86400)::int;
end;
$$;

-- --- Pushes (FR-015, FR-016) ---------------------------------------------------------------------

-- What each recipient may be sent at `p_now`, before quiet hours (the notifier holds those): the
-- check-in's own push once it's made (while they haven't started), and the day-3 one at 18:00 home
-- time while they haven't sent it. Only open check-ins of founders.
create function public.checkin_push_candidates(p_now timestamptz)
returns table (instance_id uuid, family_id uuid, member_id uuid, kind text, due_at timestamptz, time_zone text, snapshot jsonb, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with c as (
    select r.instance_id, r.family_id, r.member_id, r.status, r.pushed_at, r.followed_up_at, i.created_at, i.expires_at, i.snapshot,
      coalesce(s.home_time_zone, 'UTC') as tz
    from public.survey_recipients r
    join public.survey_instances i on i.id = r.instance_id
    join public.families f on f.id = r.family_id
    left join public.family_calendar_settings s on s.family_id = r.family_id
    where i.status = 'open' and i.expires_at > p_now and r.status in ('pending', 'in_progress')
      and f.founders_joined_at is not null and f.founders_left_at is null
      and (r.pushed_at is null or r.followed_up_at is null)
  ), d as (
    select c.*, (((c.created_at at time zone c.tz)::date + 3) + time '18:00') at time zone c.tz as follow_up_at from c
  )
  select d.instance_id, d.family_id, d.member_id, 'created', d.created_at, d.tz, d.snapshot, d.expires_at
    from d where d.pushed_at is null and d.status = 'pending' and d.follow_up_at > p_now
  union all
  select d.instance_id, d.family_id, d.member_id, 'follow_up', d.follow_up_at, d.tz, d.snapshot, d.expires_at
    from d where d.followed_up_at is null and d.follow_up_at <= p_now
$$;
revoke all on function public.checkin_push_candidates(timestamptz) from public, anon, authenticated;
grant execute on function public.checkin_push_candidates(timestamptz) to service_role;

alter table public.notification_log drop constraint notification_log_kind_check;
alter table public.notification_log add constraint notification_log_kind_check check (kind in ('timer_done', 'reminder', 'todo', 'checkin', 'test'));

-- --- Reminder lists (FR-004, FR-007) -------------------------------------------------------------

-- As spec 058 left it, plus `kind` and `survey_instance_id`. A check-in is only its member's (each
-- has their own), never an assistant's, never late (it has no nudges, and stays in Today until it
-- expires), and comes first in Today. The return type changes, so it's made again.
drop function public._reminder_state(uuid, text, timestamptz);

create function public._reminder_state(p_family uuid, p_tz text, p_now timestamptz) returns table (
  id uuid, title text, notes text, assignee_id uuid, due_at timestamptz, has_time boolean,
  repeat_rule jsonb, repeat_from date, next_due_at timestamptz, rollover text, snoozed_until timestamptz,
  source text, created_by uuid, created_at timestamptz, updated_at timestamptz,
  due_on date, late_from timestamptz, late_hours integer, late_days integer, section text, on_home boolean, sort_at timestamptz,
  snoozed boolean, kind text, survey_instance_id uuid
)
language sql stable set search_path = '' as $$
  with z as (
    select tz, (p_now at time zone tz)::date as today, public._my_member_id() as me, coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}') ->> 'client_id' is null as in_app
    from public._reminder_time_zone(p_family, p_tz) tz
  ),
  r as (
    select r.*, z.tz, z.today,
      (r.due_at at time zone z.tz)::date as due_on,
      greatest(r.snoozed_until, r.due_at) as late_from,
      (greatest(r.snoozed_until, r.due_at) at time zone z.tz)::date as late_on,
      r.snoozed_until is not null and p_now < r.snoozed_until as by_hand
    from public.reminders r cross join z
    where r.family_id = p_family and r.deleted_at is null and r.completed_at is null
      and (r.kind = 'task' or z.in_app and r.assignee_id = z.me)
  ),
  l as (
    select r.*,
      r.kind = 'task' and not r.by_hand and case when r.has_time then p_now > r.late_from else r.today > r.late_on end as late
    from r
  ),
  -- "Next week", late, on another weekday: resting until its next weekday.
  w as (
    select l.*,
      l.late and l.rollover = 'week' and extract(dow from l.today) <> extract(dow from l.late_on) as resting,
      l.today + ((extract(dow from l.late_on)::integer - extract(dow from l.today)::integer + 7) % 7) as rest_on
    from l
  ),
  b as (
    select w.*,
      w.by_hand or w.resting as is_snoozed,
      case when w.resting then
        (case when w.has_time then w.rest_on + (w.due_at at time zone w.tz)::time else w.rest_on::timestamp end) at time zone w.tz
        else w.snoozed_until end as back_at
    from w
  ),
  s as (
    select b.*,
      -- The day it's due, or the day a snoozed one is back.
      case when b.is_snoozed then (b.back_at at time zone b.tz)::date else b.due_on end as on_day,
      b.late and not b.is_snoozed as late_now
    from b
  )
  select s.id, s.title, s.notes, s.assignee_id, s.due_at, s.has_time, s.repeat_rule, s.repeat_from, s.next_due_at,
    s.rollover, s.back_at, s.source::text, s.created_by, s.created_at, s.updated_at, s.due_on, s.late_from,
    case when s.late_now and s.has_time then floor(extract(epoch from p_now - s.late_from) / 3600)::integer else 0 end,
    case when not s.late_now then 0
      when s.has_time then floor(extract(epoch from p_now - s.late_from) / 86400)::integer
      else s.today - s.late_on end,
    case when s.late_now then 'overdue'
      when s.on_day <= s.today then 'today' when s.on_day = s.today + 1 then 'tomorrow' else 'later' end,
    not s.is_snoozed and ((not s.late_now and s.due_on <= s.today) or (s.late_now and s.rollover in ('hour', 'day', 'week'))),
    case when s.is_snoozed then s.back_at
      when s.late_now then s.late_from
      -- FR-004: first in Today (its day's start, before anything timed).
      when s.kind = 'checkin' then (s.today::timestamp at time zone s.tz)
      when s.has_time then s.due_at
      else ((s.late_on + 1)::timestamp at time zone s.tz) - interval '1 microsecond' end,
    s.is_snoozed, s.kind, s.survey_instance_id
  from s
$$;

grant execute on function public._reminder_state(uuid, text, timestamptz) to authenticated, service_role, cocon_assistant;

-- Home's card: the check-in first, even before late ones, so it's always in view.
create or replace function public.reminders_home(p_tz text default null) returns jsonb
language sql stable set search_path = '' as $$
  with s as (select * from public._reminder_state(public.my_family_id(), p_tz, now()))
  select jsonb_build_object(
    'rows', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.kind <> 'checkin', t.section <> 'overdue', t.sort_at, t.id)
      from (select * from s where s.on_home order by s.kind <> 'checkin', s.section <> 'overdue', s.sort_at, s.id limit 3) t
    ), '[]'::jsonb),
    'more_today', greatest((select count(*) from s where s.on_home) - 3, 0),
    'snoozed', (select count(*) from s where s.snoozed)
  )
$$;

-- FR-007: no nudges for check-ins (they have their own two pushes).
create or replace function public.todo_candidates(p_now timestamptz) returns table (family_id uuid, time_zone text, reminder jsonb)
language sql stable security definer set search_path = '' as $$
  select f.family_id, f.home_time_zone, to_jsonb(s)
  from public.family_calendar_settings f
  cross join lateral public._reminder_state(f.family_id, f.home_time_zone, p_now) s
  where f.home_time_zone is not null and s.kind = 'task'
    and exists (select 1 from public.reminders r where r.family_id = f.family_id and r.deleted_at is null and r.completed_at is null and r.kind = 'task')
$$;

-- Past titles: tasks only.
create or replace function public.suggest_reminder_titles(p_query text, p_limit int default 8)
returns table (title text, score double precision, last_reminder_id uuid, has_time boolean, due_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with q as (select replace(replace(replace(public._fold(left(p_query, 80)), '\', '\\'), '%', '\%'), '_', '\_') as q),
  seen as (
    select r.id, r.title, public._fold(r.title) as folded, r.created_at, r.has_time, r.due_at, r.due_at::date as day
    from public.reminders r
    where r.deleted_at is null and r.kind = 'task' and auth.jwt() ->> 'client_id' is null
  ),
  matched as (
    select s.*, case when s.folded like q.q || '%' then 0 else 1 end as rank
    from seen s, q
    where length(q.q) > 0 and (s.folded like q.q || '%' or s.folded like '% ' || q.q || '%')
  ),
  grouped as (
    select m.folded, min(m.rank) as rank,
      sum(power(0.5, abs(m.day - current_date) / 90.0)) as score,
      (array_agg(m.id order by m.day desc, m.created_at desc))[1] as last_reminder_id,
      max(m.day) as latest
    from matched m
    group by m.folded
  )
  select l.title, g.score::double precision, g.last_reminder_id, l.has_time, l.due_at
  from grouped g
  join matched l on l.id = g.last_reminder_id
  order by g.rank, g.score desc, g.latest desc
  limit least(greatest(coalesce(p_limit, 8), 1), 10);
$$;
