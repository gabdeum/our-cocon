-- Spec 085: "Looks good" on the onboarding Settings step saves everything in one write (FR-009),
-- and moves the person on to the Assistant step in the same transaction.
-- Per person (build plan Q5, decision 25): time format and week start (member_calendar_settings,
-- spec 029), units (member_recipe_settings, spec 051). Per family: where you shop (spec 021), and
-- the family's default units with it. Only the owner on the create path passes `store_profile`; a
-- joiner passes null and the family's settings stay as they are. The owner check keeps the
-- onboarding flow honest; it isn't an access rule: any member can change where the family shops
-- from Groceries (spec 021, family_settings RLS).
create function public.save_onboarding_settings(
  time_format text,
  week_start text,
  units public.unit_system,
  store_profile public.store_profile default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.members := public._me_locked();
begin
  if time_format is null or time_format not in ('24h', '12h') then
    raise exception 'invalid_time_format' using errcode = '22023';
  end if;
  if week_start is null or week_start not in ('monday', 'sunday') then
    raise exception 'invalid_week_start' using errcode = '22023';
  end if;
  if units is null then
    raise exception 'invalid_units' using errcode = '22023';
  end if;
  if store_profile is not null and me.role <> 'owner' then
    raise exception 'not_owner' using errcode = '42501';
  end if;

  insert into public.member_calendar_settings (family_id, user_id, time_format, week_start)
    values (me.family_id, me.user_id, save_onboarding_settings.time_format, save_onboarding_settings.week_start)
    on conflict (family_id, user_id) do update
      set time_format = excluded.time_format, week_start = excluded.week_start;

  insert into public.member_recipe_settings (family_id, user_id, units)
    values (me.family_id, me.user_id, save_onboarding_settings.units)
    on conflict (family_id, user_id) do update set units = excluded.units;

  if store_profile is not null then
    insert into public.family_settings (family_id, store_profile, units)
      values (me.family_id, save_onboarding_settings.store_profile, save_onboarding_settings.units)
      on conflict (family_id) do update set store_profile = excluded.store_profile, units = excluded.units;
  end if;

  update public.members
    set onboarding_step = case when me.role = 'owner' then 'assistant' else 'join-assistant' end
    where id = me.id and onboarding_completed_at is null;
end;
$$;

revoke all on function public.save_onboarding_settings(text, text, public.unit_system, public.store_profile) from public, anon;
grant execute on function public.save_onboarding_settings(text, text, public.unit_system, public.store_profile) to authenticated;
