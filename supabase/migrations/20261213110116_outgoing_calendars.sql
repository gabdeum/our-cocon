-- Spec 097: outgoing calendars. A member picks whose Plans to send to Google, Outlook or Apple
-- Calendar and gets one secret link (spec 098 serves it). Every privacy rule for that link lives
-- in get_outgoing_calendar_plans, so the feed can't get them wrong.
--
-- Build plan decisions (specs/BUILD-PLAN-calendar-outbound.md):
-- Q1: a Plan's source is the existing `events.source` ('app' or the assistant's name, stamped on
--     insert by _stamp_row): no new column. `include_sources` holds 'app' and/or 'assistant'
--     (any source but 'app').
-- Q2: the feed server reads with the anon key: the token is the only credential.
-- Q4: the token is kept as is, readable by its owner only, so "Copy link" always works.
-- Q7: a date whose people were changed is matched on its own.
-- Q8: a tick matches the Plan's own people ("Everyone" matches Plans for Everyone).

create table public.outgoing_calendars (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  owner_member_id uuid not null,
  name text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  -- Who the Plans are for (event_members.who): members, Everyone, Others.
  people_member_ids uuid[] not null default '{}' check (cardinality(people_member_ids) <= 50),
  include_everyone boolean not null default true,
  include_others boolean not null default false,
  include_sources text[] not null default array['app', 'assistant']
    check (cardinality(include_sources) between 1 and 2 and include_sources <@ array['app', 'assistant']),
  include_own_private boolean not null default true,
  include_secret boolean not null default false,
  include_notes boolean not null default true,
  -- 32 random bytes, base64url. Made by the database only (no insert or update grant on it).
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{43}$'),
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'app',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- FR-012: removing the owner from the family deletes their calendars.
  foreign key (owner_member_id, family_id) references public.members (id, family_id) on delete cascade
);
create index outgoing_calendars_owner on public.outgoing_calendars (owner_member_id);

select public._family_table('public.outgoing_calendars', live => false);
-- Spec 095: deletes are refused for a read-only family, like every family table.
create trigger outgoing_calendars_read_only before delete on public.outgoing_calendars
  for each row execute function public._refuse_read_only_delete();

-- FR-008: only the owner sees or changes their calendars. Not the family, not assistants.
drop policy "members read their family's rows" on public.outgoing_calendars;
drop policy "members add to their family" on public.outgoing_calendars;
drop policy "members change their family's rows" on public.outgoing_calendars;
drop policy "members remove their family's rows" on public.outgoing_calendars;
create policy "owners read their outgoing calendars" on public.outgoing_calendars
  for select to authenticated using (family_id = public.my_family_id() and owner_member_id = public._my_member_id());
create policy "owners change their outgoing calendars" on public.outgoing_calendars
  for update to authenticated using (family_id = public.my_family_id() and owner_member_id = public._my_member_id())
  with check (family_id = public.my_family_id() and owner_member_id = public._my_member_id());
create policy "owners delete their outgoing calendars" on public.outgoing_calendars
  for delete to authenticated using (family_id = public.my_family_id() and owner_member_id = public._my_member_id());
-- Created through create_outgoing_calendar only; the token and the owner never change by hand.
revoke insert, update on public.outgoing_calendars from authenticated;
grant update (name, people_member_ids, include_everyone, include_others, include_sources, include_own_private, include_secret, include_notes)
  on public.outgoing_calendars to authenticated;

-- People must be members of the calendar's family. After `_stamp` (trigger order), so the family is set.
create function public._outgoing_calendar_people_ok() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from unnest(new.people_member_ids) p
    where not exists (select 1 from public.members m where m.id = p and m.family_id = new.family_id)
  ) then
    raise exception 'outgoing_calendar_people' using errcode = '23514', detail = 'Every person must be in the family.';
  end if;
  new.people_member_ids := array(select distinct p from unnest(new.people_member_ids) p);
  return new;
end;
$$;
create trigger outgoing_calendars_valid_people before insert or update on public.outgoing_calendars
  for each row execute function public._outgoing_calendar_people_ok();

-- A member who leaves stops being ticked in the others' calendars (theirs go by cascade).
create function public._member_leaves_outgoing_calendars() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.outgoing_calendars o set people_member_ids = array_remove(o.people_member_ids, old.id)
  where o.family_id = old.family_id and old.id = any (o.people_member_ids) and o.owner_member_id <> old.id;
  return old;
end;
$$;
create trigger members_leave_outgoing_calendars before delete on public.members
  for each row execute function public._member_leaves_outgoing_calendars();

-- 098 FR-002: 32 random bytes, base64url (43 characters), like share links.
create function public._new_feed_token() returns text
language sql volatile set search_path = '' as $$
  select rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
$$;

