// Spec 090 FR-008: POST /functions/v1/contact from the website's contact form, and (spec 103) the
// app's "Write to us" with the member's token. See handler.ts.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { claimsOf } from '../_shared/apple.ts';
import { ContactAppMessage, ContactMessage, contactTopics, helpContactTopic } from '../_shared/contact.ts';
import { handle, mailpitSender, resendSender } from './handler.ts';

// Set by Supabase for every function, locally and self-hosted.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// On the servers from infra/supabase/cocon.override.yml (provision.sh); locally from
// supabase/config.toml's [edge_runtime.secrets], where mail goes to Mailpit.
// Its own sending-only Resend key (security review), so abuse of the form can't use up the one sign-in emails need.
const resendKey = Deno.env.get('CONTACT_RESEND_API_KEY');
const mailpitUrl = Deno.env.get('CONTACT_MAILPIT_URL');
const send = resendKey ? resendSender(resendKey) : mailpitUrl ? mailpitSender(mailpitUrl) : null;

Deno.serve((request) =>
  handle(request, {
    siteUrl: Deno.env.get('CONTACT_SITE_ORIGIN') ?? null,
    hashSalt: Deno.env.get('CONTACT_HASH_SALT') ?? null,
    parse: (body) => ContactMessage.safeParse(body),
    parseApp: (body) => ContactAppMessage.safeParse(body),
    appTopics: helpContactTopic,
    member: async (jwt) => {
      // A member's own token: never an assistant's (`client_id`), never the service key.
      const claims = claimsOf(jwt);
      if (claims?.role !== 'authenticated' || claims.client_id) return null;
      const { data, error } = await admin.auth.getUser(jwt);
      const user = error ? null : data.user;
      if (!user?.email) return null;
      const { data: row, error: rowError } = await admin.from('members').select('id, family_id').eq('user_id', user.id).maybeSingle();
      if (rowError) throw new Error('members failed');
      return row ? { email: user.email, familyId: row.family_id, memberId: row.id } : null;
    },
    topics: contactTopics,
    attempt: async (who, ip) => {
      const { data, error } = await admin.rpc('contact_attempt', { p_who: who, p_ip: ip });
      if (error) throw new Error('contact_attempt failed');
      return data === true;
    },
    send,
  }),
);
