import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View, type HostInstance, type ScrollViewInstance } from 'react-native';
import { announce, BottomSheet, Button, Callout, CookLayout, CookProgress, CookSection, CookStepList, CookTimerCard, cookStepHeight, ListGroup, ListRow, PhotoViewer, PushedScreen, StepPhoto, StepText, Text, useLayoutTier, useReduceMotion, useSheetPresentation, type TopBarConfig } from '@cocon/ui';
import { MAX_TRACKED_STEPS, type Tracker } from '@cocon/schemas';
import { strings } from '../../strings';
import type { RecipeDetail } from '../../lib/recipe';
import { readChoices, startingChoices, writeChoices, type ChoiceStorage, type RecipeChoices } from '../../lib/recipe-choices';
import { cookServings, defaultCooking, formatOf, recipeView, servingsMax, servingsText, type CookingSettings } from '../../lib/recipe-view';
import { startIndex, stepEditTarget } from '../../lib/cooking';
import { useCookAwake } from '../../lib/keep-awake';
import { AppTimerPill, useHasTimers } from '../timers/AppTimerPill';
import { TimerList, useSeenDone } from '../timers/TimerList';
import { useTimers } from '../../lib/timer-store';
import { clock, remaining, type Timer } from '../../lib/timers';
import { useStepTimerControl, type StepTimerInput } from '../recipes/step-timer';
import { MoreOptions } from '../recipes/MoreOptions';
import { ScaledByLine, ServingsStepper, scaledName, useServings } from '../recipes/Servings';
import { useStepScroll } from './use-step-scroll';
import { CookTimersPanel } from './CookTimersPanel';
import { useVisitUnits } from '../../lib/visit-units';

const c = strings.cook;
const p = strings.recipePage;

export interface CookScreenProps {
  /** `undefined` while loading, `null` when there's no such recipe. */
  recipe: RecipeDetail | null | undefined;
  /** The load failed and nothing is cached. */
  failed?: boolean;
  onRetry?: () => void;
  /** Whose servings and variants to cook with (the recipe page's, on this device). */
  userId: string;
  storage: ChoiceStorage;
  tracker: Tracker;
  /** Open at this step (a step timer's "Go to step", 032-later L19); unknown ids open at step 1. */
  stepId?: string;
  /** ✕ (and Back on step 1) close cooking mode and return to the recipe; the cook stays in progress (spec 051 FR-002). */
  onClose: () => void;
  /**
   * Spec 051: the cook being resumed: it opens at its step (unless `stepId` says another) with its
   * servings and version. Null for a new cook, which starts from this device's choices.
   */
  session?: { current_step: number; servings: number; variant_id: string | null } | null;
  /** The step on screen (from 0), each time it changes: the route saves it to the cook. */
  onStep?: (index: number) => void;
  /** Servings or version changed while cooking: the route saves them to the cook. */
  onCookChoices?: (choices: { servings: number; variant_id: string | null }) => void;
  /** "Done cooking" on the last step (FR-005). */
  onDone: () => void;
  /** The TimerPill opens the Timers screen. */
  onOpenTimers: () => void;
  /** The options sheet's Scale by an ingredient and Unit converter (spec 013). */
  onScaleByIngredient: () => void;
  onConvert: () => void;
  /**
   * Those two in the options sheet's place (BottomSheet README › Sheet to sheet): the sheet for
   * `page`, which closes the options with `close`. Without it, the two above open their own sheets.
   */
  optionsPage?: (page: OptionsPage, close: () => void) => ReactNode;
  /** The options sheet's "Edit step {n}": the recipe form at that step, or the variant that makes it. */
  onEditStep: (target: { step: string } | { variant: string }) => void;
  /** Changes when the screen is shown again, so choices a sheet saved are read back. */
  visit?: number;
  /** The recipe's settings in force (spec 027): units, kitchen scale, thermometer checks and "Keep screen on". */
  cooking?: CookingSettings;
  /** Signed links of the steps' photos, by path (spec 066 FR-004). */
  photoUrls?: Readonly<Record<string, string>>;
  now?: () => number;
}

