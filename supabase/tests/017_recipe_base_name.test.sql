-- Spec 017 (2026-12-09): recipes.base_name, the base recipe's name among its versions. Members and
-- assistants set it; it's 1–40 characters or null ("Classic"); a share link shows it only with
-- the variants.
begin;
select plan(10);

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

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000000f', 'sam@example.com');
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select public.create_family('The Demanges', 'Gabriel');
insert into public.recipes (id, name) values ('00000000-0000-4000-8000-000000000001', 'Quiche');
insert into public.recipe_variants (recipe_id, position, name, kind, changes) values
  ('00000000-0000-4000-8000-000000000001', 0, 'Vegetarian', 'version', '[]');
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
select public.create_family('The Others', 'Sam');

-- A member names it; nobody else can.
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
update public.recipes set base_name = 'With bacon' where id = '00000000-0000-4000-8000-000000000001';
select is((select base_name from public.recipes where id = '00000000-0000-4000-8000-000000000001'), 'With bacon', 'a member names the base recipe');
select throws_ok($$ update public.recipes set base_name = '  ' where id = '00000000-0000-4000-8000-000000000001' $$, '23514', null, 'never blank: null reads Classic');
select throws_ok($$ update public.recipes set base_name = repeat('a', 41) where id = '00000000-0000-4000-8000-000000000001' $$, '23514', null, 'at most 40 characters');
select pg_temp.login('00000000-0000-0000-0000-00000000000f');
update public.recipes set base_name = 'Hacked' where id = '00000000-0000-4000-8000-000000000001';
select pg_temp.login(null);
select throws_ok($$ update public.recipes set base_name = 'Hacked' where id = '00000000-0000-4000-8000-000000000001' $$, '42501', null, 'signed out: no access');
reset role;
select is((select base_name from public.recipes where id = '00000000-0000-4000-8000-000000000001'), 'With bacon', 'another family changes nothing');

-- Assistants write it like the other details (MCP create_recipe, update_recipe).
select ok(has_column_privilege('cocon_assistant', 'public.recipes', 'base_name', 'UPDATE'), 'assistants can change it');
select ok(has_column_privilege('cocon_assistant', 'public.recipes', 'base_name', 'INSERT'), 'and set it on a new recipe');

-- The share page: with the variants, the name; without them, nothing.
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
create temp table links as select token from public.share_recipe('00000000-0000-4000-8000-000000000001');
grant all on links to public;
reset role;
set local role service_role;
select is((select public.shared_recipe(token) -> 'recipe' ->> 'base_name' from links), 'With bacon', 'a link with the variants shows the name');
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
update public.share_links set include_variants = false where recipe_id = '00000000-0000-4000-8000-000000000001';
reset role;
set local role service_role;
select is((select public.shared_recipe(token) -> 'recipe' -> 'base_name' from links), 'null'::jsonb, 'a link without them doesn''t');
reset role;
select ok(not has_function_privilege('anon', 'public.shared_recipe(text)', 'execute'), 'signed out still can''t call it directly');

select * from finish();
rollback;
