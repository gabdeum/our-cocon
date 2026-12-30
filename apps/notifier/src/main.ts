import { createClient } from '@supabase/supabase-js';
import { createNotifier } from '@cocon/notify';
import type { Database } from '@cocon/schemas';
import { createNotifierAnalytics } from './analytics.js';
import { createCheckinEmailJob } from './checkin-emails.js';
import { createCheckinPushJob } from './checkin-pushes.js';
import { createCheckinJob } from './checkins.js';
import { loadConfig } from './config.js';
import { createListNewsJob } from './list-news.js';
import { createMailer } from './mail.js';
import { createOutbox } from './outbox.js';
import { createReminderJob } from './reminders.js';
import { createTodoJob } from './todo.js';
import { createTrialReminderJob } from './trial-reminders.js';
import { createHealthServer, createWorker, type Job } from './worker.js';

const config = loadConfig();
const db = createClient<Database>(config.supabaseUrl, config.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
const notifier = createNotifier(db, { fetch, ...(config.expoAccessToken ? { accessToken: config.expoAccessToken } : {}) });
const analytics = createNotifierAnalytics(config);
// Spec 104: event reminders and reminders to do go out together at the end of each tick.
const outbox = createOutbox(db, notifier, analytics.forFamily);
const reminders = createReminderJob(db, outbox.notifier, analytics.forFamily);
const todo = createTodoJob(db, outbox.notifier, analytics.forFamily);
const checkins = createCheckinJob(db, analytics.forFamily);
const checkinPushes = createCheckinPushJob(db, notifier);
// Spec 118: on its own, never in the summary above.
const listNews = createListNewsJob(db, notifier, analytics.forFamily);
// Spec 083: no Resend key on a server means no check-in emails (the reminder and push still go).
const mailer = createMailer(config);
if (!mailer) console.log('checkin-emails: off (no RESEND_API_KEY)');
const checkinEmails = createCheckinEmailJob({ db, mailer, analytics: analytics.forFamily, appUrl: config.appUrl, publicApiUrl: config.publicApiUrl });
// Spec 095 FR-015: the owner's reminder before the free time ends (also off without the Resend key).
const trialReminders = createTrialReminderJob({ db, mailer, analytics: analytics.forFamily, appUrl: config.appUrl });

const jobs: Job[] = [
  { name: 'reminders', run: reminders.run },
  { name: 'todo', run: todo.run },
  { name: 'outbox', run: outbox.flush },
  { name: 'list-news', run: listNews.run },
  { name: 'checkins', run: checkins.run },
  { name: 'checkin-pushes', run: checkinPushes.run },
  { name: 'checkin-emails', run: checkinEmails.run },
  { name: 'trial-reminders', run: trialReminders.run },
  {
    name: 'receipts',
    run: async () => {
      const { checked, failed } = await notifier.checkReceipts();
      return checked ? `${checked} checked, ${failed} failed` : null;
    },
  },
];

const worker = createWorker(jobs, config.intervalMs);
const health = createHealthServer(worker, { env: config.env, commit: config.commit });
worker.start();
// Only the deploy check and Docker's health check ask, from inside the container.
health.listen(config.port, '127.0.0.1', () => {
  console.log(`Notifier (${config.env}) on :${config.port}`);
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    worker.stop();
    health.close();
    void analytics.shutdown().finally(() => process.exit(0));
  });
}
