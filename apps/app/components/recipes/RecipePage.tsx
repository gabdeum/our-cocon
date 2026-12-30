import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useWindowDimensions, View, type HostInstance } from 'react-native';
import {
  BottomSheet,
  Button,
  Card,
  Choice,
  CookSessionCard,
  IconButton,
  IngredientRow,
  Link,
  ListGroup,
  Meta,
  MetaButton,
  PhotoPlaceholder,
  Photo,
  PhotoScreen,
  TopBarHeading,
  PillRow,
  SegmentedControl,
  SettingRow,
  StatusBanner,
  StepRow,
  Text,
  theme,
} from '@cocon/ui';
import { MAX_TRACKED_STEPS, type CookedSummary, type Tracker } from '@cocon/schemas';
import { strings } from '../../strings';
import type { RecipeDetail } from '../../lib/recipe';
import { cookedLine, pageCard, stepTotal, type CookSession } from '../../lib/cook-sessions';
import { forgetVisitUnits, useVisitUnits } from '../../lib/visit-units';
import { readChoices, startingChoices, writeChoices, type ChoiceStorage, type RecipeChoices } from '../../lib/recipe-choices';
import { defaultCooking, formatOf, optionHint, recipeChips, recipeView, servingsMax, SERVINGS_MIN, variantCount, type CookingSettings, type StepLine } from '../../lib/recipe-view';
import type { PhotoUrls } from '../../lib/recipe-photo';
import type { RecipeLayout } from '../../lib/recipe-layout';
import type { Member } from '../../lib/session';
import { AppTimerPill } from '../timers/AppTimerPill';
import { MoreOptions } from './MoreOptions';
import { ScaledByLine, ServingsStepper, scaledName, useServings } from './Servings';
import { OfflineBanner } from '../sync/OfflineBanner';
import { useOnline } from '../../lib/online';

const p = strings.recipePage;
export { SERVINGS_SETTLE_MS } from './Servings';

export type RecipeTab = 'ingredients' | 'steps';

export interface RecipePageProps {
  /** Undefined while loading; null when there's no such recipe for this family. */
  recipe: RecipeDetail | null | undefined;
  /** The load failed and nothing is cached. */
  failed?: boolean;
  onRetry?: () => void;
  members: readonly Member[];
  userId: string;
  tracker: Tracker;
  tab: RecipeTab;
  onTabChange: (tab: RecipeTab) => void;
  storage: ChoiceStorage;
  /** Left out beside the Recipes list from 960 (spec 067 FR-005): no back button there. */
  onBack?: () => void;
  /** Left out on a followed recipe (spec 115). */
  onShare?: () => void;
  /** The pencil (spec 051 FR-012): the recipe form's Details. */
  onEdit: () => void;
  onAddToGroceries: () => void;
  /** "Start recipe" (FR-002). */
  onStart: () => void;
  /** The family's cook of this recipe in progress, if any (FR-004). */
  cook?: CookSession | null;
  /** How often it was cooked (FR-005). */
  cooked?: CookedSummary | null;
  /** The card's and the main button's Resume. */
  onCookResume: () => void;
  /** The card's Done, and the main button on the cook's last step. */
  onCookDone: () => void;
  onCookCancel: () => void;
  /** The member's clock (spec 029): "18:40" or "6:40 PM". */
  use24h?: boolean;
  now?: () => Date;
  /** A step in the Steps tab opens cooking mode at that step. */
  onOpenStep: (stepId: string) => void;
  /** The TimerPill opens the Timers screen (spec 011). */
  onOpenTimers: () => void;
  /** The recipe's settings in force (spec 027): units, kitchen scale and thermometer checks. */
  cooking?: CookingSettings;
  /** The "…" panel's sheets (spec 013): Scale by an ingredient and Unit converter. */
  onScaleByIngredient: () => void;
  onConvert: () => void;
  /**
   * Those two in the options popover's place (BottomSheet README › Sheet to sheet): the sheet for
   * `page`, which closes the options with `close`. Without it, the two above open their own sheets.
   */
  optionsPage?: (page: 'scale' | 'convert', close: () => void) => ReactNode;
  /** Changes when the page is shown again, so choices a sheet saved are read back. */
  visit?: number;
  /** Opened from a grocery-list card (spec 052 FR-006): starts at the servings it's on the list for, once. */
  openAtServings?: number;
  /** Spec 114 FR-009: the lists it's in, or "Add to a list". Left out until they're known. */
  lists?: { label: string; a11y?: string; onPress: () => void };
  /**
   * Spec 115 FR-013: a followed recipe, another family's: Save in place of the pencil, and Report.
   * Everything else (cooking, servings, groceries) works as on our own.
   */
  followed?: { onSave: () => void; saving: boolean; onReport: () => void };
  /** Signed links of the recipe's and steps' photos, by path (032-later L10). */
  photoUrls?: PhotoUrls;
  /** Spec 067 (lib/recipe-layout.ts): side by side from 600, beside the list from 960. The phone's by default. */
  layout?: RecipeLayout;
}

