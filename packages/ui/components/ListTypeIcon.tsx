import type { IconName } from './Icon';
import { IconTile, type IconTileTone } from './IconTile';

/** Groceries, or one of the list types of spec 105 (classic, gift, movie; recipe, spec 114). */
export type ListTypeIconKind = 'groceries' | 'classic' | 'gift' | 'movie' | 'recipe';

/** Each kind's tone and icon (design/ui/OC-Lists.md): the tone says the kind, never decoration. */
const looks: Record<ListTypeIconKind, { tone: IconTileTone; icon: IconName }> = {
  groceries: { tone: 'honey', icon: 'groceries' },
  classic: { tone: 'sage', icon: 'lists' },
  gift: { tone: 'peach', icon: 'gift' },
  movie: { tone: 'soft', icon: 'movie' },
  recipe: { tone: 'honey', icon: 'recipes' },
};

/**
 * The 40 tile leading a list's row in the Lists tab (ListTypeIcon README, spec 105): what kind of
 * list it is. Decorative: the row says it in words.
 */
export function ListTypeIcon({ kind, size = 'md' }: { kind: ListTypeIconKind; size?: 'xs' | 'md' }) {
  const { tone, icon } = looks[kind];
  return <IconTile icon={icon} tone={tone} size={size} />;
}
