-- Spec 084: onboarding progress on the member, the colour picked on About you, renaming from the
-- flow, and the step a joiner lands on.
begin;
select plan(21);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000084a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000084b', 'lea@example.com'),
  ('00000000-0000-0000-0000-00000000084c', 'marie@example.com'),
  ('00000000-0000-0000-0000-00000000084d', 'stranger@example.com');

create function pg_temp.as_user(id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true);
$$;
grant execute on function pg_temp.as_user(text) to authenticated;
set local role authenticated;

-- Create path (US1): the family and the owner are made on Name your Cocon, with the picked colour.
select pg_temp.as_user('00000000-0000-0000-0000-00000000084a');
select lives_ok($$ select public.create_family('The Martin Cocon', 'Gabriel', 'sky') $$, 'create a family with a colour');
select is((select color::text from public.members where user_id = auth.uid()), 'sky', 'the owner has the colour picked on About you');
select is((select onboarding_step from public.members where user_id = auth.uid()), 'settings', 'the creator goes on to Settings');
select is((select onboarding_completed_at from public.members where user_id = auth.uid()), null, 'onboarding is not finished yet');

-- Back on step 2: renaming, never a second family.
select lives_ok($$ select public.rename_family('The Dupont Cocon') $$, 'the owner renames the family');
select is((select f.name from public.families f join public.members m on m.family_id = f.id where m.user_id = auth.uid()), 'The Dupont Cocon', 'and it is renamed');
select throws_ok($$ select public.create_family('Another', 'Gabriel') $$, 'P0001', 'already_in_family', 'no second family');

-- US4: progress is saved and finishing is for good.
select lives_ok($$ select public.set_onboarding_step('assistant') $$, 'save the step reached');
select is((select onboarding_step from public.members where user_id = auth.uid()), 'assistant', 'the step is saved');
select throws_ok($$ select public.set_onboarding_step('nowhere') $$, '23514', null, 'an unknown step is refused');

-- Join path (US2): the joiner is an editor on About you.
create temp table t (token text);
grant all on t to authenticated;
insert into t select public.create_invite();
select pg_temp.as_user('00000000-0000-0000-0000-00000000084b');
select lives_ok($$ select public.accept_invite((select token from t), 'Léa') $$, 'Léa joins');
select results_eq($$ select role::text, onboarding_step from public.members where user_id = auth.uid() $$,
  $$ values ('editor', 'about-you') $$, 'a joiner is an editor on About you');
select throws_ok($$ select public.rename_family('Mine now') $$, '42501', 'not_owner', 'only the owner renames the family');

-- FR-004c: a colour someone has is refused while another one is free.
select throws_ok($$ select public.set_member_color((select id from public.members where user_id = auth.uid()), 'sky') $$,
  'P0001', 'color_taken', 'a taken colour is refused');

-- FR-004b: with every colour taken, any colour can be picked.
reset role;
insert into public.members (family_id, role, display_name, color, created_by)
  select m.family_id, 'editor', c::text, c, m.user_id
  from public.members m, unnest(array['honey', 'rose', 'mint', 'lilac', 'peach', 'pistachio', 'clay']::public.member_color[]) as c
  where m.user_id = '00000000-0000-0000-0000-00000000084a';
update public.members set color = 'rose' where user_id = '00000000-0000-0000-0000-00000000084b';
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000084b');
select lives_ok($$ select public.set_member_color((select id from public.members where user_id = auth.uid()), 'sky') $$,
  'with all 8 taken, colours repeat');

-- Someone without a family has no step to save.
select pg_temp.as_user('00000000-0000-0000-0000-00000000084d');
select throws_ok($$ select public.set_onboarding_step('settings') $$, '42501', 'not_in_family', 'no family, no step');

-- Grants: only signed-in people run these, and nobody writes the onboarding columns directly.
select ok(not has_function_privilege('anon', 'public.set_onboarding_step(text, boolean)', 'execute'), 'signed out cannot save a step');
select ok(not has_function_privilege('anon', 'public.rename_family(text)', 'execute'), 'signed out cannot rename');
select ok(not has_function_privilege('anon', 'public.create_family(text, text, public.member_color)', 'execute'), 'signed out cannot create a family');
select ok(not has_column_privilege('authenticated', 'public.members', 'onboarding_completed_at', 'update'), 'members cannot finish onboarding by hand');
select throws_ok($$ select public.rename_family('Nope') $$, '42501', null, 'someone outside any family cannot rename');

select * from finish();
rollback;
