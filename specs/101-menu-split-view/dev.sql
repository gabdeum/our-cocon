-- Spec 101: checking the admin fallback (› Warnings) on dev. Run in Supabase Studio's SQL Editor,
-- replacing YOUR_EMAIL with the address you sign in with.

-- A. Make yourself an app admin: the Admin group shows in the Menu pane; open Family check-ins.
insert into public.app_admins (user_id) select id from auth.users where email = 'YOUR_EMAIL' on conflict do nothing;

-- B. Take the admin rights away again. Reload the app (so the admin check runs again), then open
--    the Menu from the rail: Your account opens instead of Family check-ins. This also puts
--    everything back.
delete from public.app_admins where user_id = (select id from auth.users where email = 'YOUR_EMAIL');
