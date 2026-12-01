import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View, type HostInstance } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { BottomSheet, Button, Icon, Link, Logo, QuestionProgress, Text, cn, theme, useLayoutTier } from '@cocon/ui';
import { LanguageChoices, type LanguageSettingsProps } from '../settings/LanguageSettings';
import { JOIN_STEPS } from '../../lib/onboarding';
import { strings } from '../../strings';

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const t = strings.onboarding;

/**
 * Going back from the step bar (Gabriel, 2026-11-30): the onboarding layout says the path's first
 * step that can be opened again (a joiner's code step can't) and opens one. Absent in tests.
 */
export const OnboardingNav = createContext<{ first: number; go: (index: number) => void } | null>(null);

/**
 * What the step panel shows beyond the step itself (spec 089 FR-004): the family being joined and
 * the language button. Given by the onboarding layout; absent in tests (no language button).
 */
export const OnboardingPanel = createContext<{ join: boolean; familyName: string | null; languageName: string; language: Omit<LanguageSettingsProps, 'onBack'> } | null>(null);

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
 * From 600 wide the same in a centred 560 column, title 32; from 960 the step panel on the left and
 * the step on the right, buttons under the content (spec 089).
 */
export function OnboardingFrame(props: OnboardingFrameProps) {
  const { tier } = useLayoutTier();
  if (tier === 'expanded') return <WideFrame {...props} />;
  return <PhoneFrame {...props} medium={tier === 'medium'} />;
}

function overlineFor({ noOverline = false, overline, position }: OnboardingFrameProps) {
  return noOverline ? undefined : (overline ?? (position ? t.step(position.n, position.of) : undefined));
}

function PhoneFrame(props: OnboardingFrameProps & { medium: boolean }) {
  const { position, onBack, onSkip, title, lead, children, main, secondary, note, medium } = props;
  // Outside a SafeAreaProvider (tests): no insets.
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const nav = useContext(OnboardingNav);
  const over = overlineFor(props);
  // Medium (FR-003): the phone layout in a centred column, max 560, 64 top and 40 at the sides.
  const gutter = medium ? '' : 'px-20';
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 items-center bg-surface-page" style={medium ? { paddingHorizontal: theme.layout.onboardingEdge } : undefined}>
      <View testID="onboarding-column" className="w-full flex-1" style={medium ? { maxWidth: theme.layout.phoneMax } : undefined}>
        {/* The steps stay at the top while the content scrolls; a step already reached can be tapped. */}
        <View className={cn('min-h-control-md flex-row items-center gap-12 bg-surface-page pb-8', gutter)} style={{ paddingTop: insets.top + (medium ? 64 : 16) }}>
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
        <ScrollView className="flex-1" keyboardShouldPersistTaps="handled" contentContainerClassName={cn('gap-16 pb-16 pt-8', gutter)}>
          <View className="gap-8">
            {over ? (
              <Text size={13} weight="900" color="ink-muted" uppercase>
                {over}
              </Text>
            ) : null}
            <Text variant={medium ? 'displayXl' : 'displayLg'} role="heading" aria-level={1}>
              {title}
            </Text>
            {lead ? (
              <Text size={medium ? 17 : 16} weight="600" color="ink-muted">
                {lead}
              </Text>
            ) : null}
          </View>
          {children}
        </ScrollView>
        <View className={cn('gap-4 pt-8', gutter)} style={{ paddingBottom: insets.bottom + (medium ? theme.layout.onboardingEdge : 28) }}>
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
      </View>
    </KeyboardAvoidingView>
  );
}

/**
 * Expanded (FR-004, OC-Onboarding-Wide-*): the step panel (380, `surface-soft`) stays put on the left;
 * the right panel scrolls, with the step in a centred column of the same width on every step
 * (Gabriel, 2026-12-01), Skip beside the overline, title 32, and the buttons under the content,
 * left-aligned: Back as on the phone, then the main button (at least 240), then the text button.
 */
