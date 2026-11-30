-- Spec 086: one family invite with a 6-digit code and a link, valid 24 hours, usable by anyone
-- until it expires or a member stops it (build plan Q4). Managed members' invites (spec 033) stay
-- one per person and single use, now also 24 hours with a code. Invites made before this keep
-- their 7 days and single use.
--
-- The raw token and the code are stored so the Invite step and Settings › Family can show the same
-- link again. Members read them only through current_invite() (they aren't in the column grants);
-- anyone holding the code has the same access anyway.
alter table public.invites
  add column code text check (code ~ '^[0-9]{6}$'),
  add column token text,
  add column shared boolean not null default false,
  add column revoked_at timestamptz,
  add column revoked_by uuid references auth.users(id) on delete set null,
  alter column expires_at set default now() + interval '24 hours';

-- Unique among the invites that still hold one; _new_code() clears the code of an inactive invite
-- before reusing its number.
create unique index invites_code on public.invites (code) where code is not null;
create index invites_family_open on public.invites (family_id, created_at) where revoked_at is null;

grant select (shared, revoked_at) on public.invites to authenticated;

-- Wrong codes, for the rate limit (FR-005: 5 in 10 minutes per account). Keyed by a hash of the
-- account's email (or its id when it has none), not the user id, so deleting the account and
-- signing in again doesn't start over. Not family-scoped on purpose: the person looking a code up
-- has no family yet. Nobody reads it directly; rows go after 10 minutes.
create table public.invite_lookup_failures (
  id bigint generated always as identity primary key,
  who text not null,
  created_at timestamptz not null default now()
);
create index invite_lookup_failures_who on public.invite_lookup_failures (who, created_at);
create index invite_lookup_failures_created on public.invite_lookup_failures (created_at);
alter table public.invite_lookup_failures enable row level security;
revoke all on public.invite_lookup_failures from anon, authenticated;

-- The valid invite for a token: also not stopped, and a shared invite stays valid after use.
create or replace function public._open_invite(token text, lock boolean default false) returns public.invites
language plpgsql volatile security definer set search_path = '' as $$
declare
  inv public.invites;
begin
  if lock then
    select i.* into inv from public.invites i
      join public.members m on m.user_id = i.created_by and m.family_id = i.family_id
      where i.token_hash = public._token_hash(_open_invite.token) and (i.shared or i.used_by is null) and i.revoked_at is null and i.expires_at > now()
        and (i.member_id is null or exists (select 1 from public.members t where t.id = i.member_id and t.family_id = i.family_id and t.user_id is null))
      for update of i;
  else
    select i.* into inv from public.invites i
      join public.members m on m.user_id = i.created_by and m.family_id = i.family_id
      where i.token_hash = public._token_hash(_open_invite.token) and (i.shared or i.used_by is null) and i.revoked_at is null and i.expires_at > now()
        and (i.member_id is null or exists (select 1 from public.members t where t.id = i.member_id and t.family_id = i.family_id and t.user_id is null));
  end if;
  return inv;
end;
$$;

-- A random 6-digit code no open invite holds (SC-002: 10⁶ codes).
create function public._new_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  b bytea;
  c text;
begin
  loop
    b := extensions.gen_random_bytes(4);
    c := lpad((((get_byte(b, 0)::bigint << 24) | (get_byte(b, 1) << 16) | (get_byte(b, 2) << 8) | get_byte(b, 3)) % 1000000)::text, 6, '0');
    if not exists (select 1 from public.invites i where i.code = c and i.revoked_at is null and i.expires_at > now() and (i.shared or i.used_by is null)) then
      update public.invites set code = null where code = c;
      return c;
    end if;
  end loop;
end;
$$;

-- The family's open invite, or a new one (FR-001; "a new code is made automatically" after 24 h).
-- `for_member`: the same for one managed member (spec 033 FR-006), single use.
create function public.current_invite(for_member uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public._require_user();
  fam uuid;
  inv public.invites;
  renewed boolean;
  new_token text;
begin
  select family_id into fam from public.members where user_id = me;
  if fam is null then
    raise exception 'not_in_family' using errcode = '42501';
  end if;
  -- One at a time per family, so parallel calls make one invite and can't pass the limits.
  perform 1 from public.families where id = fam for update;
  if for_member is not null then
    perform public._managed(for_member, fam);
  end if;

  select i.* into inv from public.invites i
    join public.members m on m.user_id = i.created_by and m.family_id = i.family_id
    where i.family_id = fam and i.token is not null and i.revoked_at is null and i.expires_at > now()
      and (case when for_member is null then i.shared else i.member_id = for_member and i.used_by is null end)
    order by i.created_at desc limit 1;
  if inv.id is not null then
    return jsonb_build_object('token', inv.token, 'code', inv.code, 'expires_at', inv.expires_at, 'created', false, 'renewed', false);
  end if;

  -- Rate limits (constitution VI): 10 per person per hour, 20 open per family.
  if (select count(*) from public.invites where created_by = me and created_at > now() - interval '1 hour') >= 10
    or (select count(*) from public.invites where family_id = fam and (shared or used_by is null) and revoked_at is null and expires_at > now()) >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  renewed := exists (select 1 from public.invites where family_id = fam and token is not null
    and (case when for_member is null then shared else member_id = for_member end));
  new_token := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  loop
    begin
      insert into public.invites (family_id, token_hash, token, code, created_by, member_id, shared)
        values (fam, public._token_hash(new_token), new_token, public._new_code(), me, for_member, for_member is null)
        returning * into inv;
      exit;
    exception when unique_violation then
      -- Another family took the same code at the same moment: draw again.
    end;
  end loop;
  return jsonb_build_object('token', inv.token, 'code', inv.code, 'expires_at', inv.expires_at, 'created', true, 'renewed', renewed);
end;
$$;

-- Kept for callers that only need a link (tests, older screens): the open invite's token.
create or replace function public.create_invite(for_member uuid default null) returns text
language sql security definer set search_path = '' as $$
  select public.current_invite(for_member) ->> 'token';
$$;

-- "Stop this invite" (FR-002): the family's links (or one managed member's) stop working at once.
-- Any member, as anyone can invite (Q4).
create function public.revoke_invite(for_member uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public._require_user();
  fam uuid;
begin
  select family_id into fam from public.members where user_id = me;
  if fam is null then
    raise exception 'not_in_family' using errcode = '42501';
  end if;
  if for_member is not null then
    perform public._managed(for_member, fam);
  end if;
  update public.invites set revoked_at = now(), revoked_by = me, code = null
    where family_id = fam and revoked_at is null and expires_at > now()
      and (case when for_member is null then member_id is null else member_id = for_member end);
end;
$$;

-- The Join step's code check (FR-005, SC-002). Signed in only; 5 wrong codes in 10 minutes per
-- account, or more than 100 wrong codes a minute from everyone (a brake on many accounts guessing
-- at once), and it answers rate_limited without looking. It returns rather than raises, so the
-- failure it records is kept. Found: the invite card (first names and colours only) and the token
-- to join with. Expired: only for 7 days, with the inviter's first name; a stopped code has none.
create function public.lookup_invite(code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public._require_user();
  caller text;
  inv public.invites;
  inviter text;
begin
  select encode(extensions.digest(coalesce(lower(u.email), u.id::text), 'sha256'), 'hex') into caller from auth.users u where u.id = me;
  perform pg_advisory_xact_lock(hashtextextended('lookup_invite:' || caller, 0));
  delete from public.invite_lookup_failures where created_at <= now() - interval '10 minutes';
  if (select count(*) from public.invite_lookup_failures f where f.who = caller) >= 5
    or (select count(*) from public.invite_lookup_failures where created_at > now() - interval '1 minute') >= 100 then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  if lookup_invite.code ~ '^[0-9]{6}$' then
    select i.* into inv from public.invites i where i.code = lookup_invite.code order by i.created_at desc limit 1;
  end if;
  if inv.id is not null and (public._open_invite(inv.token)).id is not null then
    return jsonb_strip_nulls(public.invite_status(inv.token) || jsonb_build_object(
      'status', 'found',
      'token', inv.token,
      'inviter_name', (select split_part(display_name, ' ', 1) from public.members where user_id = inv.created_by and family_id = inv.family_id),
      'member_name', (select split_part(display_name, ' ', 1) from public.members where id = inv.member_id)
    ));
  end if;

  insert into public.invite_lookup_failures (who) values (caller);
  if inv.id is null or inv.expires_at <= now() - interval '7 days' then
    return jsonb_build_object('status', 'not_found');
  end if;
  select split_part(display_name, ' ', 1) into inviter from public.members where user_id = inv.created_by and family_id = inv.family_id;
  return jsonb_strip_nulls(jsonb_build_object('status', 'expired', 'inviter_name', inviter));
end;
$$;

-- Same as spec 084's, except a shared invite isn't used up.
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
  if not inv.shared then
    update public.invites set used_by = me, used_at = now() where id = inv.id;
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'days_since_sent', floor(extract(epoch from now() - inv.created_at) / 86400)::integer,
    'days_since_added', case when linked.id is null then null else floor(extract(epoch from now() - linked.created_at) / 86400)::integer end
  ));
end;
$$;

revoke all on function public._new_code(), public.current_invite(uuid), public.revoke_invite(uuid), public.lookup_invite(text) from public, anon;
grant execute on function public.current_invite(uuid), public.revoke_invite(uuid), public.lookup_invite(text) to authenticated;
