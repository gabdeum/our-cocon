import { View } from 'react-native';
import { BottomSheet, Button, IconTile, Link, Tag, Text, type ColorName, type IconName, type IconTileTone } from '@cocon/ui';
import { FOUNDERS_CAP } from '@cocon/schemas';
import { strings } from '../../strings';

const t = strings.founders;

export interface FoundersInviteSheetProps {
  /** Null: closed. */
  placesLeft: number | null;
  joining?: boolean;
  onJoin: () => void;
  /** "Not now", the scrim or a swipe down. */
  onNotNow: () => void;
}

const rows: { icon: IconName; tone: IconTileTone; iconColor?: ColorName; title: string; sub: string }[] = [
  { icon: 'chat', tone: 'sage', iconColor: 'oliveDeep', title: t.checkinTitle, sub: t.checkinSub },
  { icon: 'gift', tone: 'honey', title: t.freeTitle, sub: t.freeSub },
  { icon: 'sun', tone: 'soft', title: t.ideasTitle, sub: t.ideasSub },
];

/**
 * Spec 080 FR-006 (OC-FoundersInvite, design/ui/feedback-surveys-ui.md): places left, what founders
 * get, "Join the circle" and "Not now".
 */
export function FoundersInviteSheet({ placesLeft, joining = false, onJoin, onNotNow }: FoundersInviteSheetProps) {
  return (
    <BottomSheet
      visible={placesLeft !== null}
      onClose={onNotNow}
      titleSize="display"
      eyebrow={<Tag label={t.placesLeft(placesLeft ?? 0, FOUNDERS_CAP)} tone="honey" />}
      title={t.title}
      lead={t.lead}
      closeLabel={t.close}
      footer={
        <View className="items-center gap-8">
          <Button label={t.join} variant="ink" block busy={joining} busyLabel={t.joining} onPress={onJoin} />
          <Link label={t.notNow} weight="700" className="self-center" disabled={joining} onPress={onNotNow} />
        </View>
      }
    >
      <View role="list" className="rounded-xl bg-surface-card py-4">
        {rows.map((r, i) => (
          <View key={r.icon} role="listitem" className={i < rows.length - 1 ? 'flex-row items-center gap-12 border-b-[1.5px] border-line px-14 py-10' : 'flex-row items-center gap-12 px-14 py-10'}>
            <IconTile icon={r.icon} tone={r.tone} iconColor={r.iconColor} round />
            <View className="min-w-0 flex-1 gap-2">
              <Text size={16} weight="800">
                {r.title}
              </Text>
              <Text size={13} weight="600" color="ink-muted">
                {r.sub}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </BottomSheet>
  );
}