-- FR-009: creates the caller's calendar and returns its token. FR-007 defaults: me + Everyone,
-- both sources, my private Plans on, surprises off, notes on. A token collision tries again.
create function public.create_outgoing_calendar(
  p_name text,
  p_member_ids uuid[] default null,
  p_everyone boolean default true,
  p_others boolean default false,
  p_sources text[] default array['app', 'assistant'],
  p_own_private boolean default true,
  p_secret boolean default false,
  p_notes boolean default true
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := public._my_member_id();
  t text;
  new_id uuid;
begin
  if me is null then
    raise exception 'not_in_family' using errcode = '42501';
  end if;
  loop
    t := public._new_feed_token();
    begin
      insert into public.outgoing_calendars (owner_member_id, name, people_member_ids, include_everyone, include_others,
        include_sources, include_own_private, include_secret, include_notes, token)
      values (me, btrim(p_name), coalesce(p_member_ids, array[me]), coalesce(p_everyone, true), coalesce(p_others, false),
        coalesce(p_sources, array['app', 'assistant']), coalesce(p_own_private, true), coalesce(p_secret, false),
        coalesce(p_notes, true), t)
      returning id into new_id;
      return jsonb_build_object('id', new_id, 'token', t);
    exception when unique_violation then
      -- Only a token collision is retried.
      if not exists (select 1 from public.outgoing_calendars o where o.token = t) then
        raise;
      end if;
    end;
  end loop;
end;
$$;

-- FR-009: a new link for one of the caller's calendars. The old one stops working at once.
create function public.reset_outgoing_calendar_link(p_id uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := public._my_member_id();
  t text;
begin
  loop
    t := public._new_feed_token();
    begin
      update public.outgoing_calendars o set token = t
      where o.id = p_id and o.owner_member_id = me and o.family_id = public.my_family_id();
      if not found then
        raise exception 'outgoing_calendar_not_found' using errcode = 'P0002';
      end if;
      return t;
    exception when unique_violation then
      null;
    end;
  end loop;
end;
$$;

-- The latest a series can still have a date (null: never ends). For "after N times" it's an upper
-- bound (N dates spread over the fewest weekdays), so a series is never dropped while it repeats;
-- the feed (098) expands the exact dates.
create function public._series_last_bound(recurrence jsonb, starts_on date) returns date
language sql immutable set search_path = '' as $$
  select case recurrence -> 'ends' ->> 'type'
    when 'on' then (recurrence -> 'ends' ->> 'date')::date
    when 'after' then (starts_on + case recurrence ->> 'freq'
      when 'daily' then make_interval(days => (recurrence -> 'ends' ->> 'count')::int - 1)
      when 'weekly' then make_interval(weeks => (recurrence -> 'ends' ->> 'count')::int)
      when 'biweekly' then make_interval(weeks => 2 * (recurrence -> 'ends' ->> 'count')::int)
      when 'monthly' then make_interval(months => (recurrence -> 'ends' ->> 'count')::int - 1)
      else make_interval(years => (recurrence -> 'ends' ->> 'count')::int - 1)
    end)::date
  end;
$$;

-- Whether a Plan's people (member ids as text, 'everyone', 'others') match the calendar's ticks.
create function public._outgoing_people_match(who text[], people uuid[], everyone boolean, others boolean) returns boolean
language sql immutable set search_path = '' as $$
  select exists (
    select 1 from unnest(who) w
    where (w = 'everyone' and everyone) or (w = 'others' and others) or w = any (people::text[])
  );
$$;

-- FR-010, FR-011: the Plans one calendar shows, for the feed (spec 098). Null for an unknown
-- token. Never To dos, deleted Plans, other members' private Plans, or a surprise kept from the
-- owner; never member ids, emails or who created a Plan. Returns:
--   calendar: id, name, include_notes, language (the owner's, 'en' when automatic; Q9),
--             time_zone, slot_times (null = the engine's defaults)
--   plans: id, title, location, notes (null when notes are off), starts_on, ends_on, time_type,
--          slots, start_time, end_time, recurrence (null unless the series is ticked), created_at,
--          updated_at, matches (the series' own people are ticked: else only `exceptions`' dates
--          go out, as Plans of their own), exceptions [occurrence_date, cancelled, override (the
--          date's shown fields), matches, updated_at]
--   truncated: more than 2,000 Plans in the window (098: keep the closest)
create function public.get_outgoing_calendar_plans(p_token text) returns jsonb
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
    'truncated', total > 2000
  );
end;
$$;

revoke all on function public._outgoing_calendar_people_ok() from public, anon, authenticated;
revoke all on function public._member_leaves_outgoing_calendars() from public, anon, authenticated;
revoke all on function public._new_feed_token() from public, anon, authenticated;
revoke all on function public._outgoing_people_match(text[], uuid[], boolean, boolean) from public, anon, authenticated;
revoke all on function public._series_last_bound(jsonb, date) from public, anon, authenticated;
revoke all on function public.create_outgoing_calendar(text, uuid[], boolean, boolean, text[], boolean, boolean, boolean) from public, anon;
grant execute on function public.create_outgoing_calendar(text, uuid[], boolean, boolean, text[], boolean, boolean, boolean) to authenticated;
revoke all on function public.reset_outgoing_calendar_link(uuid) from public, anon;
grant execute on function public.reset_outgoing_calendar_link(uuid) to authenticated;
-- Q2: the feed server calls it with the anon key; the token is the credential.
revoke all on function public.get_outgoing_calendar_plans(text) from public, authenticated;
grant execute on function public.get_outgoing_calendar_plans(text) to anon, service_role;
