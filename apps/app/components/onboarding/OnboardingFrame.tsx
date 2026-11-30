import { createContext, useContext, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { Button, Link, Logo, QuestionProgress, Text } from '@cocon/ui';
import { strings } from '../../strings';

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const t = strings.onboarding;

/**
 * Going back from the step bar (Gabriel, 2026-11-30): the onboarding layout says the path's first
 * step that can be opened again (a joiner's code step can't) and opens one. Absent in tests.
 */
export const OnboardingNav = createContext<{ first: number; go: (index: number) => void } | null>(null);

export interface OnboardingFrameProps {
  /** "Step 3 of 6"; the progress bar and overline are left out without it (Welcome, You're in). */
  position?: { n: number; of: number } | null;
  /** No overline even with a position (Join: OC-Onboarding-JoinCode shows only the bar). */
  noOverline?: boolean;
  /** The overline with "· Optional" (Assistant, Plan), or "Last step · Optional". */
  overline?: string;
  onBack?: () => void;
  onSkip?: () => void;
  title: string;
  lead?: string;
  children?: ReactNode;
  main: { label: string; onPress: () => void; busy?: boolean; inactive?: boolean; icon?: 'plus' | 'share' | 'link' };
  secondary?: { label: string; onPress: () => void };
  /** A line under the main button that isn't an action (Join's "No code? …"). */
  note?: string;
}

/**
 * The frame every onboarding step shares (OC-Onboarding.md › Shared frame): round back button and
 * progress bar, optional Skip; overline, title 28/900 and lead; the step's content scrolls; the main
 * button stays pinned at the bottom with its text button under it. No tab bar, no app header.
 */
export function OnboardingFrame({ position, noOverline = false, overline, onBack, onSkip, title, lead, children, main, secondary, note }: OnboardingFrameProps) {
  // Outside a SafeAreaProvider (tests): no insets.
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const nav = useContext(OnboardingNav);
  const over = noOverline ? undefined : (overline ?? (position ? t.step(position.n, position.of) : undefined));
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-surface-page">
      {/* The steps stay at the top while the content scrolls; a step already reached can be tapped. */}
      <View className="min-h-control-md flex-row items-center gap-12 bg-surface-page px-20 pb-8" style={{ paddingTop: insets.top + 16 }}>
        <View aria-hidden>
          <Logo size={28} />
        </View>
        {position ? (
          <QuestionProgress
            thin
            count={position.of}
            current={position.n - 1}
            label={t.step(position.n, position.of)}
            onSelect={nav ? { go: nav.go, canSelect: (i) => i >= nav.first } : undefined}
            segmentLabel={(i) => t.goToStep(i + 1, position.of)}
          />
        ) : (
          <View className="flex-1" />
        )}
        {onSkip ? <Link label={t.skip} onPress={onSkip} /> : null}
      </View>
      <ScrollView className="flex-1" keyboardShouldPersistTaps="handled" contentContainerClassName="gap-16 px-20 pb-16 pt-8">
        <View className="gap-8">
          {over ? (
            <Text size={13} weight="900" color="ink-muted" uppercase>
              {over}
            </Text>
          ) : null}
          <Text variant="displayLg" role="heading" aria-level={1}>
            {title}
          </Text>
          {lead ? (
            <Text size={16} weight="600" color="ink-muted">
              {lead}
            </Text>
          ) : null}
        </View>
        {children}
      </ScrollView>
      <View className="gap-4 px-20 pt-8" style={{ paddingBottom: insets.bottom + 28 }}>
        <View className="flex-row items-center gap-10">
          {/* Back: the same pill button, sized to its word and quieter, left of the main one. */}
          {onBack ? <Button label={t.back} variant="soft" onPress={onBack} /> : null}
          <View className="flex-1">
            <Button label={main.label} variant="ink" block icon={main.icon} busy={main.busy} busyLabel={t.saving} inactive={main.inactive} onPress={main.onPress} />
          </View>
        </View>
        {secondary ? <Link label={secondary.label} className="self-center" onPress={secondary.onPress} /> : null}
        {note ? (
          <Text size={15} weight="700" color="ink-muted" align="center" className="py-12">
            {note}
          </Text>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}
