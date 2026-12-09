-- Spec 095: when Apple's "subscribed" notification lands before the app's /verify (seconds apart
-- after a purchase), the app's copy is the older one and changed nothing, which is right, but it
-- came back as null, so the buyer read "we couldn't confirm it". An older write now returns the row
-- as saved ('stale': true, with its status and end), and the function decides from that.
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
    return jsonb_build_object(
      'counts', public._subscription_counts(existing),
      'family_id', existing.family_id,
      'new', false,
      'stale', true,
      'status', existing.status,
      'expires_at', existing.expires_at,
      'days_into_free_time', greatest(0, extract(day from now() - (select f.free_from from public.families f where f.id = existing.family_id))::int)
    );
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
    'stale', false,
    'days_into_free_time', greatest(0, extract(day from now() - (select f.free_from from public.families f where f.id = fam))::int)
  );
end;
$$;
