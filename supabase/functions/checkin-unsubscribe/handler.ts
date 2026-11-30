// Spec 083 FR-003: "Stop check-in emails", one click, signed out. The link carries the recipient's
// random unsubscribe token (`survey_recipients.unsubscribe_token`, readable only by that member).
// GET is the email's footer link: it changes nothing and shows a "Stop check-in emails" button,
// because mail scanners and link previews open every link in a message (security review). The
// button and the mail app's own unsubscribe (RFC 8058, `List-Unsubscribe-Post`) POST, which stops
// check-in emails only: the reminder and the push stay. Kept free of Deno and npm imports so the tests run it with a fake database.

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface Deps {
  /** `checkin_unsubscribe(token)` with the service role: the member's language setting, or null for an unknown token. */
  unsubscribe: (token: string) => Promise<string | null>;
}

type Lang = 'en' | 'fr' | 'es';

// The page's words in each app language (spec 076). Functions can't read the app's strings files.
export const WORDS: Record<Lang, { title: string; ask: string; button: string; done: string; stays: string; broken: string }> = {
  en: {
    title: 'Our Cocon',
    ask: 'Stop getting an email for each check-in?',
    button: 'Stop check-in emails',
    done: "You won't get check-in emails anymore.",
    stays: 'The check-in reminder in the app stays.',
    broken: "This link doesn't work anymore.",
  },
  fr: {
    title: 'Our Cocon',
    ask: 'Ne plus recevoir d’e-mail pour chaque point\u00a0?',
    button: 'Ne plus recevoir ces e-mails',
    done: 'Vous ne recevrez plus d’e-mails pour les points.',
    stays: 'Le rappel du point dans l’app reste.',
    broken: 'Ce lien ne fonctionne plus.',
  },
  es: {
    title: 'Our Cocon',
    ask: '¿Dejar de recibir un correo por cada consulta?',
    button: 'Dejar de recibir estos correos',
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

function page(status: number, lang: Lang, lines: string[], form = ''): Response {
  const body = `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${WORDS[lang].title}</title></head>
<body style="margin:0;background:#FFF8E3;font-family:Nunito,ui-rounded,-apple-system,'Segoe UI',system-ui,sans-serif;color:#2A2414;">
<main style="max-width:480px;margin:64px auto;padding:32px;background:#FFFFFF;border-radius:28px;">
<p style="margin:0 0 18px;font-size:18px;font-weight:900;color:#5A6820;">Our Cocon</p>
${lines.map((l, i) => (i === 0 ? `<h1 style="margin:0 0 12px;font-size:24px;line-height:1.2;font-weight:900;">${l}</h1>` : `<p style="margin:0;font-size:17px;line-height:1.5;font-weight:600;color:#5A503A;">${l}</p>`)).join('\n')}
${form}
</main></body></html>`;
  return new Response(body, { status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, POST' } });
  const raw = new URL(request.url).searchParams.get('t') ?? '';
  const token = TOKEN.test(raw) ? raw.toLowerCase() : null;
  const accept = request.headers.get('accept-language');
  // The footer link: nothing changes until the button is pressed. Only a well-formed token goes in the form.
  if (request.method === 'GET') {
    const lang = pageLanguage(null, accept);
    if (!token) return page(404, lang, [WORDS[lang].broken]);
    const button = `<form method="post" action="?t=${token}" style="margin:24px 0 0;"><button type="submit" style="min-height:54px;padding:0 28px;border:none;border-radius:999px;background:#2A2414;color:#FFFFFF;font:inherit;font-size:17px;font-weight:900;cursor:pointer;">${WORDS[lang].button}</button></form>`;
    return page(200, lang, [WORDS[lang].ask, WORDS[lang].stays], button);
  }
  const setting = token ? await deps.unsubscribe(token) : null;
  const lang = pageLanguage(setting, accept);
  // The mail app's one-click POST wants only the status; a browser gets the page.
  if (!(request.headers.get('accept') ?? '').includes('text/html')) return new Response(null, { status: setting === null ? 404 : 200, headers });
  return setting === null ? page(404, lang, [WORDS[lang].broken]) : page(200, lang, [WORDS[lang].done, WORDS[lang].stays]);
}
