-- Spec 108: the gift guest page. A guest with a gift list's link says "I'm getting this" (a claim)
-- or chips in part of the price (a chip-in). Cocon never handles money: guests confirm what they did.
-- Guests write only through the `shared-list` endpoint (service role), which calls the functions
-- below; members read through `gift_claims_visible` and `gift_chip_ins_visible`, which hide who,
-- their contact, tracking and message while Surprise mode keeps them (FR-009, SC-003).

-- A claim and a chip-in always point at a gift of their own list and family.
alter table public.gifts add constraint gifts_id_list_family_key unique (id, list_id, family_id);

create table public.gift_claims (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  list_id uuid not null,
  gift_id uuid not null,
  -- The random id the guest's browser keeps (spec 106's), never an IP (FR-007).
  guest_key uuid not null,
  status text not null default 'held' check (status in ('held', 'ordered', 'released')),
  -- FR-004: a hold lasts an hour until the guest confirms; past it, it counts as released.
  held_until timestamptz,
  released_reason text check (released_reason in ('guest', 'expired', 'family')),
  released_at timestamptz,
  -- FR-006: all optional, given at the Tell step.
  guest_name text check (guest_name is null or (char_length(guest_name) between 1 and 60 and guest_name = btrim(guest_name))),
  guest_contact text check (guest_contact is null or char_length(guest_contact) between 1 and 120),
  tracking text check (tracking is null or char_length(tracking) between 1 and 300),
  message text check (message is null or char_length(message) between 1 and 500),
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'link',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (gift_id, list_id, family_id) references public.gifts (id, list_id, family_id) on delete cascade,
  check (status <> 'held' or held_until is not null),
  check ((status = 'released') = (released_reason is not null))
);
-- FR-011, SC-001: one active claim per gift. Two guests at once: one insert wins.
create unique index gift_claims_one_active on public.gift_claims (gift_id) where status in ('held', 'ordered');
create index gift_claims_list on public.gift_claims (list_id, status);

create table public.gift_chip_ins (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  list_id uuid not null,
  gift_id uuid not null,
  guest_key uuid not null,
  -- In the currency's smallest unit (cents).
  amount_cents bigint not null check (amount_cents between 1 and 99999999999),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  -- The app the guest said they used (packages/schemas/gifts.ts › ChipInApp).
  way_app text not null check (way_app in ('paypal', 'venmo', 'revolut', 'lydia', 'mercado_pago', 'other', 'wero', 'bizum', 'zelle')),
  -- "Remove this part" (FR-010): kept, with who removed it in updated_by, but no longer counted.
  removed_at timestamptz,
  guest_name text check (guest_name is null or (char_length(guest_name) between 1 and 60 and guest_name = btrim(guest_name))),
  guest_contact text check (guest_contact is null or char_length(guest_contact) between 1 and 120),
  message text check (message is null or char_length(message) between 1 and 500),
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  source public.write_source not null default 'link',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (gift_id, list_id, family_id) references public.gifts (id, list_id, family_id) on delete cascade
);
create index gift_chip_ins_gift on public.gift_chip_ins (gift_id);
create index gift_chip_ins_list on public.gift_chip_ins (list_id);

-- Family tables, live on the family's channel (content-free). Members never touch the tables
-- themselves: they read the views below and act through free_gift_claim / remove_gift_chip_in.
select public._family_table('public.gift_claims', live => true);
select public._family_table('public.gift_chip_ins', live => true);
drop policy "members read their family's rows" on public.gift_claims;
drop policy "members add to their family" on public.gift_claims;
drop policy "members change their family's rows" on public.gift_claims;
drop policy "members remove their family's rows" on public.gift_claims;
drop policy "members read their family's rows" on public.gift_chip_ins;
drop policy "members add to their family" on public.gift_chip_ins;
drop policy "members change their family's rows" on public.gift_chip_ins;
drop policy "members remove their family's rows" on public.gift_chip_ins;
revoke all on public.gift_claims, public.gift_chip_ins from anon, authenticated;
create trigger gift_claims_read_only before delete on public.gift_claims
  for each row execute function public._refuse_read_only_delete();
