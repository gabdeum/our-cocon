-- Spec 087 FR-005 (build plan Q6): which assistant each of the caller's family members connected,
-- for the join Assistant step ("Gabriel already uses Claude with your Cocon"). Members only, never
-- the caller; Claude, ChatGPT and Gemini only (apps we can't name aren't shown); active grants only.
-- Latest use first, without the time itself. No names: the app has the members already. Not for
-- assistants' own tokens, like my_assistants.
create function public.family_assistants()
returns table (member_id uuid, assistant text)
language sql stable security definer set search_path = '' as $$
  select m.id, a.assistant
  from public.members me
  join public.members m on m.family_id = me.family_id and m.user_id is not null and m.user_id <> me.user_id
  join auth.oauth_consents g on g.user_id = m.user_id and g.revoked_at is null
  join auth.oauth_clients c on c.id = g.client_id and c.deleted_at is null
  left join public.assistant_use u on u.user_id = g.user_id and u.client_id = g.client_id
  cross join lateral (select coalesce(
      (select s.source from public.oauth_client_sources s where s.client_id = c.id::text),
      public._assistant_for_redirects(c.redirect_uris)) as assistant) a
  where me.user_id = auth.uid() and auth.jwt() ->> 'client_id' is null
    and a.assistant in ('claude', 'chatgpt', 'gemini')
  group by m.id, a.assistant
  order by max(coalesce(u.last_used_at, g.granted_at)) desc;
$$;
revoke all on function public.family_assistants() from public, anon;
grant execute on function public.family_assistants() to authenticated;
