-- Spec 103 FR-005: Help & feedback's Founders' circle row. "Next check-in in {n} days" and "Answer
-- now", for the member's own household only. The cadence, the pause and the override stay
-- admin-only (spec 083): this gives back only the date and the open check-in.
-- Null for a household that isn't a founder (the row is hidden). `next_on` follows
-- checkin_due_families: the last check-in's home date + the cadence (14, or the override's), else
-- the joining date + 3 days; null while paused, and for a review household (it gets none).
-- `open_instance_id`: the open check-in the member hasn't sent yet, if any.
create function public.my_checkin_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  with f as (
    select fa.id, fa.founders_joined_at, coalesce(s.home_time_zone, 'UTC') as tz,
      coalesce(o.paused, false) or public._is_review_family(fa.id) as paused,
      coalesce(o.cadence_days, 14) as cadence
    from public.families fa
    left join public.family_calendar_settings s on s.family_id = fa.id
    left join public.survey_overrides o on o.family_id = fa.id
    where fa.id = public.my_family_id() and fa.founders_joined_at is not null and fa.founders_left_at is null
  )
  select jsonb_build_object(
    'today', (now() at time zone f.tz)::date,
    'next_on', case when not f.paused then coalesce(
      (select max(i.created_at at time zone f.tz)::date from public.survey_instances i where i.family_id = f.id) + f.cadence,
      (f.founders_joined_at at time zone f.tz)::date + 3
    ) end,
    'open_instance_id', (
      select i.id from public.survey_instances i
      join public.survey_recipients r on r.instance_id = i.id and r.member_id = public._my_member_id()
      where i.family_id = f.id and i.status = 'open' and i.expires_at > now() and r.status in ('pending', 'in_progress')
      order by i.created_at desc limit 1
    )
  )
  from f
$$;
revoke all on function public.my_checkin_status() from public, anon;
grant execute on function public.my_checkin_status() to authenticated;
