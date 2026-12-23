-- Spec 112 on dev: another family with public movie lists, to find, follow and lose them with one
-- account. Run in the SQL editor (Supabase Studio) as postgres, one numbered part at a time. Parts 2
-- to 4 act on your own family: put the email you sign in with in place of you@example.com.

-- 1. "The Nguyen cocon", with two public lists: a Christmas one (For the season in December) and a
--    film club. A third has only 4 titles, so it must never show in Lists to follow (SC-005).
do $$
declare
  maker uuid := '11200000-0000-4000-8000-00000000000a';
  fam uuid := '11200000-0000-4000-8000-000000000001';
begin
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', maker, 'authenticated', 'authenticated', 'spec-112-maker@example.com', now(), '{}', '{}', now(), now());
  insert into public.families (id, name, owner_id, created_by) values (fam, 'The Nguyen cocon', maker, maker);
  insert into public.members (user_id, family_id, role, display_name, color, joined_at, created_by) values (maker, fam, 'owner', 'Linh', 'honey', now(), maker);
  insert into public.lists (id, family_id, type, name, visibility, created_by, public, public_name, public_about, public_at, titles_language) values
    ('11200000-0000-4000-8000-0000000000c1', fam, 'movie', 'Our Christmas week, film by film', 'family', maker, true, 'The Nguyen cocon', 'One a night, from the 20th to the 26th.', now(), 'en'),
    ('11200000-0000-4000-8000-0000000000c2', fam, 'movie', 'Friday film club, ages 8+', 'family', maker, true, 'The Nguyen cocon', null, now(), 'en'),
    ('11200000-0000-4000-8000-0000000000c3', fam, 'movie', 'Four titles only', 'family', maker, true, 'The Nguyen cocon', null, now(), 'en');
  -- Other families see a title once the film database has checked it: run `pnpm purge` (the nightly
  -- job) after this part and after part 2, with `pnpm dev` running.
  insert into public.list_titles (family_id, list_id, tmdb_id, kind, title, year, genres, created_by)
  select fam, x.list::uuid, x.id, 'movie', x.title, x.year, '{Family}', maker
  from (values
    ('11200000-0000-4000-8000-0000000000c1', 508965, 'Klaus', 2019),
    ('11200000-0000-4000-8000-0000000000c1', 10719, 'Elf', 2003),
    ('11200000-0000-4000-8000-0000000000c1', 771, 'Home Alone', 1990),
    ('11200000-0000-4000-8000-0000000000c1', 8871, 'How the Grinch Stole Christmas', 2000),
    ('11200000-0000-4000-8000-0000000000c1', 5255, 'The Polar Express', 2004),
    ('11200000-0000-4000-8000-0000000000c1', 116149, 'Paddington', 2014),
    ('11200000-0000-4000-8000-0000000000c2', 8392, 'My Neighbor Totoro', 1988),
    ('11200000-0000-4000-8000-0000000000c2', 129, 'Spirited Away', 2001),
    ('11200000-0000-4000-8000-0000000000c2', 354912, 'Coco', 2017),
    ('11200000-0000-4000-8000-0000000000c2', 14160, 'Up', 2009),
    ('11200000-0000-4000-8000-0000000000c2', 2062, 'Ratatouille', 2007),
    ('11200000-0000-4000-8000-0000000000c3', 8392, 'My Neighbor Totoro', 1988),
    ('11200000-0000-4000-8000-0000000000c3', 129, 'Spirited Away', 2001),
    ('11200000-0000-4000-8000-0000000000c3', 354912, 'Coco', 2017),
    ('11200000-0000-4000-8000-0000000000c3', 14160, 'Up', 2009)
  ) as x (list, id, title, year);
end;
$$;

-- 2. After following "Our Christmas week, film by film": its maker adds a film and removes another.
--    Run `pnpm purge`, then reopen the list in the app: "Gremlins" is there, tagged "New in this list", and "Elf" is gone.
insert into public.list_titles (family_id, list_id, tmdb_id, kind, title, year, genres, created_by)
values ('11200000-0000-4000-8000-000000000001', '11200000-0000-4000-8000-0000000000c1', 927, 'movie', 'Gremlins', 1984, '{Comedy}', '11200000-0000-4000-8000-00000000000a');
update public.list_titles set deleted_at = now() where list_id = '11200000-0000-4000-8000-0000000000c1' and tmdb_id = 10719;

-- 3. The maker stops sharing it. Reopen it: "… isn't shared any more, so it's now your own copy."
update public.lists set public = false, public_at = null where id = '11200000-0000-4000-8000-0000000000c1';

-- 4. A followed Trakt list, as if last read yesterday: opening it reads Trakt again.
update public.lists l set synced_at = now() - interval '1 day'
from public.members m join auth.users u on u.id = m.user_id
where u.email = 'you@example.com' and m.family_id = l.family_id and l.follows_source = 'trakt' and l.deleted_at is null;

-- 5. What families follow, and whether each public list's titles have been checked with the film database.
select l.name, l.public, l.follows_source, l.synced_at, count(t.id) as titles, count(t.id) filter (where t.verified) as verified
from public.lists l left join public.list_titles t on t.list_id = l.id and t.deleted_at is null
where l.type = 'movie' and (l.public or l.follows_source is not null) and l.deleted_at is null
group by l.id order by l.name;

-- 6. Undo part 1 (its lists, titles, member and family go with it). Your own copies stay: delete them in the app.
-- delete from public.families where id = '11200000-0000-4000-8000-000000000001';
-- delete from auth.users where id = '11200000-0000-4000-8000-00000000000a';
