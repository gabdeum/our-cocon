import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import type { ActivityEntry, Tracker } from '@cocon/schemas';
import { DEFAULT_SLOT_TIMES, viewFor, type SlotTimes } from '@cocon/calendar';
import type { CookSession, GroceryItem, HomeHero, StoredEvent } from '@cocon/data';
import {
  AvatarStack,
  BrandHeader,
  BrandRow,
  Button,
  Card,
  Dialog,
  HOME_CAROUSEL_CARD,
  HomeCard,
  HomeCardFooter,
  HomeCarousel,
  HomeRecipeCard,
  QuickButton,
  TabScreen,
  Text,
  useLayoutTier,
  type AvatarColor,
} from '@cocon/ui';
import { memberInitials } from '@cocon/schemas';
import { ActivityEntries } from '../activity/ActivityEntries';
import { BusySheet } from '../calendar/BusySheet';
import { OfflineBanner } from '../sync/OfflineBanner';
import { combineRows, toBuyCount } from '../../lib/groceries';
import { useCalendarDisplay } from '../../lib/calendar-prefs';
import { eventOccurrence } from '../../lib/event-detail';
import { memberLook, parseOccurrenceKey } from '../../lib/calendar-month';
import { daySentence, firstName, greeting, HOME_ROWS, homeDate, homeRecipeState, layoutTodaysPlans, plansCount } from '../../lib/home';
import { type UndoOutcome } from '../../lib/activity';
import type { AccountMember, Member } from '../../lib/session';
import { strings } from '../../strings';
import { TodaysPlansCard } from './TodaysPlansCard';

const s = strings.home;
const rc = s.recipe;
const a = strings.activity;

/** A cook in progress and what its card shows (spec 051's sessions, spec 096 FR-013). */
export interface HomeCook {
  cook: CookSession;
  name: string;
  photoUri?: string;
  /** "12:40" while a timer for it runs on this phone; else null. */
  timer: string | null;
}

export interface HomeScreenProps {
  me: AccountMember;
  /** Every member, with the app and without, in member order. */
  members: Member[];
  /** Today and "HH:MM" now, in the family's home time zone. */
  today: string;
  now: string;
  /** Now, for "5 min ago". */
  nowDate?: Date;
  slotTimes?: SlotTimes;
  /** Today to today + 13 (`cardWindow`); undefined while loading. */
  events?: StoredEvent[];
  /** Spec 096 FR-008: the My to-dos card (with its own data). */
  todos?: ReactNode;
  /** FR-004: my open to-dos today and late (the To-dos button), and the first one's title (the day sentence). */
  todoCount?: number;
  topTodo?: string | null;
  /** The recipe card's recipe (`loadHomeHero`): null with no recipes; undefined while loading. */
  hero?: HomeHero | null;
  heroPhotoUri?: string;
  /** Recipes being cooked (spec 051), newest first: they replace the latest recipe (FR-013). */
  cooking?: HomeCook[];
  onCookResume?: (cook: CookSession) => void;
  onCookDone?: (cook: CookSession, recipeName: string) => void;
  onCookStop?: (cook: CookSession) => void;
  /** The grocery list, as the Groceries tab reads it. */
  groceries?: GroceryItem[];
  /** The newest entries; the first three show (FR-014). */
  activity: readonly ActivityEntry[];
  onUndo: (entry: ActivityEntry, skipChanged: boolean) => Promise<UndoOutcome>;
  readOnly?: boolean;
  tracker: Tracker;
  /** Under everything: the debug footer. */
  footer?: ReactNode;
  navigate: {
    recipe: (id: string) => void;
    newRecipe: () => void;
    groceries: () => void;
    family: () => void;
    activity: () => void;
    event: (id: string, date: string) => void;
    /** The agenda, at today. */
    agenda: () => void;
    /** The Reminders screen on "Mine". */
    todos: () => void;
  };
}

/**
 * Spec 096 (OC-HomeV2): brand row (pinned, spec 050 FR-007), date, greeting and the day sentence,
 * the three quick buttons, the cooking card(s), Today's plans, My to-dos, the recipe card when
 * nothing is cooking, and Latest activity. From 600 the cards sit in two columns under the top block.
 */
