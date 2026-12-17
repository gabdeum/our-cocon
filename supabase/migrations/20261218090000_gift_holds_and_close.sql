-- Gift lists, changes after 108 (2026-12-18):
-- 1. A guest who taps "Chip in" holds the gift for an hour, like one who taps "Buy on …": nobody
--    else can buy it or chip in meanwhile (they see why in the gift's sheet). A chip hold is a
--    claim of kind 'chip'; it ends when the guest says "I've sent" (their part is recorded), lets
--    go, or after the hour. The family never sees it (it isn't a gift being bought).
-- 2. A gift list can be closed (`settings.closed_at`): guests still see it but can't take gifts or
--    chip in, and Surprise mode reveals who gave what (as the event date passing does).

alter table public.gift_claims add column kind text not null default 'buy' check (kind in ('buy', 'chip'));
-- A chip hold is only ever a hold: the money is recorded as a chip-in, not as the gift being bought.
alter table public.gift_claims add constraint gift_claims_chip_is_held check (kind = 'buy' or status <> 'ordered');

-- --- Closing a list ----------------------------------------------------------------------------------

-- True when a gift list is closed: `settings.closed_at` holds when.
create function public._gift_list_closed(p_list uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_typeof(l.settings -> 'closed_at') = 'string' from public.lists l where l.id = p_list), false)
$$;
revoke all on function public._gift_list_closed(uuid) from public, anon, authenticated;

-- `closed_at` joins the settings a member changes one at a time.
create or replace function public.set_list_settings(p_list uuid, p_patch jsonb) returns boolean
language plpgsql set search_path = '' as $$
declare
  n integer;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'bad_settings' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k where k not in ('event_date', 'layout', 'surprise', 'chip_in', 'ways', 'delivery', 'closed_at')) then
    raise exception 'bad_settings' using errcode = '22023';
  end if;
  update public.lists l set settings = l.settings || p_patch where l.id = p_list and l.type = 'gift' and l.deleted_at is null;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- Surprise mode keeps who gave what until the list is closed or its date has passed.
create or replace function public._gift_reveal(p_list uuid) returns boolean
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
  if jsonb_typeof(l.settings -> 'closed_at') = 'string' then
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

-- A closed list takes no guest writes: no claim, chip-in, tell or undo.
create or replace function public._gift_for_guest(p_token text, p_gift uuid) returns public.list_share_links
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._list_share_link(p_token, true);
begin
  if (select l.type from public.lists l where l.id = link.list_id) <> 'gift' or public._gift_list_closed(link.list_id) then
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

-- --- Chip holds -----------------------------------------------------------------------------------

-- A chip hold may start on a gift others have chipped in on (that's what it's for); buying may not.
create or replace function public._gift_claim_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('held', 'ordered') and new.kind = 'buy' and (tg_op = 'INSERT' or old.status = 'released' or old.kind = 'chip') then
    perform 1 from public.gifts g where g.id = new.gift_id for update;
    if exists (select 1 from public.gift_chip_ins c where c.gift_id = new.gift_id and c.removed_at is null) then
      raise exception 'taken' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

-- A chip-in goes through only for the guest holding the gift to chip in (or with nobody on it).
create or replace function public._gift_chip_in_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g public.gifts;
begin
  select * into g from public.gifts x where x.id = new.gift_id for update;
  if exists (select 1 from public.gift_claims c where c.gift_id = new.gift_id and c.status in ('held', 'ordered')
    and not (c.status = 'held' and c.held_until <= now())
    and not (c.kind = 'chip' and c.guest_key = new.guest_key)) then
    raise exception 'taken' using errcode = 'P0001';
  end if;
  if g.price_cents is not null and new.amount_cents + coalesce((select sum(c.amount_cents) from public.gift_chip_ins c
    where c.gift_id = new.gift_id and c.id <> new.id and c.removed_at is null), 0) > g.price_cents then
    raise exception 'too_much' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- The family sees gifts being bought, never a guest choosing how much to chip in.
