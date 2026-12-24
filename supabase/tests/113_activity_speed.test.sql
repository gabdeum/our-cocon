-- The activity feed stays quick as a family's log grows: an entry's rows are found by index, under
-- row security too, and the key column hides nothing less than before.
begin;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000114a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000114c', 'other@example.com');
create function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;
grant execute on function pg_temp.login(uuid) to public;
create function pg_temp.plan_of(q text) returns text language plpgsql as $$
declare line text; whole text := '';
begin
  for line in execute 'explain ' || q loop whole := whole || line || E'\n'; end loop;
  return whole;
end;
$$;
grant execute on function pg_temp.plan_of(text) to public;

select pg_temp.login('00000000-0000-0000-0000-00000000114a');
select public.create_family('The Demanges', 'Gabriel');
insert into public.recipes (name, serves) select 'Recipe ' || n, 4 from generate_series(1, 300) n;
reset role;
analyze public.activity;

select is((select count(*)::int from public.activity a where a.entry_key is distinct from public._activity_key(a.payload, a.id)), 0,
  'the key column is the entry key, on every row');

select pg_temp.login('00000000-0000-0000-0000-00000000114a');
select matches(
  pg_temp.plan_of($$select * from public.activity a where a.entry_key = '00000000-0000-4000-8000-000000000001'$$),
  'activity_entry_key[^\n]*\n\s*Index Cond:[^\n]*entry_key =', 'a member''s lookup of one entry goes through the index');
select is((select count(*)::int from public.activity_entries(100) where kind = 'recipe_created'), 100, 'entries are still named');
select throws_ok($$ insert into public.activity (action, target_kind, target_id, entry_key) values ('undo', 'activity', gen_random_uuid(), gen_random_uuid()) $$,
  null, null, 'nobody picks the key a row is filed under');

create temp table one on commit drop as select key from public.activity_entries(1);
grant select on one to public;
select pg_temp.login('00000000-0000-0000-0000-00000000114c');
select public.create_family('The Others', 'Nina');
select is((select count(*)::int from public.activity a where a.entry_key = (select key from one)), 0, 'another family finds nothing by the key');
select is(public._activity_kind((select key from one)), 'other', 'nor learns what the entry was');

select * from finish();
rollback;
