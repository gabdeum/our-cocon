import type { Ref } from 'react';
import { Pressable, View, type HostInstance } from 'react-native';
import { cn, focusRing } from '../cn';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { Text } from './Text';

export interface CheckinRowProps {
  /** "2-minute check-in". */
  title: string;
  /** "Cooking mode and groceries · 5 questions", or when a snoozed one is back. */
  detail: string;
  /** "+1 month" (sage), founders only. */
  tag?: string;
  /** "Snoozed": the soft pill in the tag's place. */
  snoozed?: string;
  /** The whole row opens the form. `openLabel`: "Open the 2-minute check-in". */
  onOpen: () => void;
  openLabel: string;
  /** The ⋮ (Later, Skip). `menuLabel`: "More for the check-in". */
  onMenu?: () => void;
  menuLabel?: string;
  menuExpanded?: boolean;
  /** The ⋮, for its menu to point at and give focus back to. */
  menuRef?: Ref<HostInstance>;
  /** The last row: no divider under it. */
  last?: boolean;
}

/**
 * CheckinRow README (spec 082, OC-CheckinReminderRow): a family check-in among the reminders.
 * Honey disc with a speech bubble · title with "+1 month" beside it, and the detail under them, all
 * one button that opens the form (no tick box), then a ⋮ for Later and Skip. Soft fill, min 72.
 */
export function CheckinRow({ title, detail, tag, snoozed, onOpen, openLabel, onMenu, menuLabel, menuExpanded, menuRef, last = false }: CheckinRowProps) {
  return (
    <View className={cn('py-4', !last && 'border-b-[1.5px] border-line')}>
      <View className="min-h-[72px] flex-row items-center rounded-lg bg-surface-soft">
        <Pressable role="button" aria-label={openLabel} onPress={onOpen} className={cn('min-h-[72px] min-w-0 flex-1 flex-row items-center gap-12 rounded-lg p-14 active:bg-surface-soft-pressed', focusRing)}>
          <View className="h-[44px] w-[44px] flex-none items-center justify-center rounded-full bg-honey">
            <Icon name="chat" size={22} color="ink" />
          </View>
          <View className="min-w-0 flex-1 gap-[2px]">
            {/* The tag (or "Snoozed") right after the title, on its line; it wraps under a long title. */}
            <View className="flex-row flex-wrap items-center gap-x-8 gap-y-4">
              <Text size={16} weight="900" className="shrink">
                {title}
              </Text>
              {snoozed ? (
                <View className="flex-none rounded-full bg-surface-card px-8 py-[3px]">
                  <Text size={12} weight="900" color="ink-muted">
                    {snoozed}
                  </Text>
                </View>
              ) : tag ? (
                <View className="flex-none rounded-pill bg-sage px-10 py-4">
                  <Text variant="tag" weight="800" color="olive-deep" numberOfLines={1}>
                    {tag}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text variant="caption" weight="600" color="ink-muted">
              {detail}
            </Text>
          </View>
        </Pressable>
        {onMenu && menuLabel ? <IconButton ref={menuRef} icon="more-vertical" label={menuLabel} variant="soft" expanded={menuExpanded} aria-haspopup="menu" onPress={onMenu} className="mr-6" /> : null}
      </View>
    </View>
  );
}
