-- Spec 095: the free period, the family subscription bought in the iPhone app, free plans given by
-- app admins, and read-only families. Who may write is decided here, once: `family_access`.

-- --- Free time and free plans (FR-001, FR-002) ---------------------------------------------------

-- Existing families start their free time on the day this ships (the column's default fills them).
alter table public.families
  add column free_from timestamptz not null default now(),
  -- `infinity` = for good. Only the service role and the admin functions below change it.
  add column complimentary_until timestamptz,
  -- FR-015: the reminder email's send-once claim (the notifier sets it before sending).
  add column trial_reminder_sent_at timestamptz;

-- FR-001: computed, never stored. The numbers mirror packages/schemas/plan.ts (FREE_TRIAL_DAYS,
-- FOUNDERS_MAX_FREE_MONTHS). A family that ever joined the Founders' circle keeps the months it
-- earned after leaving (080 Needs your attention).
create function public.family_free_until(fam uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select case
    when f.founders_joined_at is null then f.free_from + interval '30 days'
    else f.free_from + make_interval(months => least(6, 1 + (
      select count(*)::int from public.survey_instances i where i.family_id = f.id and i.first_completed_at is not null)))
  end
  from public.families f where f.id = fam
$$;
revoke all on function public.family_free_until(uuid) from public, anon, authenticated;

-- --- Subscriptions (FR-003) ----------------------------------------------------------------------

-- One row per Apple subscription (its original transaction). Only the server writes (the
-- `app-store` Edge Function, through `app_store_record`); members read their family's rows.
create table public.family_subscriptions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  -- Null once the subscriber deleted their account: the family keeps the paid period.
  subscriber_user_id uuid references auth.users (id) on delete set null,
  original_transaction_id text not null unique,
  product_id text not null,
  environment text not null check (environment in ('production', 'sandbox')),
  status text not null check (status in ('active', 'grace', 'expired', 'refunded', 'revoked')),
  expires_at timestamptz,
  -- When Apple signed what we last saved: an older notification (Apple retries for days) never
  -- overwrites a newer one (security review).
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index family_subscriptions_family_id on public.family_subscriptions (family_id);
create index family_subscriptions_subscriber on public.family_subscriptions (subscriber_user_id);
alter table public.family_subscriptions enable row level security;
revoke all on public.family_subscriptions from anon, authenticated;
grant select on public.family_subscriptions to authenticated;
create policy "members read their family's subscriptions" on public.family_subscriptions
  for select to authenticated using (family_id = public.my_family_id());
-- FR-010: every member's app reloads its plan when a subscription changes.
create trigger family_subscriptions_broadcast after insert or update or delete on public.family_subscriptions
  for each row execute function public._broadcast_change();

-- --- Access (FR-004) -----------------------------------------------------------------------------

-- What the family may do now, and when that changes (null: not by itself). Order: a free plan,
-- then a live subscription (an `expires_at` in the past counts for nothing, so a period ends on
-- time even before Apple's notification), then the free time, else read-only.
create function public.family_access(fam uuid, out state text, out changes_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  comp timestamptz;
  paid timestamptz;
  free_until timestamptz := public.family_free_until(fam);
begin
  select f.complimentary_until into comp from public.families f where f.id = fam;
  if comp > now() then
    state := 'complimentary';
    changes_at := case when comp = 'infinity' then null else comp end;
    return;
  end if;
  select max(s.expires_at) into paid from public.family_subscriptions s
    where s.family_id = fam and s.status in ('active', 'grace') and s.expires_at > now();
  if paid is not null then
    state := 'subscribed';
    changes_at := greatest(paid, free_until);
    return;
  end if;
  if now() < free_until then
    state := 'free';
    changes_at := free_until;
    return;
  end if;
  state := 'read_only';
  changes_at := null;
end;
$$;
revoke all on function public.family_access(uuid) from public, anon, authenticated;

-- What the app (and an assistant, read-only) shows in Settings › Plan, the banners and the paywall.
create function public.my_plan() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public._require_user();
  fam uuid := public.my_family_id();
  a record;
  f public.families;
begin
  if fam is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  select * into f from public.families where id = fam;
  select * into a from public.family_access(fam);
  return jsonb_build_object(
    'state', a.state,
    'changes_at', a.changes_at,
    'free_until', public.family_free_until(fam),
    'track', case when f.founders_joined_at is null then 'standard' else 'founders' end,
    'complimentary_until', case when f.complimentary_until = 'infinity' then 'infinity' else f.complimentary_until::text end,
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'member_name', m.display_name,
        'status', s.status,
        'expires_at', s.expires_at,
        'environment', s.environment,
        'mine', s.subscriber_user_id = me
      ) order by s.created_at)
      from public.family_subscriptions s
      left join public.members m on m.user_id = s.subscriber_user_id and m.family_id = fam
      where s.family_id = fam and s.status in ('active', 'grace') and s.expires_at > now()
    ), '[]'::jsonb),
    -- Always, unless the caller already pays for this family.
    'can_buy', not exists (
      select 1 from public.family_subscriptions s
      where s.family_id = fam and s.subscriber_user_id = me and s.status in ('active', 'grace') and s.expires_at > now())
  );
