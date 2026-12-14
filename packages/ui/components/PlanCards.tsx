import type { ReactNode } from 'react';
import { View } from 'react-native';
import { cn } from '../cn';
import type { IconName } from './Icon';
import { IconTile } from './IconTile';
import { Text } from './Text';

export type PlanStatusTone = 'honey' | 'sage' | 'warn';

const statusTones = {
  honey: { fill: 'bg-honey', text: 'ink' },
  sage: { fill: 'bg-sage', text: 'olive-deep' },
  warn: { fill: 'bg-warn-soft', text: 'warn' },
} as const;

export interface PlanStatusCardProps {
  /** honey: free time; sage: subscribed or a free plan; warn: the free period ended, or a failed renewal. */
  tone: PlanStatusTone;
  title: string;
  body?: string;
  /** Free time: how much is left (0–1) and its words, "12 days left". The bar is drawn only; the words say it. */
  progress?: { value: number; label: string };
}

/**
 * The family's plan in one card, first on the Plan page (PlanCards README, spec 102): radius 22,
 * padding 16 18, title 20/900 over the body 15/700, both in the tone's text colour; in free time a
 * bar 8 tall (ink on 12 % ink) and "12 days left" 13/800.
 */
export function PlanStatusCard({ tone, title, body, progress }: PlanStatusCardProps) {
  const t = statusTones[tone];
  return (
    <View testID={`plan-status-${tone}`} className={cn('gap-6 rounded-xl px-18 py-16', t.fill)}>
      <Text size={20} weight="900" color={t.text} role="heading" aria-level={2}>
        {title}
      </Text>
      {body ? (
        <Text size={15} weight="700" color={t.text}>
          {body}
        </Text>
      ) : null}
      {progress ? (
        <>
          <View aria-hidden className="mt-6 h-8 overflow-hidden rounded-[4px]">
            <View className="absolute inset-0 bg-ink opacity-[0.12]" />
            <View className="h-full rounded-[4px] bg-ink" style={{ width: `${Math.min(1, Math.max(0, progress.value)) * 100}%` }} />
          </View>
          <Text size={13} weight="800" color={t.text}>
            {progress.label}
          </Text>
        </>
      ) : null}
    </View>
  );
}

export interface PriceCardProps {
  /** The App Store's price ("$2.99"); null while it loads, when `loadingLabel` shows in its place. */
  price: string | null;
  /** "per month for the whole family". */
  perMonth: string;
  loadingLabel: string;
  benefits: readonly { icon: IconName; text: string }[];
  /** Subscribe, the note under it and Restore purchases (or the web's card). */
  children?: ReactNode;
}

/**
 * The subscription's price and what it gives (PlanCards README, spec 102): white, radius 28, padding
 * 22 20, 16 apart. The price 40/900 beside "per month for the whole family" 16/700 muted, then the
 * benefits (32 sage tiles, 16/700, 40 tall rows), then the actions.
 */
export function PriceCard({ price, perMonth, loadingLabel, benefits, children }: PriceCardProps) {
  return (
    <View testID="price-card" className="gap-16 rounded-2xl bg-surface-card px-20 py-[22px]">
      <View aria-live="polite" className="flex-row flex-wrap items-baseline gap-8">
        {price ? (
          <>
            <Text size={40} weight="900" style={{ letterSpacing: -1 }}>
              {price}
            </Text>
            <Text size={16} weight="700" color="ink-muted">
              {perMonth}
            </Text>
          </>
        ) : (
          <Text size={16} weight="700" color="ink-muted">
            {loadingLabel}
          </Text>
        )}
      </View>
      <View role="list" className="gap-6">
        {benefits.map((b) => (
          <View key={b.text} role="listitem" className="min-h-[40px] flex-row items-center gap-12">
            <IconTile icon={b.icon} size="xs" tone="sage" />
            <Text size={16} weight="700" className="min-w-0 flex-1">
              {b.text}
            </Text>
          </View>
        ))}
      </View>
      {children}
    </View>
  );
}