/** Cooking mode (spec 012, design/ui/OC-Cook.md): one scrolling column of steps, Back and Next. */
export function CookScreen(props: CookScreenProps) {
  const { recipe, failed, onRetry, onClose } = props;
  // Loading and Couldn't load have no cooking header: the TopBar gives them the same round ✕ (spec 050).
  const bar: TopBarConfig = { back: { label: c.exitA11y, onPress: onClose, icon: 'close' } };

  if (recipe === undefined && !failed) return <CookLoading bar={bar} />;
  // A recipe deleted while open can't be cooked from (OC-Cook › Couldn't load).
  if (!recipe || recipe.deleted_at) {
    return (
      <PushedScreen topBar={bar}>
        <Text variant="titleLg" role="heading" aria-level={1}>
          {p.loadFailedTitle}
        </Text>
        <Text color="ink-muted">{p.loadFailedBody}</Text>
        {onRetry && !recipe ? <Button label={p.retry} variant="soft" onPress={onRetry} /> : null}
      </PushedScreen>
    );
  }
  return <WithChoices {...props} recipe={recipe} bar={bar} />;
}

function CookLoading({ bar }: { bar: TopBarConfig }) {
  return (
    <PushedScreen topBar={bar}>
      <View role="progressbar" aria-label={c.loading} className="gap-12">
        <View className="h-8 rounded-xs bg-surface-soft" />
        <View className="h-28 w-2/3 rounded-xs bg-surface-soft" />
        {[0, 1, 2].map((n) => (
          <View key={n} className="h-control-md rounded-md bg-surface-soft" />
        ))}
      </View>
    </PushedScreen>
  );
}

export type OptionsPage = 'scale' | 'convert';

type LoadedProps = CookScreenProps & { recipe: RecipeDetail; bar: TopBarConfig };