end;
$$;
revoke all on function public.my_plan() from public, anon;
grant execute on function public.my_plan() to authenticated, cocon_assistant;

-- --- Read-only (FR-005) --------------------------------------------------------------------------

-- Tables a read-only family still writes: each person's own settings and cooking mode.
-- Everything else with `_stamp_row` is family content and is refused.
create function public._read_only_exempt_table(t name) returns boolean
language sql immutable set search_path = '' as $$
  select t in ('member_calendar_settings', 'member_recipe_settings', 'ai_permissions', 'cook_sessions')
$$;

-- Refuses a write to a read-only family's content. Not for the server (no signed-in person: the
-- notifier, purges, Apple's notifications), nor while an exempt action runs: deleting an account
-- (`_leaving`, `cocon.read_only_exempt`), deleting the family (its row is gone), removing a member
-- (`cocon.read_only_exempt`, set by `a_members_read_only_exempt`, and by remove_managed_member first), and moving the family's time zone
-- (`cocon.travel`, a personal setting that keeps reminders on their clock).
create function public._assert_writable(fam uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or fam is null
    or coalesce(current_setting('cocon.read_only_exempt', true), '') = 'on'
    or coalesce(current_setting('cocon.travel', true), '') = 'on'
    or public._leaving() then
    return;
  end if;
  -- A family already deleted in this statement (its rows going by cascade).
  if not exists (select 1 from public.families f where f.id = fam) then
    return;
  end if;
  if (select a.state from public.family_access(fam) a) = 'read_only' then
    raise exception 'read_only' using errcode = '42501', hint = 'read_only',
      detail = 'The family''s free period has ended. Subscribe in the Our Cocon iPhone app to keep adding things.';
  end if;
end;
$$;

create or replace function public._stamp_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if tg_op = 'UPDATE' and public._leaving() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if me is not null then
      new.family_id := public.my_family_id();
      new.created_by := me;
      new.updated_by := me;
      new.source := public._request_source();
      new.created_at := now();
    end if;
  else
    new.id := old.id;
    new.family_id := old.family_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.source := old.source;
    new.updated_by := coalesce(me, new.updated_by);
  end if;
  -- Spec 095 FR-005.
  if not public._read_only_exempt_table(tg_table_name) then
    perform public._assert_writable(new.family_id);
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create function public._refuse_read_only_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._assert_writable(old.family_id);
  return old;
end;
$$;

-- Deletes get the same check, on every table `_stamp_row` guards (but the exempt ones).
do $$
declare
  t record;
begin
  for t in
    select c.oid::regclass as tbl, c.relname
    from pg_trigger g
    join pg_class c on c.oid = g.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and not g.tgisinternal
      and g.tgfoid = 'public._stamp_row()'::regprocedure
      and not public._read_only_exempt_table(c.relname)
  loop
    execute format('create trigger %I before delete on %s for each row execute function public._refuse_read_only_delete()',
      t.relname || '_read_only', t.tbl);
  end loop;
end;
$$;

-- Deleting your account stays possible (Edge cases): it lets go of events before the account goes,
-- so it runs with the check off. The original is kept as it is, renamed, so its rules don't change.
-- Deleting the family needs nothing: its rows go by cascade once the family row is gone.
alter function public.delete_my_account() rename to _delete_my_account;
revoke all on function public._delete_my_account() from public, anon, authenticated;
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('cocon.read_only_exempt', 'on', true);
  perform public._delete_my_account();
  perform set_config('cocon.read_only_exempt', '', true);
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Removing a member (by the owner, or with their account or the whole family) takes their events
-- and the people they took with them: membership, not content, so it runs with the check off for
-- the rest of that request.
create function public._member_leaving() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('cocon.read_only_exempt', 'on', true);
  return old;
end;
$$;
-- `a_`: before members_leave_events, which changes their events (triggers run in name order).
create trigger a_members_read_only_exempt before delete on public.members
  for each row execute function public._member_leaving();

-- --- Purchases, from the `app-store` Edge Function (FR-009) --------------------------------------

-- Saves what Apple says about one subscription. The family is the subscriber's family now, so a
-- renewal follows them (Edge cases); a subscriber who deleted their account (no family) leaves the
-- row's family as it was. What Apple signed before what's saved is ignored (a retried old
-- notification). Returns whether the row is new and the days of free time used, for analytics; null
-- when there's no family to give it to, or when it was older than what's saved.
create function public.app_store_record(
  p_user uuid, p_original_transaction_id text, p_product_id text, p_environment text,
  p_status text, p_expires_at timestamptz, p_signed_at timestamptz
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid;
  existing public.family_subscriptions;
begin
  -- An account deleted since (Apple still names it): the row keeps its family, with no subscriber.
  if p_user is not null and not exists (select 1 from auth.users u where u.id = p_user) then
    p_user := null;
  end if;
  select * into existing from public.family_subscriptions where original_transaction_id = p_original_transaction_id for update;
  if existing.id is not null and existing.signed_at is not null and p_signed_at is not null and p_signed_at < existing.signed_at then
    return null;
  end if;
  if p_user is not null then
    select m.family_id into fam from public.members m where m.user_id = p_user;
  end if;
  fam := coalesce(fam, existing.family_id);
  if fam is null then
    return null;
  end if;
  insert into public.family_subscriptions as s
    (family_id, subscriber_user_id, original_transaction_id, product_id, environment, status, expires_at, signed_at)
  values (fam, p_user, p_original_transaction_id, p_product_id, p_environment, p_status, p_expires_at, p_signed_at)
  on conflict (original_transaction_id) do update set
    family_id = excluded.family_id,
    subscriber_user_id = coalesce(excluded.subscriber_user_id, s.subscriber_user_id),
    product_id = excluded.product_id,
    environment = excluded.environment,
    status = excluded.status,
    expires_at = excluded.expires_at,
    signed_at = coalesce(excluded.signed_at, s.signed_at),
    updated_at = now();
  return jsonb_build_object(
    'family_id', fam,
    'new', existing.id is null,
    'days_into_free_time', greatest(0, extract(day from now() - (select f.free_from from public.families f where f.id = fam))::int)
  );
end;
$$;
revoke all on function public.app_store_record(uuid, text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.app_store_record(uuid, text, text, text, text, timestamptz, timestamptz) to service_role;

-- The subscriber of a known subscription (a notification without an appAccountToken).
create function public.app_store_subscriber(p_original_transaction_id text) returns uuid
language sql stable security definer set search_path = '' as $$
  select subscriber_user_id from public.family_subscriptions where original_transaction_id = p_original_transaction_id
$$;
revoke all on function public.app_store_subscriber(text) from public, anon, authenticated;
grant execute on function public.app_store_subscriber(text) to service_role;

-- --- Reminder email (FR-015) ---------------------------------------------------------------------

-- Owners whose free time ends within 5 days (TRIAL_REMINDER_DAYS_BEFORE), not yet reminded, on no
-- free plan or subscription, and not a review family. With what the email says: their name and
-- language (as checkin_email_candidates finds it), the track, the end, and the family's time zone.
create function public.trial_reminder_candidates(p_now timestamptz) returns table (
  family_id uuid, email text, name text, language text, device_lang text, track text, free_until timestamptz, time_zone text
)
language sql stable security definer set search_path = '' as $$
  select f.id, u.email::text, m.display_name, m.language,
    coalesce(
      (select d.prefs ->> 'lang' from public.push_devices d where d.member_id = m.id and d.disabled_at is null order by d.last_seen_at desc limit 1),
      u.raw_user_meta_data ->> 'lang'
    ),
    case when f.founders_joined_at is null then 'standard' else 'founders' end,
    public.family_free_until(f.id),
    coalesce(s.home_time_zone, 'UTC')
  from public.families f
  join auth.users u on u.id = f.owner_id
  join public.members m on m.user_id = f.owner_id and m.family_id = f.id
  left join public.family_calendar_settings s on s.family_id = f.id
  where f.trial_reminder_sent_at is null
    and nullif(btrim(u.email), '') is not null
    and not exists (select 1 from public.review_families r where r.family_id = f.id)
    and (f.complimentary_until is null or f.complimentary_until <= p_now)
    and not exists (select 1 from public.family_subscriptions sub
      where sub.family_id = f.id and sub.status in ('active', 'grace') and sub.expires_at > p_now)
    and public.family_free_until(f.id) > p_now
    and public.family_free_until(f.id) - interval '5 days' <= p_now
$$;
revoke all on function public.trial_reminder_candidates(timestamptz) from public, anon, authenticated;
grant execute on function public.trial_reminder_candidates(timestamptz) to service_role;

-- --- Review families are on a free plan for good (093 FR-004, 032-later L203) -------------------

update public.families set complimentary_until = 'infinity'
  where id in (select family_id from public.review_families);

create function public._review_family_free() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.families set complimentary_until = 'infinity' where id = new.family_id;
  return null;
end;
$$;
create trigger review_families_free after insert or update on public.review_families
  for each row execute function public._review_family_free();

-- --- Free plans given by app admins (FR-019) -----------------------------------------------------

-- Who gave which family a free plan, until when (null = removed). Only app admins read it.
create table public.free_plan_changes (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references auth.users (id) on delete set null,
  family_id uuid references public.families (id) on delete set null,
  until timestamptz,
  created_at timestamptz not null default now()
);
alter table public.free_plan_changes enable row level security;
revoke all on public.free_plan_changes from anon, authenticated;
grant select on public.free_plan_changes to authenticated;
create policy "app admins read free plan changes" on public.free_plan_changes
  for select to authenticated using (public.is_app_admin());

create function public._require_app_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
end;
$$;

-- The family of the person with this email, with its members' names, for the admin to check.
create function public.admin_find_family(p_email text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  fam uuid;
begin
  perform public._require_app_admin();
  select m.family_id into fam
    from auth.users u join public.members m on m.user_id = u.id
    where lower(u.email) = lower(trim(p_email))
    limit 1;
  if fam is null then
    return null;
  end if;
  return (
    select jsonb_build_object(
      'family_id', f.id,
      'name', f.name,
      'members', coalesce((select jsonb_agg(m.display_name order by m.joined_at, m.id) from public.members m where m.family_id = f.id), '[]'::jsonb),
      'complimentary_until', case when f.complimentary_until = 'infinity' then 'infinity' else f.complimentary_until::text end
    )
    from public.families f where f.id = fam
  );
end;
$$;

-- Gives a free plan until a date (`infinity` for good), or removes it (null). Logged.
create function public.admin_set_free_plan(p_family uuid, p_until timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_app_admin();
  if p_until is not null and p_until <= now() then
    raise exception 'until_in_past' using errcode = '22023';
  end if;
  update public.families set complimentary_until = p_until where id = p_family;
  if not found then
    raise exception 'no_family' using errcode = 'P0002';
  end if;
  insert into public.free_plan_changes (admin_id, family_id, until) values (auth.uid(), p_family, p_until);
end;
$$;

-- The families on a free plan now, newest first.
create function public.admin_free_plans() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_app_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'family_id', f.id,
      'name', f.name,
      'members', coalesce((select jsonb_agg(m.display_name order by m.joined_at, m.id) from public.members m where m.family_id = f.id), '[]'::jsonb),
      'until', case when f.complimentary_until = 'infinity' then 'infinity' else f.complimentary_until::text end
    ) order by f.name)
    from public.families f
    where f.complimentary_until > now()
      and not exists (select 1 from public.review_families r where r.family_id = f.id)
  ), '[]'::jsonb);
end;
$$;

revoke all on function public._require_app_admin() from public, anon, authenticated;
revoke all on function public.admin_find_family(text) from public, anon;
revoke all on function public.admin_set_free_plan(uuid, timestamptz) from public, anon;
revoke all on function public.admin_free_plans() from public, anon;
grant execute on function public.admin_find_family(text), public.admin_set_free_plan(uuid, timestamptz), public.admin_free_plans() to authenticated;

-- --- Other ways in (security review) -------------------------------------------------------------

-- Whether the signed-in person's family may change things: for the Storage policies below, which
-- don't go through `_stamp_row`.
create function public.my_family_writable() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select a.state from public.family_access(public.my_family_id()) a) <> 'read_only', false)
$$;
revoke all on function public.my_family_writable() from public, anon;
grant execute on function public.my_family_writable() to authenticated;

