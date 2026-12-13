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

  -- Expired tickets go as soon as anyone makes one: they hold a copy of a Plan nobody can read.
  delete from public.event_ics_tickets x where x.expires_at <= now();
  -- At most 20 live tickets each: enough for any real use, not a way to fill the table.
  if (select count(*) from public.event_ics_tickets x where x.user_id = me) >= 20 then
    raise exception 'too_many_tickets' using errcode = '54000';
  end if;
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
  -- review: spec 093 FR-007, nothing about a review account goes to PostHog.
  return r.payload || jsonb_build_object('user_id', r.user_id, 'source', r.source, 'review', public._is_review_user(r.user_id));
end;
$$;

-- Members only, from their own session: not assistants (cocon_assistant), not signed out.
revoke all on function public.create_event_ics_ticket(uuid, date, text) from public, anon;
grant execute on function public.create_event_ics_ticket(uuid, date, text) to authenticated;
revoke all on function public.redeem_event_ics_ticket(text) from public, authenticated;
grant execute on function public.redeem_event_ics_ticket(text) to anon, service_role;

-- Spec 093 FR-007 for the feed: as spec 097 wrote it, plus whether the calendar's owner is a
-- review account, so the feed server sends nothing about it to PostHog.
create or replace function public.get_outgoing_calendar_plans(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  cal public.outgoing_calendars;
  owner_user uuid;
  lang text;
  tz text;
  slot_times jsonb;
  today date;
  win_start date;
  win_end date;
  plans jsonb;
  total integer;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    return null;
  end if;
  select * into cal from public.outgoing_calendars o where o.token = p_token;
  if not found then
    return null;
  end if;
  select m.user_id, m.language into owner_user, lang from public.members m where m.id = cal.owner_member_id;
  if owner_user is null then
    return null;
  end if;
  select s.home_time_zone, s.slot_times into tz, slot_times
  from public.family_calendar_settings s where s.family_id = cal.family_id;
  tz := coalesce(tz, 'UTC');
  today := (now() at time zone tz)::date;
  win_start := (today - interval '3 months')::date;
  win_end := (today + interval '12 months')::date;

  with ev as (
    select e.*,
      array(
        select case em.who when 'member' then em.member_id::text else em.who end
        from public.event_members em where em.event_id = e.id and em.who <> 'removed'
      ) as who
    from public.events e
    where e.family_id = cal.family_id
      and e.deleted_at is null
      and ((e.source = 'app' and 'app' = any (cal.include_sources))
        or (e.source <> 'app' and 'assistant' = any (cal.include_sources)))
      and case e.visibility
        when 'family' then true
        -- Only the owner's own private Plans, and only when asked; never anyone else's.
        when 'private' then e.created_by = owner_user and cal.include_own_private
        -- Surprises only when asked, and never one kept from the owner (as _sees_event decides:
        -- without its cover, or once its creator has left, only the creator sees it).
        else cal.include_secret and (e.created_by = owner_user or (
          exists (select 1 from public.members m where m.user_id = e.created_by and m.family_id = e.family_id)
          and exists (select 1 from public.event_surprise s where s.event_id = e.id and not (cal.owner_member_id = any (s.hidden_from)))
        ))
      end
      and e.starts_on <= win_end
      and case
        when e.recurrence is null then e.ends_on >= win_start
        else coalesce(public._series_last_bound(e.recurrence, e.starts_on) + (e.ends_on - e.starts_on) >= win_start, true)
      end
  ),
  shaped as (
    select ev.*, public._outgoing_people_match(ev.who, cal.people_member_ids, cal.include_everyone, cal.include_others) as series_match
    from ev
  ),
  -- Each changed or cancelled date: whether its people are ticked (Q7), and only the fields a date
  -- shows (as _events_visible does: never `members` or `responsible_member_id`; notes only when asked).
  xs as (
    select x.event_id, x.occurrence_date, x.cancelled, x.updated_at,
      case when x.override ? 'members' then public._outgoing_people_match(
          array(select jsonb_array_elements_text(x.override -> 'members')),
          cal.people_member_ids, cal.include_everyone, cal.include_others)
        else s.series_match end as matches,
      case when x.override is not null then (
        select coalesce(jsonb_object_agg(o.key, o.value), '{}'::jsonb) from jsonb_each(x.override) o
        where o.key = any (array['title', 'location', 'starts_on', 'ends_on', 'time_type', 'slots', 'start_time', 'end_time']
          || case when cal.include_notes then array['notes'] else array[]::text[] end)
      ) end as shown
    from public.event_exceptions x join shaped s on s.id = x.event_id
  ),
  chosen as (
    select s.*,
      -- Only what the owner chose: a ticked series with its dates (a date for people who aren't
      -- ticked is just a cancelled date), or, for a series that isn't ticked, only its ticked dates.
      coalesce((
        select jsonb_agg(case when x.matches
            then jsonb_build_object('occurrence_date', x.occurrence_date, 'cancelled', x.cancelled, 'override', x.shown, 'matches', true, 'updated_at', x.updated_at)
            else jsonb_build_object('occurrence_date', x.occurrence_date, 'cancelled', true, 'override', null, 'matches', false, 'updated_at', x.updated_at)
          end order by x.occurrence_date)
        from xs x where x.event_id = s.id and (s.series_match or (x.matches and not x.cancelled))
      ), '[]'::jsonb) as exceptions
    from shaped s
    where s.series_match or exists (select 1 from xs x where x.event_id = s.id and x.matches and not x.cancelled)
  ),
  counted as (
    select c.*, count(*) over () as n,
      row_number() over (order by case when c.recurrence is not null then 0 else abs(c.starts_on - today) end, c.starts_on, c.id) as rank
    from chosen c
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'title', c.title, 'location', c.location,
      'notes', case when cal.include_notes then c.notes end,
      'starts_on', c.starts_on, 'ends_on', c.ends_on, 'time_type', c.time_type, 'slots', to_jsonb(c.slots),
      'start_time', c.start_time, 'end_time', c.end_time, 'recurrence', case when c.series_match then c.recurrence end,
      'created_at', c.created_at, 'updated_at', c.updated_at,
      'matches', c.series_match, 'exceptions', c.exceptions
    ) order by c.starts_on, c.id) filter (where c.rank <= 2000), '[]'::jsonb),
    coalesce(max(c.n), 0)
  into plans, total
  from counted c;

  return jsonb_build_object(
    'calendar', jsonb_build_object(
      'id', cal.id, 'name', cal.name, 'include_notes', cal.include_notes,
      'language', case when lang in ('en', 'fr', 'es') then lang else 'en' end,
      'time_zone', tz, 'slot_times', slot_times
    ),
    'plans', plans,
    'truncated', total > 2000,
    -- Spec 093 FR-007: nothing about a review account goes to PostHog (098's feed reads this).
    'review', public._is_review_user(owner_user)
  );
end;
$$;