export function HomeScreen({
  me,
  members,
  today,
  now,
  nowDate,
  slotTimes = DEFAULT_SLOT_TIMES,
  events,
  todos,
  todoCount,
  topTodo = null,
  hero,
  heroPhotoUri,
  cooking = [],
  onCookResume,
  onCookDone,
  onCookStop,
  groceries,
  activity,
  onUndo,
  readOnly,
  tracker,
  footer,
  navigate,
}: HomeScreenProps) {
  const { tier } = useLayoutTier();
  const wide = tier !== 'compact';
  const gap = tier === 'expanded' ? 14 : 18;
  const look = useMemo(() => memberLook(members), [members]);
  const { use24h, show_birthdays: showBirthdays } = useCalendarDisplay().prefs;
  const plans = useMemo(
    () => layoutTodaysPlans(events ?? [], { today, now, look, slotTimes, members, me, use24h, showBirthdays }),
    [events, today, now, look, slotTimes, members, me, use24h, showBirthdays],
  );
  // OC-CalBusy (spec 043): someone else's private plan opens a sheet, not the plan's page.
  const [busy, setBusy] = useState<StoredEvent | null>(null);
  const [stopping, setStopping] = useState<HomeCook | null>(null);
  const initials = memberInitials(members);
  const toBuy = groceries ? toBuyCount(combineRows(groceries)) : 0;
  const planCount = plansCount(plans);
  const clock = nowDate ?? new Date();
  const ago = (iso: string) => strings.time.ago(Math.max(0, Math.floor((clock.getTime() - new Date(iso).getTime()) / 60000)));
  const nameOfUser = (userId: string | null) => {
    const m = members.find((x) => x.user_id !== null && x.user_id === userId);
    return m ? firstName(m.display_name) : null;
  };

  const openEvent = (key: string, from: 'today' | 'multi_day') => {
    tracker.track('homepage_calendar_event_tapped', { section: from });
    const { id, date } = parseOccurrenceKey(key);
    const event = events?.find((e) => e.id === id);
    const occurrence = event ? eventOccurrence(event, date) : null;
    if (occurrence && viewFor(occurrence, me.id).view === 'busy') setBusy(occurrence);
    else navigate.event(id, date);
  };

  const avatars = (
    <AvatarStack
      members={members.map((m) => ({ initial: initials.get(m.id) ?? '?', color: m.color as AvatarColor }))}
      moreLabel={s.moreMembers}
      label={s.family(members.map((m) => m.display_name))}
      onPress={navigate.family}
    />
  );
  // Only once plans and to-dos have both loaded, so it never flashes "Nothing planned today."
  const sentence =
    events && todoCount !== undefined
      ? daySentence({ plans: plans.mine, todos: todoCount, birthdays: plans.birthdays, away: plans.away, firstUp: plans.firstUp, topTodo })
      : undefined;
  const todoTotal = todoCount ?? 0;
  const header = <BrandHeader date={homeDate(today)} greeting={greeting(now, firstName(me.display_name))} sentence={sentence} />;

  const g = s.glance;
  const quick = (
    <View role="navigation" aria-label={g.region} className="flex-row gap-10">
      <QuickButton
        icon="calendar"
        tone="honey"
        value={planCount}
        label={g.plans(planCount)}
        className="min-w-0 flex-1"
        onPress={() => {
          tracker.track('home_quick_button_tapped', { target: 'plans', count: planCount });
          navigate.agenda();
        }}
      />
      <QuickButton
        icon="todo"
        tone="sage"
        value={todoTotal}
        label={g.todos(todoTotal)}
        className="min-w-0 flex-1"
        onPress={() => {
          tracker.track('home_quick_button_tapped', { target: 'todos', count: todoTotal });
          navigate.todos();
        }}
      />
      <QuickButton
        icon="groceries"
        tone="peach"
        value={toBuy}
        label={g.toBuy}
        className="min-w-0 flex-1"
        onPress={() => {
          tracker.track('home_quick_button_tapped', { target: 'groceries', count: toBuy });
          navigate.groceries();
        }}
      />
    </View>
  );

  const recipeState = homeRecipeState(Boolean(hero), cooking.length);
  const cookCard = ({ cook, name, photoUri, timer }: HomeCook, width?: number) => (
    <HomeRecipeCard
      key={cook.id}
      state="cooking"
      chip={rc.cooking(cook.current_step + 1)}
      title={name}
      info={timer ? rc.timer(timer) : rc.started(nameOfUser(cook.started_by), ago(cook.started_at))}
      infoIsTimer={timer !== null}
      photoUri={photoUri}
      openLabel={rc.resumeLabel(name)}
      width={width}
      onPress={() => {
        tracker.track('home_recipe_card_tapped', { state: 'cooking' });
        onCookResume?.(cook);
      }}
      actionsDisabled={readOnly}
      menu={{
        label: rc.more(name),
        closeLabel: rc.close(name),
        resume: {
          label: rc.resume,
          accessibilityLabel: rc.resumeLabel(name),
          onPress: () => {
            tracker.track('home_cooking_action', { action: 'resume' });
            onCookResume?.(cook);
          },
        },
        done: {
          label: rc.done,
          accessibilityLabel: rc.doneLabel(name),
          onPress: () => {
            tracker.track('home_cooking_action', { action: 'done' });
            onCookDone?.(cook, name);
          },
        },
        stop: { label: rc.stop, accessibilityLabel: rc.stopLabel(name), onPress: () => setStopping({ cook, name, timer }) },
      }}
    />
  );
  const cookingCards =
    recipeState === 'cooking' ? (
      cooking.length === 1 ? (
        cookCard(cooking[0] as HomeCook)
      ) : (
        <HomeCarousel label={rc.carousel(cooking.length)} bleed={wide ? 0 : 20}>
          {cooking.map((c) => cookCard(c, HOME_CAROUSEL_CARD))}
        </HomeCarousel>
      )
    ) : null;
  const recipeCard =
    recipeState === 'latest' && hero ? (
      <HomeRecipeCard
        state="latest"
        chip={rc.latest}
        title={hero.name}
        info={rc.addedBy(nameOfUser(hero.created_by), ago(hero.created_at))}
        photoUri={heroPhotoUri}
        openLabel={rc.open(hero.name)}
        onPress={() => {
          tracker.track('home_recipe_card_tapped', { state: 'latest' });
          navigate.recipe(hero.id);
        }}
      />
    ) : recipeState === 'none' && hero === null ? (
      <Card tone="soft">
        <Text variant="titleMd" fit="wrap">
          {s.noRecipes.title}
        </Text>
        <Text size={15} weight="600" color="ink-muted" fit="wrap">
          {s.noRecipes.body}
        </Text>
        <Button
          label={s.noRecipes.action}
          variant="olive"
          onPress={() => {
            tracker.track('first_recipe_cta_tapped', {});
            navigate.newRecipe();
          }}
        />
        <Text size={14} weight="600" color="ink-muted" fit="wrap">
          {s.noRecipes.hint}
        </Text>
      </Card>
    ) : null;

  const plansCard = (
    <TodaysPlansCard
      plans={plans}
      onOpen={openEvent}
      onSeeAll={(count) => {
        tracker.track('home_see_all_tapped', { card: 'plans', count });
        navigate.agenda();
      }}
    />
  );
  const shownActivity = activity.slice(0, HOME_ROWS);
  const activityCard =
    shownActivity.length > 0 ? (
      <HomeCard
        title={a.latest}
        icon="pulse"
        tone="stone"
        testID="home-activity"
        footer={
          <HomeCardFooter
            label={a.seeAll}
            onPress={() => {
              tracker.track('home_see_all_tapped', { card: 'activity', count: activity.length });
              navigate.activity();
            }}
          />
        }
      >
        <ActivityEntries entries={shownActivity} members={members} tracker={tracker} onUndo={onUndo} readOnly={readOnly} use24h={use24h} now={nowDate} compact />
      </HomeCard>
    ) : null;
  const invite =
    members.length === 1 ? (
      <Card tone="soft">
        <Text size={18} weight="900" fit="wrap">
          {s.invite.title}
        </Text>
        <Text size={15} weight="600" color="ink-muted" fit="wrap">
          {s.invite.body}
        </Text>
        <Button label={s.invite.action} variant="olive" onPress={navigate.family} />
      </Card>
    ) : null;

  return (
    // Beside the rail (from 960), which shows the mark, the greeting takes the brand's place (spec 068 FR-003).
    <TabScreen pinned={<BrandRow brand={s.brand} avatars={avatars} lead={tier === 'expanded' ? header : undefined} />}>
      {/* Close under the brand row: the pinned row's own padding is enough (no gap above the date). */}
      {tier === 'expanded' ? null : <View style={{ marginTop: -18 }}>{header}</View>}
      <OfflineBanner screen="home" tracker={tracker} />
      {quick}
      {wide ? (
        // The top block runs across; then two columns read top to bottom (a hidden card leaves no gap).
        <View className="flex-row items-start" style={{ gap }}>
          <View testID="home-left" className="min-w-0" style={{ flex: 1.1, gap }}>
            {plansCard}
            {todos}
          </View>
          <View testID="home-right" className="min-w-0" style={{ flex: 1, gap }}>
            {cookingCards}
            {recipeCard}
            {activityCard}
            {invite}
          </View>
        </View>
      ) : (
        <>
          {cookingCards}
          {plansCard}
          {todos}
          {recipeCard}
          {activityCard}
          {invite}
        </>
      )}
      {footer}
      {busy ? <BusySheet occurrence={busy} members={members} slotTimes={slotTimes} onClose={() => setBusy(null)} /> : null}
      <Dialog
        visible={stopping !== null}
        icon="warning"
        title={stopping ? rc.stopTitle(stopping.name) : ''}
        body={rc.stopBody}
        confirmLabel={rc.stopConfirm}
        cancelLabel={rc.stopCancel}
        onCancel={() => setStopping(null)}
        onConfirm={() => {
          if (!stopping) return;
          tracker.track('home_cooking_action', { action: 'stop' });
          onCookStop?.(stopping.cook);
          setStopping(null);
        }}
      />
    </TabScreen>
  );
}
