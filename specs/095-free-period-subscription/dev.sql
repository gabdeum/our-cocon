-- Spec 095 dev scripts. Run one block at a time in Studio (http://127.0.0.1:54323) › SQL Editor.
-- Replace YOUR_EMAIL with the email you sign in with (the family you test is that person's family).

-- A. Where your family stands now (note founders_joined_at before step E, to put it back).
select f.id, f.name, f.free_from, f.complimentary_until, f.founders_joined_at, f.trial_reminder_sent_at,
  public.family_free_until(f.id) as free_until, (public.family_access(f.id)).state as state
from public.families f
where f.id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');

-- B. Free time ends in 4 days: honey banner on Home, and `pnpm notify:dev` sends the reminder email.
update public.families set free_from = now() - interval '26 days', trial_reminder_sent_at = null
where id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');

-- C. Free time over: read-only.
update public.families set free_from = now() - interval '31 days'
where id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');

-- D. A paid subscription (as if bought on an iPhone in production), by you, for 30 days.
--    Settings › Plan reads "Subscribed" and names you; banners go. Run C first to see it unlock.
insert into public.family_subscriptions (family_id, subscriber_user_id, original_transaction_id, product_id, environment, status, expires_at)
select m.family_id, u.id, 'dev-' || gen_random_uuid(), 'cocon_family_monthly', 'production', 'active', now() + interval '30 days'
from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL';

-- D2. The same, from Apple's sandbox (a TestFlight tester): it unlocks nothing, unless you are an
--     app admin (step F) or it's a review family.
insert into public.family_subscriptions (family_id, subscriber_user_id, original_transaction_id, product_id, environment, status, expires_at)
select m.family_id, u.id, 'dev-' || gen_random_uuid(), 'cocon_family_monthly', 'sandbox', 'active', now() + interval '30 days'
from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL';

-- D3. Apple's billing grace period (payment failed, 6 days left): still subscribed, Plan says so.
update public.family_subscriptions set status = 'grace', expires_at = now() + interval '6 days'
where original_transaction_id like 'dev-%'
  and family_id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');

-- D4. The subscription ends (expiry or refund): read-only again within a minute (live).
update public.family_subscriptions set status = 'refunded', expires_at = now()
where original_transaction_id like 'dev-%'
  and family_id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');

-- E. Founders: joined today with 3 completed check-ins: free for 1 + 3 = 4 months from today.
update public.families set founders_joined_at = now(), free_from = now()
where id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
insert into public.survey_instances (family_id, sets, snapshot, status, source, created_at, expires_at, first_completed_at)
select m.family_id, '[{"dev": true}]', '{}', 'completed', 'override', now() - n * interval '8 days', now() - n * interval '8 days' + interval '7 days', now() - n * interval '8 days' + interval '1 day'
from public.members m join auth.users u on u.id = m.user_id, generate_series(1, 3) n
where u.email = 'YOUR_EMAIL';

-- F. Make yourself an app admin (Menu › Free plans appears; your sandbox purchases count).
insert into public.app_admins (user_id) select id from auth.users where email = 'YOUR_EMAIL' on conflict do nothing;

-- Z. Put everything back: free time from now, no free plan, no fake subscriptions or check-ins,
--    not an admin. If your family was a founder before step E, set founders_joined_at back to what
--    step A showed; otherwise this clears it.
delete from public.family_subscriptions where original_transaction_id like 'dev-%'
  and family_id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
delete from public.survey_instances where sets = '[{"dev": true}]'
  and family_id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
update public.families set free_from = now(), complimentary_until = null, trial_reminder_sent_at = null, founders_joined_at = null
where id = (select m.family_id from public.members m join auth.users u on u.id = m.user_id where u.email = 'YOUR_EMAIL');
delete from public.app_admins where user_id = (select id from auth.users where email = 'YOUR_EMAIL');
