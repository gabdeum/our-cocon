-- Spec 106: a family list shared by link, `/l/<token>`, with people outside the family. Modelled
-- on the grocery link (spec 072): the database makes the token, one active link per list, stopping
-- is one-way, an end is at most 8 days away. Guests read and write only through the `shared-list`
-- endpoint (service role), which goes through the functions at the end of this file, and every
-- change to the list or its link pings the public topic `list-share:<token>` so their page refetches.
--
-- Build plan decisions (specs/BUILD-PLAN-lists.md):
-- NC-4: `list_share_guests` counts who opened a link (a random id kept by the guest's browser, never
--       an IP); spec 108 adds the name a guest gives on a gift.
-- NC-9: a guest's tick is the list's own "Edited by" line, "Ticked via the shared link".

create table public.list_share_links (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  list_id uuid not null,
  -- Spec 110: a link for one trip of a Places list (its reference is added there). Null: the list.
  trip_id uuid,
  -- 32 random bytes, base64url (256 bits), as every share link: the sheet shows the same link again.
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{43}$'),
  -- The "How long" pill it was set with; the end itself is `expires_at`, null for "Until I stop".
  duration text not null default 'none' check (duration in ('1h', 'today', 'week', 'none')),
  expires_at timestamptz,
  -- Classic: guests tick boxes; gift (108): guests say "I'm getting this". Movies and places: never.
  can_edit boolean not null default true,
  stopped_at timestamptz,
  stopped_by uuid references auth.users (id) on delete set null,
  stopped_source public.write_source,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'app',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, family_id),
  check ((duration = 'none') = (expires_at is null)),
  foreign key (list_id, family_id) references public.lists (id, family_id) on delete cascade
);
create unique index list_share_links_one_active on public.list_share_links (list_id) where stopped_at is null and trip_id is null;
create unique index list_share_links_one_active_trip on public.list_share_links (list_id, trip_id) where stopped_at is null and trip_id is not null;

select public._family_table('public.list_share_links', live => false);
-- A link is seen by whoever sees its list (an Only me list has none, FR-004, but the rule holds).
-- Stopping is the only way to end a link, so it's always recorded.
drop policy "members read their family's rows" on public.list_share_links;
drop policy "members add to their family" on public.list_share_links;
drop policy "members change their family's rows" on public.list_share_links;
drop policy "members remove their family's rows" on public.list_share_links;
create policy "members read the links of lists they see" on public.list_share_links
  for select to authenticated using (family_id = public.my_family_id() and public._sees_list(list_id));
create policy "members share lists they see" on public.list_share_links
  for insert to authenticated with check (family_id = public.my_family_id() and public._sees_list(list_id));
create policy "members change links of lists they see" on public.list_share_links
  for update to authenticated using (family_id = public.my_family_id() and public._sees_list(list_id))
  with check (family_id = public.my_family_id() and public._sees_list(list_id));
revoke insert, update, delete on public.list_share_links from authenticated;
grant insert (family_id, list_id, token, duration, expires_at, can_edit) on public.list_share_links to authenticated;
grant update (duration, expires_at, can_edit, stopped_at) on public.list_share_links to authenticated;