create trigger gift_chip_ins_read_only before delete on public.gift_chip_ins
  for each row execute function public._refuse_read_only_delete();

-- FR-011: no claim on a gift that has chip-ins, and chip-ins never add up to more than its price
-- (when it has one). Checked under the gift's row lock, so two guests can't both pass.
create function public._gift_claim_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('held', 'ordered') and (tg_op = 'INSERT' or old.status = 'released') then
    perform 1 from public.gifts g where g.id = new.gift_id for update;
    if exists (select 1 from public.gift_chip_ins c where c.gift_id = new.gift_id and c.removed_at is null) then
      raise exception 'taken' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger gift_claims_rules before insert or update on public.gift_claims
  for each row execute function public._gift_claim_rules();

create function public._gift_chip_in_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g public.gifts;
begin
  select * into g from public.gifts x where x.id = new.gift_id for update;
  if exists (select 1 from public.gift_claims c where c.gift_id = new.gift_id and c.status in ('held', 'ordered')
    and not (c.status = 'held' and c.held_until <= now())) then
    raise exception 'taken' using errcode = 'P0001';
  end if;
  if g.price_cents is not null and new.amount_cents + coalesce((select sum(c.amount_cents) from public.gift_chip_ins c
    where c.gift_id = new.gift_id and c.id <> new.id and c.removed_at is null), 0) > g.price_cents then
    raise exception 'too_much' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger gift_chip_ins_rules before insert or update of amount_cents on public.gift_chip_ins
  for each row execute function public._gift_chip_in_rules();

-- --- What the family sees, when (FR-009) ----------------------------------------------------------