const phoneLayout: RecipeLayout = { split: false, twoColumn: false, photoHeight: 240 };

/** The recipe page (spec 008, design/ui/OC-Recipe.md) and its Steps tab (spec 009, OC-RecipeSteps.md). */
export function RecipePage(props: RecipePageProps) {
  const { recipe, failed, onRetry, tracker, onBack } = props;
  const back = onBack ? { label: p.back, onPress: onBack } : undefined;

  if (recipe === undefined && !failed) {
    return (
      <PhotoScreen photo={<PhotoPlaceholder className="h-full" />} topBar={{ back }}>
        <View role="progressbar" aria-label={p.loading} className="gap-12">
          <View className="h-28 w-2/3 rounded-xs bg-surface-soft" />
          {[0, 1, 2].map((n) => (
            <View key={n} className="h-control-md rounded-md bg-surface-soft" />
          ))}
        </View>
      </PhotoScreen>
    );
  }
  if (!recipe) {
    return (
      <PhotoScreen photo={<PhotoPlaceholder className="h-full" />} topBar={{ back }}>
        <OfflineBanner screen="recipe" tracker={tracker} />
        <Text variant="titleLg" role="heading" aria-level={1}>
          {p.loadFailedTitle}
        </Text>
        <Text color="ink-muted">{p.loadFailedBody}</Text>
        {onRetry ? <Button label={p.retry} variant="soft" onPress={onRetry} /> : null}
      </PhotoScreen>
    );
  }
  return <LoadedRecipe {...props} recipe={recipe} />;
}

