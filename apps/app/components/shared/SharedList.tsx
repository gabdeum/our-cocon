import { useMemo } from 'react';
import { Linking, View } from 'react-native';
import { Button, ListRowSkeleton, NoteText, PublicListScreen, Text } from '@cocon/ui';
import { checklistItemAt } from '@cocon/schemas';
import { strings } from '../../strings';
import { endsText } from '../../lib/grocery-share';
import { openNoteLink, readNotes } from '../../lib/notes';
import { useToast } from '../../lib/toast';
import type { SharedListLoad, SharedTickResult } from '../../lib/shared-list';

const v = strings.sharedList;

export interface SharedListProps {
  /** The page's address as the pill shows it: "app.ourcocon.com/l/…". */
  address: string;
  /** Undefined while loading; 'failed' when the endpoint couldn't be reached. */
  load: SharedListLoad | 'failed' | undefined;
  use24h: boolean;
  onRetry: () => void;
  /** FR-007: tick or untick the box on that line (from 0) of the body shown. */
  onTick: (line: number, checked: boolean) => Promise<SharedTickResult>;
  openUrl?: (url: string) => unknown;
}

/** A shared list's public page (spec 106 FR-006, FR-007; design/ui/OC-Lists.md › Sharing). */
export function SharedList({ address, load, use24h, onRetry, onTick, openUrl = (url) => Linking.openURL(url) }: SharedListProps) {
  const toast = useToast();
  const list = load !== undefined && load !== 'failed' && load.kind === 'shared' ? load.list : null;
  const blocks = useMemo(() => (list ? readNotes(list.body).blocks : []), [list]);
  const frame = { address, addressLabel: v.address(address) };

  if (load === undefined) {
    return (
      <PublicListScreen {...frame}>
        <View role="progressbar" aria-label={v.loading} aria-busy className="gap-12">
          <View className="h-28 w-2/3 rounded-xs bg-surface-soft" />
          <ListRowSkeleton count={4} />
        </View>
      </PublicListScreen>
    );
  }
  if (load === 'failed') {
    return (
      <PublicListScreen {...frame}>
        <Text variant="titleLg" role="heading" aria-level={1}>
          {v.loadFailedTitle}
        </Text>
        <Text color="ink-muted">{v.loadFailedBody}</Text>
        <Button label={v.retry} variant="soft" onPress={onRetry} />
      </PublicListScreen>
    );
  }
  if (!list) {
    // SC-001: stopped, ended, Only me or unknown, all the same to a guest.
    return (
      <PublicListScreen {...frame}>
        <Text variant="titleLg" role="heading" aria-level={1}>
          {v.stoppedTitle}
        </Text>
        <Text color="ink-muted">{v.stoppedBody}</Text>
      </PublicListScreen>
    );
  }

  const ends = endsText(list.expires_at, { endsToday: v.untilToday, endsOn: v.untilOn }, use24h);
  const edit = list.can_edit;

  /** Each refusal says why; "no longer shared" shows on the refetch that follows. */
  const tick = async (line: number) => {
    const item = checklistItemAt(list.body, line);
    if (!item) return;
    const result = await onTick(line, !item.done);
    if (result === 'ok' || result === 'not_shared') return;
    const text = result === 'read_only' ? v.readOnly : result === 'too_many' ? v.tooMany : result === 'moved' ? v.moved : v.failed;
    toast.show({ text, tone: 'warn' });
  };

  return (
    <PublicListScreen {...frame} eyebrow={v.sharedBy(list.shared_by)} tag={edit ? undefined : v.viewOnly} title={list.name} footer={v.footer(!edit, ends)}>
      {list.body.trim() ? (
        <NoteText
          blocks={blocks}
          onOpenLink={(url) => void openNoteLink(url, { openUrl, failed: () => toast.show({ text: strings.notes.linkFailed, tone: 'warn' }) })}
          onToggleCheck={edit ? (line) => void tick(line) : undefined}
        />
      ) : (
        <Text color="ink-muted">{v.empty}</Text>
      )}
    </PublicListScreen>
  );
}
