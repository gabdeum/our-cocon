-- Spec 087 FR-005: a member sees which assistant the others in their family connected (never their
-- own, never another family's, never a disconnected one); signed out or as an assistant, nothing.
begin;
select plan(9);

create function pg_temp.login(uid uuid, r text, client text default null) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object('sub', uid, 'role', r, 'client_id', client))::text, true);
  execute format('set local role %I', r);
end;
$$;
grant execute on function pg_temp.login(uuid, text, text) to public;
create temp table tokens (token text);
grant all on tokens to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'gabriel@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'lea@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'marie@example.com'),
  ('00000000-0000-0000-0000-00000000000d', 'sam@example.com');

select pg_temp.login('00000000-0000-0000-0000-00000000000a', 'authenticated');
select public.create_family('The Martin Cocon', 'Gabriel');
insert into tokens select public.create_invite();
select pg_temp.login('00000000-0000-0000-0000-00000000000b', 'authenticated');
select public.accept_invite((select token from tokens), 'Léa');
select pg_temp.login('00000000-0000-0000-0000-00000000000c', 'authenticated');
select public.accept_invite((select token from tokens), 'Marie');
select pg_temp.login('00000000-0000-0000-0000-00000000000d', 'authenticated');
select public.create_family('Sam''s', 'Sam');

-- Gabriel: Claude, and a revoked ChatGPT. Marie: ChatGPT. Léa: an app we can't name. Sam: Gemini.
reset role;
insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
  ('00000000-0000-0000-0000-0000000000c1', 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none'),
  ('00000000-0000-0000-0000-0000000000c2', 'dynamic', 'https://chatgpt.com/connector_platform_oauth_redirect', 'authorization_code,refresh_token', 'Our Cocon', 'public', 'none'),
  ('00000000-0000-0000-0000-0000000000c3', 'dynamic', 'http://localhost:4567/callback', 'authorization_code,refresh_token', 'Something', 'public', 'none'),
  ('00000000-0000-0000-0000-0000000000c4', 'dynamic', 'https://chatgpt.com/connector_platform_oauth_redirect', 'authorization_code,refresh_token', 'Our Cocon', 'public', 'none'),
  ('00000000-0000-0000-0000-0000000000c5', 'dynamic', 'https://gemini.google.com/callback', 'authorization_code,refresh_token', 'Gemini', 'public', 'none');
insert into public.oauth_client_sources (client_id, source) values ('00000000-0000-0000-0000-0000000000c5', 'gemini');
insert into auth.oauth_consents (id, user_id, client_id, scopes, revoked_at) values
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'openid', null),
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c4', 'openid', now()),
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000c2', 'openid', null),
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000c3', 'openid', null),
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-0000000000c5', 'openid', null);

create temp view named as
  select m.display_name, f.assistant from public.family_assistants() f join public.members m on m.id = f.member_id;
grant select on named to public;

select pg_temp.login('00000000-0000-0000-0000-00000000000b', 'authenticated');
select set_eq('select display_name, assistant from named',
  $$ values ('Gabriel', 'claude'), ('Marie', 'chatgpt') $$,
  'Léa sees Gabriel''s Claude and Marie''s ChatGPT: not the revoked one, not her own app, not Sam''s family');

select pg_temp.login('00000000-0000-0000-0000-00000000000a', 'authenticated');
select set_eq('select display_name, assistant from named', $$ values ('Marie', 'chatgpt') $$, 'never your own');

select pg_temp.login('00000000-0000-0000-0000-00000000000d', 'authenticated');
select is_empty('select * from public.family_assistants()', 'alone in a family: nothing');

-- The latest use first.
reset role;
insert into public.assistant_use (user_id, client_id, last_used_at) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', now() + interval '1 hour');
select pg_temp.login('00000000-0000-0000-0000-00000000000b', 'authenticated');
select is((select assistant from public.family_assistants() limit 1), 'claude', 'ordered by the latest use');

-- Someone with no family.
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000e', 'new@example.com');
select pg_temp.login('00000000-0000-0000-0000-00000000000e', 'authenticated');
select is_empty('select * from public.family_assistants()', 'no family: nothing');

-- An assistant's own token sees nothing, and can't even call it.
select pg_temp.login('00000000-0000-0000-0000-00000000000b', 'authenticated', '00000000-0000-0000-0000-0000000000c1');
select is_empty('select * from public.family_assistants()', 'not through an assistant''s token');
select ok(not has_function_privilege('cocon_assistant', 'public.family_assistants()', 'execute'), 'the assistant role can''t call it');

select ok(not has_function_privilege('anon', 'public.family_assistants()', 'execute'), 'signed out: no');
select ok(has_function_privilege('authenticated', 'public.family_assistants()', 'execute'), 'members can');

select * from finish();
rollback;