function WideFrame(props: OnboardingFrameProps) {
  const { position, onBack, onSkip, title, lead, children, main, secondary, note } = props;
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const over = overlineFor(props);
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 flex-row bg-surface-page">
      {position ? <StepPanel position={position} /> : null}
      <ScrollView
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="items-center"
        contentContainerStyle={{ paddingHorizontal: theme.layout.onboardingStepPad, paddingTop: insets.top + theme.layout.onboardingEdge, paddingBottom: insets.bottom + theme.layout.onboardingEdge }}
      >
        {/* One width on every step, whatever its content, narrower only when the window is. */}
        <View testID="onboarding-column" className="gap-20" style={{ width: '100%', maxWidth: theme.layout.onboardingWide }}>
          <View className="gap-8">
            {/* Always the height of Skip's tap area, so the title sits at the same place on every step. */}
            {over || onSkip ? (
              <View testID="onboarding-overline" className="h-touch-min flex-row items-center gap-12">
                {over ? (
                  <Text size={13} weight="900" color="ink-muted" uppercase>
                    {over}
                  </Text>
                ) : null}
                {onSkip ? <Link label={t.skip} onPress={onSkip} /> : null}
              </View>
            ) : null}
            <Text variant="displayXl" role="heading" aria-level={1}>
              {title}
            </Text>
            {lead ? (
              <Text size={17} weight="600" color="ink-muted">
                {lead}
              </Text>
            ) : null}
          </View>
          {children}
          <View className="mt-8 flex-row flex-wrap items-center gap-10">
            {onBack ? <Button label={t.back} variant="soft" onPress={onBack} /> : null}
            <View style={{ minWidth: theme.layout.onboardingButton }}>
              <Button label={main.label} variant="ink" block icon={main.icon} busy={main.busy} busyLabel={t.saving} inactive={main.inactive} onPress={main.onPress} />
            </View>
            {secondary ? <Link label={secondary.label} className="ml-10" onPress={secondary.onPress} /> : null}
          </View>
          {note ? (
            <Text size={15} weight="700" color="ink-muted">
              {note}
            </Text>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/**
 * The step panel (FR-004): wordmark, the path's title and lead, its steps in order (done: olive disc
 * with a tick; current: honey with its number, `aria-current="step"`; upcoming: white), and the
 * language button at the bottom. It replaces the progress bar; a step already reached opens again.
 */
function StepPanel({ position }: { position: { n: number; of: number } }) {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const nav = useContext(OnboardingNav);
  const panel = useContext(OnboardingPanel);
  const p = t.panel;
  // The layout says the path; without it (tests of one step), the count does (6 to create, 4 to join).
  const join = panel ? panel.join : position.of === JOIN_STEPS.length;
  const labels = join ? p.joinSteps : p.createSteps;
  const pathTitle = join ? (panel?.familyName ? p.joinTitle(panel.familyName) : p.joinAnyTitle) : p.createTitle;
  return (
    // Scrolls on its own when the window is shorter than the step list (it doesn't move with the step).
    <ScrollView
      testID="onboarding-step-panel"
      className="flex-grow-0 bg-surface-soft"
      style={{ width: theme.layout.onboardingPanel }}
      contentContainerClassName="flex-grow gap-28"
      contentContainerStyle={{ paddingHorizontal: theme.layout.onboardingPanelPad, paddingTop: insets.top + theme.layout.onboardingEdge, paddingBottom: insets.bottom + theme.layout.onboardingEdge }}
    >
      <View className="flex-row items-center gap-8">
        <View aria-hidden>
          <Logo size={28} />
        </View>
        <Text size={18} weight="900">
          {t.welcome.brand}
        </Text>
      </View>
      <View className="gap-6">
        <Text size={22} weight="900">
          {pathTitle}
        </Text>
        <Text size={15} weight="600" color="ink-muted">
          {join ? p.joinLead : p.createLead}
        </Text>
      </View>
      <View role="list" aria-label={p.steps} className="gap-6">
        {labels.slice(0, position.of).map((label, i) => {
          const state = i < position.n - 1 ? 'done' : i === position.n - 1 ? 'current' : 'upcoming';
          const open = state === 'done' && nav && i >= nav.first ? () => nav.go(i) : undefined;
          const row = (
            <>
              <View
                aria-hidden
                className={cn(
                  'h-[32px] w-[32px] items-center justify-center rounded-full',
                  state === 'done' ? 'bg-olive' : state === 'current' ? 'bg-honey' : 'bg-surface-card',
                )}
              >
                {state === 'done' ? (
                  <Icon name="check" size={18} color="onOlive" />
                ) : (
                  <Text size={15} weight="900" color={state === 'current' ? 'ink' : 'ink-muted'}>
                    {String(i + 1)}
                  </Text>
                )}
              </View>
              <Text size={state === 'current' ? 17 : 16} weight={state === 'current' ? '900' : '700'} color={state === 'upcoming' ? 'ink-muted' : 'ink'}>
                {label}
              </Text>
            </>
          );
          return (
            <View key={label} role="listitem" aria-current={state === 'current' ? 'step' : undefined}>
              {open ? (
                <Pressable role="button" aria-label={`${p.done(label)}. ${t.goToStep(i + 1, position.of)}`} onPress={open} className="min-h-touch-min flex-row items-center gap-12">
                  {row}
                </Pressable>
              ) : (
                <View aria-label={state === 'done' ? p.done(label) : undefined} className="min-h-touch-min flex-row items-center gap-12">
                  {row}
                </View>
              )}
            </View>
          );
        })}
      </View>
      <View className="flex-1" />
      {panel ? <LanguageButton languageName={panel.languageName} language={panel.language} /> : null}
    </ScrollView>
  );
}

/** The language button at the bottom of the step panel: Menu › Language's choices, as on Welcome. */
function LanguageButton({ languageName, language }: { languageName: string; language: Omit<LanguageSettingsProps, 'onBack'> }) {
  const anchor = useRef<HostInstance>(null);
  const [choosing, setChoosing] = useState(false);
  return (
    <>
      <Pressable
        ref={anchor}
        role="button"
        aria-label={t.welcome.language(languageName)}
        aria-haspopup
        aria-expanded={choosing}
        onPress={() => setChoosing(true)}
        className="h-control-md justify-center self-start rounded-pill bg-surface-card px-14 active:bg-surface-card-pressed"
      >
        <Text size={15} weight="800">
          {languageName}
        </Text>
      </Pressable>
      {choosing ? (
        <BottomSheet visible kind="menu" anchorRef={anchor} onClose={() => setChoosing(false)} title={strings.settings.language.title} closeLabel={t.settings.close}>
          <LanguageChoices
            {...language}
            onChoose={(setting) => {
              language.onChoose(setting);
              setChoosing(false);
            }}
          />
        </BottomSheet>
      ) : null}
    </>
  );
}
