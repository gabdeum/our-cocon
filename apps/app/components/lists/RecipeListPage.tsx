import { useContext, useMemo, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { RecipeListItem, StoredList } from '@cocon/data';
import type { Tracker } from '@cocon/schemas';
import { Button, IconButton, PushedScreen, RecipeItem, RecipeItemSkeleton, SearchField, Text, theme, TopBarHeading, useLayoutTier } from '@cocon/ui';
import { memberName, recipeMeta, recipeSource } from '../../lib/recipe-format';
import { publicLine } from '../../lib/lists';
import { followedBy } from '../../lib/list-sources';
import { searchedRecipes } from '../../lib/recipe-lists';
import type { PhotoUrls } from '../../lib/recipe-photo';
import type { Member } from '../../lib/session';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';
import { GuestEditLine, type GuestEdit } from './GuestEditLine';

const c = strings.lists.classic;
const t = strings.lists.recipes;
const tones = ['peach', 'honey', 'sage'] as const;

export interface RecipeListPageProps {
  list: StoredList;
  /** Its recipes, last added first; undefined while they load. */
  recipes: readonly RecipeListItem[] | undefined;
  photoUrls: PhotoUrls;
  members: readonly Member[];
  /** How many families follow it, when it's public (spec 115). */
  followers?: number;
  /** What a guest changed last through the link, with its Undo (spec 120). */
  guestEdit?: GuestEdit | null;
  failed?: boolean;
  onRetry: () => void;
  tracker: Tracker;
  online: boolean;
  onBack?: () => void;
  onShare?: () => void;
  onSettings: () => void;
  onOpen: (recipeId: string) => void;
  onChoose: () => void;
}

/**
 * A recipe list (spec 114 FR-007; OC-RecipeList, OC-RecipeList-Wide): "Recipes", its name and how
 * many, a search, the rows of the Recipes tab (two columns from 600), and "Choose recipes" fixed at
 * the bottom. One the family follows (spec 115 FR-013, OC-RecipeListFollowed): "Following · by Les
 * Martin", without Choose recipes.
 */
export function RecipeListPage({ list, recipes, photoUrls, members, followers, guestEdit, failed, onRetry, tracker, online, onBack, onShare, onSettings, onOpen, onChoose }: RecipeListPageProps) {
  const { tier } = useLayoutTier();
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const [query, setQuery] = useState('');
  const shown = useMemo(() => searchedRecipes(recipes ?? [], query), [recipes, query]);
  const wide = tier !== 'compact';
  const columns = wide ? 2 : 1;
  const rows = Array.from({ length: Math.ceil(shown.length / columns) }, (_, i) => shown.slice(i * columns, i * columns + columns));

  return (
    <View className="flex-1 bg-surface-page">
      <PushedScreen
        topBar={{
          back: onBack ? { label: c.back, onPress: onBack } : undefined,
          title: list.name,
          titleMode: 'onScroll',
          actions: (
            <>
              {onShare ? <IconButton icon="share" label={c.share(list.name)} variant="round" onPress={onShare} /> : null}
              <IconButton icon="settings" label={c.settings} variant="round" onPress={onSettings} disabled={!online} />
            </>
          ),
        }}
      >
        <View className="w-full gap-14 self-center" style={wide ? { maxWidth: theme.layout.listBody } : undefined}>
          <OfflineBanner screen="list" tracker={tracker} />
          <TopBarHeading className="gap-4">
            <Text variant="overline" color="ink-muted" uppercase>
              {list.follows_source ? followedBy(list) : t.eyebrow}
            </Text>
            <Text variant="displayLg" role="heading" aria-level={1}>
              {list.name}
            </Text>
            {recipes ? (
              <Text size={14} weight="700" color="ink-muted">
                {[t.count(recipes.length), publicLine(list, followers)].filter(Boolean).join(strings.lists.join)}
              </Text>
            ) : null}
            {guestEdit ? <GuestEditLine edit={guestEdit} online={online} /> : null}
          </TopBarHeading>
          {recipes === undefined ? (
            failed ? (
              <View className="gap-12">
                <Text color="ink-muted">{t.loadFailed}</Text>
                <Button label={strings.recipes.retry} variant="soft" size="sm" icon="retry" onPress={onRetry} />
              </View>
            ) : (
              <View role="progressbar" aria-label={strings.recipes.loading} aria-busy className="gap-14">
                <RecipeItemSkeleton />
                <RecipeItemSkeleton />
              </View>
            )
          ) : recipes.length === 0 ? (
            <Text color="ink-muted">{t.empty}</Text>
          ) : (
            <>
              <SearchField
                label={strings.recipes.searchLabel}
                placeholder={strings.recipes.searchPlaceholder}
                value={query}
                onChangeText={setQuery}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
              />
              {shown.length === 0 ? <Text color="ink-muted">{t.noMatch(query.trim())}</Text> : null}
              <View role="list" className="gap-14">
                {rows.map((row, i) => (
                  <View key={row[0]?.id ?? i} className="flex-row gap-14">
                    {row.map((r, j) => (
                      <View key={r.id} role="listitem" className="min-w-0 flex-1">
                        <RecipeItem
                          name={r.name}
                          meta={recipeMeta(r)}
                          author={recipeSource(r, memberName(r.created_by, members))}
                          placeholderTone={tones[(i * columns + j) % tones.length]}
                          photoUri={r.photo_path ? photoUrls[r.photo_path] : undefined}
                          onPress={() => onOpen(r.id)}
                        />
                      </View>
                    ))}
                    {row.length < columns ? <View className="flex-1" /> : null}
                  </View>
                ))}
              </View>
            </>
          )}
        </View>
      </PushedScreen>
      {list.follows_source ? null : (
        <View className="bg-surface-page px-20 pt-12" style={{ paddingBottom: Math.max(12, bottomInset), boxShadow: theme.shadow.bar }}>
          <View className="w-full self-center" style={wide ? { maxWidth: theme.layout.listBody } : undefined}>
            <Button label={t.choose} variant="olive" icon="plus" block onPress={onChoose} disabled={!online || recipes === undefined} />
          </View>
        </View>
      )}
    </View>
  );
}
