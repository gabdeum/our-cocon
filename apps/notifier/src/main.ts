import { createClient } from '@supabase/supabase-js';
import { createNotifier } from '@cocon/notify';
import type { Database } from '@cocon/schemas';
import { createNotifierAnalytics } from './analytics.js';
import { createCheckinPushJob } from './checkin-pushes.js';
import { createCheckinJob } from './checkins.js';
import { loadConfig } from './config.js';
import { createReminderJob } from './reminders.js';
import { createTodoJob } from './todo.js';
import { createHealthServer, createWorker, type Job } from './worker.js';

const config = loadConfig();
const db = createClient<Database>(config.supabaseUrl, config.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
const notifier = createNotifier(db, { fetch, ...(config.expoAccessToken ? { accessToken: config.expoAccessToken } : {}) });
const analytics = createNotifierAnalytics(config);
const reminders = createReminderJob(db, notifier, analytics.forFamily);
const todo = createTodoJob(db, notifier, analytics.forFamily);
const checkins = createCheckinJob(db, analytics.forFamily);
const checkinPushes = createCheckinPushJob(db, notifier);

const jobs: Job[] = [
  { name: 'reminders', run: reminders.run },
  { name: 'todo', run: todo.run },
  { name: 'checkins', run: checkins.run },
  { name: 'checkin-pushes', run: checkinPushes.run },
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
