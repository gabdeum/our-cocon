-- Spec 092 FR-002: everyone can delete their account, the owner included. With the family row
-- locked: an owner hands the Cocon to the member with an account who joined first (as make_owner
-- does), with the members without the app they took and the events they take them to; the last
-- member with an account deletes the Cocon with them (delete_family's path). Someone without a
-- Cocon just goes.
--
-- families.owner_id cascades from auth.users, so ownership moves before the account is deleted.
-- Two members deleting at once: the second waits on the lock, then (each statement reading afresh)
-- sees itself as the owner with nobody left, and deletes the family. No orphan family is left.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public._require_user();
  fam uuid;
  mine public.members;
  heir public.members;
begin
  select family_id into fam from public.members where user_id = me;
  if fam is not null then
    perform 1 from public.families where id = fam for update;
    select * into mine from public.members where user_id = me and family_id = fam;
  end if;

  if mine.role = 'owner' then
    select * into heir from public.members
      where family_id = fam and user_id is not null and user_id <> me
      order by joined_at, id limit 1
      for update;
    if heir.id is null then
      delete from public.families where id = fam;
    else
      update public.members set role = 'editor' where id = mine.id;
      update public.members set role = 'owner' where id = heir.id;
      if not found then
        raise exception 'conflict' using errcode = '40001';
      end if;
      update public.families set owner_id = heir.user_id where id = fam;
      update public.members set managed_by = heir.id where managed_by = mine.id;
      update public.events set responsible_member_id = heir.id where responsible_member_id = mine.id;
    end if;
  end if;
  -- Events they took someone to (responsible_member_id) let go of them first: left to the account's
  -- cascade, an event's other updates there (created_by set null) can run while it still names
  -- them, and the check that whoever takes someone has the app refuses the whole deletion.
  if mine.id is not null then
    update public.events set responsible_member_id = null where responsible_member_id = mine.id;
  end if;

  perform set_config('cocon.leaving', me::text, true);
  delete from auth.users where id = me;
  perform set_config('cocon.leaving', '', true);
end;
$$;

-- The owner's other functions take the same family lock first, then check again that the caller is
-- still the owner: otherwise one running beside a hand-over (removing the heir, making someone else
-- owner, deleting the family just handed on) could leave a Cocon with no owner, or two.
create function public._lock_owner() returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  fam uuid := public._require_owner();
begin
  perform 1 from public.families where id = fam for update;
  -- A fresh statement after the lock: it sees what a hand-over just committed.
  return public._require_owner();
end;
$$;

create or replace function public.remove_member(member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public._lock_owner();
begin
  if member_id = auth.uid() then
    raise exception 'cannot_remove_self' using errcode = 'P0001';
  end if;
  delete from public.members where user_id = member_id and family_id = fam;
  if not found then
    raise exception 'not_a_member' using errcode = 'P0001';
  end if;
  delete from auth.sessions where user_id = member_id;
end;
$$;

create or replace function public.make_owner(member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public._lock_owner();
begin
  if not exists (select 1 from public.members where user_id = member_id and family_id = fam and role = 'editor') then
    raise exception 'not_a_member' using errcode = 'P0001';
  end if;
  update public.members set role = 'editor' where user_id = auth.uid();
  update public.members set role = 'owner' where user_id = member_id;
  update public.families set owner_id = member_id where id = fam;
end;
$$;

create or replace function public.delete_family() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  fam uuid := public._lock_owner();
  n integer;
begin
  select count(*) into n from public.members where family_id = fam;
  delete from auth.sessions where user_id in (select user_id from public.members where family_id = fam and user_id <> auth.uid());
  delete from public.families where id = fam;
  return n;
end;
$$;

-- Found testing on dev: a member in an event leaves it (event_members, `_member_leaves_events`)
-- while their account is being deleted, and the activity log tried to name them as its author.
create or replace function public._log_assistant_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  was jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  headers jsonb;
  call_id text;
  tool text;
  payload jsonb;
  event_id uuid;
  secret boolean;
begin
  -- Spec 092: what deleting an account changes on its way (leaving events, nulled authors) isn't a
  -- write of theirs to log, and their account is already gone, so the log can't name them.
  if public._leaving() then
    return null;
  end if;
  if tg_op = 'UPDATE' and (r - 'updated_at' - 'updated_by') = (was - 'updated_at' - 'updated_by') then
    return null;
  end if;
  if auth.jwt() ->> 'client_id' is null then
    if auth.uid() is not null then
      perform public._log_app_write(tg_op, tg_table_name, r, was);
    end if;
    return null;
  end if;
  begin
    headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    headers := null;
  end;
  call_id := headers ->> 'x-cocon-call';
  tool := headers ->> 'x-cocon-tool';
  -- The labels come from whoever holds the token, which can call the API directly. A call id only
  -- groups rows of one fresh call by this person and assistant, never undone: otherwise the row is
  -- an entry of its own, so nobody can hide a write in an undone or week-old entry, or another's.
  if call_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and exists (
    select 1 from public.activity a
    where a.family_id = (r ->> 'family_id')::uuid
      and (a.target_id = call_id::uuid and a.action in ('undo', 'restore')
        or public._activity_key(a.payload, a.id) = call_id::uuid
          and (a.actor_id is distinct from auth.uid() or a.source <> public._request_source() or a.created_at < now() - interval '10 minutes'))
  ) then
    call_id := null;
  end if;
  if tg_table_name in ('events', 'event_members', 'event_exceptions', 'event_surprise') then
    event_id := coalesce(r ->> 'event_id', r ->> 'id')::uuid;
    secret := case when tg_table_name = 'events' then r ->> 'visibility' <> 'family' or was ->> 'visibility' <> 'family'
      else coalesce((select e.visibility <> 'family' from public.events e where e.id = event_id), true) end;
  end if;
  -- One entry never mixes rows people read under different rules (a private event's with a family
  -- event's, or an event's with a recipe's), so nobody undoes a part they can't see.
  if call_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and exists (
    select 1 from public.activity a
    where a.family_id = (r ->> 'family_id')::uuid and public._activity_key(a.payload, a.id) = call_id::uuid
      and ((a.payload ? 'event_id') <> (event_id is not null) or coalesce((a.payload ->> 'secret')::boolean, false) <> coalesce(secret, false))
  ) then
    call_id := null;
  end if;
  -- Empty labels are left out; `before` keeps its empty fields (Undo puts them back too).
  select coalesce(jsonb_object_agg(k, v), '{}') into payload
  from jsonb_each(jsonb_build_object(
    'recipe_id', coalesce(r ->> 'recipe_id', case when tg_table_name = 'recipes' then r ->> 'id' end),
    'event_id', event_id,
    'reminder_id', case when tg_table_name = 'reminders' then r ->> 'id' when tg_table_name = 'reminder_occurrences' then r ->> 'reminder_id' end,
    'secret', case when secret then true end,
    'call_id', case when call_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then call_id end,
    'tool', case when tool ~ '^[a-z][a-z_]{0,39}$' then tool end,
    'name', case when tg_table_name in ('recipes', 'grocery_items') then r ->> 'name' when tg_table_name in ('events', 'reminders') then r ->> 'title' end,
    'after_hash', case when tg_op <> 'DELETE' then public._row_fingerprint(r) end,
    -- Going to Recently deleted: what makes an entry a delete (Restore), not its label.
    'deleted', case when tg_table_name in ('recipes', 'events', 'reminders') and tg_op = 'UPDATE' and was ->> 'deleted_at' is null and r ->> 'deleted_at' is not null then true end,
    -- A reminder ticked off for good (a one-off, or the last date): what makes complete_reminder's entry a tick.
    'completed', case when tg_table_name = 'reminders' and tg_op = 'UPDATE' and was ->> 'completed_at' is null and r ->> 'completed_at' is not null then true end,
    'before', was)) as e (k, v)
  where v <> 'null'::jsonb;
  -- The log keeps payloads under 64 KB. A change it couldn't undo (a variant's long change list) is
  -- refused rather than made without its `before`; the tool says it couldn't save.
  if octet_length(payload::text) > 60000 then
    raise exception 'too big to log for undo' using errcode = '54000';
  end if;
  insert into public.activity (family_id, actor_id, action, target_kind, target_id, payload)
  values ((r ->> 'family_id')::uuid, auth.uid(), lower(tg_op), tg_table_name, (r ->> 'id')::uuid, payload);
  return null;
end;
$$;
