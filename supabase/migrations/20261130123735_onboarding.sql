-- Spec 084: the onboarding flow. Each member's progress through it (FR-007), so a person resumes on
-- any device; the family's name changed from step 1 of the flow (edge case "Back on step 3");
-- a colour picked on About you (FR-004, FR-004b, FR-004c). As in spec 003, every write goes
-- through a security definer function.

-- FR-007. Steps of both paths (design/flows.md › Onboarding). Existing members are done (Q2 of
-- specs/BUILD-PLAN-onboarding.md), managed members included, so nobody already in a family sees it.
alter table public.members
  add column onboarding_step text check (onboarding_step in (
    'about-you', 'name-cocon', 'settings', 'assistant', 'plan', 'invite',
    'join-settings', 'join-assistant', 'join-done')),
  add column onboarding_completed_at timestamptz;
update public.members set onboarding_completed_at = now();

-- The caller saves the step they reached, or finishes. Finishing is for good (FR-007).
create function public.set_onboarding_step(step text, completed boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public._require_user();
begin
  update public.members
    set onboarding_step = step,
        onboarding_completed_at = case when completed then coalesce(onboarding_completed_at, now()) else onboarding_completed_at end
    where user_id = me;
  if not found then
    raise exception 'not_in_family' using errcode = '42501';
  end if;
end;
$$;

-- The colour picked on About you (create path). No colour: the first free one, as before. A new
-- family has nobody else, so any colour is free. The creator goes on to Settings.
drop function public.create_family(text, text);
create function public.create_family(family_name text, display_name text, pick public.member_color default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public._require_user();
  fam uuid;
begin
  if exists (select 1 from public.members where user_id = me) then
    raise exception 'already_in_family' using errcode = 'P0001';
  end if;
  insert into public.families (name, owner_id, created_by)
    values (btrim(family_name), me, me) returning id into fam;
  insert into public.members (user_id, family_id, role, display_name, color, created_by, onboarding_step)
    values (me, fam, 'owner', btrim(display_name), coalesce(pick, public._next_color(fam)), me, 'settings');
  return fam;
end;
$$;

-- Going back to Name your Cocon renames the family instead of making a second one. Owner only.
create function public.rename_family(family_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.members := public._me_locked();
begin
  if me.role <> 'owner' then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  update public.families set name = btrim(family_name) where id = me.family_id;
end;
$$;

-- FR-004c: a colour someone else has can't be picked, unless every colour is taken (FR-004b, spec
-- 033 FR-004: past 8 members colours repeat). _me_locked holds the family row, so two people
-- picking at once are served one after the other and the second gets color_taken.
create or replace function public.set_member_color(member_id uuid, pick public.member_color) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.members := public._me_locked();
begin
  if member_id is null or member_id <> me.id then
    perform public._managed(member_id, me.family_id);
  end if;
  if exists (select 1 from public.members where family_id = me.family_id and id <> member_id and color = pick)
     and exists (select 1 from unnest(enum_range(null::public.member_color)) as p (c)
                 where p.c not in (select m.color from public.members m where m.family_id = me.family_id and m.id <> member_id)) then
    raise exception 'color_taken' using errcode = 'P0001';
  end if;
  update public.members set color = pick where id = member_id;
end;
$$;

-- A joiner goes on to About you (US2): same as spec 033's accept_invite, plus the step. A managed
-- member whose invite links the account keeps their name and colour; About you shows them.
create or replace function public.accept_invite(token text, display_name text, replace_own_family boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public._require_user();
  inv public.invites;
  mine public.members;
  linked public.members;
begin
  inv := public._open_invite(token, true);
  if inv.id is null then
    raise exception 'invite_expired' using errcode = 'P0001';
  end if;
  select * into mine from public.members where user_id = me;
  if mine.id is not null then
    if mine.family_id = inv.family_id then
      raise exception 'already_in_this_family' using errcode = 'P0001';
    end if;
    -- Lock the caller's own family so nobody joins it between the count and the delete.
    perform 1 from public.families where id = mine.family_id for update;
    if (select count(*) from public.members where family_id = mine.family_id) > 1 then
      raise exception 'own_family_has_members' using errcode = 'P0001';
    end if;
    if not replace_own_family then
      raise exception 'already_in_family' using errcode = 'P0001';
    end if;
    delete from public.families where id = mine.family_id;
  end if;
  perform 1 from public.families where id = inv.family_id for update;
  if inv.member_id is not null then
    update public.members set user_id = me, managed_by = null, onboarding_step = 'about-you', onboarding_completed_at = null
      where id = inv.member_id and family_id = inv.family_id and user_id is null
      returning * into linked;
    if linked.id is null then
      raise exception 'invite_expired' using errcode = 'P0001';
    end if;
  else
    insert into public.members (user_id, family_id, role, display_name, color, created_by, onboarding_step)
      values (me, inv.family_id, 'editor', btrim(display_name), public._next_color(inv.family_id), me, 'about-you');
  end if;
  update public.invites set used_by = me, used_at = now() where id = inv.id;
  return jsonb_strip_nulls(jsonb_build_object(
    'days_since_sent', floor(extract(epoch from now() - inv.created_at) / 86400)::integer,
    'days_since_added', case when linked.id is null then null else floor(extract(epoch from now() - linked.created_at) / 86400)::integer end
  ));
end;
$$;

revoke all on function public.set_onboarding_step(text, boolean), public.create_family(text, text, public.member_color),
  public.rename_family(text) from public, anon;
grant execute on function public.set_onboarding_step(text, boolean), public.create_family(text, text, public.member_color),
  public.rename_family(text) to authenticated;

-- The invite card (OC-Onboarding-JoinCode): who's already in, first names and colours only, in join
-- order (spec 086 FR-005 returns the same for a code). Account and managed members.
create or replace function public.invite_status(token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invites;
begin
  inv := public._open_invite(token);
  if inv.id is null then
    return jsonb_build_object('status', 'expired');
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'status', 'valid',
    'family_name', (select name from public.families where id = inv.family_id),
    'inviter_name', (select display_name from public.members where user_id = inv.created_by),
    'member_name', (select display_name from public.members where id = inv.member_id),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('name', split_part(m.display_name, ' ', 1), 'color', m.color) order by m.joined_at, m.created_at), '[]'::jsonb)
                from public.members m where m.family_id = inv.family_id)
  ));
end;
$$;
