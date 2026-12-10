-- Spec 096 (Home v2) FR-004, FR-008: Home's "My to-dos" card and its quick button show only my
-- to-dos: assigned to me or to Everyone (the same "Mine" rule as reminders_section). `total` is
-- every open one on Home (overdue or due today, not snoozed), for the To-dos quick button.
-- Check-in rows are always the caller's own (RLS on reminders), so they stay first either way.
drop function public.reminders_home(text);

create function public.reminders_home(p_tz text default null, p_mine boolean default false) returns jsonb
language sql stable set search_path = '' as $$
  with s as (
    select * from public._reminder_state(public.my_family_id(), p_tz, now()) s
    where not coalesce(p_mine, false) or s.assignee_id is null or s.assignee_id = public._my_member_id()
  )
  select jsonb_build_object(
    'rows', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.kind <> 'checkin', t.section <> 'overdue', t.sort_at, t.id)
      from (select * from s where s.on_home order by s.kind <> 'checkin', s.section <> 'overdue', s.sort_at, s.id limit 3) t
    ), '[]'::jsonb),
    'more_today', greatest((select count(*) from s where s.on_home) - 3, 0),
    'snoozed', (select count(*) from s where s.snoozed),
    'total', (select count(*) from s where s.on_home)
  )
$$;

revoke execute on function public.reminders_home(text, boolean) from public, anon;
grant execute on function public.reminders_home(text, boolean) to authenticated, service_role;
