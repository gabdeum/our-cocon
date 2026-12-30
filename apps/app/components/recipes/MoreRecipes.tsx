import type { ReactNode } from 'react';
import { View } from 'react-native';
import { LIST_QUERY_MAX, type FoundRecipe, type SourceList, type Tracker } from '@cocon/schemas';
import { Button, ColumnScreen, IconButton, ListCard, ListGroup, ListRow, ListRowSkeleton, PublicItemRow, PushedScreen, SearchField, SegmentedControl, Text, TopBarHeading, useLayoutTier } from '@cocon/ui';
import { cardMeta, type OurRecipe, type SourceFailure } from '../../lib/list-sources';
import type { ListEntry } from '../../lib/lists';
import { fullPhotoUrl } from '../../lib/recipe-photo';
import { strings } from '../../strings';
import { recipeLine } from '../lists/FollowPreview';
import type { useListMenu } from '../lists/use-list-menu';
import { OfflineBanner } from '../sync/OfflineBanner';

const m = strings.moreRecipes;
const f = strings.lists.follow;
const tones = ['peach', 'honey', 'sage'] as const;

export type MoreKind = 'recipes' | 'lists';

export interface MoreRecipesProps {
  kind: MoreKind;
  onKind: (kind: MoreKind) => void;
  query: string;
  onQuery: (query: string) => void;
  /** The settled search, or '': what shows is what it found. */
  words: string;
  /** What it found, or the popular ones; undefined while it runs. `total`: found in all. */
  recipes: readonly FoundRecipe[] | undefined;
  total: number;
  /** Recipe lists of other families, without those already followed. */
  others: readonly SourceList[];
  /** No family has a public recipe list we can see. */
  nothingPublic: boolean;
  /** The family's own recipe lists, followed ones included; undefined while they load. */
  yours: readonly ListEntry[] | undefined;
  /** They couldn't load. */
  yoursFailed?: boolean;
  onRetryYours?: () => void;
  menu: ReturnType<typeof useListMenu>;
  failure: SourceFailure | null;
  onRetry: () => void;
  /** How many more a tap brings; 0: none. */
  left: number;
  loadingMore: boolean;
  onMore: () => void;
  /** Recipes of other families we have, by their id there. */
  ours: ReadonlyMap<string, OurRecipe>;
  saving: ReadonlySet<string>;
  onSave: (id: string) => void;
  online: boolean;
  onOpen: (id: string) => void;
  onOpenList: (list: SourceList) => void;
  onOpenYours: (entry: ListEntry) => void;
  onBack: () => void;
  tracker: Tracker;
  /** `column`: beside the open recipe from 960, that one outlined. */
  variant?: 'page' | 'column';
  current?: string | null;
}

