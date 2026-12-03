-- Spec 090 FR-008: the website's contact form sends at most 5 messages an hour per email address.
-- Only the `contact` Edge Function (service role) touches this: no family, no reads, and never the
-- address itself, only a salted hash of it (HMAC with CONTACT_HASH_SALT, made by the function), and
-- the time. Rows go after a day (each call, and the nightly purge). The message is never stored.
create table public.contact_attempts (
  id bigint generated always as identity primary key,
  who text not null check (who ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create index contact_attempts_who on public.contact_attempts (who, created_at);
create index contact_attempts_created on public.contact_attempts (created_at);
alter table public.contact_attempts enable row level security;
revoke all on public.contact_attempts from anon, authenticated;

-- One send attempt from `who` (the hash): true when it may send, and then it counts. False when
-- that address sent 5 in the last hour, or when 100 came in the last minute from anyone (a bot
-- trying many addresses). Serialized per address so two at once can't both take the 5th place.
create function public.contact_attempt(p_who text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_who is null or p_who !~ '^[0-9a-f]{64}$' then
    raise exception 'contact_attempt needs a hex sha-256' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('contact_attempt:' || p_who, 0));
  delete from public.contact_attempts where created_at <= now() - interval '1 day';
  if (select count(*) from public.contact_attempts a where a.who = p_who and a.created_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.contact_attempts a where a.created_at > now() - interval '1 minute') >= 100 then
    return false;
  end if;
  insert into public.contact_attempts (who) values (p_who);
  return true;
end;
$$;

-- For the nightly purge (scripts/purge-deleted.ts), so a quiet day still clears them. Returns the rows removed.
create function public.purge_contact_attempts() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  gone integer;
begin
  delete from public.contact_attempts where created_at <= now() - interval '1 day';
  get diagnostics gone = row_count;
  return gone;
end;
$$;

revoke all on function public.contact_attempt(text), public.purge_contact_attempts() from public, anon, authenticated;
grant execute on function public.contact_attempt(text), public.purge_contact_attempts() to service_role;