create or replace function public._gift_claims_visible()
returns table (id uuid, family_id uuid, list_id uuid, gift_id uuid, status text, held_until timestamptz,
  guest_name text, guest_contact text, tracking text, message text, revealed boolean, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.family_id, c.list_id, c.gift_id, c.status, c.held_until,
    case when r.ok then c.guest_name end, case when r.ok then c.guest_contact end,
    case when r.ok then c.tracking end, case when r.ok then c.message end,
    r.ok, c.created_at, c.updated_at
  from public.gift_claims c
  cross join lateral (select public._gift_reveal(c.list_id) as ok) r
  where c.family_id = public.my_family_id() and public._sees_list(c.list_id) and public._gift_claim_active(c) and c.kind = 'buy'
$$;

-- The delivery details go to a guest buying a gift, not to one chipping in.
create or replace function public._gift_delivery(p_list uuid, p_guest uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when exists (
    select 1 from public.gift_claims c join public.gifts g on g.id = c.gift_id
    where c.list_id = p_list and c.guest_key = p_guest and c.kind = 'buy' and public._gift_claim_active(c)
      and g.shop_url is not null and g.deleted_at is null
  ) then (select l.settings -> 'delivery' from public.lists l where l.id = p_list) end
$$;

-- The guest page: as before, plus `closed`, each gift's `held` (someone has it for the hour, not
-- for good) and, for the guest's own chip hold, `mine` 'chipping'.
create or replace function public.shared_list(p_token text, p_guest uuid default null) returns jsonb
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
    'closed', public._gift_list_closed(l.id),
    'delivery', case when p_guest is null then null else public._gift_delivery(l.id, p_guest) end,
    'photo_prefix', l.family_id::text || '/' || l.id::text || '/',
    'expired', expired,
    'gifts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'price_cents', g.price_cents, 'currency', g.currency,
        'shop_url', g.shop_url, 'shop_name', g.shop_name, 'photo_path', g.photo_path, 'note', g.note,
        'most_wanted', g.most_wanted, 'chip_in', g.chip_in, 'position', g.position,
        'taken', c.id is not null,
        'held', c.id is not null and c.status = 'held',
        'taken_by', case when c.id is not null and c.kind = 'buy' and not surprise and c.guest_name is not null then split_part(c.guest_name, ' ', 1) end,
        'mine', case when c.id is not null and c.guest_key = p_guest then (case when c.kind = 'chip' then 'chipping' else c.status end) end,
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

-- "Buy on …" (and "I'm getting this" with no shop): as before. A guest moving from their own chip
-- hold to buying keeps the gift, within the same hour (the rules still refuse it once anyone has
-- chipped in). A hold is never made longer: a new hour is a new hold, counted by the guest limits.
create or replace function public.gift_claim(p_token text, p_guest uuid, p_gift uuid, p_ordered boolean) returns jsonb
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
    if c.kind = 'chip' then
      update public.gift_claims x set kind = 'buy', status = case when p_ordered then 'ordered' else 'held' end,
        held_until = case when p_ordered then null else c.held_until end
      where x.id = c.id returning * into c;
      return jsonb_build_object('status', c.status, 'held_until', c.held_until, 'new', true,
        'delivery', public._gift_delivery(link.list_id, p_guest));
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

-- "Yes, it's ordered": only a buy hold becomes the guest's for good.
create or replace function public.gift_claim_confirm(p_token text, p_guest uuid, p_gift uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._gift_for_guest(p_token, p_gift);
  c public.gift_claims;
begin
  perform public._gift_expire(link.list_id);
  select * into c from public.gift_claims x where x.gift_id = p_gift and x.status in ('held', 'ordered');
  if c.id is not null and (c.guest_key <> p_guest or c.kind <> 'buy') then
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

-- "Chip in": the gift is the guest's for an hour while they pick an amount and send it. Their own
-- buy hold becomes a chip hold, within the same hour: a hold is never made longer, so a guest
-- can't keep a gift from others (nor the family, who don't see chip holds) past it. `taken` when
-- someone else has it or it's ordered; `new` false when it's theirs already.
create function public.gift_chip_hold(p_token text, p_guest uuid, p_gift uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link public.list_share_links := public._gift_for_guest(p_token, p_gift);
  c public.gift_claims;
begin
  if not (select g.chip_in from public.gifts g where g.id = p_gift) then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  perform public._gift_expire(link.list_id);
  select * into c from public.gift_claims x where x.gift_id = p_gift and x.status in ('held', 'ordered');
  if c.id is not null then
    if c.guest_key <> p_guest or c.status = 'ordered' then
      raise exception 'taken' using errcode = 'P0001';
    end if;
    update public.gift_claims x set kind = 'chip' where x.id = c.id returning * into c;
    return jsonb_build_object('held_until', c.held_until, 'new', false);
  end if;
  perform public._gift_guest_count(link.id, p_guest, false);
  begin
    insert into public.gift_claims (family_id, list_id, gift_id, guest_key, kind, status, held_until)
    values (link.family_id, link.list_id, p_gift, p_guest, 'chip', 'held', now() + interval '1 hour')
    returning * into c;
  exception when unique_violation then
    raise exception 'taken' using errcode = 'P0001';
  end;
  return jsonb_build_object('held_until', c.held_until, 'new', true);
end;
$$;

-- "I've sent $32": the part is recorded and the guest's chip hold ends, so others can chip in too.
create or replace function public.gift_chip_in(p_token text, p_guest uuid, p_gift uuid, p_amount_cents bigint, p_currency text, p_way_app text) returns uuid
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
  update public.gift_claims x set status = 'released', released_reason = 'guest', released_at = now()
  where x.gift_id = p_gift and x.guest_key = p_guest and x.kind = 'chip' and x.status = 'held';
  return v_id;
end;
$$;

-- The Tell step adds to the guest's buy claim, never to a chip hold.
create or replace function public.gift_tell(p_token text, p_guest uuid, p_gift uuid, p_chip_in uuid, p_name text, p_contact text, p_tracking text, p_message text)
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
    where x.gift_id = p_gift and x.guest_key = p_guest and x.kind = 'buy' and public._gift_claim_active(x);
  else
    update public.gift_chip_ins x set guest_name = v_name, guest_contact = v_contact, message = v_message
    where x.id = p_chip_in and x.gift_id = p_gift and x.guest_key = p_guest and x.removed_at is null;
  end if;
  get diagnostics n = row_count;
  if n > 0 and v_name is not null and public._gift_reveal(link.list_id) then
    update public.list_share_guests s set name = v_name where s.link_id = link.id and s.guest = p_guest;
  end if;
  return n > 0;
end;
$$;

revoke all on function public.gift_chip_hold(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.gift_chip_hold(text, uuid, uuid) to service_role;