-- True when the family may see who took or chipped in on a list's gifts: Surprise mode off, no
-- date, or the date has passed in the family's time zone (from 00:00 the day after). A setting
-- that doesn't read as `false` keeps the surprise.
create function public._gift_reveal(p_list uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.lists;
  d date;
begin
  select * into l from public.lists x where x.id = p_list;
  if l.id is null then
    return false;
  end if;
  if jsonb_typeof(l.settings -> 'surprise') = 'boolean' and (l.settings ->> 'surprise')::boolean = false then
    return true;
  end if;
  if jsonb_typeof(l.settings -> 'event_date') is distinct from 'string' then
    return true;
  end if;
  begin
    d := (l.settings ->> 'event_date')::date;
  exception when others then
    return true;
  end;
  return public._family_today(l.family_id) > d;
end;
$$;

-- An active claim: held and not past its hour, or ordered.
create function public._gift_claim_active(c public.gift_claims) returns boolean
language sql stable set search_path = '' as $$
  select c.status = 'ordered' or (c.status = 'held' and c.held_until > now())
$$;

create function public._gift_claims_visible()
returns table (id uuid, family_id uuid, list_id uuid, gift_id uuid, status text, held_until timestamptz,
  guest_name text, guest_contact text, tracking text, message text, revealed boolean, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.family_id, c.list_id, c.gift_id, c.status, c.held_until,
    case when r.ok then c.guest_name end, case when r.ok then c.guest_contact end,
    case when r.ok then c.tracking end, case when r.ok then c.message end,
    r.ok, c.created_at, c.updated_at
  from public.gift_claims c
  cross join lateral (select public._gift_reveal(c.list_id) as ok) r
  where c.family_id = public.my_family_id() and public._sees_list(c.list_id) and public._gift_claim_active(c)
$$;
create view public.gift_claims_visible with (security_invoker = true) as
  select * from public._gift_claims_visible();

create function public._gift_chip_ins_visible()
returns table (id uuid, family_id uuid, list_id uuid, gift_id uuid, amount_cents bigint, currency text, way_app text,
  guest_name text, guest_contact text, message text, revealed boolean, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.family_id, c.list_id, c.gift_id, c.amount_cents, c.currency, c.way_app,
    case when r.ok then c.guest_name end, case when r.ok then c.guest_contact end,
    case when r.ok then c.message end, r.ok, c.created_at, c.updated_at
  from public.gift_chip_ins c
  cross join lateral (select public._gift_reveal(c.list_id) as ok) r
  where c.family_id = public.my_family_id() and public._sees_list(c.list_id) and c.removed_at is null
$$;
create view public.gift_chip_ins_visible with (security_invoker = true) as
  select * from public._gift_chip_ins_visible();

revoke all on public.gift_claims_visible, public.gift_chip_ins_visible from anon, authenticated;
grant select on public.gift_claims_visible, public.gift_chip_ins_visible to authenticated;
revoke all on function public._gift_claims_visible(), public._gift_chip_ins_visible() from public, anon;
grant execute on function public._gift_claims_visible(), public._gift_chip_ins_visible() to authenticated;
revoke all on function public._gift_reveal(uuid) from public, anon, authenticated;

-- --- The family's side (FR-010) ------------------------------------------------------------------

-- "Free this gift": the claim is released, the guest isn't told. False when there's nothing to free.
create function public.free_gift_claim(p_claim uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  update public.gift_claims c set status = 'released', released_reason = 'family', released_at = now()
  where c.id = p_claim and c.family_id = public.my_family_id() and public._sees_list(c.list_id) and c.status in ('held', 'ordered');
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- "Remove this part": the chip-in no longer counts. Money already sent isn't Cocon's to return.
create function public.remove_gift_chip_in(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  update public.gift_chip_ins c set removed_at = now()
  where c.id = p_id and c.family_id = public.my_family_id() and public._sees_list(c.list_id) and c.removed_at is null;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
grant execute on function public.free_gift_claim(uuid), public.remove_gift_chip_in(uuid) to authenticated;

-- --- Guest pages refetch (spec 106 FR-006) --------------------------------------------------------

create function public._list_share_ping_list(p_list uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t text;
begin
  for t in
    select s.token from public.list_share_links s
    where s.list_id = p_list and s.stopped_at is null and (s.expires_at is null or s.expires_at > now())
  loop
    perform realtime.send(jsonb_build_object('table', 'gifts'), 'change', 'list-share:' || t, false);
  end loop;
end;
$$;
create function public._gift_share_ping() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._list_share_ping_list(case when tg_op = 'DELETE' then old.list_id else new.list_id end);
  return null;
end;
$$;
create trigger gifts_share_ping after insert or update or delete on public.gifts
  for each row execute function public._gift_share_ping();
create trigger gift_claims_share_ping after insert or update or delete on public.gift_claims
  for each row execute function public._gift_share_ping();
create trigger gift_chip_ins_share_ping after insert or update or delete on public.gift_chip_ins
  for each row execute function public._gift_share_ping();

-- --- Guest limits (FR-012) -------------------------------------------------------------------------

-- Per guest key and link: 10 claims and 10 chip-ins an hour. The endpoint's alone (no policy).
create table public.gift_guest_writes (
  link_id uuid not null references public.list_share_links (id) on delete cascade,
  guest_key uuid not null,
  window_start timestamptz not null default now(),
  claims integer not null default 0,
  chip_ins integer not null default 0,
  primary key (link_id, guest_key)
);
alter table public.gift_guest_writes enable row level security;
revoke all on public.gift_guest_writes from anon, authenticated;

create function public._gift_guest_count(p_link uuid, p_guest uuid, p_chip_in boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  w public.gift_guest_writes;
begin
  -- Only a browser that opened the link (spec 106: at most 60 new a link an hour), so a script
  -- can't make up a key per write to get past the limits.
  if not exists (select 1 from public.list_share_guests s where s.link_id = p_link and s.guest = p_guest) then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  insert into public.gift_guest_writes (link_id, guest_key) values (p_link, p_guest) on conflict do nothing;
  select * into w from public.gift_guest_writes x where x.link_id = p_link and x.guest_key = p_guest for update;
  if w.window_start <= now() - interval '1 hour' then
    update public.gift_guest_writes x set window_start = now(), claims = 0, chip_ins = 0 where x.link_id = p_link and x.guest_key = p_guest;
    w.claims := 0;
    w.chip_ins := 0;
  end if;
  if (case when p_chip_in then w.chip_ins else w.claims end) >= 10 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  update public.gift_guest_writes x
  set claims = w.claims + (case when p_chip_in then 0 else 1 end), chip_ins = w.chip_ins + (case when p_chip_in then 1 else 0 end)
  where x.link_id = p_link and x.guest_key = p_guest;
end;
$$;

-- --- The endpoint's functions (service role) -------------------------------------------------------

-- Holds past their hour on a list become released (FR-004: no cron, the next read does it). The
-- number released, so the endpoint sends `gift_claim_released` (expired) for each.
create function public._gift_expire(p_list uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  update public.gift_claims c set status = 'released', released_reason = 'expired', released_at = now()
  where c.list_id = p_list and c.status = 'held' and c.held_until <= now();
  get diagnostics n = row_count;
  return n;
end;
$$;

-- A live gift-list link for a guest write, with its gift (not deleted) locked and the write
-- counted (spec 106 FR-010). `gone` when the gift isn't on the list any more.
create function public._gift_for_guest(p_token text, p_gift uuid) returns public.list_share_links
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, true);
begin
  if (select l.type from public.lists l where l.id = link.list_id) <> 'gift' then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  perform 1 from public.gifts x where x.id = p_gift and x.list_id = link.list_id and x.deleted_at is null for update;
  if not found then
    raise exception 'gone' using errcode = 'P0001';
  end if;
  perform public._list_share_count_write(link.id);
  return link;
end;
$$;

-- The delivery details a buying guest sees (FR-004): only to a guest with an active claim on a
-- gift with a shop link on this list. Null otherwise.
create function public._gift_delivery(p_list uuid, p_guest uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when exists (
    select 1 from public.gift_claims c join public.gifts g on g.id = c.gift_id
    where c.list_id = p_list and c.guest_key = p_guest and public._gift_claim_active(c) and g.shop_url is not null and g.deleted_at is null
  ) then (select l.settings -> 'delivery' from public.lists l where l.id = p_list) end
$$;

-- FR-002: what a shared list's page shows. Spec 106's classic list, and now a gift list: its
-- settings (never the delivery address: that's `_gift_delivery`'s), its gifts and, per gift,
-- whether it's taken, by whom (a first name, only with Surprise off), what was chipped in, and
-- the guest's own claim. `expired` is for the endpoint, which drops it.
drop function public.shared_list(text);
create function public.shared_list(p_token text, p_guest uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, false);
  l public.lists;
  expired integer := 0;
  surprise boolean;
  shared_by jsonb;
begin
  if link.id is null then
    return null;
  end if;
  select * into l from public.lists x where x.id = link.list_id;
  if l.type not in ('classic', 'gift') then
    return null;
  end if;
  shared_by := (select coalesce(jsonb_agg(split_part(m.display_name, ' ', 1) order by m.created_at, m.id), '[]')
    from (select * from public.members m where m.family_id = link.family_id and m.user_id is not null
      order by m.created_at, m.id limit 4) m);
  if l.type = 'classic' then
    return jsonb_build_object(
      'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', link.can_edit,
      'duration', link.duration, 'expires_at', link.expires_at, 'body', l.body, 'version', md5(l.body));
  end if;
  expired := public._gift_expire(l.id);
  surprise := not (jsonb_typeof(l.settings -> 'surprise') = 'boolean' and (l.settings ->> 'surprise')::boolean = false);
  return jsonb_build_object(
    'type', l.type, 'name', l.name, 'shared_by', shared_by, 'can_edit', link.can_edit,
    'duration', link.duration, 'expires_at', link.expires_at,
    'settings', l.settings - 'delivery',
    'delivery', case when p_guest is null then null else public._gift_delivery(l.id, p_guest) end,
    'photo_prefix', l.family_id::text || '/' || l.id::text || '/',
    'expired', expired,
    'gifts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'price_cents', g.price_cents, 'currency', g.currency,
        'shop_url', g.shop_url, 'shop_name', g.shop_name, 'photo_path', g.photo_path, 'note', g.note,
        'most_wanted', g.most_wanted, 'chip_in', g.chip_in, 'position', g.position,
        'taken', c.id is not null,
        'taken_by', case when c.id is not null and not surprise and c.guest_name is not null then split_part(c.guest_name, ' ', 1) end,
        'mine', case when c.id is not null and c.guest_key = p_guest then c.status end,
        'raised_cents', coalesce(ci.total, 0),
        'chip_in_count', coalesce(ci.people, 0)
      ) order by g.position, g.id), '[]')
      from public.gifts g
      left join public.gift_claims c on c.gift_id = g.id and c.status in ('held', 'ordered')
      left join lateral (select sum(x.amount_cents) as total, count(distinct x.guest_key) as people
        from public.gift_chip_ins x where x.gift_id = g.id and x.removed_at is null) ci on true
      where g.list_id = l.id and g.deleted_at is null)
  );
end;
$$;

-- "I'm getting this" (FR-003, FR-004): a one-hour hold, or, with no shop to go to (`p_ordered`,
-- case 4), the gift is the guest's at once. The guest's own active claim comes back as it is.
-- `taken` when someone else has it or chipped in (SC-001); the delivery details come with it.
create function public.gift_claim(p_token text, p_guest uuid, p_gift uuid, p_ordered boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._gift_for_guest(p_token, p_gift);
  c public.gift_claims;
begin
  perform public._gift_expire(link.list_id);
  select * into c from public.gift_claims x where x.gift_id = p_gift and x.status in ('held', 'ordered');
  if c.id is not null then
    if c.guest_key <> p_guest then
      raise exception 'taken' using errcode = 'P0001';
    end if;
    return jsonb_build_object('status', c.status, 'held_until', c.held_until, 'new', false,
      'delivery', public._gift_delivery(link.list_id, p_guest));
  end if;
  perform public._gift_guest_count(link.id, p_guest, false);
  begin
    insert into public.gift_claims (family_id, list_id, gift_id, guest_key, status, held_until)
    values (link.family_id, link.list_id, p_gift, p_guest,
      case when p_ordered then 'ordered' else 'held' end, case when p_ordered then null else now() + interval '1 hour' end)
    returning * into c;
  exception when unique_violation then
    raise exception 'taken' using errcode = 'P0001';
  end;
  return jsonb_build_object('status', c.status, 'held_until', c.held_until, 'new', true,
    'delivery', public._gift_delivery(link.list_id, p_guest));
end;
$$;

-- "Yes, it's ordered": the guest's hold becomes theirs for good. A hold that ran out is taken
-- again if nobody else has the gift. `taken` otherwise.
create function public.gift_claim_confirm(p_token text, p_guest uuid, p_gift uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._gift_for_guest(p_token, p_gift);
  c public.gift_claims;
begin
  perform public._gift_expire(link.list_id);
  select * into c from public.gift_claims x where x.gift_id = p_gift and x.status in ('held', 'ordered');
  if c.id is not null and c.guest_key <> p_guest then
    raise exception 'taken' using errcode = 'P0001';
  end if;
  if c.id is null then
    perform public._gift_guest_count(link.id, p_guest, false);
    begin
      insert into public.gift_claims (family_id, list_id, gift_id, guest_key, status)
      values (link.family_id, link.list_id, p_gift, p_guest, 'ordered') returning * into c;
    exception when unique_violation then
      raise exception 'taken' using errcode = 'P0001';
    end;
    return jsonb_build_object('status', 'ordered', 'changed', true);
  end if;
  if c.status = 'ordered' then
    return jsonb_build_object('status', 'ordered', 'changed', false);
  end if;
  update public.gift_claims x set status = 'ordered', held_until = null where x.id = c.id;
  return jsonb_build_object('status', 'ordered', 'changed', true);
end;
$$;

-- "Undo", "Cancel, it's not for me", "I changed my mind" (FR-008): the guest's own claim, any
-- status. False when they had none.
create function public.gift_claim_release(p_token text, p_guest uuid, p_gift uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._gift_for_guest(p_token, p_gift);
  n integer;
begin
  update public.gift_claims x set status = 'released', released_reason = 'guest', released_at = now()
  where x.gift_id = p_gift and x.guest_key = p_guest and x.status in ('held', 'ordered');
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- "I've sent $32" (FR-005): the guest's part. `taken` when someone is getting the gift, `too_much`
-- past its price, `read_only` when the gift doesn't take chip-ins. The currency is the gift's, or
-- the page's for a gift without one. The chip-in's id comes back for the Tell step.
create function public.gift_chip_in(p_token text, p_guest uuid, p_gift uuid, p_amount_cents bigint, p_currency text, p_way_app text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._gift_for_guest(p_token, p_gift);
  g public.gifts;
  v_id uuid;
begin
  select * into g from public.gifts x where x.id = p_gift;
  if not g.chip_in then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  perform public._gift_expire(link.list_id);
  perform public._gift_guest_count(link.id, p_guest, true);
  insert into public.gift_chip_ins (family_id, list_id, gift_id, guest_key, amount_cents, currency, way_app)
  values (link.family_id, link.list_id, p_gift, p_guest, p_amount_cents, coalesce(g.currency, p_currency), p_way_app)
  returning gift_chip_ins.id into v_id;
  return v_id;
end;
$$;

-- The Tell step (FR-006): the guest's name, contact, tracking and a word, on their claim of the gift
-- (`p_chip_in` null) or their chip-in. Empty values are left out. The name also shows on the share
-- sheet's "opened by …" (spec 106), unless Surprise mode hides who for now. False when there's nothing of theirs to add it to.
create function public.gift_tell(p_token text, p_guest uuid, p_gift uuid, p_chip_in uuid, p_name text, p_contact text, p_tracking text, p_message text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._gift_for_guest(p_token, p_gift);
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_contact text := nullif(btrim(coalesce(p_contact, '')), '');
  v_tracking text := nullif(btrim(coalesce(p_tracking, '')), '');
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  n integer;
begin
  if p_chip_in is null then
    update public.gift_claims x set guest_name = v_name, guest_contact = v_contact, tracking = v_tracking, message = v_message
    where x.gift_id = p_gift and x.guest_key = p_guest and public._gift_claim_active(x);
  else
    update public.gift_chip_ins x set guest_name = v_name, guest_contact = v_contact, message = v_message
    where x.id = p_chip_in and x.gift_id = p_gift and x.guest_key = p_guest and x.removed_at is null;
  end if;
  get diagnostics n = row_count;
  -- The share sheet's "opened by …" shows the name only once Surprise mode would (FR-009, SC-003).
  if n > 0 and v_name is not null and public._gift_reveal(link.list_id) then
    update public.list_share_guests s set name = v_name where s.link_id = link.id and s.guest = p_guest;
  end if;
  return n > 0;
end;
$$;

revoke all on function public._gift_claim_active(public.gift_claims), public._gift_guest_count(uuid, uuid, boolean),
  public._gift_expire(uuid), public._gift_for_guest(text, uuid), public._gift_delivery(uuid, uuid),
  public._list_share_ping_list(uuid) from public, anon, authenticated;
revoke all on function public.shared_list(text, uuid), public.gift_claim(text, uuid, uuid, boolean),
  public.gift_claim_confirm(text, uuid, uuid), public.gift_claim_release(text, uuid, uuid),
  public.gift_chip_in(text, uuid, uuid, bigint, text, text),
  public.gift_tell(text, uuid, uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.shared_list(text, uuid), public.gift_claim(text, uuid, uuid, boolean),
  public.gift_claim_confirm(text, uuid, uuid), public.gift_claim_release(text, uuid, uuid),
  public.gift_chip_in(text, uuid, uuid, bigint, text, text),
  public.gift_tell(text, uuid, uuid, uuid, text, text, text, text) to service_role;
