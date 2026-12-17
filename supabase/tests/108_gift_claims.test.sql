-- Spec 108: the gift guest page. One active claim per gift (SC-001) and none once people chipped in;
-- chip-ins never past the price (FR-011); a hold not confirmed in an hour is free again on the next
-- read (SC-002); the delivery details go only to a guest who's buying; members see who, contacts
-- and notes only once Surprise mode allows (FR-009, SC-003), through views; guest limits (FR-012).
begin;
select plan(52);

create function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  if uid is null then
    perform set_config('request.jwt.claims', '', true);
    set local role anon;
  else
    perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, true);
    set local role authenticated;
  end if;
end;
$$;
grant execute on function pg_temp.login(uuid) to public;
create function pg_temp.server() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  set local role service_role;
end;
$$;
grant execute on function pg_temp.server() to public;
create temp table ids (name text primary key, id uuid);
create temp table tokens (name text primary key, token text);
grant all on ids, tokens to public;
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
create function pg_temp.token(n text) returns text language sql as $$ select token from tokens where name = n $$;
grant execute on function pg_temp.id(text), pg_temp.token(text) to public;

-- Guests' browser ids.
insert into ids values
  ('anna', '0a0a0a0a-0000-4000-8000-000000000001'),
  ('ben', '0b0b0b0b-0000-4000-8000-000000000002'),
  ('cleo', '0c0c0c0c-0000-4000-8000-000000000003');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000108a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000108b', 'eva@example.com'),
  ('00000000-0000-0000-0000-00000000108c', 'nina@example.com');

select pg_temp.login('00000000-0000-0000-0000-00000000108a');
select public.create_family('The Demanges', 'Gabriel Demange');
insert into tokens select 'invite', public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000108b');
select public.accept_invite(pg_temp.token('invite'), 'Eva');
select pg_temp.login('00000000-0000-0000-0000-00000000108c');
select public.create_family('The Others', 'Nina');

select pg_temp.login('00000000-0000-0000-0000-00000000108a');
with x as (insert into public.lists (type, name, settings) values ('gift', 'James''s 1st birthday',
  jsonb_build_object('surprise', true, 'event_date', (current_date + 30)::text,
    'delivery', jsonb_build_object('name', 'Gabriel & Eva', 'address', '12 rue des Lilas', 'phone', '+33 6 12 34 56 78'))) returning id)
  insert into ids select 'james', id from x;
with x as (insert into public.gifts (list_id, name, price_cents, currency, shop_url) values (pg_temp.id('james'), 'Balance bike', 12900, 'USD', 'https://lepetitatelier.com/bike') returning id) insert into ids select 'bike', id from x;
with x as (insert into public.gifts (list_id, name, price_cents, currency) values (pg_temp.id('james'), 'Swimming lessons', 18000, 'USD') returning id) insert into ids select 'swim', id from x;
with x as (insert into public.gifts (list_id, name, chip_in) values (pg_temp.id('james'), 'Board books', false) returning id) insert into ids select 'books', id from x;
insert into tokens select 'james', token from public.share_list(pg_temp.id('james'), 'none', null, true);

-- --- Who can call what ------------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.gift_claim(text, uuid, uuid, boolean)', 'execute'), 'members don''t call the guests'' writes');
select ok(not has_function_privilege('anon', 'public.gift_chip_in(text, uuid, uuid, bigint, text, text)', 'execute'), 'nor does anyone signed out');
select ok(has_function_privilege('authenticated', 'public.free_gift_claim(uuid)', 'execute'), 'members free a gift');
select throws_ok($$ select * from public.gift_claims $$, '42501', null, 'members never read the claims table itself');
select throws_ok($$ select * from public.gift_chip_ins $$, '42501', null, 'nor the chip-ins table');
select pg_temp.login(null);
select throws_ok($$ select * from public.gift_claims_visible $$, '42501', null, 'nobody signed out reads the claims');
select throws_ok($$ select * from public.gift_chip_ins_visible $$, '42501', null, 'nor the chip-ins');

-- --- Getting a gift (FR-004, SC-001) ------------------------------------------------------------------
select pg_temp.server();
select throws_ok($$ select public.gift_claim(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('bike'), false) $$, 'P0001', 'too_many', 'FR-012: only a browser that opened the link writes');
select public.shared_list_opened(pg_temp.token('james'), pg_temp.id(g)) from (values ('anna'), ('ben'), ('cleo')) as v (g);
select is(public.gift_claim(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('bike'), false) ->> 'status', 'held', 'a guest holds a gift with a shop');
select ok((select held_until > now() + interval '59 minutes' from public.gift_claims where guest_key = pg_temp.id('anna')), 'for an hour');
select is(public.gift_claim(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('bike'), false) ->> 'new', 'false', 'asking again gives the same hold');
select throws_ok($$ select public.gift_claim(pg_temp.token('james'), pg_temp.id('ben'), pg_temp.id('bike'), false) $$, 'P0001', 'taken', 'SC-001: a second guest gets "taken"');
select throws_ok($$ insert into public.gift_claims (family_id, list_id, gift_id, guest_key, status, held_until)
  select g.family_id, g.list_id, g.id, pg_temp.id('ben'), 'held', now() + interval '1 hour' from public.gifts g where g.id = pg_temp.id('bike') $$,
  '23505', null, 'SC-001: the database holds one active claim per gift, whatever the endpoint does');
