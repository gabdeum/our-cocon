-- Gift lists after 108 (2026-12-18): "Chip in" holds the gift for an hour like "Buy on …" does,
-- nobody else buys it or chips in meanwhile, and the family never sees that hold; "I've sent" ends
-- it. A closed list takes no guest writes and Surprise mode shows who gave what.
begin;
select plan(28);

create function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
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
-- A gift as one guest's page shows it.
create function pg_temp.page(guest text, gift text) returns jsonb language sql as $$
  select g from jsonb_array_elements(public.shared_list(pg_temp.token('james'), pg_temp.id(guest)) -> 'gifts') g where g ->> 'name' = gift
$$;
grant execute on function pg_temp.page(text, text) to public;

insert into ids values
  ('anna', '0a0a0a0a-0000-4000-8000-000000000011'),
  ('ben', '0b0b0b0b-0000-4000-8000-000000000012');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000109a', 'gabriel@example.com');

select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select public.create_family('The Demanges', 'Gabriel Demange');
with x as (insert into public.lists (type, name, settings) values ('gift', 'James''s 1st birthday',
  jsonb_build_object('surprise', true, 'event_date', (current_date + 30)::text,
    'delivery', jsonb_build_object('address', '12 rue des Lilas'))) returning id)
  insert into ids select 'james', id from x;
with x as (insert into public.gifts (list_id, name, price_cents, currency, shop_url) values (pg_temp.id('james'), 'Balance bike', 12900, 'USD', 'https://lepetitatelier.com/bike') returning id) insert into ids select 'bike', id from x;
with x as (insert into public.gifts (list_id, name, price_cents, currency) values (pg_temp.id('james'), 'Swimming lessons', 18000, 'USD') returning id) insert into ids select 'swim', id from x;
insert into tokens select 'james', token from public.share_list(pg_temp.id('james'), 'none', null, true);

select pg_temp.server();
select public.shared_list_opened(pg_temp.token('james'), pg_temp.id(g)) from (values ('anna'), ('ben')) as v (g);

-- --- Chip holds ----------------------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.gift_chip_hold(text, uuid, uuid)', 'execute'), 'members don''t call the guests'' chip hold');
select is(public.gift_chip_hold(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('swim')) ->> 'new', 'true', '"Chip in" holds the gift');
select ok((select held_until > now() + interval '59 minutes' from public.gift_claims where guest_key = pg_temp.id('anna') and kind = 'chip'), 'for an hour');
select is(pg_temp.page('anna', 'Swimming lessons') ->> 'mine', 'chipping', 'the guest sees they''re chipping in');
select is((pg_temp.page('ben', 'Swimming lessons') ->> 'held')::boolean, true, 'another sees it held for now');
select throws_ok($$ select public.gift_chip_hold(pg_temp.token('james'), pg_temp.id('ben'), pg_temp.id('swim')) $$, 'P0001', 'taken', 'nobody else starts chipping in meanwhile');
select throws_ok($$ select public.gift_chip_in(pg_temp.token('james'), pg_temp.id('ben'), pg_temp.id('swim'), 1000, 'USD', 'venmo') $$, 'P0001', 'taken', 'nor records a part');
select throws_ok($$ select public.gift_claim(pg_temp.token('james'), pg_temp.id('ben'), pg_temp.id('swim'), false) $$, 'P0001', 'taken', 'nor buys it');
select is(public.shared_list(pg_temp.token('james'), pg_temp.id('anna')) -> 'delivery', 'null'::jsonb, 'a guest chipping in gets no delivery address');
select throws_ok($$ select public.gift_claim_confirm(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('swim')) $$, 'P0001', 'taken', 'a chip hold is never "ordered"');

select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select is((select count(*) from public.gift_claims_visible where gift_id = pg_temp.id('swim')), 0::bigint, 'the family doesn''t see a chip hold');

select pg_temp.server();
select isnt(public.gift_chip_in(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('swim'), 5000, 'USD', 'venmo'), null, 'the guest holding it chips in');
select is((select status from public.gift_claims where guest_key = pg_temp.id('anna') and gift_id = pg_temp.id('swim')), 'released', '"I''ve sent" ends their hold');
select is(public.gift_chip_hold(pg_temp.token('james'), pg_temp.id('ben'), pg_temp.id('swim')) ->> 'new', 'true', 'so another can chip in next');
select throws_ok($$ select public.gift_claim(pg_temp.token('james'), pg_temp.id('ben'), pg_temp.id('swim'), false) $$, 'P0001', 'taken', 'but not turn it into buying once people chipped in');

-- A buy hold and a chip hold become each other for the same guest, while nobody has chipped in.
select is(public.gift_chip_hold(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('bike')) ->> 'new', 'true', 'chipping in on a gift with a shop');
select is(public.gift_claim(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('bike'), false) ->> 'status', 'held', 'then buying it instead keeps it');
select is(public.shared_list(pg_temp.token('james'), pg_temp.id('anna')) -> 'delivery' ->> 'address', '12 rue des Lilas', 'with the delivery address now');
select is(public.gift_tell(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('bike'), null, 'Mamie Claire', null, null, null), true, 'and says who it''s from');

-- A hold is never made longer, and a new one counts towards the guest's limits.
reset role;
update public.gift_claims set held_until = now() + interval '5 minutes' where guest_key = pg_temp.id('anna') and gift_id = pg_temp.id('bike');
select pg_temp.server();
select is(public.gift_chip_hold(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('bike')) ->> 'new', 'false', 'asking again keeps the same hold');
select ok((select held_until < now() + interval '6 minutes' from public.gift_claims where guest_key = pg_temp.id('anna') and gift_id = pg_temp.id('bike') and status = 'held'), 'without a new hour');
select public.gift_claim(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('bike'), false);
select ok((select held_until < now() + interval '6 minutes' from public.gift_claims where guest_key = pg_temp.id('anna') and gift_id = pg_temp.id('bike') and status = 'held'), 'nor by switching back to buying');
select public.gift_claim_release(pg_temp.token('james'), pg_temp.id('ben'), pg_temp.id('swim'));
select throws_ok($$ select public.gift_chip_hold(pg_temp.token('james'), '0c0c0c0c-0000-4000-8000-000000000013', pg_temp.id('swim')) $$, 'P0001', 'too_many', 'only a browser that opened the link holds a gift');

-- --- Closing the list ------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000109a');
select is((select guest_name from public.gift_claims_visible where gift_id = pg_temp.id('bike')), null, 'Surprise mode hides who before the date');
select is(public.set_list_settings(pg_temp.id('james'), jsonb_build_object('closed_at', now()::text)), true, 'a member closes the list');
select is((select guest_name from public.gift_claims_visible where gift_id = pg_temp.id('bike')), 'Mamie Claire', 'and sees who gave what');
select pg_temp.server();
select is((public.shared_list(pg_temp.token('james'), pg_temp.id('ben')) ->> 'closed')::boolean, true, 'guests see it closed');
select throws_ok($$ select public.gift_claim_release(pg_temp.token('james'), pg_temp.id('anna'), pg_temp.id('bike')) $$, 'P0001', 'read_only', 'and can''t change anything on it');

select * from finish();
rollback;
