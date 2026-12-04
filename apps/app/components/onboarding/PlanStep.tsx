import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { RadioCard, Timeline, useLayoutTier } from '@cocon/ui';
import { FOUNDERS_MAX_FREE_MONTHS, FREE_TRIAL_DAYS, PLAN_PRICE_USD, TRIAL_REMINDER_DAYS_BEFORE, isFounder, type PlanChosen, type PlanTrack } from '@cocon/schemas';
import { useStorePrice } from '../../lib/store-price';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { OnboardingFrame } from './OnboardingFrame';
import { useOnboardingFlow } from './useOnboardingFlow';
import { useOnboardingStep } from './useOnboardingStep';

const t = strings.onboarding.plan;

/**
 * /onboarding/plan (spec 088, create only): how the free month works, and the choice between it and
 * the Founders' circle (spec 080, build plan Q7), offered while places are left. The choice is saved
 * in one call (`choose_plan`); if the circle filled up first, the family gets the free month and the
 * next screen says so.
 */
export function PlanStep() {
  const { session, kind, position, advance, back } = useOnboardingFlow();
  const { state, api, tracker } = session;
  // The App Store's price on the iPhone (what's charged); `PLAN_PRICE_USD` on the web.
  const storePrice = useStorePrice(session.client);
  const complete = useOnboardingStep(tracker, kind, 'plan');
  const toast = useToast();
  const founder = state.status === 'ready' && isFounder(state.family);
  // undefined while reading; null when it couldn't be read (the circle isn't offered then).
  const [places, setPlaces] = useState<number | null | undefined>(undefined);
  // Nothing tapped yet: the family's own track (a founder back on this step), else the free month.
  const [tapped, setTapped] = useState<PlanTrack | null>(null);
  const picked: PlanTrack = tapped ?? (founder ? 'founders' : 'standard');
  const [busy, setBusy] = useState(false);
  // From 960 the timeline reads across and the two choices sit side by side (spec 089 FR-004).
  const wide = useLayoutTier().tier === 'expanded';
  // Saved once: a retry after the next step failed to open only moves on (no second save or events).
  const saved = useRef<PlanChosen | null>(null);

  useEffect(() => {
    let live = true;
    void api.foundersPlacesLeft().then((r) => {
      if (!live) return;
      const left = r.ok ? r.data : null;
      setPlaces(left);
      tracker.track('onboarding_plan_viewed', { spots_left: left });
    });
    return () => {
      live = false;
    };
  }, [api, tracker]);

  if (state.status !== 'ready') return null;
  // US3: no places left, no choice. A family already in (back on this step) keeps seeing it.
  const offered = founder || (places ?? 0) > 0;
  const track: PlanTrack = offered ? picked : 'standard';
  const founders = track === 'founders';
  const spotsLeft = places ?? null;

  async function choose() {
    setBusy(true);
    let data = saved.current;
    if (!data) {
      const chosen = await api.choosePlan(track);
      if (!chosen.ok) {
        setBusy(false);
        toast.show({ text: strings.onboarding.saveFailed, tone: 'warn' });
        return;
      }
      data = saved.current = chosen.data;
      tracker.track('onboarding_plan_chosen', { track: data.track, spots_left: spotsLeft });
      if (track === 'founders' && data.track === 'founders' && !founder && data.places_left !== null) {
        tracker.track('founders_joined', { places_left: data.places_left });
      }
      complete();
    }
    const ok = await advance('plan');
    setBusy(false);
    if (!ok) {
      toast.show({ text: strings.onboarding.saveFailed, tone: 'warn' });
      return;
    }
    // Edge case: someone took the last place first. Said on the next screen (the toast outlives this one).
    if (data.full) {
      tracker.track('founders_join_full', {});
      toast.show({ text: t.full });
    }
  }

  const rows = [
    { title: t.today, line: t.todayLine },
    founders
      ? { title: t.everyTwoWeeks, line: t.surveyLine(FOUNDERS_MAX_FREE_MONTHS) }
      : { title: t.day(FREE_TRIAL_DAYS - TRIAL_REMINDER_DAYS_BEFORE), line: t.reminderLine },
    { title: founders ? t.freeMonthsEnd : t.day(FREE_TRIAL_DAYS), line: t.endLine(storePrice ?? t.price(PLAN_PRICE_USD)) },
  ];

  return (
    <OnboardingFrame
      position={position('plan')}
      onBack={() => back('/onboarding/assistant')}
      title={t.title}
      lead={t.lead}
      main={{ label: founders ? t.joinFounders : t.startStandard, onPress: () => void choose(), busy: busy || places === undefined }}
    >
      <Timeline items={rows} label={t.timeline} row={wide} />
      <View role="radiogroup" aria-label={t.choices} className={wide ? 'flex-row items-stretch gap-10' : 'gap-10'}>
        <View className={wide ? 'min-w-0 flex-1' : undefined}>
        <RadioCard label={t.standard} sub={t.standardSub} size="lg" stacked={wide} selected={track === 'standard'} onPress={() => setTapped('standard')} />
        </View>
        {offered ? (
          <View className={wide ? 'min-w-0 flex-1' : undefined}>
          <RadioCard
            label={t.founders(FOUNDERS_MAX_FREE_MONTHS)}
            tag={founder || places == null ? undefined : t.placesLeft(places)}
            sub={t.foundersSub(FOUNDERS_MAX_FREE_MONTHS)}
            size="lg" stacked={wide}
            selected={founders}
            onPress={() => setTapped('founders')}
          />
          </View>
        ) : null}
      </View>
    </OnboardingFrame>
  );
}
