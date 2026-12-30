-- Spec 118 on dev: run part 1 of specs/115-public-lists/dev.sql first ("The Martin cocon"), and follow
-- "Our Christmas baking" in the app. Run in the SQL editor (Supabase Studio) as postgres, one part at a time.

-- 1. Its maker adds two recipes, 31 minutes ago. The next minute, `pnpm notify:dev` sends one
--    notification (outside your quiet hours). Again for two more: the same day, nothing is sent.
do $$
declare
  fam uuid := '11500000-0000-4000-8000-000000000001';
  baking uuid := '11500000-0000-4000-8000-0000000000c1';
  r uuid;
  dish text;
begin
  foreach dish in array array['Stollen', 'Mulled apple juice'] loop
    insert into public.recipes (family_id, name, serves, total_minutes, created_by)
    values (fam, dish || ' ' || to_char(clock_timestamp(), 'HH24:MI:SS'), 4, 20, '11500000-0000-4000-8000-00000000000a') returning id into r;
    insert into public.list_recipes (family_id, list_id, recipe_id) values (fam, baking, r);
  end loop;
  update public.list_news_settings n set since = now() - interval '1 day' from public.lists l where l.id = n.list_id and l.follows_ref = baking::text;
  update public.list_recipes i set new_at = now() - interval '31 minutes' from public.lists l where l.id = i.list_id and l.follows_ref = baking::text and i.new_at = now();
end;
$$;

-- 2. Pretend it's the next day: what waited is sent within a minute.
delete from public.list_news_sends s where exists (select 1 from public.list_news_sends o where o.list_id = s.list_id and o.member_id = s.member_id and o.day > s.day);
update public.list_news_sends set day = day - 1;

-- 3. Who hears about what, and what was sent.
select l.name, m.display_name, n.enabled, n.since from public.list_news_settings n join public.lists l on l.id = n.list_id join public.members m on m.id = n.member_id;
select l.name, m.display_name, s.day, s.sent_at from public.list_news_sends s join public.lists l on l.id = s.list_id join public.members m on m.id = s.member_id order by s.sent_at desc;

-- 4. Back as it was: the other family, its lists and what it sent (your followed list becomes your own).
update public.lists set public = false, public_at = null where family_id = '11500000-0000-4000-8000-000000000001';
delete from auth.users where id = '11500000-0000-4000-8000-00000000000a';
delete from public.families where id = '11500000-0000-4000-8000-000000000001';
