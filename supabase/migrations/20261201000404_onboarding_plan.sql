-- Spec 088 (build plan Q7): the onboarding Plan step. Its "Up to 6 months free" choice is spec 080's
-- Founders' circle (no plan_track column: on the feedback track = families.founders_joined_at set),
-- joined from onboarding without 080's 7-day wait. "1 month free" counts as one "Not now" on the
-- Founders' invite. Free time, trial_ends_at and the reminder are the entitlements spec's
-- (032-later L175).

-- Who took each place (no foreign key: like family_id, it outlives the account). One place per
-- person from onboarding, so deleting the family and making a new one can't take another (security
-- review). Places taken before this are null.
alter table public.founders_places add column taken_by uuid;

-- Spec 080 FR-002/FR-003, shared by join_founders_circle and choose_plan so the cap is checked in one
-- place: one join at a time (a transaction lock), a household already in keeps its place, and
-- `founders_full` once the cap is reached. Returns the places left after the join. Not callable by
-- anyone: only the two functions below use it.
create function public._take_founders_place(fam uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  joined int;
begin
  perform pg_advisory_xact_lock(hashtext('founders_circle'));
  if exists (select 1 from public.founders_places where family_id = fam) then
    return public.founders_places_left();
  end if;
  select count(*)::int into joined from public.founders_places;
  if joined >= public.founders_cap() then
    raise exception 'founders_full';
  end if;
  insert into public.founders_places (family_id, taken_by) values (fam, auth.uid());
  update public.families set founders_joined_at = now() where id = fam;
  return public.founders_cap() - joined - 1;
end;
$$;
revoke all on function public._take_founders_place(uuid) from public, anon, authenticated;

-- Spec 080, unchanged: the invite sheet's join, not before the household's 7th day (FR-005).
create or replace function public.join_founders_circle(p_family_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  if p_family_id is null or p_family_id is distinct from public.my_family_id() then
    raise exception 'not_a_member';
  end if;
  if exists (select 1 from public.founders_places where family_id = p_family_id) then
    return public._take_founders_place(p_family_id);
  end if;
  if (select created_at from public.families where id = p_family_id) > now() - interval '7 days' then
    raise exception 'founders_not_yet';
  end if;
  return public._take_founders_place(p_family_id);
end;
$$;

-- Spec 088: the Plan step's choice, for the owner while they're still onboarding (FR-004: joiners
-- never see the step), and never through an AI assistant's token.
--   'founders': joins the circle now (no 7-day wait, Q7). Full: no error, the standard month,
--               `full: true` (the race edge case: "The Founders' circle just filled up…").
--   'standard': one "Not now" on the Founders' invite, however often it's chosen. A household
--               already in the circle stays in it (they leave from Settings › Family).
-- Returns {track, places_left, full}; places_left is null when not looked at.
create function public.choose_plan(p_track text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.members;
  left_after int;
begin
  me := public._me_locked();
  -- The create path only: the person who made the family, not someone made owner (make_owner)
  -- while still onboarding after joining.
  if me.role <> 'owner' or me.onboarding_completed_at is not null or auth.jwt() ->> 'client_id' is not null
     or not exists (select 1 from public.families where id = me.family_id and created_by = me.user_id) then
    raise exception 'not_onboarding' using errcode = '42501';
  end if;
  if p_track is null or p_track not in ('founders', 'standard') then
    raise exception 'invalid_track' using errcode = '22023';
  end if;

  if p_track = 'founders' then
    -- One place per person: a family deleted and made again gets the free month.
    if exists (select 1 from public.founders_places where taken_by = auth.uid() and family_id <> me.family_id) then
      update public.families set founders_invite_dismissals = greatest(founders_invite_dismissals, 1) where id = me.family_id;
      return jsonb_build_object('track', 'standard', 'places_left', null, 'full', false);
    end if;
    begin
      left_after := public._take_founders_place(me.family_id);
    exception when raise_exception then
      if sqlerrm <> 'founders_full' then
        raise;
      end if;
      update public.families set founders_invite_dismissals = greatest(founders_invite_dismissals, 1) where id = me.family_id;
      return jsonb_build_object('track', 'standard', 'places_left', 0, 'full', true);
    end;
    return jsonb_build_object('track', 'founders', 'places_left', left_after, 'full', false);
  end if;

  if exists (select 1 from public.families where id = me.family_id and founders_joined_at is not null and founders_left_at is null) then
    return jsonb_build_object('track', 'founders', 'places_left', null, 'full', false);
  end if;
  update public.families set founders_invite_dismissals = greatest(founders_invite_dismissals, 1) where id = me.family_id;
  return jsonb_build_object('track', 'standard', 'places_left', null, 'full', false);
end;
$$;
revoke all on function public.choose_plan(text) from public, anon;
grant execute on function public.choose_plan(text) to authenticated;
