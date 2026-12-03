import { ContactMessage, type ContactTopic } from '@cocon/schemas/contact';
import { track, type Send } from './analytics';
import { siteConfig } from './config';

// Spec 090 FR-008: the contact form. Checks with the shared schema (the endpoint checks again),
// then posts JSON to the `contact` Edge Function. States from design/ui/web-site.md § 1.

export interface ContactDeps {
  fetch: typeof fetch;
  send?: Send;
}

export function initContactForm(doc: Document = document, deps: ContactDeps = { fetch: (...a) => fetch(...a) }): void {
  const form = doc.querySelector<HTMLFormElement>('#contact-form');
  const done = doc.querySelector<HTMLElement>('[data-contact-done]');
  const failed = doc.querySelector<HTMLElement>('[data-contact-failed]');
  const button = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
  const fields = {
    email: doc.querySelector<HTMLInputElement>('#c-email'),
    message: doc.querySelector<HTMLTextAreaElement>('#c-msg'),
  };
  const errors = {
    email: doc.querySelector<HTMLElement>('#c-email-error'),
    message: doc.querySelector<HTMLElement>('#c-msg-error'),
  };
  if (!form || !done || !failed || !button || !fields.email || !fields.message || !errors.email || !errors.message) return;
  const field = { email: fields.email, message: fields.message };
  const error = { email: errors.email, message: errors.message };
  const win = doc.defaultView ?? window;
  const label = button.textContent ?? '';
  form.hidden = false;

  const showError = (name: keyof typeof field, text: string | null) => {
    error[name].textContent = text ?? '';
    error[name].hidden = !text;
    if (text) field[name].setAttribute('aria-invalid', 'true');
    else field[name].removeAttribute('aria-invalid');
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (button.disabled) return;
    failed.hidden = true;
    const data = new FormData(form);
    const input = {
      name: String(data.get('name') ?? '').trim() || undefined,
      email: String(data.get('email') ?? ''),
      topic: String(data.get('topic') ?? ''),
      message: String(data.get('message') ?? ''),
      website: String(data.get('website') ?? ''),
    };
    const parsed = ContactMessage.safeParse(input);
    showError('email', null);
    showError('message', null);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const name = issue.path[0];
        if ((name === 'email' || name === 'message') && error[name].hidden) showError(name, issue.message);
      }
      (field.email.getAttribute('aria-invalid') ? field.email : field.message).focus();
      return;
    }

    const { contactUrl } = siteConfig(win);
    button.disabled = true;
    button.textContent = 'Sending…';
    const fail = () => {
      button.disabled = false;
      button.textContent = label;
      failed.hidden = false;
    };
    if (!contactUrl) return fail();
    deps
      .fetch(contactUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed.data) })
      .then((res) => {
        if (!res.ok) return fail();
        form.hidden = true;
        done.hidden = false;
        done.focus();
        track('site_contact_sent', { topic: parsed.data.topic as ContactTopic }, deps.send, win);
      }, fail);
  });
}
