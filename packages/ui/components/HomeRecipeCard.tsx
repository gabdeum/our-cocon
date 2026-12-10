import { Children, useState, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type HomeRecipeState = 'latest' | 'tonight' | 'cooking';

export interface HomeRecipeAction {
  label: string;
  /** "Resume Leek & bacon quiche" for screen readers. */
  accessibilityLabel: string;
  onPress: () => void;
}

export interface HomeRecipeCardProps {
  state: HomeRecipeState;
  /** "Latest recipe", "Tonight", "Cooking · step 3". */
  chip: string;
  title: string;
  /** "Added by Eva · yesterday", "Start at 18:45 · ready by 19:30", "Timer: 12:40 left". */
  info: string;
  /** Cooking: the info line is a running timer (honey), else on-ink. */
  infoIsTimer?: boolean;
  photoUri?: string;
  /** "Open {title}" or "Resume {title}". */
  openLabel: string;
  onPress: () => void;
  /** Cooking only: the ⋮ swaps the card for Resume · Done · Stop; ✕ closes. */
  menu?: { label: string; closeLabel: string; resume: HomeRecipeAction; done: HomeRecipeAction; stop: HomeRecipeAction };
  /** Offline: the menu's buttons keep their look, not pressable. */
  actionsDisabled?: boolean;
  /** The carousel's 300; else the column's width. */
  width?: number;
}

const chips: Record<HomeRecipeState, { icon: IconName; box: string; text: 'ink' | 'surface-page' }> = {
  latest: { icon: 'recipes', box: 'bg-surface-card', text: 'ink' },
  tonight: { icon: 'moon', box: 'bg-ink', text: 'surface-page' },
  cooking: { icon: 'pot', box: 'bg-honey', text: 'ink' },
};

/**
 * HomeRecipeCard README (OC-HomeRecipeCard, spec 096 FR-010–FR-013): Home's compact recipe card,
 * min 96 tall, radius 24, padding 8: an 80 photo (radius 18), a chip (22 tall, 12/900), the title
 * (17/900) and one info line (13/700), each on one line. Peach for the latest recipe and tonight's;
 * ink while it's cooking, with a ⋮ that swaps the content for Resume · Done · Stop.
 */
export function HomeRecipeCard({ state, chip, title, info, infoIsTimer, photoUri, openLabel, onPress, menu, actionsDisabled, width }: HomeRecipeCardProps) {
  const [open, setOpen] = useState(false);
  const dark = state === 'cooking';
  const c = chips[state];
  return (
    <View
      testID={`home-recipe-${state}`}
      className={cn('min-h-[96px] flex-row items-center gap-4 rounded-[24px] p-8', dark ? 'bg-ink' : 'bg-peach')}
      style={width ? { width } : undefined}
    >
      {open && menu ? (
        <View role="group" aria-label={menu.label} className="min-w-0 flex-1 gap-8 py-2 pl-6">
          <Text size={15} weight="900" color="surface-page" fit="oneLine">
            {title}
          </Text>
          <View className="flex-row gap-6">
            {([
              ['resume', menu.resume, 'bg-honey active:bg-honey-pressed', 'ink'],
              ['done', menu.done, 'bg-ink-lift active:opacity-80', 'surface-page'],
              ['stop', menu.stop, 'bg-ink-lift active:opacity-80', 'danger-on-ink'],
            ] as const).map(([key, action, box, text]) => (
              <Pressable
                key={key}
                role="button"
                aria-label={action.accessibilityLabel}
                disabled={actionsDisabled}
                aria-disabled={actionsDisabled || undefined}
                onPress={() => {
                  setOpen(false);
                  action.onPress();
                }}
                className={cn('h-control-md min-w-0 flex-1 basis-0 items-center justify-center rounded-[14px] px-8', box, focusRing)}
              >
                <Text size={14} weight={key === 'resume' ? '900' : '800'} color={text} fit="oneLine">
                  {action.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : (
        <Pressable role="link" aria-label={openLabel} onPress={onPress} className={cn('min-w-0 flex-1 flex-row items-center gap-12 rounded-[18px]', focusRing)}>
          <View aria-hidden className={cn('h-[80px] w-[80px] flex-none items-center justify-center overflow-hidden rounded-[18px]', dark ? 'bg-ink-lift' : 'bg-surface-page')}>
            {photoUri ? <Image source={{ uri: photoUri }} style={{ width: 80, height: 80 }} /> : <Icon name="recipes" size={26} color={dark ? 'onInk' : 'peachInk'} />}
          </View>
          <View aria-hidden className="min-w-0 flex-1 gap-[3px]">
            <View className={cn('h-[22px] max-w-full flex-row items-center gap-[5px] self-start rounded-pill px-8', c.box)}>
              <Icon name={c.icon} size={14} color={c.text === 'ink' ? 'ink' : 'surfacePage'} />
              <Text size={12} weight="900" color={c.text} fit="oneLine">
                {chip}
              </Text>
            </View>
            <Text size={17} weight="900" color={dark ? 'surface-page' : 'ink'} fit="oneLine">
              {title}
            </Text>
            <Text size={13} weight="700" color={dark ? (infoIsTimer ? 'honey' : 'on-ink') : 'peach-ink'} tabular={infoIsTimer} fit="oneLine">
              {info}
            </Text>
          </View>
        </Pressable>
      )}
      {menu ? (
        <Pressable
          role="button"
          aria-label={open ? menu.closeLabel : menu.label}
          aria-expanded={open}
          // 36 wide as drawn; the target still reaches 44.
          hitSlop={{ left: 4, right: 4 }}
          onPress={() => setOpen((o) => !o)}
          className={cn('h-control-md w-[36px] flex-none items-center justify-center rounded-[12px]', open ? 'bg-ink-lift' : 'active:bg-ink-lift', focusRing)}
        >
          <Icon name={open ? 'close' : 'more-vertical'} size={20} color="surfacePage" />
        </Pressable>
      ) : null}
    </View>
  );
}

/** HomeRecipeCard README › Carousel: 300 cards, 8 apart, out to the screen's edges, snapping to each card's start. */
export const HOME_CAROUSEL_CARD = 300;
const GAP = 8;

/** `bleed`: the screen's side margin the carousel reaches out into (20 on a phone; 0 inside a column). */
export function HomeCarousel({ label, bleed = 0, children }: { label: string; bleed?: number; children: ReactNode }) {
  const cards = Children.toArray(children);
  if (cards.length <= 1) return <>{cards}</>;
  return (
    <View role="region" aria-label={label} style={{ marginHorizontal: -bleed }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={HOME_CAROUSEL_CARD + GAP}
        snapToAlignment="start"
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: bleed, gap: GAP }}
      >
        {cards}
      </ScrollView>
    </View>
  );
}