select throws_ok($$ select public.gift_chip_in(pg_temp.token('james'), pg_temp.id('ben'), pg_temp.id('bike'), 1000, 'USD', 'venmo') $$, 'P0001', 'taken', 'nobody chips in on a gift someone is getting');

-- What the page shows each guest.
select is((select g ->> 'mine' from jsonb_array_elements(public.shared_list(pg_temp.token('james'), pg_temp.id('anna')) -> 'gifts') g where g ->> 'name' = 'Balance bike'), 'held', 'the guest sees their own hold');
select is((select g ->> 'mine' from jsonb_array_elements(public.shared_list(pg_temp.token('james'), pg_temp.id('ben')) -> 'gifts') g where g ->> 'name' = 'Balance bike'), null, 'another guest doesn''t');
select is((select (g ->> 'taken')::boolean from jsonb_array_elements(public.shared_list(pg_temp.token('james'), pg_temp.id('ben')) -> 'gifts') g where g ->> 'name' = 'Balance bike'), true, 'but sees it taken');
select is((select g ->> 'taken_by' from jsonb_array_elements(public.shared_list(pg_temp.token('james'), pg_temp.id('ben')) -> 'gifts') g where g ->> 'name' = 'Balance bike'), null, 'never by whom with Surprise on');
select is(public.shared_list(pg_temp.token('james'), pg_temp.id('anna')) -> 'delivery' ->> 'address', '12 rue des Lilas', 'FR-004: the buying guest gets the delivery address');
select is(public.shared_list(pg_temp.token('james'), pg_temp.id('ben')) -> 'delivery', 'null'::jsonb, 'another guest doesn''t');
select ok(not (public.shared_list(pg_temp.token('james'), pg_temp.id('ben')) -> 'settings') ? 'delivery', 'nor in the settings');

-- --- A hold runs out (SC-002) ----------------------------------------------------------------------------
reset role;
update public.gift_claims set held_until = now() - interval '1 second' where guest_key = pg_temp.id('anna');
select pg_temp.server();
select is((public.shared_list(pg_temp.token('james'), pg_temp.id('ben')) ->> 'expired')::integer, 1, 'SC-002: the next read releases a hold past its hour');
select is((select released_reason from public.gift_claims where guest_key = pg_temp.id('anna')), 'expired', 'as expired');
select is(public.gift_claim(pg_temp.token('james'), pg_temp.id('ben'), pg_temp.id('bike'), false) ->> 'status', 'held', 'and another guest can take it');
select is(public.gift_claim_confirm(pg_temp.token('james'), pg_temp.id('ben'), pg_temp.id('bike')) ->> 'status', 'ordered', '"Yes, it''s ordered"');
select is(public.gift_claim_release(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('bike')), false, 'a guest can''t undo someone else''s claim');

-- --- The Tell step (FR-006) ----------------------------------------------------------------------------
select is(public.gift_tell(pg_temp.token('james'), pg_temp.id('ben'), pg_temp.id('bike'), null, 'Mamie Claire', 'claire@example.com', '1Z999', 'Happy birthday!'), true, 'the guest says who it''s from');
select is((select name from public.list_share_guests where guest = pg_temp.id('ben')), null, 'SC-003: not on the share sheet''s "opened by" while Surprise hides who');
select is(public.gift_tell(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('bike'), null, 'Not me', null, null, null), false, 'a guest can''t sign someone else''s gift');

insert into ids select 'bikeclaim', id from public.gift_claims where gift_id = pg_temp.id('bike') and status = 'ordered';

