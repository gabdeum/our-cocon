-- Spec 080: the Founders' circle. Up to 100 households join (FR-002, FR-003); places never reopen
-- when one leaves or is deleted. Members only read `families`, so these columns change through the
-- functions below and nobody can skip the cap (build plan Q8).

alter table public.families
  add column founders_joined_at timestamptz,
  add column founders_left_at timestamptz,
  -- FR-006: "Not now" twice hides the invite for good.
  add column founders_invite_dismissals smallint not null default 0 check (founders_invite_dismissals between 0 and 2),
  add constraint families_founders_left_after_joined check (founders_left_at is null or founders_joined_at is not null);

-- FR-002: the cap, kept with FOUNDERS_CAP in packages/schemas/founders.ts (a test checks they agree).
create function public.founders_cap() returns int
language sql immutable set search_path = '' as $$ select 100 $$;
revoke all on function public.founders_cap() from public, anon;
grant execute on function public.founders_cap() to authenticated, service_role;

-- FR-002: the places taken, one row per household that ever joined. Its own record, with no link to
-- `families`: a household deleted (or whose owner deleted their account) keeps its place taken.
-- Read and written only by the functions below (and the service role).
create table public.founders_places (
  family_id uuid primary key,
  joined_at timestamptz not null default now()
);
alter table public.founders_places enable row level security;
revoke all on public.founders_places from public, anon, authenticated;
grant select, insert, delete on public.founders_places to service_role;

-- FR-004: places left. Households that left or were deleted still count (places are not reopened).
create function public.founders_places_left() returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0, public.founders_cap() - count(*)::int) from public.founders_places;
$$;
revoke all on function public.founders_places_left() from public, anon;
grant execute on function public.founders_places_left() to authenticated;

-- FR-003: one join at a time (a transaction lock), so 101 joins at once make exactly 100 founders.
-- FR-005: not before the household's 7th day (FOUNDERS_INVITE_AFTER_DAYS), so a script can't fill
-- the circle with new households. A household that already joined is left as it is. Returns the
-- places left after the join.
create function public.join_founders_circle(p_family_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  joined int;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  if p_family_id is null or p_family_id is distinct from public.my_family_id() then
    raise exception 'not_a_member';
  end if;
  perform pg_advisory_xact_lock(hashtext('founders_circle'));
  if exists (select 1 from public.founders_places where family_id = p_family_id) then
    return public.founders_places_left();
  end if;
  if (select created_at from public.families where id = p_family_id) > now() - interval '7 days' then
    raise exception 'founders_not_yet';
  end if;
  select count(*)::int into joined from public.founders_places;
  if joined >= public.founders_cap() then
    raise exception 'founders_full';
  end if;
  insert into public.founders_places (family_id) values (p_family_id);
  update public.families set founders_joined_at = now() where id = p_family_id;
  return public.founders_cap() - joined - 1;
end;
$$;
revoke all on function public.join_founders_circle(uuid) from public, anon;
grant execute on function public.join_founders_circle(uuid) to authenticated;

-- FR-006: "Not now". Returns the household's dismissals so far (at most 2).
create function public.dismiss_founders_invite() returns int
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public.my_family_id();
  n int;
begin
  if fam is null then
    raise exception 'not_in_family';
  end if;
  update public.families set founders_invite_dismissals = least(founders_invite_dismissals + 1, 2)
    where id = fam returning founders_invite_dismissals into n;
  return n;
end;
$$;
revoke all on function public.dismiss_founders_invite() from public, anon;
grant execute on function public.dismiss_founders_invite() to authenticated;

-- FR-008: leave. The place isn't given back. Returns whole days in the circle (`days_in_circle`).
-- Open check-ins expire with it once they exist (spec 082 FR-008).
create function public.leave_founders_circle() returns int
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
  return floor(extract(epoch from now() - joined) / 86400)::int;
end;
$$;
revoke all on function public.leave_founders_circle() from public, anon;
grant execute on function public.leave_founders_circle() to authenticated;
