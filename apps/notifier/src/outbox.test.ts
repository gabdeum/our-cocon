// Spec 104: the tick's reminders, held until its end and sent together.
import { describe, expect, it, vi } from 'vitest';
import type { Bundle, Notification, ServiceDb } from '@cocon/notify';
import { createOutbox } from './outbox';

const ANNA = 'a0000000-0000-4000-8000-000000000001';
const FAMILY = 'f0000000-0000-4000-8000-000000000001';

function fakeDb(language: string) {
  const builder: Record<string, unknown> = {};
  builder.select = () => builder;
  builder.in = () => Promise.resolve({ data: [{ id: ANNA, language }], error: null });
  return { from: () => builder } as unknown as ServiceDb;
}

const n = (kind: 'todo' | 'reminder', label: string): Notification => ({
  kind,
  memberIds: [ANNA],
  title: label,
  body: '',
  label,
  payload: { kind, route: '/timers' },
});

describe('createOutbox', () => {
  it('queues what the jobs send and sends it all at the flush, with a summary in the person’s language', async () => {
    let bundle: Bundle | undefined;
    const sendMany = vi.fn(async (ns: Notification[], b?: Bundle) => {
      bundle = b;
      return ns.map(() => ({ sent: 1, failed: 0 }));
    });
    const track = vi.fn();
    const outbox = createOutbox(fakeDb('fr'), { sendMany }, () => ({ track }) as never);
    expect(await outbox.notifier.send(n('todo', 'Poubelles'))).toEqual({ sent: 1, failed: 0 });
    await outbox.notifier.send(n('reminder', 'Piscine'));
    expect(sendMany).not.toHaveBeenCalled();

    await outbox.flush();
    expect(sendMany).toHaveBeenCalledTimes(1);
    expect(sendMany.mock.calls[0]?.[0].map((x) => x.label)).toEqual(['Poubelles', 'Piscine']);
    expect(bundle).toMatchObject({ from: 4, kinds: ['reminder', 'todo'], payload: { kind: 'summary', route: '/' } });
    const device = { member_id: ANNA, prefs: { lang: 'en' } } as never;
    const items = [
      { kind: 'todo' as const, label: 'Poubelles', familyId: FAMILY },
      { kind: 'reminder' as const, label: 'Piscine', familyId: FAMILY },
    ];
    // Her setting (French) wins over the phone's language.
    expect(bundle?.text(device, items)).toEqual({ title: '1 tâche et 1 activité', body: 'Poubelles, Piscine' });
    bundle?.onSummary?.(device, items);
    expect(track).toHaveBeenCalledWith('notification_summary_sent', { todos: 1, plans: 1 });

    // The queue is empty after a flush.
    expect(await outbox.flush()).toBeNull();
    expect(sendMany).toHaveBeenCalledTimes(1);
  });
});
