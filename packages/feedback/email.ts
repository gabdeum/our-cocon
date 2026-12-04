import type { AppLanguage } from '@cocon/schemas';
import type { CheckinSnapshot } from './define';
import { checkinWordsByLanguage } from './form';

/**
 * Spec 083 FR-001: the check-in email (design/screens/OC-CheckinEmail.dc.html), in the member's
 * language. Email clients don't read the app's theme, so the design's colours are written out here,
 * with tables and inline styles; a text part goes with it.
 */

// The design system's colours (design/system/tokens.json), as the email drawing uses them.
const C = { page: '#FFF8E3', card: '#FFFFFF', ink: '#2A2414', olive: '#5A6820', muted: '#5A503A', soft: '#FFF0C9', line: '#EEDFB5' };
const FONT = "Nunito, ui-rounded, -apple-system, 'Segoe UI', system-ui, sans-serif";

const LOCALES: Record<AppLanguage, string> = { en: 'en-GB', fr: 'fr-FR', es: 'es-ES' };

export interface CheckinEmailInput {
  /** The member's name in the family. */
  name: string;
  language: AppLanguage;
  snapshot: Pick<CheckinSnapshot, 'sets'>;
  /** When the check-in closes, and the household's time zone, for "until Monday 7 December". */
  expiresAt: Date;
  timeZone: string;
  /** "Answer in the app" (FR-002) and "Stop check-in emails" (FR-003). */
  link: string;
  unsubscribeLink: string;
}

export interface Email {
  subject: string;
  html: string;
  text: string;
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** "cooking mode and groceries": the sets' features, mid-sentence. */
function features(snapshot: Pick<CheckinSnapshot, 'sets'>, language: AppLanguage): string {
  const labels = snapshot.sets.map((s) => {
    const label = s.label[language];
    return label.charAt(0).toLocaleLowerCase(language) + label.slice(1);
  });
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} ${checkinWordsByLanguage[language].and} ${labels.at(-1)}` : (labels[0] ?? '');
}

/** The last day the check-in is open, in the household's time zone: "Monday 7 December". */
export function lastDay(expiresAt: Date, timeZone: string, language: AppLanguage): string {
  return new Intl.DateTimeFormat(LOCALES[language], { weekday: 'long', day: 'numeric', month: 'long', timeZone }).format(expiresAt);
}

export function checkinEmail(input: CheckinEmailInput): Email {
  const w = checkinWordsByLanguage[input.language];
  const count = input.snapshot.sets.reduce((n, s) => n + s.questions.length, 0);
  // "The things your family used most" is only true when every set is about what they used lately.
  const usedMost = input.snapshot.sets.every((s) => s.scenario === 'heavy' || s.scenario === 'light');
  const hello = w.emailHello(input.name);
  const intro = w.emailIntro(count, features(input.snapshot, input.language), usedMost);
  const until = w.emailUntil(lastDay(input.expiresAt, input.timeZone, input.language));
  const link = escape(input.link);
  const stop = escape(input.unsubscribeLink);

  const html = `<!doctype html>
<html lang="${input.language}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(w.emailSubject)}</title></head>
<body style="margin:0;padding:0;background:${C.page};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;font-family:${FONT};color:${C.ink};">
<tr><td style="background:${C.card};border-radius:28px;padding:32px;">
<p style="margin:0 0 18px;font-size:18px;font-weight:900;color:${C.olive};">Our Cocon</p>
<h1 style="margin:0 0 18px;font-size:28px;line-height:1.15;font-weight:900;letter-spacing:-0.5px;color:${C.ink};">${escape(hello)}</h1>
<p style="margin:0 0 18px;font-size:17px;line-height:1.5;font-weight:600;color:${C.muted};">${escape(intro)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px;"><tr><td style="background:${C.ink};border-radius:999px;">
<a href="${link}" style="display:inline-block;padding:16px 28px;font-size:17px;font-weight:900;color:#FFFFFF;text-decoration:none;">${escape(w.emailButton)}</a>
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;"><tr><td style="background:${C.soft};border-radius:16px;padding:12px 14px;font-size:15px;font-weight:700;color:${C.ink};">🎁 ${escape(w.emailFounders)}</td></tr></table>
<p style="margin:0;font-size:15px;font-weight:600;color:${C.muted};">${escape(until)}</p>
</td></tr>
<tr><td style="padding:20px 8px 0;font-size:13px;line-height:1.5;font-weight:600;color:${C.muted};">${escape(w.emailWhy)} <a href="${stop}" style="color:${C.olive};">${escape(w.emailStop)}</a> ${escape(w.emailStopNote)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [hello, '', intro, '', `${w.emailButton}: ${input.link}`, '', w.emailFounders, until, '', '—', w.emailWhy, `${w.emailStop} ${w.emailStopNote}`, input.unsubscribeLink].join('\n');
  return { subject: w.emailSubject, html, text };
}

// --- Spec 095 FR-015: the owner's reminder 5 days before the free time ends -------------------

export interface TrialEmailInput {
  name: string;
  language: AppLanguage;
  founders: boolean;
  freeUntil: Date;
  /** The family's time zone, for the end day. */
  timeZone: string;
  /** Settings › Plan in the app. */
  link: string;
}

/** "3 January", in the family's time zone. */
export const trialEndDay = (at: Date, timeZone: string, language: AppLanguage) => new Intl.DateTimeFormat(LOCALES[language], { day: 'numeric', month: 'long', timeZone }).format(at);

/** Says what happens (read-only, nothing deleted) and how to subscribe (the iPhone app). */
export function trialEmail(input: TrialEmailInput): Email {
  const w = checkinWordsByLanguage[input.language];
  const date = trialEndDay(input.freeUntil, input.timeZone, input.language);
  const subject = w.trialSubject(date, input.founders);
  const hello = w.trialHello(input.name);
  const title = w.trialTitle(date, input.founders);
  const link = escape(input.link);
  const html = `<!doctype html>
<html lang="${input.language}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.page};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;font-family:${FONT};color:${C.ink};">
<tr><td style="background:${C.card};border-radius:28px;padding:32px;">
<p style="margin:0 0 18px;font-size:18px;font-weight:900;color:${C.olive};">Our Cocon</p>
<p style="margin:0 0 8px;font-size:17px;font-weight:700;color:${C.ink};">${escape(hello)}</p>
<h1 style="margin:0 0 18px;font-size:28px;line-height:1.15;font-weight:900;letter-spacing:-0.5px;color:${C.ink};">${escape(title)}</h1>
<p style="margin:0 0 14px;font-size:17px;line-height:1.5;font-weight:600;color:${C.muted};">${escape(w.trialAfter)}</p>
<p style="margin:0 0 18px;font-size:17px;line-height:1.5;font-weight:600;color:${C.muted};">${escape(w.trialHow)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0;"><tr><td style="background:${C.ink};border-radius:999px;">
<a href="${link}" style="display:inline-block;padding:16px 28px;font-size:17px;font-weight:900;color:#FFFFFF;text-decoration:none;">${escape(w.trialButton)}</a>
</td></tr></table>
</td></tr>
<tr><td style="padding:20px 8px 0;font-size:13px;line-height:1.5;font-weight:600;color:${C.muted};">${escape(w.trialWhy)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const text = [hello, '', title, '', w.trialAfter, '', w.trialHow, '', `${w.trialButton}: ${input.link}`, '', '—', w.trialWhy].join('\n');
  return { subject, html, text };
}