function LoadedRecipe({
  recipe,
  members,
  userId,
  tracker,
  tab,
  onTabChange,
  storage,
  onBack,
  onShare,
  onEdit,
  onAddToGroceries,
  onStart,
  cook = null,
  cooked = null,
  onCookResume,
  onCookDone,
  onCookCancel,
  use24h = true,
  now = () => new Date(),
  onOpenStep,
  onOpenTimers,
  cooking: settingsInForce = defaultCooking,
  onScaleByIngredient,
  onConvert,
  optionsPage,
  visit = 0,
  openAtServings,
  lists,
  followed,
  photoUrls = {},
  layout = phoneLayout,
}: RecipePageProps & { recipe: RecipeDetail }) {
  const { split, twoColumn } = layout;
  const moreLink = useRef<HostInstance>(null);
  const max = servingsMax(recipe.serves);
  // Spec 051: Metric · Imperial in "…" holds for this visit only; closing the page forgets it.
  const [visitUnits, setVisitUnits] = useVisitUnits(recipe.id);
  useEffect(() => () => forgetVisitUnits(recipe.id), [recipe.id]);
  const cooking = useMemo(() => (visitUnits ? { ...settingsInForce, system: visitUnits } : settingsInForce), [settingsInForce, visitUnits]);
  const [choices, setChoices] = useState<RecipeChoices | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  // Spec 067: open inline on a phone, the options don't reopen as a popover once the window widens.
  const [openedAt, setOpenedAt] = useState(layout.twoColumn);
  if (openedAt !== layout.twoColumn) {
    setOpenedAt(layout.twoColumn);
    setMoreOpen(false);
  }

  // FR-006: open with what was picked last time on this device; from a grocery card (spec 052), at
  // its servings, the first time only (back from a sheet, the page reads what the sheet saved).
  const openAt = useRef(openAtServings);
  useEffect(() => {
    let live = true;
    void readChoices(storage, userId, recipe.id).then((stored) => {
      if (!live) return;
      const start = startingChoices(stored, recipe, max);
      const at = openAt.current;
      openAt.current = undefined;
      setChoices(at ? { ...start, servings: Math.min(max, Math.max(SERVINGS_MIN, at)), scaledBy: null } : start);
    });
    return () => {
      live = false;
    };
    // When another recipe or person opens, or a sheet saved a scale; live edits are re-validated below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storage, userId, recipe.id, visit]);

  // A variant deleted while the page is open no longer counts.
  const current = useMemo(() => (choices ? startingChoices(choices, recipe, max) : null), [choices, recipe, max]);
  const view = useMemo(
    () => (current ? recipeView(recipe, current, current, formatOf(current, cooking), cooking) : null),
    [recipe, current, cooking],
  );
  const chips = recipeChips(recipe, members);
  // A followed recipe has its maker's chip, and the book it's from when it says one.
  const source = recipe.followed_maker ? recipe.source_text?.trim() : chips.source;
  const versions = recipe.variants.filter((v) => v.kind === 'version');
  const options = recipe.variants.filter((v) => v.kind === 'option');

  const update = (next: RecipeChoices) => {
    setChoices(next);
    void writeChoices(storage, userId, recipe.id, next);
  };

  const shown = view?.servings ?? current?.servings ?? recipe.serves;
  const changeServings = useServings({ current, shown, max, tracker, update });
  const scaled = view?.scaledBy ? scaledName(view.scaledBy.name) : null;

  const pickVariants = (next: RecipeChoices) => {
    if (!current || (next.version === current.version && next.options.length === current.options.length && next.options.every((id) => current.options.includes(id)))) return;
    tracker.track('variant_selected', { variant_count: variantCount(next) });
    update(next);
  };

  const deletedBy = recipe.deleted_at ? (members.find((m) => m.user_id === recipe.deleted_by)?.display_name ?? strings.recipe.formerMember) : null;

  const headerPhoto = recipe.photo_path ? photoUrls[recipe.photo_path] : undefined;
  const online = useOnline();
  // Spec 051: the cook in progress, how often it was cooked, and what the main button does.
  const at = now();
  const total = cook ? stepTotal(view?.stepCount ?? 0, cook) : 0;
  const card = cook ? pageCard(cook, recipe, total, members, at, use24h) : null;
  const cookedText = cookedLine(cooked, members, at);
  const main = !cook
    ? { label: p.startRecipe, onPress: onStart }
    : cook.current_step >= total - 1
      ? { label: p.doneCooking, onPress: onCookDone }
      : { label: p.resumeAt(cook.current_step + 1), onPress: onCookResume };
  const versionSection: ReactNode =
    recipe.variants.length > 0 && current ? (
      <View className="gap-10">
        {/* Beside the columns, the same size as "Ingredients · n" and "Steps · n" (OC-LargeScreens § Recipe: column titles 20/900). */}
        <Text size={twoColumn ? 20 : 16} weight="900" role="heading" aria-level={2}>
          {p.version}
        </Text>
        {versions.length > 0 ? (
          <PillRow>
            <Choice label={recipe.base_name ?? p.classic} selected={current.version === null} onPress={() => pickVariants({ ...current, version: null })} />
            {versions.map((v) => (
              <Choice key={v.id} label={v.name} selected={current.version === v.id} onPress={() => pickVariants({ ...current, version: v.id })} />
            ))}
          </PillRow>
        ) : null}
        {options.map((v) => {
          const on = current.options.includes(v.id);
          return (
            <SettingRow
              key={v.id}
              boxed
              label={v.name}
              hint={optionHint(v) ?? undefined}
              value={on}
              onValueChange={(next) => pickVariants({ ...current, options: next ? [...current.options, v.id] : current.options.filter((id) => id !== v.id) })}
            />
          );
        })}
      </View>
    ) : null;
  const servingsCard = (
    <Card className="py-12 pl-16 pr-12">
      <View className="flex-row items-center gap-8">
        <Text size={17} weight="900" className="flex-1">
          {p.servings}
        </Text>
        {current ? (
          <ServingsStepper shown={shown} scaled={scaled != null} max={max} onChange={changeServings} />
        ) : null}
        {/* FR-003: beside the columns the ⋯ leaves Servings for the link under the card. */}
        {twoColumn ? null : <IconButton icon="more" label={p.moreOptions} variant="square" iconSize={22} expanded={moreOpen} onPress={() => setMoreOpen((o) => !o)} className="ml-4" />}
      </View>
      {scaled && current ? <ScaledByLine name={scaled} onReset={() => update({ ...current, scaledBy: null })} /> : null}
      {moreOpen && current && !twoColumn ? (
        <MoreOptions choices={current} settings={cooking} tracker={tracker} onChange={update} onScaleByIngredient={onScaleByIngredient} onConvert={onConvert} onUnits={setVisitUnits} />
      ) : null}
    </Card>
  );
  const ingredientList = view ? (
    <View role="list" aria-label={p.ingredientsLabel}>
      {view.ingredients.map((ing, i) => (
        <IngredientRow
          key={ing.id}
          amount={ing.amount}
          name={ing.name}
          detail={ing.detail}
          sub={ing.sub ?? undefined}
          tag={ing.variant ? { label: p.variantTag, tone: 'sage' } : undefined}
          last={i === view.ingredients.length - 1}
        />
      ))}
    </View>
  ) : null;
  const openStep = (step: StepLine) => {
    tracker.track('cook_started_from_step', { step: Math.min(step.number, MAX_TRACKED_STEPS) });
    onOpenStep(step.id);
  };
  // FR-004: the hint, then a card per step; the whole card opens cooking mode at that step.
  const stepList = view ? (
    <>
      <Text size={13} weight="600" color="ink-muted">
        {p.stepsHint}
      </Text>
      <View role="list" aria-label={p.stepsLabel} className="gap-8">
        {view.steps.map((step) => {
          const title = step.name ?? stepText(step);
          return (
            <View key={step.id} role="listitem">
              <StepRow
                number={step.number}
                title={title}
                titleLines={step.name ? undefined : 2}
                tag={step.variant ? p.variantTag : undefined}
                duration={step.timer?.duration}
                photoUri={step.photoPath ? photoUrls[step.photoPath] : undefined}
                accessibilityLabel={p.openStep(step.number, title, step.timer?.duration, step.variant)}
                onPress={() => openStep(step)}
              />
            </View>
          );
        })}
      </View>
    </>
  ) : null;
  // The sheets take the options' place in the same popover, with a way back to them (sheet to
  // sheet). Without pages, the options close first and the sheet opens once they've gone.
  const [moreAt, setMoreAt] = useState<'scale' | 'convert' | null>(null);
  const [afterMore, setAfterMore] = useState<(() => void) | null>(null);
  const closeMore = () => {
    setMoreOpen(false);
    setMoreAt(null);
  };
  const closeThen = (page: 'scale' | 'convert', go: () => void) => () => {
    if (optionsPage) return setMoreAt(page);
    setAfterMore(() => go);
    closeMore();
  };
  return (
    <PhotoScreen
      photo={
        headerPhoto ? (
          <Photo uri={headerPhoto} label={p.photo(recipe.name)} />
        ) : (
          <PhotoPlaceholder initial={recipe.name.charAt(0).toUpperCase()} className="h-full" />
        )
      }
      photoHeight={layout.photoHeight}
      topBar={{
        back: onBack ? { label: p.back, onPress: onBack } : undefined,
        title: recipe.name,
        titleMode: 'onScroll',
        actions: [
          onShare ? <IconButton key="share" variant="round" icon="share" label={p.share} disabled={followed !== undefined && !online} onPress={onShare} /> : null,
          followed ? null : <IconButton key="edit" variant="round" icon="edit" label={p.edit} onPress={onEdit} />,
        ],
      }}
      // From 960 the rail shows the timers (spec 064).
      floating={split ? undefined : <AppTimerPill onOpen={onOpenTimers} tracker={tracker} />}
      footer={<ActionBar onAddToGroceries={onAddToGroceries} main={main} />}
      // FR-006: from 600, on the right and at most 520 wide.
      footerMax={split || twoColumn ? theme.layout.footerWide : undefined}
      banner={
        <>
          <OfflineBanner screen="recipe" tracker={tracker} />
          {deletedBy ? <StatusBanner tone="warn" message={p.deleted(deletedBy)} actionLabel={onBack ? p.back : undefined} onAction={onBack} /> : null}
        </>
      }
    >
      <View>
        <TopBarHeading>
          <Text variant="displayLg" role="heading" aria-level={1}>
            {recipe.name}
          </Text>
        </TopBarHeading>
        {recipe.description ? (
          <Text variant="body" color="ink-muted" className="mt-6">
            {recipe.description}
          </Text>
        ) : null}
        <PillRow className="mt-12">
          {chips.facts.map((chip) => (
            <Meta key={chip} label={chip} />
          ))}
          {recipe.followed_maker ? <Meta label={recipe.followed_maker} icon="people" accessibilityLabel={p.other.makerA11y(recipe.followed_maker)} tone="sage" /> : null}
          {source ? <Meta label={source} icon="book" accessibilityLabel={p.sourceA11y(source)} tone="sage" /> : null}
          {lists ? <MetaButton label={lists.label} icon="lists" accessibilityLabel={lists.a11y} onPress={lists.onPress} /> : null}
        </PillRow>
        {cookedText ? (
          <Text size={13} weight="700" color="ink-muted" className="mt-10">
            {cookedText}
          </Text>
        ) : null}
        {cook && card ? (
          <View className="mt-14">
            <CookSessionCard
              variant="page"
              title={card.title}
              line={card.line}
              labels={{ cancel: p.cancel, done: p.done, resume: p.resume }}
              disabled={!online}
              onCancel={onCookCancel}
              onDone={onCookDone}
              onResume={onCookResume}
            />
          </View>
        ) : null}
      </View>

      {followed ? (
        <View className="flex-row items-center gap-12 rounded-lg bg-surface-soft py-8 pl-16 pr-8">
          <Text size={14} weight="700" className="min-w-0 flex-1">
            {p.other.saveBar}
          </Text>
          <Button label={p.other.save} variant="ink" size="sm" busy={followed.saving} disabled={!online || followed.saving} onPress={followed.onSave} />
        </View>
      ) : null}

      {twoColumn && view ? (
        <View testID="recipe-columns" className="flex-row items-start gap-28">
          {/* Two equal columns (Gabriel, 067; the source draws .8fr / 1.2fr). No min width: the iPhone's
              layout adds the shared space on top of it, which squeezed the steps (two columns start at 744). */}
          <View testID="ingredients-column" className="min-w-0 gap-18" style={{ flex: 1 }}>
            {versionSection}
            {servingsCard}
            {current ? (
              <View ref={moreLink} className="-mt-10 self-start">
                <Link label={p.moreOptionsLink} icon="settings" aria-expanded={moreOpen} onPress={() => setMoreOpen(true)} />
              </View>
            ) : null}
            <View>
              <Text size={20} weight="900" role="heading" aria-level={2} className="mb-4">
                {p.ingredientsTab(view.ingredients.length)}
              </Text>
              {ingredientList}
            </View>
          </View>
          <View testID="steps-column" className="min-w-0 gap-10" style={{ flex: 1 }}>
            <Text size={20} weight="900" role="heading" aria-level={2}>
              {p.stepsTab(view.stepCount)}
            </Text>
            {stepList}
          </View>
        </View>
      ) : (
        <>
          {versionSection}
          {servingsCard}
          {view ? (
            <>
              <SegmentedControl
                variant="tabs"
                label={p.tabsLabel}
                value={tab}
                onChange={onTabChange}
                segments={[
                  { key: 'ingredients', label: p.ingredientsTab(view.ingredients.length) },
                  { key: 'steps', label: p.stepsTab(view.stepCount) },
                ]}
              />
              {tab === 'ingredients' ? <View>{ingredientList}</View> : <View className="gap-10">{stepList}</View>}
            </>
          ) : null}
        </>
      )}
      {followed ? <Link label={p.other.report} tone="quiet" size={14} underline className="self-start" onPress={followed.onReport} /> : null}
      {/* FR-003: the same options, as a popover pointing at the link (spec 065). */}
      {twoColumn && current ? (
        <BottomSheet
          kind="menu"
          visible={moreOpen}
          onClose={closeMore}
          onDismissed={() => {
            afterMore?.();
            setAfterMore(null);
          }}
          page={moreAt && optionsPage ? { key: moreAt, back: { label: strings.sheets.back, onPress: () => setMoreAt(null) }, node: optionsPage(moreAt, closeMore) } : undefined}
          title={p.moreOptions}
          closeLabel={p.closeOptions}
          returnFocusRef={moreLink}
        >
          <ListGroup inset>
            <MoreOptions
              choices={current}
              settings={cooking}
              tracker={tracker}
              onChange={update}
              onScaleByIngredient={closeThen('scale', onScaleByIngredient)}
              onConvert={closeThen('convert', onConvert)}
              onUnits={setVisitUnits}
            />
          </ListGroup>
        </BottomSheet>
      ) : null}
    </PhotoScreen>
  );
}

/** From this width the cart shows its label (FR-014, OC-RecipeWide). */
export const WIDE_ACTIONS = 430;

/**
 * The action bar (spec 051 FR-014, OC-Recipe): the 60 cart, icon only below 430 wide, then the
 * main ink button with a play icon filling the rest. On both tabs.
 */
function ActionBar({ onAddToGroceries, main }: { onAddToGroceries: () => void; main: { label: string; onPress: () => void } }) {
  const wide = useWindowDimensions().width >= WIDE_ACTIONS;
  return (
    <View className="flex-row gap-10">
      {wide ? (
        <Button label={p.addToGroceries} icon="groceries" variant="outline" size="lg" onPress={onAddToGroceries} />
      ) : (
        <IconButton icon="groceries" variant="outline" label={p.addToGroceries} onPress={onAddToGroceries} />
      )}
      <Button label={main.label} icon="play" variant="ink" size="lg" block className="flex-1" onPress={main.onPress} />
    </View>
  );
}

/** A step with no name is listed by its text. */
function stepText(step: StepLine): string {
  return step.parts.map((part) => (typeof part === 'string' ? part : 'amount' in part ? part.amount : part.missing)).join('').trim();
}
