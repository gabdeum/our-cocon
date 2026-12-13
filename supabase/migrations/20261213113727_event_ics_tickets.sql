-- Spec 098 FR-013 (build plan Q5): "Add to calendar" for one Plan. The app asks for a ticket from
-- the member's own session; the calendar feed server (signed out, anon key) trades it once for the
-- Plan and serves it as an .ics file at https://cal.ourcocon.com/p/{ticket}.ics.
--
-- The ticket holds a copy of the Plan exactly as the member sees it (events_visible: a surprise
-- kept from them is its cover), taken when it's made, so the signed-out redeem needs no rules of
-- its own. Five minutes, single use, only its sha256 stored. Not a family table: making one is a
-- read, so a read-only family (spec 095) can still export, like its feeds (Q10).

create table public.event_ics_tickets (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  ticket_hash text not null unique check (ticket_hash ~ '^[0-9a-f]{64}$'),
  source text not null check (source in ('event_page')),
  payload jsonb not null,
  expires_at timestamptz not null default now() + interval '5 minutes',
  created_at timestamptz not null default now()
);
create index event_ics_tickets_user on public.event_ics_tickets (user_id);

-- Nobody reads or writes it directly: only the two functions below.
alter table public.event_ics_tickets enable row level security;
revoke all on public.event_ics_tickets from public, anon, authenticated;

-- Returns a ticket for one Plan the caller can see, opened on p_date (the Plan's link goes there).
-- A repeating Plan goes with its whole series (Q6). Someone else's private Plan ("Busy") and
-- deleted Plans are refused, like an unknown one.
create function public.create_event_ics_ticket(p_event_id uuid, p_date date, p_source text default 'event_page')
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  fam uuid := public.my_family_id();
  e record;
  lang text;
  tz text;
  slot_times jsonb;
  t text;
begin
  if me is null or fam is null then
    raise exception 'not_in_family' using errcode = '42501';
  end if;
  if p_source is null or p_source not in ('event_page') then
    raise exception 'invalid_source' using errcode = '22023';
  end if;
  -- Exactly what the member sees: the view applies the private and surprise rules for auth.uid().
  select v.* into e from public._events_visible() v
  where v.id = p_event_id and v.deleted_at is null and v.view <> 'busy';
  if not found then
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;
  select m.language into lang from public.members m where m.user_id = me and m.family_id = fam;
  select s.home_time_zone, s.slot_times into tz, slot_times
  from public.family_calendar_settings s where s.family_id = fam;

  delete from public.event_ics_tickets x where x.user_id = me and x.expires_at <= now();
  t := public._new_feed_token();
  insert into public.event_ics_tickets (family_id, user_id, ticket_hash, source, payload)
  values (fam, me, encode(extensions.digest(t, 'sha256'), 'hex'), p_source, jsonb_build_object(
    'date', coalesce(p_date, e.starts_on),
    'calendar', jsonb_build_object(
      'language', case when lang in ('en', 'fr', 'es') then lang else 'en' end,
      'time_zone', coalesce(tz, 'UTC'),
      'slot_times', slot_times
    ),
    -- The feed's Plan shape (OutgoingPlan): only the fields a calendar shows, never people.
    'plan', jsonb_build_object(
      'id', e.id, 'title', e.title, 'location', e.location, 'notes', e.notes,
      'starts_on', e.starts_on, 'ends_on', e.ends_on, 'time_type', e.time_type, 'slots', to_jsonb(e.slots),
      'start_time', e.start_time, 'end_time', e.end_time, 'recurrence', e.recurrence,
      'created_at', e.created_at, 'updated_at', e.updated_at, 'matches', true,
      'exceptions', coalesce((
        select jsonb_agg(jsonb_build_object(
          'occurrence_date', x ->> 'occurrence_date',
          'cancelled', coalesce((x ->> 'cancelled')::boolean, false),
          'override', case when x ? 'override' then (
            select coalesce(jsonb_object_agg(o.key, o.value), '{}'::jsonb) from jsonb_each(x -> 'override') o
            where o.key = any (array['title', 'location', 'notes', 'starts_on', 'ends_on', 'time_type', 'slots', 'start_time', 'end_time'])
          ) end,
          'matches', true,
          'updated_at', e.updated_at
        ) order by x ->> 'occurrence_date')
        from jsonb_array_elements(e.exceptions) x
      ), '[]'::jsonb)
    )
  ));
  return t;
end;
$$;

-- Trades a ticket for its Plan, once. Null when it's unknown, used or expired. The feed server
-- calls it with the anon key: the ticket is the credential.
create function public.redeem_event_ics_ticket(p_ticket text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  r record;
begin
  if p_ticket is null or p_ticket !~ '^[A-Za-z0-9_-]{43}$' then
    return null;
  end if;
  delete from public.event_ics_tickets x
  where x.ticket_hash = encode(extensions.digest(p_ticket, 'sha256'), 'hex')
  returning x.user_id, x.source, x.payload, x.expires_at into r;
  if not found or r.expires_at <= now() then
    return null;
  end if;
  return r.payload || jsonb_build_object('user_id', r.user_id, 'source', r.source);
end;
$$;

-- Members only, from their own session: not assistants (cocon_assistant), not signed out.
revoke all on function public.create_event_ics_ticket(uuid, date, text) from public, anon;
grant execute on function public.create_event_ics_ticket(uuid, date, text) to authenticated;
revoke all on function public.redeem_event_ics_ticket(text) from public, authenticated;
grant execute on function public.redeem_event_ics_ticket(text) to anon, service_role;
