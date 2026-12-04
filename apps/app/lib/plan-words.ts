import { calendarWords } from '@cocon/calendar';
import type { MyPlan } from '@cocon/schemas';
import { strings } from '../strings';

// Spec 095: how the plan reads (dates, the Menu row), shared by its screens and banners.

/** "January 3" (en), "3 janvier" (fr), "3 de enero" (es); with the year when it isn't this year's, or `withYear`. */
export function planDate(iso: string, now = new Date(), withYear = false): string {
  const at = new Date(iso);
  const day = calendarWords.monthDay(calendarWords.months[at.getMonth()] ?? '', at.getDate());
  return at.getFullYear() === now.getFullYear() && !withYear ? day : `${day} ${at.getFullYear()}`;
}

/** The live subscription paid by the person looking, if any. */
export const mySubscription = (plan: MyPlan | undefined) => plan?.subscriptions.find((s) => s.mine) ?? null;

/** Menu › Plan's detail line (spec 095 FR-011), warn once the free period ended. */
export function planDetail(plan: MyPlan, now = new Date()): { text: string; tone?: 'warn' } {
  const m = strings.menu;
  switch (plan.state) {
    case 'free':
      return { text: m.planFree(planDate(plan.free_until, now)) };
    case 'subscribed':
      return { text: m.planSubscribed };
    case 'complimentary':
      return { text: m.planComplimentary };
    case 'read_only':
      return { text: m.planReadOnly, tone: 'warn' };
  }
}