-- --- What the family sees, when (FR-009, SC-003) ---------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000108b');
select is((select status from public.gift_claims_visible where gift_id = pg_temp.id('bike')), 'ordered', 'the family sees the gift is taken at once');
select is((select guest_name from public.gift_claims_visible where gift_id = pg_temp.id('bike')), null, 'SC-003: not who, with Surprise on before the date');
select is((select coalesce(guest_contact, tracking, message) from public.gift_claims_visible where gift_id = pg_temp.id('bike')), null, 'nor their contact, tracking or note');
select public.set_list_settings(pg_temp.id('james'), jsonb_build_object('event_date', (current_date - 1)::text));
select is((select guest_name from public.gift_claims_visible where gift_id = pg_temp.id('bike')), 'Mamie Claire', 'from the day after the date');
select public.set_list_settings(pg_temp.id('james'), jsonb_build_object('event_date', (current_date + 30)::text, 'surprise', false));
select is((select tracking from public.gift_claims_visible where gift_id = pg_temp.id('bike')), '1Z999', 'at once with Surprise off');
select public.set_list_settings(pg_temp.id('james'), jsonb_build_object('surprise', true, 'event_date', null));
select is((select message from public.gift_claims_visible where gift_id = pg_temp.id('bike')), 'Happy birthday!', 'and when the list has no date');
select public.set_list_settings(pg_temp.id('james'), jsonb_build_object('event_date', (current_date + 30)::text));
select pg_temp.login('00000000-0000-0000-0000-00000000108c');
select is((select count(*) from public.gift_claims_visible), 0::bigint, 'another family sees no claims');

-- --- Chipping in (FR-005, FR-011) --------------------------------------------------------------------------
select pg_temp.server();
insert into ids select 'part', public.gift_chip_in(pg_temp.token('james'), pg_temp.id('cleo'), pg_temp.id('swim'), 15000, 'EUR', 'venmo');
select is((select currency from public.gift_chip_ins where id = pg_temp.id('part')), 'USD', 'a chip-in is in the gift''s currency');
select throws_ok($$ select public.gift_chip_in(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('swim'), 4000, 'USD', 'venmo') $$, 'P0001', 'too_much', 'never past the price');
select throws_ok($$ select public.gift_claim(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('swim'), false) $$, 'P0001', 'taken', 'nobody claims a gift people chipped in on');
select throws_ok($$ select public.gift_chip_in(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('books'), 1000, 'USD', 'venmo') $$, 'P0001', 'read_only', 'nor chips in on a gift that doesn''t take it');
select is((select (g ->> 'raised_cents')::integer from jsonb_array_elements(public.shared_list(pg_temp.token('james'), null) -> 'gifts') g where g ->> 'name' = 'Swimming lessons'), 15000, 'the page shows what''s chipped in');
select is(public.gift_claim(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('books'), true) ->> 'status', 'ordered', 'case 4: no shop, the gift is the guest''s at once');

select pg_temp.login('00000000-0000-0000-0000-00000000108c');
select is(public.remove_gift_chip_in(pg_temp.id('part')), false, 'another family removes no part');

-- --- The family's side (FR-010) ----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000108a');
select is((select amount_cents from public.gift_chip_ins_visible where id = pg_temp.id('part')), 15000::bigint, 'members see the amount');
select is(public.remove_gift_chip_in(pg_temp.id('part')), true, '"Remove this part"');
select is((select count(*) from public.gift_chip_ins_visible where id = pg_temp.id('part')), 0::bigint, 'it no longer counts');
select is(public.free_gift_claim((select id from public.gift_claims_visible where gift_id = pg_temp.id('books'))), true, '"Free this gift"');
select is((select count(*) from public.gift_claims_visible where gift_id = pg_temp.id('books')), 0::bigint, 'and it''s free');
select pg_temp.login('00000000-0000-0000-0000-00000000108c');
select is(public.free_gift_claim(pg_temp.id('bikeclaim')), false, 'another family frees nothing');
select pg_temp.server();
select is((select updated_by from public.gift_chip_ins where id = pg_temp.id('part')), '00000000-0000-0000-0000-00000000108a'::uuid, 'the removed part keeps who removed it');

-- --- Limits and links (FR-012) -----------------------------------------------------------------------------
select pg_temp.server();
select public.gift_claim(pg_temp.token('james'), pg_temp.id('cleo'), pg_temp.id('books'), true);
select public.gift_claim_release(pg_temp.token('james'), pg_temp.id('cleo'), pg_temp.id('books'));
do $$
begin
  for i in 1..9 loop
    perform public.gift_claim(pg_temp.token('james'), pg_temp.id('cleo'), pg_temp.id('books'), true);
    perform public.gift_claim_release(pg_temp.token('james'), pg_temp.id('cleo'), pg_temp.id('books'));
  end loop;
end;
$$;
select throws_ok($$ select public.gift_claim(pg_temp.token('james'), pg_temp.id('cleo'), pg_temp.id('books'), true) $$, 'P0001', 'too_many', 'FR-012: 10 claims an hour per guest');
select pg_temp.login('00000000-0000-0000-0000-00000000108a');
update public.list_share_links set can_edit = false where list_id = pg_temp.id('james');
select pg_temp.server();
select throws_ok($$ select public.gift_claim(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('books'), true) $$, 'P0001', 'read_only', 'nothing to get on a view-only link');

select * from finish();
rollback;
