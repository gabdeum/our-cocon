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
