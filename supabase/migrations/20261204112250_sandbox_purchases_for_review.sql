-- Spec 095, decided with Gabriel after the security review: a purchase made in Apple's sandbox
-- (TestFlight testers, App Review) counts only for a review family or when an app admin made it, so
-- a tester can't subscribe a real family for free. Production purchases count as before. Every
-- check of "a live subscription" goes through `_subscription_counts`.

create function public._subscription_counts(s public.family_subscriptions) returns boolean
language sql stable security definer set search_path = '' as $$
  select s.environment = 'production'
    or exists (select 1 from public.review_families r where r.family_id = s.family_id)
    or exists (select 1 from public.app_admins a where a.user_id = s.subscriber_user_id)
$$;
revoke all on function public._subscription_counts(public.family_subscriptions) from public, anon, authenticated;

create or replace function public.family_access(fam uuid, out state text, out changes_at timestamptz)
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
    where s.family_id = fam and s.status in ('active', 'grace') and s.expires_at > now()
      and public._subscription_counts(s);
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

create or replace function public.my_plan() returns jsonb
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
      where s.family_id = fam and s.status in ('active', 'grace') and s.expires_at > now() and public._subscription_counts(s)
    ), '[]'::jsonb),
    -- Always, unless the caller already pays for this family.
    'can_buy', not exists (
      select 1 from public.family_subscriptions s
      where s.family_id = fam and s.subscriber_user_id = me and s.status in ('active', 'grace') and s.expires_at > now() and public._subscription_counts(s))
  );
end;
$$;

create or replace function public.trial_reminder_candidates(p_now timestamptz) returns table (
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
      where sub.family_id = f.id and sub.status in ('active', 'grace') and sub.expires_at > p_now
        and public._subscription_counts(sub))
    and public.family_free_until(f.id) > p_now
    and public.family_free_until(f.id) - interval '5 days' <= p_now
$$;

-- Also says whether the purchase counts, so /verify tells a tester's app it didn't unlock anything.
create or replace function public.app_store_record(
  p_user uuid, p_original_transaction_id text, p_product_id text, p_environment text,
  p_status text, p_expires_at timestamptz, p_signed_at timestamptz
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid;
  existing public.family_subscriptions;
  saved public.family_subscriptions;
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
    updated_at = now()
  returning * into saved;
  return jsonb_build_object(
    'counts', public._subscription_counts(saved),
    'family_id', fam,
    'new', existing.id is null,
    'days_into_free_time', greatest(0, extract(day from now() - (select f.free_from from public.families f where f.id = fam))::int)
  );
end;
$$;