/** More recipes (spec 116; OC-MoreRecipes, -Search, -Lists, -Wide): other families' recipes, or whole recipe lists beside our own. */
export function MoreRecipes({ kind, onKind, query, onQuery, words, recipes, total, others, nothingPublic, yours, yoursFailed, onRetryYours, menu, failure, onRetry, left, loadingMore, onMore, ours, saving, onSave, online, onOpen, onOpenList, onOpenYours, onBack, tracker, variant = 'page', current }: MoreRecipesProps) {
  const { tier } = useLayoutTier();
  const column = variant === 'column';
  const searching = words !== '';
  const twoColumns = !column && tier !== 'compact';

  /** Rows one under the other; in two columns from 600 (FR-009). */
  const rows = <T,>(items: readonly T[], key: (item: T) => string, node: (item: T, i: number) => ReactNode) => {
    const per = twoColumns ? 2 : 1;
    return (
      <View role="list" className="gap-10">
        {Array.from({ length: Math.ceil(items.length / per) }, (_, i) => items.slice(i * per, (i + 1) * per)).map((line, i) => (
          <View key={line[0] === undefined ? i : key(line[0])} className="flex-row items-start gap-14">
            {line.map((item, j) => (
              <View key={key(item)} role="listitem" className="min-w-0 flex-1">
                {node(item, i * per + j)}
              </View>
            ))}
            {line.length < per ? <View className="flex-1" /> : null}
          </View>
        ))}
      </View>
    );
  };
  const section = (title: string, node: ReactNode) => (
    <View className="gap-10">
      <Text variant="overline" color="ink-muted" uppercase role="heading" aria-level={2}>
        {title}
      </Text>
      {node}
    </View>
  );
  const say = (text: string) => (
    <Text size={16} weight="700" color="ink-muted" aria-live="polite">
      {text}
    </Text>
  );
  const loading = (
    <View role="progressbar" aria-label={strings.recipes.loading} aria-busy>
      <ListRowSkeleton count={4} />
    </View>
  );
  const failed = (text: string, retry?: () => void) => (
    <View className="items-start gap-12">
      <Text color="ink-muted" aria-live="polite">
        {text}
      </Text>
      <Button label={f.retry} variant="soft" size="sm" icon="retry" onPress={retry} />
    </View>
  );
  const notFound = failure ? failed(failure === 'too_many' ? f.tooMany : m.loadFailed, onRetry) : null;

  const found = rows(
    recipes ?? [],
    (r) => r.id,
    (r, i) => {
      const saved = ours.get(r.id)?.saved;
      return (
        <PublicItemRow
          kind="recipe"
          card
          name={r.name}
          meta={recipeLine(r)}
          note={r.maker}
          photoUri={r.photo ? fullPhotoUrl(r.photo) : undefined}
          tone={tones[i % tones.length]}
          selected={column && r.id === current}
          onPress={() => onOpen(r.id)}
          saved={saved ? f.savedRecipe(r.name) : undefined}
          add={{ label: f.saveRecipe(r.name), onPress: () => onSave(r.id), disabled: !online, busy: saving.has(r.id) }}
        />
      );
    },
  );
  const recipesSide = notFound ? (
    notFound
  ) : recipes === undefined ? (
    loading
  ) : recipes.length === 0 ? (
    say(searching ? strings.lists.recipes.noMatch(words) : m.noneYet)
  ) : (
    <>
      {searching ? found : section(f.popular, found)}
      {left > 0 ? <Button label={f.more(left)} variant="soft" size="sm" className="self-center" busy={loadingMore} disabled={!online || loadingMore} onPress={onMore} /> : null}
    </>
  );

  const half = twoColumns ? Math.ceil((yours?.length ?? 0) / 2) : (yours?.length ?? 0);
  const yourGroups = [yours?.slice(0, half) ?? [], yours?.slice(half) ?? []].filter((g) => g.length > 0);
  const listsSide = (
    <>
      {yours !== undefined ? null : yoursFailed ? failed(strings.lists.loadFailed, onRetryYours) : loading}
      {yourGroups.length > 0
        ? section(
            m.yourLists,
            <View className="flex-row items-start gap-14">
              {yourGroups.map((g, gi) => (
                <View key={gi} className="min-w-0 flex-1">
                  <ListGroup>
                    {g.map((e, i) => (
                      <ListRow
                        key={e.key}
                        title={e.name}
                        sub={e.sub || undefined}
                        leading={{ kind: 'list', list: e.kind }}
                        hits={e.hits.length || e.more ? { lines: e.hits, more: e.more ? strings.lists.moreHits(e.more) : undefined } : undefined}
                        compact={false}
                        onPress={() => onOpenYours(e)}
                        {...menu.row(e)}
                        last={i === g.length - 1}
                      />
                    ))}
                  </ListGroup>
                </View>
              ))}
            </View>,
          )
        : null}
      {notFound ?? (recipes === undefined && (yours !== undefined || yoursFailed) ? loading : null)}
      {!failure && recipes !== undefined && others.length > 0
        ? section(
            m.fromOthers,
            rows(
              others,
              (l) => l.ref,
              (l) => <ListCard name={l.name} {...cardMeta(l)} posters={l.photos.map(fullPhotoUrl)} shape="square" layout={column || twoColumns ? 'compact' : 'row'} onPress={() => onOpenList(l)} />,
            ),
          )
        : null}
      {!failure && recipes !== undefined && others.length === 0
        ? searching
          ? yours?.length === 0
            ? say(f.noResults(words))
            : null
          : nothingPublic
            ? say(m.noneYet)
            : null
        : null}
    </>
  );

  const search = (
    <SearchField label={m.search} placeholder={m.search} value={query} onChangeText={onQuery} maxLength={LIST_QUERY_MAX} autoCorrect={false} autoCapitalize="none" returnKeyType="search" />
  );
  // FR-002: how many, once they're known.
  const count = (label: string, n: number | undefined) => (searching && n !== undefined ? m.found(label, n) : label);
  const known = recipes !== undefined;
  const tabs = (
    <SegmentedControl
      label={m.kindsLabel}
      value={kind}
      onChange={onKind}
      segments={[
        { key: 'recipes', label: count(m.recipes, known ? total : undefined) },
        { key: 'lists', label: count(m.lists, known && yours ? yours.length + others.length : undefined) },
      ]}
    />
  );
  const body = <View className="gap-14">{kind === 'recipes' ? recipesSide : listsSide}</View>;

  if (column) {
    return (
      <ColumnScreen
        header={
          <View className="flex-row items-center gap-12">
            <IconButton icon="back" label={strings.recipePage.back} variant="round" onPress={onBack} />
            <Text variant="displayLg" role="heading" aria-level={1} className="min-w-0 flex-1">
              {m.title}
            </Text>
          </View>
        }
        pinned={
          <>
            {search}
            {tabs}
          </>
        }
      >
        <OfflineBanner screen="recipes" tracker={tracker} />
        {body}
        {menu.sheet}
      </ColumnScreen>
    );
  }
  return (
    <PushedScreen topBar={{ back: { label: strings.recipePage.back, onPress: onBack }, title: m.title, titleMode: 'onScroll' }}>
      <OfflineBanner screen="recipes" tracker={tracker} />
      <TopBarHeading>
        <Text variant="displayLg" role="heading" aria-level={1}>
          {m.title}
        </Text>
      </TopBarHeading>
      {search}
      {tabs}
      {body}
      {menu.sheet}
    </PushedScreen>
  );
}
