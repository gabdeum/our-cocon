import type { ReactNode } from 'react';
import { Pressable, View, type PressableProps } from 'react-native';
import { pressedState } from '../a11y';
import { cn, focusRing } from '../cn';
import { Avatar, type AvatarColor } from './Avatar';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

interface ToggleProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  selected?: boolean;
  className?: string;
}

/**
 * Filter pill (Pill README › filter): 40 tall, honey when selected. Multi-select filters.
 * `opens`: a down arrow, for a pill that opens a sheet to pick one thing and then shows its name
 * (Recipes' "Lists", spec 114); at most 180 wide, a long name ends in "…".
 */
export function Pill({ label, selected = false, opens = false, className, ...props }: ToggleProps & { opens?: boolean }) {
  return (
    <Pressable
      role="button"
      hitSlop={2}
      aria-haspopup={opens ? 'dialog' : undefined}
      {...(opens ? null : pressedState(selected))}
      className={cn(
        'h-[40px] flex-row items-center rounded-pill',
        opens ? 'max-w-[180px] gap-4 pl-14 pr-10' : 'gap-6 px-14',
        selected ? 'bg-honey active:bg-honey-pressed' : 'bg-surface-soft active:bg-surface-soft-pressed',
        focusRing,
        className,
      )}
      {...props}
    >
      <Text size={14} weight={selected ? '800' : '700'} numberOfLines={1} className={opens ? 'min-w-0 shrink' : undefined}>
        {label}
      </Text>
      {opens ? <Icon name="chevron-down" size={18} color="ink" /> : null}
    </Pressable>
  );
}

/**
 * Toggle (Pill README › toggle): a round 44 icon button that shows or hides something, remembered;
 * olive when on, white when off. `label` names it for screen readers (the calendar's "Reminders",
 * spec 058).
 */
export function TogglePill({ label, selected = false, icon, className, ...props }: ToggleProps & { icon: IconName }) {
  return (
    <Pressable
      role="button"
      aria-label={label}
      {...pressedState(selected)}
      className={cn(
        'h-control-md w-[44px] flex-none items-center justify-center rounded-pill',
        selected ? 'bg-olive active:bg-olive-pressed' : 'bg-surface-card active:bg-surface-card-pressed',
        focusRing,
        className,
      )}
      {...props}
    >
      <Icon name={icon} size={20} color={selected ? 'onOlive' : 'ink'} />
    </Pressable>
  );
}

/** "Filters · 1" (Pill README › filter button): ink, filter icon, opens the filter sheet. */
export function FilterButton({ label, className, ...props }: Omit<ToggleProps, 'selected'>) {
  return (
    <Pressable
      role="button"
      hitSlop={2}
      className={cn('h-[40px] flex-row items-center gap-6 rounded-pill bg-ink px-14 active:bg-ink-pressed', focusRing, className)}
      {...props}
    >
      <Icon name="filter" size={18} color="onOlive" />
      <Text size={14} weight="800" color="on-olive" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Choice (Pill README › choice): 44 tall, olive when selected. One choice that changes content. */
export function Choice({ label, selected = false, className, ...props }: ToggleProps) {
  return (
    <Pressable
      role="button"
      {...pressedState(selected)}
      className={cn(
        'h-control-md items-center justify-center rounded-pill px-18',
        selected ? 'bg-olive active:bg-olive-pressed' : 'bg-surface-soft active:bg-surface-soft-pressed',
        focusRing,
        className,
      )}
      {...props}
    >
      <Text size={15} weight="800" color={selected ? 'on-olive' : 'ink'} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export interface PersonPillProps extends ToggleProps {
  initial: string;
  color: AvatarColor;
}

/** Person (Pill README › person): 32 avatar + name; honey when selected (it's a filter). */
export function PersonPill({ label, initial, color, selected = false, className, ...props }: PersonPillProps) {
  return (
    <Pressable
      role="button"
      {...pressedState(selected)}
      className={cn(
        'h-control-md flex-row items-center gap-8 rounded-pill pl-6 pr-14',
        selected ? 'bg-honey active:bg-honey-pressed' : 'bg-surface-soft active:bg-surface-soft-pressed',
        focusRing,
        className,
      )}
      {...props}
    >
      <Avatar initial={initial} color={color} size="sm" />
      <Text size={14} weight="700" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export interface SuggestionPillProps extends Omit<PressableProps, 'children' | 'style'> {
  /** "Swim", emphasised. */
  title: string;
  /** "Morning", "17:30" or "All day", muted after a dot. */
  detail?: string;
  className?: string;
}

/**
 * A past choice to pick again (spec 053 FR-001): 40 tall, surface-soft, "**Swim** · Morning". Scrolls in a row.
 * At most 240 wide so the next pill shows: a long title ends in "…", the detail stays.
 */
export function SuggestionPill({ title, detail, className, ...props }: SuggestionPillProps) {
  return (
    <Pressable
      role="button"
      hitSlop={2}
      aria-label={detail ? `${title}, ${detail}` : title}
      className={cn('h-[40px] max-w-[240px] flex-row items-center rounded-pill bg-surface-soft px-14 active:bg-surface-soft-pressed', focusRing, className)}
      {...props}
    >
      <Text size={14} weight="800" numberOfLines={1} className="min-w-0 shrink">
        {title}
      </Text>
      {detail ? (
        <Text size={14} weight="600" color="ink-muted" numberOfLines={1} className="shrink-0">
          {` · ${detail}`}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** A row of pills: filters scroll horizontally (wrap them in a RowScroll), choices wrap. */
export function PillRow({ children, wrap = true, label, className }: { children: ReactNode; wrap?: boolean; /** Names the row for screen readers, as a group. */ label?: string; className?: string }) {
  return <View {...(label ? { role: 'group' as const, 'aria-label': label } : {})} className={cn('flex-row items-center gap-8', wrap && 'flex-wrap', className)}>{children}</View>;
}

export interface RemovablePillProps {
  label: string;
  /** The × button's screen-reader name: "Remove Cooking mode, used a lot". */
  removeLabel: string;
  onRemove: () => void;
  className?: string;
}

/**
 * Removable (RemovablePill README): a chosen item in an ordered list, olive like a selected
 * choice, with a 36 px × inside a 44 tall pill to take it out (OC-AdminCheckins › "Ask these next").
 */
export function RemovablePill({ label, removeLabel, onRemove, className }: RemovablePillProps) {
  return (
    <View className={cn('h-control-md flex-row items-center gap-4 rounded-pill bg-olive pl-16 pr-6', className)}>
      <Text size={15} weight="800" color="on-olive" numberOfLines={1} className="shrink">
        {label}
      </Text>
      <Pressable role="button" aria-label={removeLabel} hitSlop={4} onPress={onRemove} className={cn('h-[36px] w-[36px] items-center justify-center rounded-full active:bg-olive-pressed', focusRing)}>
        <Icon name="close" size={18} color="onOlive" />
      </Pressable>
    </View>
  );
}

/** Add (RemovablePill README): the dashed "+ Add …" pill closing a row of RemovablePills. */
export function AddPill({ label, className, ...props }: Omit<ToggleProps, 'selected'>) {
  return (
    <Pressable
      role="button"
      className={cn('h-control-md items-center justify-center rounded-pill border-2 border-dashed border-line-dashed px-16 active:bg-surface-soft', focusRing, className)}
      {...props}
    >
      <Text size={15} weight="800" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}
