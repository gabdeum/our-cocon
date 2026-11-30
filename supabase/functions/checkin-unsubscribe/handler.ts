// Spec 083 FR-003: "Stop check-in emails", one click, signed out. The link carries the recipient's
// random unsubscribe token (`survey_recipients.unsubscribe_token`, readable only by that member).
// GET is the email's footer link and shows a short page; POST is the mail app's own unsubscribe
// button (RFC 8058, `List-Unsubscribe-Post`). Either stops check-in emails only: the reminder and
// the push stay. Kept free of Deno and npm imports so the tests run it with a fake database.

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface Deps {
  /** `checkin_unsubscribe(token)` with the service role: the member's language setting, or null for an unknown token. */
  unsubscribe: (token: string) => Promise<string | null>;
}

type Lang = 'en' | 'fr' | 'es';

// The page's words in each app language (spec 076). Functions can't read the app's strings files.
export const WORDS: Record<Lang, { title: string; done: string; stays: string; broken: string }> = {
  en: {
    title: 'Our Cocon',
    done: "You won't get check-in emails anymore.",
    stays: 'The check-in reminder in the app stays.',
    broken: "This link doesn't work anymore.",
  },
  fr: {
    title: 'Our Cocon',
    done: 'Vous ne recevrez plus d’e-mails pour les points.',
    stays: 'Le rappel du point dans l’app reste.',
    broken: 'Ce lien ne fonctionne plus.',
  },
  es: {
    title: 'Our Cocon',
    done: 'Ya no recibirás correos de las consultas.',
    stays: 'El recordatorio de la consulta en la app se queda.',
    broken: 'Este enlace ya no funciona.',
  },
};

const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' };

/** The member's setting, else the browser's first language we have, else English. */
export function pageLanguage(setting: string | null, acceptLanguage: string | null): Lang {
  if (setting === 'en' || setting === 'fr' || setting === 'es') return setting;
  for (const part of (acceptLanguage ?? '').split(',')) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (code === 'en' || code === 'fr' || code === 'es') return code;
  }
  return 'en';
}

function page(status: number, lang: Lang, lines: string[]): Response {
  const body = `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${WORDS[lang].title}</title></head>
<body style="margin:0;background:#FFF8E3;font-family:Nunito,ui-rounded,-apple-system,'Segoe UI',system-ui,sans-serif;color:#2A2414;">
<main style="max-width:480px;margin:64px auto;padding:32px;background:#FFFFFF;border-radius:28px;">
<p style="margin:0 0 18px;font-size:18px;font-weight:900;color:#5A6820;">Our Cocon</p>
${lines.map((l, i) => (i === 0 ? `<h1 style="margin:0 0 12px;font-size:24px;line-height:1.2;font-weight:900;">${l}</h1>` : `<p style="margin:0;font-size:17px;line-height:1.5;font-weight:600;color:#5A503A;">${l}</p>`)).join('\n')}
</main></body></html>`;
  return new Response(body, { status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, POST' } });
  const token = new URL(request.url).searchParams.get('t') ?? '';
  const accept = request.headers.get('accept-language');
  const setting = TOKEN.test(token) ? await deps.unsubscribe(token.toLowerCase()) : null;
  if (request.method === 'POST') return new Response(null, { status: setting === null ? 404 : 200, headers });
  if (setting === null) {
    const lang = pageLanguage(null, accept);
    return page(404, lang, [WORDS[lang].broken]);
  }
  const lang = pageLanguage(setting, accept);
  return page(200, lang, [WORDS[lang].done, WORDS[lang].stays]);
}
