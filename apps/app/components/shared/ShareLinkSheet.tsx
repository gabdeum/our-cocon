import { useState } from 'react';
import { View } from 'react-native';
import { BottomSheet, Button, Callout, Card, Dialog, Link, LinkField, Overline, SettingRow, ShareTile, Text } from '@cocon/ui';
import { strings } from '../../strings';
import { endsText } from '../../lib/grocery-share';
import { DurationPills } from './DurationPills';
import { useShareLink, type ShareLinkApi, type ShareLinkKind } from './use-share-link';

const s = strings.groceryShare;

export interface ShareLinkSheetProps {
  kind: ShareLinkKind & {
    title: string;
    info: (canEdit: boolean) => string;
    /** The permission switch. */
    editLabel: string;
  };
  api: ShareLinkApi;
  /** The list as plain text, null with nothing to copy. */
  listText: string | null;
  use24h: boolean;
  onClose: () => void;
}

/**
 * Share the grocery list by link, for a while, or copy it as text (spec 072;
 * design/ui/OC-ShareGroceries.md). Every other list has its own sheet since spec 115 (ShareListSheet).
 */
export function ShareLinkSheet({ kind, api, listText, use24h, onClose }: ShareLinkSheetProps) {
  const { link, url, busy, duration, access, copied, ensure, copyLink, send, copyText, change, stop } = useShareLink(kind, api, listText);
  const canEdit = access !== 'look';
  const [confirmStop, setConfirmStop] = useState(false);

  const field = url ?? (busy ? s.creating : s.notShared);
  const ends = link ? (endsText(link.expires_at, { endsToday: s.endsToday, endsOn: s.endsOn }, use24h) ?? s.untilStopped) : null;
  return (
    <>
      <BottomSheet visible title={kind.title} closeLabel={s.close} onClose={onClose} closeButton>
        <Callout variant="info" icon="view-only" text={kind.info(canEdit)} />

        <View className="gap-8">
          <Overline>{s.howLong}</Overline>
          <DurationPills value={duration} disabled={busy} onChange={(d) => void change({ duration: d })} />
        </View>

        <Card className="gap-0 px-16 py-4">
          <SettingRow label={kind.editLabel} value={canEdit} disabled={busy} onValueChange={(on) => void change({ access: on ? 'tick' : 'look' })} last />
        </Card>

        <View className="gap-6">
          {link ? (
            <LinkField label={s.linkLabel} value={field} actionLabel={copied ? s.copied : s.copy} onAction={() => void copyLink()} />
          ) : (
            <LinkField label={s.linkLabel} value={field} actionLabel={s.create} actionDisabled={busy} onAction={() => void ensure().catch(() => undefined)} />
          )}
          {ends ? (
            <Text size={14} color="ink-muted">
              {ends}
            </Text>
          ) : null}
        </View>

        <View className="flex-row gap-10">
          <ShareTile label={s.message} icon="message" tone="honey" disabled={!link} onPress={() => void send()} />
          <ShareTile label={s.email} icon="mail" disabled={!link} onPress={() => void send()} />
          <ShareTile label={s.more} icon="more" disabled={!link} onPress={() => void send()} />
        </View>

        <Button label={s.copyText} variant="soft" block onPress={() => void copyText()} />

        {link ? <Link label={s.stop} tone="warn" className="self-center px-8" onPress={() => setConfirmStop(true)} /> : null}
      </BottomSheet>
      <Dialog
        visible={confirmStop}
        icon="view-only"
        title={s.stopTitle}
        body={s.stopBody}
        confirmLabel={s.stopConfirm}
        onConfirm={() => {
          setConfirmStop(false);
          void stop();
        }}
        cancelLabel={s.stopKeep}
        onCancel={() => setConfirmStop(false)}
      />
    </>
  );
}