-- The database makes the token; a link only goes from shared to stopped; an end is in the next 8
-- days (as 072). Only a family list that isn't deleted can be shared (FR-004), and movies and
-- places are always view-only (decision). A member who stopped a link can still delete their
-- account (`_leaving`, as 072's).
create function public._stamp_list_share_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  l public.lists;
begin
  if tg_op = 'UPDATE' and public._leaving() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      select * into l from public.lists x where x.id = new.list_id;
      if l.id is null or l.deleted_at is not null then
        raise exception 'list_not_found' using errcode = 'P0001';
      end if;
      if l.visibility <> 'family' then
        raise exception 'list_not_shareable' using errcode = 'P0001';
      end if;
      -- Spec 110 shares one trip; until then a link is for the whole list.
      if new.trip_id is not null then
        raise exception 'list_not_shareable' using errcode = 'P0001';
      end if;
      new.token := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
      new.stopped_at := null;
      new.stopped_by := null;
      new.stopped_source := null;
    end if;
  else
    new.token := old.token;
    new.list_id := old.list_id;
    new.trip_id := old.trip_id;
    new.stopped_source := old.stopped_source;
    if old.stopped_at is not null then
      raise exception 'link_stopped' using errcode = 'P0001';
    end if;
    if new.stopped_at is not null then
      new.stopped_at := now();
      new.stopped_by := auth.uid();
      new.stopped_source := public._request_source();
      -- Stopping an ended link keeps its end as it was.
      return new;
    end if;
  end if;
  if (select x.type from public.lists x where x.id = new.list_id) in ('movie', 'place') then
    new.can_edit := false;
  end if;
  if new.expires_at is not null and (tg_op = 'INSERT' or new.expires_at is distinct from old.expires_at)
    and (new.expires_at <= now() or new.expires_at > now() + interval '8 days') then
    raise exception 'bad_expiry' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger list_share_links_rules before insert or update on public.list_share_links
  for each row execute function public._stamp_list_share_link();

-- FR-002 "Create link": the list's live link, or a new one with these settings. A link whose time
-- has passed is stopped first, so a new one can be made. `created` tells the app to send
-- `list_share_created`; two members creating at once get the same link (SC-004).
create function public.share_list(p_list uuid, p_duration text, p_expires_at timestamptz, p_can_edit boolean)
returns table (token text, duration text, expires_at timestamptz, can_edit boolean, created_at timestamptz, created boolean)
language plpgsql security invoker set search_path = '' as $$
declare
  link public.list_share_links;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select * into link from public.list_share_links s where s.list_id = p_list and s.trip_id is null and s.stopped_at is null;
  if link.id is not null and (link.expires_at is null or link.expires_at > now()) then
    return query select link.token, link.duration, link.expires_at, link.can_edit, link.created_at, false;
    return;
  end if;
  if link.id is not null then
    update public.list_share_links s set stopped_at = now() where s.id = link.id;
  end if;
  begin
    insert into public.list_share_links (family_id, list_id, token, duration, expires_at, can_edit)
      values (public.my_family_id(), p_list, repeat('x', 43), p_duration, p_expires_at, p_can_edit)
      returning * into link;
  exception when unique_violation then
    select * into link from public.list_share_links s where s.list_id = p_list and s.trip_id is null and s.stopped_at is null;
    return query select link.token, link.duration, link.expires_at, link.can_edit, link.created_at, false;
    return;
  end;
  return query select link.token, link.duration, link.expires_at, link.can_edit, link.created_at, true;
end;
$$;
grant execute on function public.share_list(uuid, text, timestamptz, boolean) to authenticated;

-- "Stop sharing this link". Always allowed, also once the family is read-only (spec 095): a family
-- that stopped paying can still take its list off the web. Only links of lists the caller sees.
create function public.stop_list_share(p_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  perform set_config('cocon.read_only_exempt', 'on', true);
  update public.list_share_links s set stopped_at = now()
  where s.token = p_token and s.stopped_at is null and s.family_id = public.my_family_id() and public._sees_list(s.list_id);
  get diagnostics n = row_count;
  perform set_config('cocon.read_only_exempt', '', true);
  return n > 0;
end;
$$;
grant execute on function public.stop_list_share(text) to authenticated;

-- FR-003 (NC-4): who opened a link, one row per guest. Written only by the endpoint; members read
-- them for the sheet's "opened by …" line. `name` is the one a guest gives on a gift (spec 108).
create table public.list_share_guests (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  link_id uuid not null,
  list_id uuid not null,
  -- The random id the guest's browser keeps (a UUID it made), never an IP.
  guest uuid not null,
  name text check (name is null or (char_length(name) between 1 and 60 and name = btrim(name))),
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'link',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (link_id, guest),
  foreign key (link_id, family_id) references public.list_share_links (id, family_id) on delete cascade,
  foreign key (list_id, family_id) references public.lists (id, family_id) on delete cascade
);
create index list_share_guests_list on public.list_share_guests (list_id);

select public._family_table('public.list_share_guests', live => false);
drop policy "members read their family's rows" on public.list_share_guests;
drop policy "members add to their family" on public.list_share_guests;
drop policy "members change their family's rows" on public.list_share_guests;
drop policy "members remove their family's rows" on public.list_share_guests;
create policy "members read the guests of lists they see" on public.list_share_guests
  for select to authenticated using (family_id = public.my_family_id() and public._sees_list(list_id));
revoke insert, update, delete on public.list_share_guests from authenticated;
-- Spec 095: like every family table, deletes are refused while the family is read-only (members
-- can't delete either table's rows; this holds for anything that ever could).
create trigger list_share_links_read_only before delete on public.list_share_links
  for each row execute function public._refuse_read_only_delete();
create trigger list_share_guests_read_only before delete on public.list_share_guests
  for each row execute function public._refuse_read_only_delete();

-- FR-010: guest writes per link, counted in one-hour windows. The endpoint's alone: no member
-- reads or writes it (no policy).
create table public.list_share_writes (
  link_id uuid primary key references public.list_share_links (id) on delete cascade,
  window_start timestamptz not null default now(),
  writes integer not null default 0
);
alter table public.list_share_writes enable row level security;
revoke all on public.list_share_writes from anon, authenticated;

-- FR-007, NC-9: a guest's tick is saved by the server (no one signed in) with `edited_by` null; this
-- says the shared link made it, so the list reads "Ticked via the shared link". A member's change
-- turns it off. Members can't write it (not in the column grants).
alter table public.lists add column edited_via_link boolean not null default false;

create or replace function public._stamp_list_edited() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.edited_by := coalesce(auth.uid(), new.edited_by);
    new.edited_at := now();
    new.edited_via_link := false;
  elsif new.name is distinct from old.name or new.body is distinct from old.body then
    new.edited_by := coalesce(auth.uid(), new.edited_by);
    new.edited_at := now();
    if auth.uid() is not null then
      new.edited_via_link := false;
    end if;
  else
    new.edited_by := old.edited_by;
    new.edited_at := old.edited_at;
    new.edited_via_link := old.edited_via_link;
  end if;
  return new;
end;
$$;

-- FR-004: a shared list switched to Only me (or deleted) stops its links, for good. The member who
-- did it is who stopped them.
create function public._list_stops_sharing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.list_share_links s set stopped_at = now() where s.list_id = new.id and s.stopped_at is null;
  return null;
end;
$$;
create trigger lists_stop_sharing after update of visibility, deleted_at on public.lists
  for each row when (new.visibility = 'private' or new.deleted_at is not null)
  execute function public._list_stops_sharing();

-- FR-006: a content-free ping on each live link's public topic when the list changes. The topic is
-- as unguessable as the token; the guest refetches through the endpoint.
create function public._list_share_ping() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t text;
begin
  for t in
    select s.token from public.list_share_links s
    where s.list_id = new.id and s.stopped_at is null and (s.expires_at is null or s.expires_at > now())
  loop
    perform realtime.send(jsonb_build_object('table', 'lists'), 'change', 'list-share:' || t, false);
  end loop;
  return null;
end;
$$;
create trigger lists_share_ping after update of name, body, settings on public.lists
  for each row execute function public._list_share_ping();

-- The link itself changed (stopped, its time, editing): its page finds out at once (SC-001).
create function public._list_share_link_ping() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('table', 'list_share_links'), 'change', 'list-share:' || new.token, false);
  return null;
end;
$$;
create trigger list_share_links_ping after update on public.list_share_links
  for each row execute function public._list_share_link_ping();

-- The link behind a token, live: not stopped, not ended, its list a family list that isn't
-- deleted. Null when there's none; for a write, `not_shared`, or `read_only` when editing is off or
-- the family is read-only (spec 095, as 072's).
create function public._list_share_link(p_token text, p_write boolean) returns public.list_share_links
language plpgsql stable security definer set search_path = '' as $$
declare
  link public.list_share_links;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    if p_write then
      raise exception 'not_shared' using errcode = 'P0001';
    end if;
    return null;
  end if;
  select s.* into link from public.list_share_links s
  join public.lists l on l.id = s.list_id
  where s.token = p_token and s.stopped_at is null and (s.expires_at is null or s.expires_at > now())
    and l.deleted_at is null and l.visibility = 'family';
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
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  return link;
end;
$$;

-- FR-005: what a shared list's page shows, for the endpoint only (service role). Null when the
-- token isn't live. The family's first names ("Shared by Gabriel & Eva"), the list's name, its
-- type and the link's terms; a classic list's body and `version`, which a tick sends back. Never a
-- member id, an email, or who did what (SC-002). Spec 106 shows classic lists; 108–110 add theirs.
create function public.shared_list(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, false);
  l public.lists;
begin
  if link.id is null then
    return null;
  end if;
  select * into l from public.lists x where x.id = link.list_id;
  if l.type <> 'classic' then
    return null;
  end if;
  return jsonb_build_object(
    'type', l.type,
    'name', l.name,
    'shared_by', (select coalesce(jsonb_agg(split_part(m.display_name, ' ', 1) order by m.created_at, m.id), '[]')
      from (select * from public.members m where m.family_id = link.family_id and m.user_id is not null
        order by m.created_at, m.id limit 4) m),
    'can_edit', link.can_edit,
    'duration', link.duration,
    'expires_at', link.expires_at,
    'body', l.body,
    'version', md5(l.body)
  );
end;
$$;

-- FR-003: a guest opened the link. True the first time this guest did (the endpoint then sends
-- `list_shared_opened` with the type), false after; null when the link isn't live. At most 500
-- guests a link are counted, and 60 new ones an hour, so a script can't fill the table or the
-- analytics.
create function public.shared_list_opened(p_token text, p_guest uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, false);
  n integer;
begin
  if link.id is null then
    return null;
  end if;
  if (select count(*) from public.list_share_guests g where g.link_id = link.id) >= 500
    or (select count(*) from public.list_share_guests g where g.link_id = link.id and g.created_at > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('type', (select l.type from public.lists l where l.id = link.list_id), 'first', false);
  end if;
  insert into public.list_share_guests (family_id, link_id, list_id, guest)
    values (link.family_id, link.id, link.list_id, p_guest)
    on conflict (link_id, guest) do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('type', (select l.type from public.lists l where l.id = link.list_id), 'first', n > 0);
end;
$$;

-- FR-010: one more guest write on this link, or `too_many` past 120 in the hour. One at a time per
-- link (the row lock), so parallel requests can't each pass the cap.
create function public._list_share_count_write(p_link uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  w public.list_share_writes;
begin
  insert into public.list_share_writes (link_id) values (p_link) on conflict (link_id) do nothing;
  select * into w from public.list_share_writes x where x.link_id = p_link for update;
  if w.window_start <= now() - interval '1 hour' then
    update public.list_share_writes x set window_start = now(), writes = 1 where x.link_id = p_link;
    return;
  end if;
  if w.writes >= 120 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  update public.list_share_writes x set writes = w.writes + 1 where x.link_id = p_link;
end;
$$;

-- FR-007: a guest ticks or unticks one box of a classic list, and nothing else. `p_line` counts
-- from 0 as the note parser does; `p_version` is the body's version the page showed, so a tick
-- made on an older body never lands on the wrong line: 'moved', and the page refetches. The
-- checklist line is the app's (packages/schemas/notes.ts, CHECKLIST_LINE).
create function public.shared_list_tick(p_token text, p_line integer, p_checked boolean, p_version text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, true);
  l public.lists;
  lines text[];
  line text;
  cr text;
  m text[];
begin
  select * into l from public.lists x where x.id = link.list_id for update;
  -- Checked again under the lock: the list may have gone Only me, been deleted, or its link
  -- stopped while this tick waited for it.
  if l.deleted_at is not null or l.visibility <> 'family' or not exists (
    select 1 from public.list_share_links s where s.id = link.id and s.stopped_at is null and s.can_edit
      and (s.expires_at is null or s.expires_at > now())) then
    raise exception 'not_shared' using errcode = 'P0001';
  end if;
  if l.type <> 'classic' then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  perform public._list_share_count_write(link.id);
  if md5(l.body) is distinct from p_version then
    return 'moved';
  end if;
  lines := string_to_array(l.body, E'\n');
  -- Not a checkbox: 'invalid', returned rather than raised so the write still counts (FR-010).
  if p_line is null or p_line < 0 or p_line >= coalesce(cardinality(lines), 0) then
    return 'invalid';
  end if;
  line := lines[p_line + 1];
  cr := case when right(line, 1) = E'\r' then E'\r' else '' end;
  line := left(line, length(line) - length(cr));
  m := regexp_match(line, '^(\s*[-*] \[)([ xX])\]((?: .*)?)$');
  if m is null then
    return 'invalid';
  end if;
  lines[p_line + 1] := m[1] || case when p_checked then 'x' else ' ' end || ']' || m[3] || cr;
  -- No member made it: the family's live message carries no one (`updated_by`).
  update public.lists x set body = array_to_string(lines, E'\n'), edited_by = null, updated_by = null, edited_via_link = true
  where x.id = l.id;
  return 'ok';
end;
$$;

revoke all on function public._list_share_link(text, boolean), public._list_share_count_write(uuid) from public, anon, authenticated;
revoke execute on function public.shared_list(text), public.shared_list_opened(text, uuid),
  public.shared_list_tick(text, integer, boolean, text) from public, anon, authenticated;
grant execute on function public.shared_list(text), public.shared_list_opened(text, uuid),
  public.shared_list_tick(text, integer, boolean, text) to service_role;
