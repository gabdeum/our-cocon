// Generated from packages/schemas by `node scripts/function-schemas.mjs` (spec 090). Do not edit by hand.
import * as z from 'npm:zod@4.6.7/mini';

// Spec 090: the website's contact form (ourcocon.com/contact) and the `contact` Edge Function that
// sends it. Written with zod/mini: the contact page bundles it, and mini keeps that small. This file imports only zod: `node scripts/function-schemas.mjs` copies it into
// supabase/functions/_shared/contact.ts, since only supabase/functions ships to the server.

/** The form's "What's it about?" choices (OC-Web-Contact), in order: key and label. */
export const contactTopics = {
  assistant: 'Linking my AI assistant',
  not_working: 'Something isn’t working',
  account: 'My account or information',
  idea: 'An idea for Our Cocon',
  other: 'Something else',
} as const;
export const ContactTopic = z.enum(['assistant', 'not_working', 'account', 'idea', 'other']);
export type ContactTopic = z.infer<typeof ContactTopic>;

export const CONTACT_MESSAGE_MAX = 5000;

/** The copy for each field's problem (design/ui/web-site.md § 1). */
export const contactErrors = {
  emailMissing: 'Add your email so we can reply.',
  emailInvalid: 'That email doesn’t look right. Check it and try again.',
  messageMissing: 'Write a short message first.',
} as const;

/**
 * What the form posts. `website` is the honeypot: hidden from people, so only a bot fills it
 * (the function then answers as if it sent, and sends nothing).
 */
export const ContactMessage = z.strictObject({
  name: z.optional(z.string().check(z.trim(), z.maxLength(100))),
  email: z.pipe(
    z.string().check(z.trim(), z.minLength(1, contactErrors.emailMissing), z.maxLength(254, contactErrors.emailInvalid)),
    z.email(contactErrors.emailInvalid),
  ),
  topic: ContactTopic,
  message: z.string().check(z.trim(), z.minLength(1, contactErrors.messageMissing), z.maxLength(CONTACT_MESSAGE_MAX)),
  website: z.optional(z.string().check(z.maxLength(500))),
});
export type ContactMessage = z.infer<typeof ContactMessage>;
