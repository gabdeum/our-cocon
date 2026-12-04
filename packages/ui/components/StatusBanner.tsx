import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { Icon, type IconName } from './Icon';
import { IconButton } from './IconButton';
import { Link } from './Button';
import { Text } from './Text';

export interface StatusBannerProps {
  /** "Recipe deleted". */
  message: string;
  /** `warn` for offline (Patterns.md › Offline); `honey` for something coming up soon (spec 095: the free time ending). */
  tone?: 'sage' | 'warn' | 'honey';
  /** The trailing button: "Undo", or "Reload" when someone else just changed what you're looking at. */
  actionLabel?: string;
  onAction?: () => void;
  /** Draws the button as a round icon (Undo, Try again) with `actionLabel` as its name (spec 053). */
  actionIcon?: IconName;
  /** A text button before the round one: "See the list" beside Undo. */
  linkLabel?: string;
  onLink?: () => void;
  /** A round ✕ at the end ("Dismiss"): the toast always has one (spec 053). */
  dismissLabel?: string;
  onDismiss?: () => void;
  /**
   * The whole banner is one button, with a chevron at its end (spec 095: the plan banners open the
   * paywall). `pressHint` says where it goes, for screen readers. Not with the other buttons.
   */
  onPress?: () => void;
  pressHint?: string;
  className?: string;
}

/** Confirmation with Undo (StatusBanner README › oc-status). Never stack two; a new one replaces the old. */
export function StatusBanner({ message, tone = 'sage', actionLabel, onAction, actionIcon, linkLabel, onLink, dismissLabel, onDismiss, onPress, pressHint, className }: StatusBannerProps) {
  const color = tone === 'warn' ? 'warn' : 'ink';
  const fill = tone === 'warn' ? 'bg-warn-soft' : tone === 'honey' ? 'bg-honey' : 'bg-sage';
  if (onPress) {
    return (
      <Pressable
        role="button"
        aria-label={message}
        accessibilityHint={pressHint}
        onPress={onPress}
        className={cn('min-h-control-lg flex-row items-center justify-between gap-8 rounded-[18px] py-8 pl-16 pr-12', fill, focusRing, className)}
      >
        {({ pressed }) => (
          <>
            <Text size={15} weight="800" color={color} className={cn('flex-1', pressed && 'opacity-80')}>
              {message}
            </Text>
            <Icon name="chevron-right" size={18} color={color} />
          </>
        )}
      </Pressable>
    );
  }
  return (
    <View
      role="status"
      aria-live="polite"
      className={cn('min-h-control-lg flex-row items-center justify-between gap-8 rounded-[18px] pl-16 pr-8', onDismiss && 'py-8', fill, className)}
    >
      <Text size={15} weight="800" color={color} className="flex-1">
        {message}
      </Text>
      {linkLabel && onLink ? (
        <Pressable role="button" onPress={onLink} className={cn('h-control-md justify-center px-12', focusRing)}>
          <Text size={15} weight="900" color={color} underline>
            {linkLabel}
          </Text>
        </Pressable>
      ) : null}
      {actionLabel && onAction && actionIcon ? (
        <IconButton variant="tint" icon={actionIcon} iconSize={20} iconColor={color} label={actionLabel} onPress={onAction} />
      ) : actionLabel && onAction ? (
        <Pressable role="button" onPress={onAction} className={cn('h-control-md justify-center px-12', focusRing)}>
          <Text size={15} weight="900" color={color} underline>
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
      {dismissLabel && onDismiss ? <IconButton variant="tint" icon="close" iconSize={20} iconColor={color} label={dismissLabel} onPress={onDismiss} /> : null}
    </View>
  );
}

/** "Mia is shopping" (oc-presence): sage pill with an 8 px olive dot. */
export function Presence({ label }: { label: string }) {
  return (
    <View className="self-start flex-row items-center gap-6 rounded-pill bg-sage px-12 py-[7px]">
      <View aria-hidden className="h-8 w-8 rounded-full bg-olive" />
      <Text size={13} weight="800">
        {label}
      </Text>
    </View>
  );
}

/** "Screen stays on" (oc-awake): sage pill, olive-deep text, 16 px screen-on icon. */
export function AwakeChip({ label }: { label: string }) {
  return (
    <View className="self-start flex-row items-center gap-6 rounded-pill bg-sage px-12 py-8">
      <Icon name="screen-on" size={16} color="oliveDeep" />
      <Text size={13} weight="800" color="olive-deep">
        {label}
      </Text>
    </View>
  );
}

export interface SuccessPanelProps {
  title: string;
  body: string;
  undoLabel?: string;
  onUndo?: () => void;
  /** The two buttons under it (see Add to groceries). */
  actions: ReactNode;
}

/** Full-screen success (StatusBanner README): 72 sage disc with a 34 check, title, body, Undo, buttons. */
export function SuccessPanel({ title, body, undoLabel, onUndo, actions }: SuccessPanelProps) {
  return (
    <View role="status" className="items-center gap-12">
      <View className="h-[72px] w-[72px] items-center justify-center rounded-full bg-sage">
        <Icon name="check" size={34} />
      </View>
      <Text size={22} weight="900" align="center" role="heading">
        {title}
      </Text>
      <Text size={15} weight="600" color="ink-muted" align="center">
        {body}
      </Text>
      {undoLabel && onUndo ? <Link label={undoLabel} onPress={onUndo} underline className="self-center" /> : null}
      <View className="gap-10 self-stretch">{actions}</View>
    </View>
  );
}
