import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { noVariants, validChoice, type SharedRecipe, type Tracker, type VariantChoice } from '@cocon/schemas';
import { Button, Card, Choice, IngredientRow, Link, Meta, MetaButton, Photo, PhotoPlaceholder, PhotoScreen, PillRow, SegmentedControl, SettingRow, Stepper, Text, theme, TopBarHeading } from '@cocon/ui';
import type { SourceFailure } from '../../lib/list-sources';
import type { RecipeLayout } from '../../lib/recipe-layout';
import { formatOf, optionHint, recipeChips, recipeView, servingsMax, SERVINGS_MIN, type CookingSettings } from '../../lib/recipe-view';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';
import { RecipeStep } from './RecipeStep';

const p = strings.recipePage;
const o = p.other;

export interface PublicRecipePageData {
  recipe: SharedRecipe;
  /** Links to its photos, by path. */
  photoUrls: Readonly<Record<string, string>>;
  list: { ref: string; name: string; maker: string };
}

export interface PublicRecipeProps {
  /** Undefined while it loads. */
  data: PublicRecipePageData | undefined;
  /** Why it couldn't load; `not_found`: it isn't shared any more. */
  failure: SourceFailure | null;
  onRetry: () => void;
  layout: Omit<RecipeLayout, 'split'>;
  cooking: CookingSettings;
  tracker: Tracker;
  online: boolean;
  saving: boolean;
  /** Left out beside the More recipes column (spec 116). */
  onBack?: () => void;
  onOpenList: () => void;
  /** The family follows its list already: no "Or follow the list". */
  following: boolean;
  onSave: () => void;
  /** Saved already, and still shown: beside the column. Opens ours. */
  onOpenOurs?: () => void;
  onReport: () => void;
}

/**
 * Another family's recipe before saving it (spec 115 FR-009, OC-RecipeFollowPreview): read only,
 * Servings aside. Who made it, the list it's in, and Save to our recipes at the bottom.
 */
export function PublicRecipe({ data, failure, onRetry, onBack, tracker, layout, ...props }: PublicRecipeProps) {
  const back = onBack ? { label: p.back, onPress: onBack } : undefined;
  if (!data) {
    const gone = failure === 'not_found';
    return (
      <PhotoScreen photo={<PhotoPlaceholder className="h-full" />} topBar={{ back }}>
        <OfflineBanner screen="recipe" tracker={tracker} />
        {failure ? (
          <>
            <Text variant="titleLg" role="heading" aria-level={1}>
              {gone ? o.gone : p.loadFailedTitle}
            </Text>
            {gone ? null : (
              <>
                <Text color="ink-muted">{p.loadFailedBody}</Text>
                <Button label={p.retry} variant="soft" onPress={onRetry} />
              </>
            )}
          </>
        ) : (
          <View role="progressbar" aria-label={o.loading} className="gap-12">
            <View className="h-28 w-2/3 rounded-xs bg-surface-soft" />
            {[0, 1, 2].map((n) => (
              <View key={n} className="h-control-md rounded-md bg-surface-soft" />
            ))}
          </View>
        )}
      </PhotoScreen>
    );
  }
  return <Loaded data={data} back={back} tracker={tracker} layout={layout} {...props} />;
}

