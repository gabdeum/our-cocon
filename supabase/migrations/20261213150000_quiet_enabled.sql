-- Spec 100 FR-010: Menu › Notifications › "Pause at night". On (the default), to-dos and check-ins
-- wait for the end of the member's quiet hours as before (spec 059); off, nothing is held for them.
-- The member's own row, like the hours themselves (RLS unchanged: only they read and write it).
alter table public.member_calendar_settings
  add column quiet_enabled boolean not null default true;

-- The family's quiet hours for "Notifies {name} at …" (spec 059, L149): null hours for a member who
-- turned the pause off, so the app shows the due time.
create or replace function public.family_quiet_hours() returns table (member_id uuid, quiet_from text, quiet_to text, time_format text)
language sql stable security definer set search_path = '' as $$
  select m.id,
    case when coalesce(s.quiet_enabled, true) then coalesce(s.quiet_from, '22:00') end,
    case when coalesce(s.quiet_enabled, true) then coalesce(s.quiet_to, '07:00') end,
    coalesce(s.time_format, 'automatic')
  from public.members m
  left join public.member_calendar_settings s on s.user_id = m.user_id and s.family_id = m.family_id
  where m.family_id = public.my_family_id() and m.user_id is not null
$$;
revoke all on function public.family_quiet_hours() from public, anon;
grant execute on function public.family_quiet_hours() to authenticated;
