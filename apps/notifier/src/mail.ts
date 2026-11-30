import type { NotifierConfig } from './config.js';

/** Spec 083: one email. `headers`: List-Unsubscribe and the like. */
export interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}

/** Sends one email; throws when it wasn't accepted. */
export type Mailer = { send(mail: Mail): Promise<void> };

type Fetch = typeof fetch;

/** Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email). The error keeps only the status, never the address. */
export function resendMailer(apiKey: string, from: string, http: Fetch = fetch): Mailer {
  return {
    async send(mail) {
      const res = await http('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text, headers: mail.headers }),
      });
      if (!res.ok) throw new Error(`Resend answered ${res.status}`);
    },
  };
}

/** Local Supabase's Mailpit (http://127.0.0.1:54324), through its send API: emails show there, nobody gets them. */
export function mailpitMailer(url: string, from: string, http: Fetch = fetch): Mailer {
  const match = /^(.*?)\s*<([^>]+)>$/.exec(from);
  const sender = match ? { Name: match[1], Email: match[2] } : { Email: from };
  return {
    async send(mail) {
      const res = await http(`${url.replace(/\/$/, '')}/api/v1/send`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ From: sender, To: [{ Email: mail.to }], Subject: mail.subject, HTML: mail.html, Text: mail.text, Headers: mail.headers }),
      });
      if (!res.ok) throw new Error(`Mailpit answered ${res.status}`);
    },
  };
}

/** Locally always Mailpit; on a server Resend, or nothing without its key. */
export function createMailer(config: Pick<NotifierConfig, 'env' | 'resendApiKey' | 'mailFrom' | 'mailpitUrl'>, http: Fetch = fetch): Mailer | null {
  if (config.env === 'local') return mailpitMailer(config.mailpitUrl, config.mailFrom, http);
  return config.resendApiKey ? resendMailer(config.resendApiKey, config.mailFrom, http) : null;
}