function Loaded({
  data: { recipe, photoUrls, list },
  back,
  layout,
  cooking,
  tracker,
  online,
  saving,
  onOpenList,
  following,
  onSave,
  onOpenOurs,
  onReport,
}: Omit<PublicRecipeProps, 'data' | 'failure' | 'onRetry' | 'onBack'> & { data: PublicRecipePageData; back: { label: string; onPress: () => void } | undefined }) {
  const { twoColumn } = layout;
  // Servings and variants live on this page only.
  const [servings, setServings] = useState(recipe.serves);
  const [picked, setPicked] = useState<VariantChoice>(noVariants);
  const [tab, setTab] = useState<'ingredients' | 'steps'>('ingredients');
  const choice = validChoice(recipe.variants, picked);
  const view = useMemo(() => recipeView(recipe, servings, choice, formatOf({ system: null, kitchenScale: null }, cooking), cooking), [recipe, servings, choice, cooking]);
  const { facts } = recipeChips({ ...recipe, created_by: null, source: 'app', source_text: null }, []);
  const source = recipe.source_text?.trim();
  const versions = recipe.variants.filter((x) => x.kind === 'version');
  const options = recipe.variants.filter((x) => x.kind === 'option');
  const photo = recipe.photo_path ? photoUrls[recipe.photo_path] : undefined;

  const variants: ReactNode =
    recipe.variants.length > 0 ? (
      <View className="gap-10">
        <Text size={twoColumn ? 20 : 16} weight="900" role="heading" aria-level={2}>
          {p.version}
        </Text>
        {versions.length > 0 ? (
          <PillRow>
            <Choice label={recipe.base_name ?? p.classic} selected={choice.version === null} onPress={() => setPicked({ ...choice, version: null })} />
            {versions.map((x) => (
              <Choice key={x.id} label={x.name} selected={choice.version === x.id} onPress={() => setPicked({ ...choice, version: x.id })} />
            ))}
          </PillRow>
        ) : null}
        {options.map((x) => {
          const on = choice.options.includes(x.id);
          return (
            <SettingRow
              key={x.id}
              boxed
              label={x.name}
              hint={optionHint(x) ?? undefined}
              value={on}
              onValueChange={(next) => setPicked({ ...choice, options: next ? [...choice.options, x.id] : choice.options.filter((id) => id !== x.id) })}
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
        <Stepper
          value={servings}
          announcement={p.servingsAnnouncement(String(servings))}
          onChange={(n) => setServings(Math.min(servingsMax(recipe.serves), Math.max(SERVINGS_MIN, n)))}
          min={SERVINGS_MIN}
          max={servingsMax(recipe.serves)}
          decreaseLabel={p.fewerServings}
          increaseLabel={p.moreServings}
        />
      </View>
    </Card>
  );
  const ingredients = (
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
  );
  const steps = (
    <View role="list" aria-label={p.stepsLabel} className="gap-10">
      {view.steps.map((step, index) => (
        <View key={step.id} role="listitem">
          <RecipeStep step={step} index={index} recipeName={recipe.name} tracker={tracker} photoUri={step.photoPath ? photoUrls[step.photoPath] : undefined} />
        </View>
      ))}
    </View>
  );

  return (
    <PhotoScreen
      photo={photo ? <Photo uri={photo} label={p.photo(recipe.name)} /> : <PhotoPlaceholder initial={recipe.name.charAt(0).toUpperCase()} className="h-full" />}
      photoHeight={layout.photoHeight}
      topBar={{ back, title: recipe.name, titleMode: 'onScroll' }}
      footer={
        onOpenOurs ? (
          <View className="gap-8">
            <Button label={strings.lists.follow.open} accessibilityLabel={o.openOurs(recipe.name)} variant="soft" size="lg" icon="check" block onPress={onOpenOurs} />
            <Text size={13} weight="800" color="olive-deep" align="center">
              {strings.lists.follow.inOurRecipes}
            </Text>
          </View>
        ) : (
          <View className="gap-8">
            <Button label={o.saveToOurs} variant="olive" size="lg" icon="plus" block busy={saving} disabled={!online || saving} onPress={onSave} />
            {following ? null : (
              <Text size={13} weight="600" color="ink-muted" align="center">
                {o.orFollow}
              </Text>
            )}
          </View>
        )
      }
      footerMax={twoColumn ? theme.layout.footerWide : undefined}
      banner={<OfflineBanner screen="recipe" tracker={tracker} />}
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
          {facts.map((chip) => (
            <Meta key={chip} label={chip} />
          ))}
          <Meta label={list.maker} icon="people" accessibilityLabel={o.makerA11y(list.maker)} tone="sage" />
          {source ? <Meta label={source} icon="book" accessibilityLabel={p.sourceA11y(source)} tone="sage" /> : null}
          <MetaButton label={list.name} icon="lists" accessibilityLabel={o.listA11y(list.name)} onPress={onOpenList} />
        </PillRow>
      </View>
      {twoColumn ? (
        <View testID="recipe-columns" className="flex-row items-start gap-28">
          <View className="min-w-0 gap-18" style={{ flex: 1 }}>
            {variants}
            {servingsCard}
            <View>
              <Text size={20} weight="900" role="heading" aria-level={2} className="mb-4">
                {p.ingredientsTab(view.ingredients.length)}
              </Text>
              {ingredients}
            </View>
          </View>
          <View className="min-w-0 gap-10" style={{ flex: 1 }}>
            <Text size={20} weight="900" role="heading" aria-level={2}>
              {p.stepsTab(view.stepCount)}
            </Text>
            {steps}
          </View>
        </View>
      ) : (
        <>
          {variants}
          {servingsCard}
          <SegmentedControl
            variant="tabs"
            label={p.tabsLabel}
            value={tab}
            onChange={setTab}
            segments={[
              { key: 'ingredients', label: p.ingredientsTab(view.ingredients.length) },
              { key: 'steps', label: p.stepsTab(view.stepCount) },
            ]}
          />
          {tab === 'ingredients' ? ingredients : steps}
        </>
      )}
      <Link label={o.report} tone="quiet" size={14} underline className="self-start" onPress={onReport} />
    </PhotoScreen>
  );
}
