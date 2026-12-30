import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { ListVisibility } from '@cocon/schemas';
import type { StoredList } from '@cocon/data';
import { BottomSheet, Button, Icon, ListTypeIcon, SettingRow, Text, cn, focusRing, type IconName } from '@cocon/ui';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { VisibilityField } from './NewListSheet';
import type { ListNews } from './use-follow';

const f = strings.lists.follow;
const s = strings.lists.settings;

export interface FollowedListSettingsProps {
  list: StoredList;
  me: string;
  online: boolean;
  visible?: boolean;
  onClose: () => void;
  onDismissed?: () => void;
  onVisibility: (visibility: ListVisibility) => Promise<void>;
  /** Spec 118 FR-006: this person's own switch; undefined on the web. */
  news?: ListNews;
  onNotifications: () => void;
  onMakeOurs: () => void;
  /** Trakt lists only. */
  onSeeSource?: () => void;
  onUnfollow: () => void;
}

/** A followed list's List settings (spec 112 FR-009, every kind since 115 FR-014; OC-RecipeListFollowedSettings, OC-FollowedListNotif): whose it is, whether it tells me what's new (118), Who sees it, Make it ours, Unfollow. */
export function FollowedListSettings({ list, me, online, visible = true, onClose, onDismissed, onVisibility, news, onNotifications, onMakeOurs, onSeeSource, onUnfollow }: FollowedListSettingsProps) {
  const toast = useToast();
  const [visibility, setVisibility] = useState(list.visibility);
  const mine = list.created_by === me;
  // Only lists of these kinds can be followed (spec 115).
  const kind = list.type === 'recipe' || list.type === 'gift' ? list.type : 'movie';
  const maker = list.follows_maker;
  const madeBy = maker && list.follows_source === 'cocon' ? f.madeByFamily[kind](maker) : maker ? f.madeBy(maker, f.source.trakt) : f.madeOn(f.source[list.follows_source ?? 'trakt']);

  const action = (icon: IconName, title: string, sub: string | null, onPress: () => void, opts: { off?: boolean; chevron?: boolean; link?: boolean; last?: boolean }) => (
    <Pressable
      role={opts.link ? 'link' : 'button'}
      onPress={onPress}
      disabled={opts.off}
      aria-disabled={opts.off || undefined}
      className={cn('min-h-[56px] flex-row items-center gap-12 py-10', !opts.last && 'border-b-[1.5px] border-line', opts.off && 'opacity-50', focusRing)}
    >
      <Icon name={icon} size={22} color="olive" />
      <View className="min-w-0 flex-1">
        <Text size={16} weight="800">
          {title}
        </Text>
        {sub ? (
          <Text size={13} weight="600" color="ink-muted">
            {sub}
          </Text>
        ) : null}
      </View>
      {opts.chevron ? <Icon name="chevron-right" size={18} color="inkMuted" /> : null}
    </Pressable>
  );

  return (
    <BottomSheet visible={visible} kind="flow" title={s.title} onClose={onClose} onDismissed={onDismissed} closeLabel={strings.lists.menu.close}>
      <View className="flex-row items-center gap-12 rounded-xl bg-surface-card p-14">
        <ListTypeIcon kind={kind} />
        <View className="min-w-0 flex-1">
          <Text size={16} weight="900">
            {list.name}
          </Text>
          <Text size={13} weight="700" color="ink-muted">
            {madeBy}
          </Text>
        </View>
      </View>
      {news ? (
        <View className="rounded-xl bg-surface-card px-16 py-4">
          <SettingRow
            label={f.news[kind]}
            hint={news.turnedOff ? f.newsOff : f.newsHint}
            onHintPress={news.turnedOff ? onNotifications : undefined}
            value={news.on && !news.turnedOff}
            onValueChange={news.onChange}
            disabled={!online || news.turnedOff || news.loading}
            last
          />
        </View>
      ) : null}
      {/* A recipe list is always the family's (spec 114 FR-001). */}
      {kind === 'recipe' ? null : (
        <VisibilityField
          label={s.who}
          value={visibility}
          onChange={(v) => {
            setVisibility(v);
            onVisibility(v).catch(() => {
              setVisibility(list.visibility);
              toast.show({ text: s.saveFailed, tone: 'warn' });
            });
          }}
          hint={visibility === 'private' ? s.meHint : mine ? f.familyHint : s.notYours}
          disabled={!online || (!mine && visibility === 'family')}
        />
      )}
      <View className="rounded-xl bg-surface-card px-14">
        {action('copy', f.makeOurs, f.makeOursHint[kind], onMakeOurs, { off: !online, chevron: true, last: !onSeeSource })}
        {onSeeSource ? action('external', f.seeOnTrakt, null, onSeeSource, { link: true, last: true }) : null}
      </View>
      <View className="gap-8 pt-6">
        <Button label={f.unfollow} variant="danger-outline" block onPress={onUnfollow} disabled={!online} />
        <Text size={13} weight="600" color="ink-muted" align="center">
          {f.unfollowHint[kind]}
        </Text>
      </View>
    </BottomSheet>
  );
}
