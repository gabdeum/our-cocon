import type { ReactNode } from 'react';
import { Image, Pressable, View } from 'react-native';
import { useLargeText } from '../a11y';
import { cn, focusRing } from '../cn';
import { Thumb } from './Card';
import { Icon } from './Icon';
import { Text } from './Text';

export type ThumbTone = 'peach' | 'honey' | 'sage';
const thumbs: Record<ThumbTone, string> = { peach: 'bg-peach', honey: 'bg-honey', sage: 'bg-sage' };

export interface RecipeItemProps {
  name: string;
  /** "1 h 10 · Serves 6 · 2 variants". */
  meta: string;
  /** The recipe's source (spec 051 FR-015): "La Cuisine de Mamie · p. 48", "ChatGPT" or "Mia". Left out on a shared list (spec 114). */
  author?: string;
  photoUri?: string;
  placeholderTone?: ThumbTone;
  onPress: () => void;
  /** `sm` in the list beside a recipe (spec 067): 64 thumbnail, radius 20, padding 8. */
  size?: 'md' | 'sm';
  /** The recipe open beside the list: 2 px olive border, `aria-current`. */
  current?: boolean;
  /** At the card's right, outside the link: the row's ⋮, which opens its menu sheet (spec 120). */
  trailing?: ReactNode;
}

/**
 * Loading state (RecipeItem README › States; Patterns.md › Loading): surface-soft blocks at the size
 * of the thumbnail, name, meta and author, no spinner. Hidden from screen readers; the list says
 * it is loading.
 */
export function RecipeItemSkeleton() {
  return (
    <View aria-hidden testID="recipe-item-skeleton" className="flex-row items-center gap-14 rounded-xl bg-surface-card p-10">
      <View className="h-[84px] w-[84px] rounded-lg bg-surface-soft" />
      <View className="min-w-0 flex-1 gap-8">
        <View className="h-[18px] w-3/4 rounded-xs bg-surface-soft" />
        <View className="h-[14px] w-1/2 rounded-xs bg-surface-soft" />
        <View className="h-[13px] w-1/3 rounded-xs bg-surface-soft" />
      </View>
    </View>
  );
}

/** A recipe in a list (RecipeItem README): 84 thumbnail, name (2 lines), meta, author. */
export function RecipeItem({ name, meta, author, photoUri, placeholderTone = 'peach', onPress, size = 'md', current = false, trailing }: RecipeItemProps) {
  const largeText = useLargeText();
  const sm = size === 'sm';
  const thumb = sm ? 'h-[64px] w-[64px] rounded-[14px]' : 'h-[84px] w-[84px] rounded-lg';
  const row = (
    <Pressable
      role="link"
      onPress={onPress}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'flex-row items-center bg-surface-card active:bg-surface-card-pressed',
        sm ? 'gap-12 rounded-[20px] border-2 p-8' : 'gap-14 rounded-xl p-10',
        sm && (current ? 'border-olive' : 'border-transparent'),
        trailing ? 'min-w-0 flex-1' : undefined,
        focusRing,
      )}
    >
      {photoUri ? (
        <Image source={{ uri: photoUri }} resizeMode="cover" className={thumb} />
      ) : (
        <View aria-hidden className={cn(thumb, thumbs[placeholderTone])} />
      )}
      <View className="min-w-0 flex-1">
        <Text size={17} weight="900" numberOfLines={largeText ? undefined : 2}>
          {name}
        </Text>
        <Text size={14} weight="600" color="ink-muted" className="mt-[2px]">
          {meta}
        </Text>
        {author ? (
          <Text size={13} weight="700" color="olive" className="mt-6">
            {author}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
  if (!trailing) return row;
  return (
    <View className="flex-row items-center rounded-xl bg-surface-card pr-6">
      {row}
      {trailing}
    </View>
  );
}

export interface RecipeSummaryProps {
  name: string;
  /** "From the Our Cocon family". */
  sub: string;
  photoUri?: string;
  /** The photo's screen-reader name. */
  photoLabel: string;
}

/**
 * A recipe named at the top of a sheet (RecipeItem README › Summary; OC-Share): 64 thumbnail,
 * name and one line under it, on a white card. Not tappable.
 */
export function RecipeSummary({ name, sub, photoUri, photoLabel }: RecipeSummaryProps) {
  const largeText = useLargeText();
  return (
    <View className="flex-row items-center gap-12 rounded-[20px] bg-surface-card p-10">
      {photoUri ? (
        <Image source={{ uri: photoUri }} resizeMode="cover" role="img" aria-label={photoLabel} className="h-[64px] w-[64px] rounded-[14px]" />
      ) : (
        <View aria-hidden className="h-[64px] w-[64px] items-center justify-center rounded-[14px] bg-peach">
          <Text size={22} weight="900" color="peach-ink">
            {name.charAt(0).toUpperCase()}
          </Text>
        </View>
      )}
      <View className="min-w-0 flex-1">
        <Text size={17} weight="900" numberOfLines={largeText ? undefined : 2}>
          {name}
        </Text>
        <Text size={14} weight="600" color="ink-muted">
          {sub}
        </Text>
      </View>
    </View>
  );
}

export interface GroceryRecipeCardProps {
  name: string;
  /** "3 items on the list · serves 6", or "From a deleted recipe". */
  meta: string;
  photoUri?: string;
  /** Screen-reader names: "Open Leek & bacon quiche", "More for Leek & bacon quiche". */
  openLabel: string;
  moreLabel: string;
  /** Null for a recipe in Recently deleted: the body does nothing. */
  onOpen: (() => void) | null;
  /** Null while its items are being added: no "…" yet. */
  onMore: (() => void) | null;
  /** Its items are on their way (spec 022): the meta ("Adding 8 items…") is announced politely. */
  pending?: boolean;
}

/**
 * A recipe on the grocery list (RecipeItem README › Grocery card; OC-Groceries, spec 052 FR-006):
 * soft, radius 18. The body (40 thumbnail, name, meta) opens the recipe; the 48 × 60 "…"
 * at the right opens its menu.
 */
export function GroceryRecipeCard({ name, meta, photoUri, openLabel, moreLabel, onOpen, onMore, pending = false }: GroceryRecipeCardProps) {
  const body = (
    <>
      {/* The name is right beside it: the photo isn't read again (spec 030). */}
      <Thumb uri={photoUri} />
      <View className="min-w-0 flex-1">
        <Text size={15} weight="800">
          {name}
        </Text>
        <Text size={13} weight="600" color="ink-muted" role={pending ? 'status' : undefined} aria-live={pending ? 'polite' : undefined}>
          {meta}
        </Text>
      </View>
    </>
  );
  return (
    <View className={cn('flex-row items-center rounded-[18px] bg-surface-soft', pending && 'pr-12')} testID={pending ? 'grocery-recipe-pending' : undefined}>
      {onOpen ? (
        <Pressable role="link" aria-label={openLabel} onPress={onOpen} className={cn('min-w-0 flex-1 flex-row items-center gap-10 rounded-[18px] py-10 pl-12 active:bg-surface-soft-pressed', focusRing)}>
          {body}
        </Pressable>
      ) : (
        <View className="min-w-0 flex-1 flex-row items-center gap-10 py-10 pl-12">{body}</View>
      )}
      {onMore ? (
        <Pressable role="button" aria-label={moreLabel} onPress={onMore} className={cn('h-[60px] w-[48px] items-center justify-center rounded-[18px] active:bg-surface-soft-pressed', focusRing)}>
          <Icon name="more-vertical" size={22} color="ink" />
        </Pressable>
      ) : null}
    </View>
  );
}