/** The recipe page's current servings and variants on this device (spec 008 FR-006), then the steps. */
function WithChoices(props: LoadedProps) {
  const { recipe, storage, userId, bar, visit = 0, session, onCookChoices } = props;
  const [choices, setChoices] = useState<RecipeChoices | null>(null);
  // A resumed cook keeps its servings and version (spec 051 US1.3), once; later changes are the cook's own.
  const resumed = useRef(false);
  useEffect(() => {
    let live = true;
    void readChoices(storage, userId, recipe.id).then((stored) => {
      if (!live) return;
      const start = startingChoices(stored, recipe, servingsMax(recipe.serves));
      if (session && !resumed.current) {
        resumed.current = true;
        const version = recipe.variants.some((v) => v.id === session.variant_id && v.kind === 'version') ? session.variant_id : null;
        // This device's own choices hold when they're what the cook is at: a scale by an ingredient
        // or 7½ servings is kept, not rounded away.
        if (start.version === version && cookServings(recipe, start) === session.servings) {
          setChoices(start);
          return;
        }
        const next = { ...start, servings: Math.min(session.servings, servingsMax(recipe.serves)), version, scaledBy: null };
        setChoices(next);
        void writeChoices(storage, userId, recipe.id, next);
        return;
      }
      setChoices(start);
    });
    return () => {
      live = false;
    };
    // The recipe page set these, or a sheet opened from the options; a live edit to the recipe re-validates them below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storage, userId, recipe.id, visit]);

  // A variant deleted while cooking no longer counts.
  const current = useMemo(() => (choices ? startingChoices(choices, recipe, servingsMax(recipe.serves)) : null), [choices, recipe]);
  // Servings or version changed here (the stepper, the scale sheet, a variant): the cook follows.
  // The first ones are what it started or resumed with.
  const cookAt = current ? { servings: cookServings(recipe, current), variant_id: current.version } : null;
  const cookKey = cookAt ? `${cookAt.servings}:${cookAt.variant_id}` : null;
  const savedAt = useRef<string | null>(null);
  useEffect(() => {
    if (!cookKey || !cookAt) return;
    const first = savedAt.current === null;
    if (cookKey === savedAt.current) return;
    savedAt.current = cookKey;
    if (!first) onCookChoices?.(cookAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cookKey]);
  if (!current) return <CookLoading bar={bar} />;
  const update = (next: RecipeChoices) => {
    setChoices(next);
    void writeChoices(storage, userId, recipe.id, next);
  };
  return <Cooking {...props} choices={current} onChoices={update} />;
}

function Cooking({
  recipe,
  choices,
  onChoices,
  tracker,
  stepId,
  onClose,
  onOpenTimers,
  onScaleByIngredient,
  onConvert,
  optionsPage,
  onEditStep,
  session,
  onStep,
  onDone,
  cooking: settingsInForce = defaultCooking,
  photoUrls = {},
  now = Date.now,
}: LoadedProps & { choices: RecipeChoices; onChoices: (next: RecipeChoices) => void }) {
  // The recipe page's units, kitchen scale and scale by an ingredient too (013, 032-later L22).
  // Spec 051: the units picked on this visit (here or on the recipe page under it).
  const [visitUnits, setVisitUnits] = useVisitUnits(recipe.id);
  const cooking = useMemo(() => (visitUnits ? { ...settingsInForce, system: visitUnits } : settingsInForce), [settingsInForce, visitUnits]);
  const view = useMemo(() => recipeView(recipe, choices, choices, formatOf(choices, cooking), cooking), [recipe, choices, cooking]);
  const steps = view.steps;
  const count = steps.length;
  // Events cap step counts (variants can add steps on top of a recipe's 100).
  const sent = (n: number) => Math.min(n, MAX_TRACKED_STEPS);
  // "Keep screen on" is a recipe setting (spec 027: Menu › Recipes, or the recipe's own), not an option here.
  useCookAwake(cooking.keepAwake);
  // The Scaling section: the recipe page's stepper and "Scaled by … · Reset" (spec 008, 013).
  const max = servingsMax(recipe.serves);
  const changeServings = useServings({ current: choices, shown: view.servings, max, tracker, update: onChoices });
  const scaled = view.scaledBy ? scaledName(view.scaledBy.name) : null;
  const [optionsOpen, setOptionsOpen] = useState(false);
  // The page in the options' place, and what opens once they've gone (sheet to sheet).
  const [optionsAt, setOptionsAt] = useState<OptionsPage | null>(null);
  const [afterOptions, setAfterOptions] = useState<(() => void) | null>(null);
  // Settings is a menu (a popover from 600, its button honey while open); Timers a flow (spec 065).
  const optionsAs = useSheetPresentation('menu');
  const timersAs = useSheetPresentation('flow');
  const optionsButton = useRef<HostInstance>(null);
  // Spec 062: every timer and the quick ones, without leaving the steps.
  const [timersOpen, setTimersOpen] = useState(false);
  const timersButton = useRef<HostInstance>(null);
  const { timers, now: timersNow } = useTimers();
  useSeenDone(timersOpen);
  const hasPill = useHasTimers();
  // Spec 066: steps → + the timers panel from 600 → + the step list from 960.
  const { tier, width, height } = useLayoutTier();
  const wide = tier !== 'compact';
  const expanded = tier === 'expanded';
  // The Timers sheet is the phone's: from 600 the panel shows them.
  if (wide && timersOpen) setTimersOpen(false);
  // Spec 066 FR-004: the step photo shown full screen, and the thumbnail to give focus back to.
  const [viewing, setViewing] = useState<{ uri: string; label: string } | null>(null);
  const photoButtons = useRef<Record<string, HostInstance | null>>({});
  const photoReturn = useRef<HostInstance | null>(null);

  const scroller = useRef<ScrollViewInstance>(null);
  // Reduce Motion: steps jump instead of gliding (spec 030 FR-004).
  const reduceMotion = useReduceMotion();
  const scrollTo = useCallback((y: number, animated: boolean) => scroller.current?.scrollTo({ y, animated: animated && !reduceMotion }), [reduceMotion]);
  const [initial] = useState(() => (stepId || !session ? startIndex(steps.map((s) => s.id), stepId) : Math.min(session.current_step, Math.max(count - 1, 0))));
  const { current, onStepLayout, onViewport, onScroll, jump: scrollToStep, snaps, tall, hold } = useStepScroll(count, initial, scrollTo);
  // FR-008: a new window size moves the steps; stay on the one that was current.
  const size = useRef({ width, height });
  useEffect(() => {
    if (size.current.width === width && size.current.height === height) return;
    size.current = { width, height };
    hold();
  }, [width, height, hold]);
  // Next, Back and the segments say where they landed: the scroll alone is silent (spec 030).
  const jump = (i: number) => {
    scrollToStep(i);
    const to = Math.min(Math.max(i, 0), count - 1);
    announce(c.stepAnnouncement(to + 1, count, steps[to]?.name ?? null));
  };

  // Once per visit; `minutes` counts from here.
  const startedAt = useRef<number | null>(null);
  useEffect(() => {
    if (startedAt.current !== null || count === 0) return;
    startedAt.current = now();
    tracker.track('cooking_started', { step_count: sent(count) });
  }, [count, now, tracker]);

  const at = Math.min(current, Math.max(count - 1, 0));
  const last = at === count - 1;
  // A step picked from the bars or the step list (spec 066); Next and Back aren't jumps.
  const pick = (source: 'bars' | 'step_list') => (i: number) => {
    if (i !== at) tracker.track('cook_step_jump', { source, from: sent(at + 1), to: sent(i + 1) });
    jump(i);
  };
  // FR-002: the route saves the step to the cook.
  useEffect(() => {
    if (count > 0) onStep?.(at);
  }, [at, count, onStep]);

  // Closes once, whatever re-renders meanwhile. Leaving any other way (the system or browser back)
  // still counts as exiting, at the step it was on.
  const closed = useRef(false);
  const exitedAt = useRef({ at, count });
  useEffect(() => {
    exitedAt.current = { at, count };
  }, [at, count]);
  const close = useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    onClose();
  }, [onClose]);
  useEffect(
    () => () => {
      const { at: step, count: total } = exitedAt.current;
      if (!closed.current && total > 0) tracker.track('cooking_exited', { at_step: Math.min(step + 1, MAX_TRACKED_STEPS), step_count: Math.min(total, MAX_TRACKED_STEPS) });
    },
    [tracker],
  );

  // Nothing to cook: straight back to the recipe.
  useEffect(() => {
    if (count === 0) close();
  }, [count, close]);
  if (count === 0) return null;

  const exit = () => {
    if (closed.current) return;
    tracker.track('cooking_exited', { at_step: sent(at + 1), step_count: sent(count) });
    close();
  };
  // "Done cooking" logs the cook and shows the Done toast (spec 051 FR-005; decision 21).
  const next = () => {
    if (!last) return jump(at + 1);
    if (closed.current) return;
    closed.current = true;
    onDone();
  };

  // In the Timers sheet, a timer of this recipe's steps goes to its step here (as Timers' "Go to step").
  const goToStep = (t: Timer) => {
    const index = t.recipeId === recipe.id ? steps.findIndex((step) => step.id === t.stepId) : -1;
    if (index < 0) return undefined;
    const ts = strings.timersScreen;
    return {
      label: ts.goToStep,
      a11y: ts.goToStepA11y(t.label),
      onPress: () => {
        setTimersOpen(false);
        jump(index);
      },
    };
  };

  // The step list's times (spec 066 FR-003): what's left of a started step timer, else its full length.
  const started: Record<string, Timer> = {};
  for (const t of timers) {
    if (t.recipeId === recipe.id && t.stepId && t.state !== 'done') started[t.stepId] = t;
  }
  const stepTime = (step: (typeof steps)[number]) => {
    const t = started[step.id];
    if (t) return { time: clock(remaining(t, timersNow)), running: t.state === 'running' };
    return { time: step.timer ? clock(step.timer.seconds) : null, running: false };
  };
  // "Serves 6 · Classic" from 600; the version only when the recipe has some.
  const versionName = recipe.variants.some((v) => v.kind === 'version') ? (recipe.variants.find((v) => v.id === choices.version)?.name ?? recipe.base_name ?? p.classic) : null;
  // FR-004: a small square beside the step's title, only when it has a photo.
  const photoFor = (step: (typeof steps)[number], i: number) => {
    const uri = step.photoPath ? photoUrls[step.photoPath] : undefined;
    if (!uri) return undefined;
    return (
      <StepPhoto
        ref={(el) => {
          photoButtons.current[step.id] = el;
        }}
        source={{ uri }}
        size={wide ? 96 : 72}
        label={c.stepPhoto(step.name, i + 1)}
        onPress={() => {
          photoReturn.current = photoButtons.current[step.id] ?? null;
          setViewing({ uri, label: c.photoOf(step.name, i + 1) });
        }}
      />
    );
  };

  // The options' sheets take the options' place in the same sheet, with a way back to them (sheet
  // to sheet). Without pages, the options close first and the sheet opens once they've gone.
  const closeOptions = () => {
    setOptionsOpen(false);
    setOptionsAt(null);
  };
  const openSheet = (page: OptionsPage, open: () => void) => () => {
    if (optionsPage) return setOptionsAt(page);
    setAfterOptions(() => open);
    closeOptions();
  };

  return (
    <>
    <CookLayout
      exitLabel={c.exitA11y}
      onExit={exit}
      title={recipe.name}
      subtitle={c.servesLine(servingsText(view.servings), versionName)}
      pill={hasPill ? <AppTimerPill onOpen={onOpenTimers} tracker={tracker} /> : null}
      panel={wide ? <CookTimersPanel linkFor={goToStep} /> : null}
      stepList={
        expanded ? (
          <CookStepList
            title={c.allSteps}
            position={c.stepPosition(at + 1, count)}
            current={at}
            onSelect={pick('step_list')}
            numbered={c.unnamedStep}
            steps={steps.map((step, i) => {
              const { time, running } = stepTime(step);
              return { name: step.name, time, running, label: c.stepRow(i + 1, step.name, time) };
            })}
          />
        ) : null
      }
      optionsLabel={c.options}
      onOptions={() => setOptionsOpen(true)}
      optionsRef={optionsButton}
      optionsExpanded={optionsOpen && optionsAs === 'popover'}
      timersLabel={c.timers}
      onTimers={() => {
        tracker.track('cook_timers_opened', { timer_count: Math.min(timers.length, 100), presentation: timersAs });
        setTimersOpen(true);
      }}
      timersRef={timersButton}
      // Beside the step list, its heading says where you are ("All steps · 3 of 6"): no step bar.
      progress={
        expanded ? undefined : (
          <CookProgress
            count={count}
            current={at}
            onSelect={pick('bars')}
            stepLabel={c.stepOf(at + 1, count)}
            hint={c.hint(servingsText(view.servings))}
            segmentLabel={(i) => c.segment(i + 1, steps[i]?.name ?? null)}
          />
        )
      }
      endLabel={c.bonAppetit}
      // Back always reads "Back" (spec 051); on the first step it leaves, as ✕ does, and the cook stays in progress.
      backLabel={c.back}
      backExits={false}
      onBack={() => (at > 0 ? jump(at - 1) : exit())}
      nextLabel={last ? c.doneCooking : c.next}
      nextFinishes={false}
      onNext={next}
      scrollRef={scroller}
      onScroll={(e) => onScroll(e.nativeEvent.contentOffset.y, e.nativeEvent.layoutMeasurement.height)}
      onViewportLayout={onViewport}
      snapOffsets={snaps}
    >
      {steps.map((step, i) => (
        <CookSection
          key={step.id}
          testID={`cook-step-${i}`}
          title={step.name ?? undefined}
          photo={photoFor(step, i)}
          current={i === at}
          minHeight={cookStepHeight(tier, height)}
          onLayout={(e) => onStepLayout(i, e.nativeEvent.layout.y, e.nativeEvent.layout.height)}
          snapEnd={tall[i]}
        >
          <StepText parts={step.parts} cook />
          {step.timer ? <CookTimer stepId={step.id} index={i} recipeId={recipe.id} recipeName={recipe.name} timer={step.timer} tracker={tracker} /> : null}
          {step.tempCheck ? <Callout variant="temp" label={p.steps.tempLabel} text={step.tempCheck} cook /> : null}
          {step.tip ? <Callout variant="tip" label={p.steps.tipLabel} text={step.tip} cook /> : null}
        </CookSection>
      ))}
    </CookLayout>
    <PhotoViewer source={viewing ? { uri: viewing.uri } : null} label={viewing?.label ?? ''} closeLabel={c.closePhoto} onClose={() => setViewing(null)} returnFocusRef={photoReturn} />
    <BottomSheet visible={timersOpen} returnFocusRef={timersButton} onClose={() => setTimersOpen(false)} title={c.timers} closeLabel={c.closeTimers}>
      <TimerList linkFor={goToStep} />
    </BottomSheet>
    {/* Mounted only while open (a closed react-native-web Modal can still catch taps). */}
    <BottomSheet
      visible={optionsOpen}
      kind="menu"
      returnFocusRef={optionsButton}
      onClose={closeOptions}
      onDismissed={() => {
        afterOptions?.();
        setAfterOptions(null);
      }}
      page={optionsAt && optionsPage ? { key: optionsAt, back: { label: strings.sheets.back, onPress: () => setOptionsAt(null) }, node: optionsPage(optionsAt, closeOptions) } : undefined}
      title={c.options}
      closeLabel={c.closeOptions}
    >
      <ListGroup inset title={c.scaling}>
        <ListRow flush title={c.servings} trailing={{ kind: 'node', node: <ServingsStepper shown={view.servings} scaled={scaled != null} max={max} onChange={changeServings} /> }} />
        {scaled ? (
          <View className="pb-8">
            <ScaledByLine name={scaled} onReset={() => onChoices({ ...choices, scaledBy: null })} />
          </View>
        ) : null}
        <ListRow flush last title={strings.recipePage.more.scaleByIngredient} trailing={{ kind: 'chevron' }} onPress={openSheet('scale', onScaleByIngredient)} />
      </ListGroup>
      <ListGroup inset title={c.optionsSection}>
        {/* A followed recipe is saved before it's changed (spec 115). */}
        {recipe.followed_from ? null : (
          <ListRow
            flush
            title={c.editStep(at + 1)}
            trailing={{ kind: 'chevron' }}
            onPress={() => {
              const step = steps[at];
              if (!step) return;
              setOptionsOpen(false);
              onEditStep(stepEditTarget(recipe, choices, step.id));
            }}
          />
        )}
        <MoreOptions
          choices={choices}
          settings={cooking}
          tracker={tracker}
          onChange={onChoices}
          onConvert={openSheet('convert', onConvert)}
          onUnits={setVisitUnits}
          presentation={optionsAs}
        />
      </ListGroup>
    </BottomSheet>
    </>
  );
}

const actionLabel = (state: ReturnType<typeof useStepTimerControl>['state']) => ({ idle: c.startTimer, running: c.pause, paused: c.resume, done: c.done })[state];

function CookTimer(props: StepTimerInput) {
  const t = useStepTimerControl(props);
  const copy = strings.recipePage.steps;
  return (
    <CookTimerCard
      label={c.timerLabel(props.timer.label)}
      clock={t.clock}
      actionLabel={actionLabel(t.state)}
      onAction={t.onPress}
      minusLabel={copy.minus}
      plusLabel={copy.plus}
      minusA11y={copy.minusA11y}
      plusA11y={copy.plusA11y}
      onMinus={t.onMinus}
      onPlus={t.onPlus}
    />
  );
}