-- Recipe photos: no uploading, replacing or deleting while read-only.
drop policy "members add their family's recipe photos" on storage.objects;
create policy "members add their family's recipe photos" on storage.objects for insert to authenticated with check (
  bucket_id = 'recipe-photos' and name ~ ('^' || public.my_family_id()::text || '/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$')
  and not public._recipe_folder_deleted(name) and public.my_family_writable());
drop policy "members change their family's recipe photos" on storage.objects;
create policy "members change their family's recipe photos" on storage.objects for update to authenticated using (
  bucket_id = 'recipe-photos' and name ~ ('^' || public.my_family_id()::text || '/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$')
) with check (
  bucket_id = 'recipe-photos' and name ~ ('^' || public.my_family_id()::text || '/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$')
  and not public._recipe_folder_deleted(name) and public.my_family_writable());
drop policy "members remove their family's recipe photos" on storage.objects;
create policy "members remove their family's recipe photos" on storage.objects for delete to authenticated using (
  bucket_id = 'recipe-photos' and name ~ ('^' || public.my_family_id()::text || '/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$')
  and public.my_family_writable());

-- A shared grocery list (spec 072) writes as the server, with no one signed in: its link refuses
-- edits while the family is read-only, as the family's own app does.
create or replace function public._grocery_share_link(p_token text, p_write boolean) returns public.grocery_share_links
language plpgsql stable security definer set search_path = '' as $$
declare
  link public.grocery_share_links;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    return null;
  end if;
  select * into link from public.grocery_share_links s
  where s.token = p_token and s.stopped_at is null and (s.expires_at is null or s.expires_at > now());
  if link.id is null then
    if p_write then
      raise exception 'not_shared' using errcode = 'P0001';
    end if;
    return null;
  end if;
  if p_write and not link.can_edit then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  if p_write and (select a.state from public.family_access(link.family_id) a) = 'read_only' then
    raise exception 'read_only' using errcode = '42501', hint = 'read_only';
  end if;
  return link;
end;
$$;

-- Removing a member without the app moves their events before the member row goes, so it turns the
-- check off first (as written in 20261027131107_calendar_events.sql, plus that line).
create or replace function public.remove_managed_member(member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.members := public._me_locked();
  target uuid := remove_managed_member.member_id;
  leaving uuid[];
begin
  perform public._managed(target, me.family_id);
  perform set_config('cocon.read_only_exempt', 'on', true);
  leaving := array(select public._upcoming_events_of(target, me.family_id));
  insert into public.event_members (event_id, who)
    select l, 'everyone' from unnest(leaving) l
    where not exists (
      select 1 from public.event_members o where o.event_id = l
        and (o.who = 'everyone' or (o.who = 'member' and o.member_id <> target))
    );
  delete from public.event_members em where em.member_id = target and em.event_id = any (leaving);
  delete from public.members m where m.id = target;
  perform set_config('cocon.read_only_exempt', '', true);
end;
$$;
