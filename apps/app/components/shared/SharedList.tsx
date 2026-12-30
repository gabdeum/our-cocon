import { useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { Button, IconButton, ListRowSkeleton, NoteText, PublicListScreen, Text, TextField } from '@cocon/ui';
import { checklistCount, checklistItemAt, LINE_MAX, type SharedListEdit } from '@cocon/schemas';
import { strings } from '../../strings';
import { endsText } from '../../lib/grocery-share';
import { openNoteLink, readNotes } from '../../lib/notes';
import { useToast } from '../../lib/toast';
import type { SharedEditResult, SharedListLoad, SharedTickResult } from '../../lib/shared-list';
import { editRefusal, EditNotice } from './EditNotice';
import { ListTextEditor } from './ListTextEditor';

const v = strings.sharedList;

export interface SharedListProps {
  /** Undefined while loading; 'failed' when the endpoint couldn't be reached. */
  load: SharedListLoad | 'failed' | undefined;
  use24h: boolean;
  onRetry: () => void;
  /** FR-007: tick or untick the box on that line (from 0) of the body shown. */
  onTick: (line: number, checked: boolean) => Promise<SharedTickResult>;
  /** Spec 117: a line added, or the whole text saved, on a link people can edit. */
  onEdit: (edit: SharedListEdit) => Promise<SharedEditResult>;
  copy: (text: string) => Promise<unknown>;
  openUrl?: (url: string) => unknown;
}

/**
 * A shared list's public page (spec 106 FR-006, FR-007; design/ui/OC-Lists.md › Sharing). With "Edit"
 * (spec 117; OC-SharedNotesEdit): "Add to the checklist" and the family's own editor.
 */
export function SharedList({ load, use24h, onRetry, onTick, onEdit, copy, openUrl = (url) => Linking.openURL(url) }: SharedListProps) {
  const toast = useToast();
  const list = load !== undefined && load !== 'failed' && load.kind === 'shared' ? load.list : null;
  const blocks = useMemo(() => (list ? readNotes(list.body).blocks : []), [list]);
  // The text and version the editor opened on. It stays open whatever happens to the link, so what
  // was typed can still be copied.
  const [editing, setEditing] = useState<{ name: string; body: string; version: string; moved: boolean } | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  if (editing) {
    const lost = load === undefined || load === 'failed' ? null : list === null ? 'not_shared' : list.access !== 'edit' ? 'read_only' : null;
    const why = lost ?? (editing.moved ? 'moved' : null);
    return (
      <ListTextEditor
        // Reload opens it afresh, on the list as it is now.
        key={editing.version}
        title={editing.name}
        backLabel={v.backToList}
        body={editing.body}
        online
        blocked={why !== null}
        notice={(text) =>
          why ? (
            <EditNotice
              why={why}
              text={text}
              copy={copy}
              onReload={why === 'moved' && list ? () => setEditing({ name: list.name, body: list.body, version: list.version, moved: false }) : undefined}
            />
          ) : null
        }
        onClose={() => setEditing(null)}
        onSave={async (_name, body) => {
          const result = await onEdit({ op: 'save', body, version: editing.version });
          if (result === 'ok') setEditing(null);
          else if (result === 'moved') setEditing({ ...editing, moved: true });
          else if (result !== 'read_only' && result !== 'not_shared') toast.show({ text: editRefusal(result), tone: 'warn' });
        }}
      />
    );
  }

  if (load === undefined) {
    return (
      <PublicListScreen>
        <View role="progressbar" aria-label={v.loading} aria-busy className="gap-12">
          <View className="h-28 w-2/3 rounded-xs bg-surface-soft" />
          <ListRowSkeleton count={4} />
        </View>
      </PublicListScreen>
    );
  }
  if (load === 'failed') {
    return (
      <PublicListScreen>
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
      <PublicListScreen>
        <Text variant="titleLg" role="heading" aria-level={1}>
          {v.stoppedTitle}
        </Text>
        <Text color="ink-muted">{v.stoppedBody}</Text>
      </PublicListScreen>
    );
  }

  const ends = endsText(list.expires_at, { endsToday: v.untilToday, endsOn: v.untilOn }, use24h);
  const ticks = list.can_edit;
  const edit = list.access === 'edit';

  const add = async () => {
    const text = line?.trim();
    if (!text || adding) return;
    setAdding(true);
    const result = await onEdit({ op: 'add_line', line: text });
    setAdding(false);
    if (result === 'ok') setLine('');
    else toast.show({ text: result === 'moved' ? v.addMoved : editRefusal(result), tone: 'warn' });
  };
  const openEditor = () => setEditing({ name: list.name, body: list.body, version: list.version, moved: false });
  const checklist = checklistCount(list.body) === '1';
  // As in the app: adding needs one checklist to add to. Words already typed stay if it goes.
  const bar = !edit ? undefined : line !== null && (checklist || line.trim()) ? (
    <View className="flex-row gap-8">
      <View className="min-w-0 flex-1">
        <TextField
          label={strings.lists.classic.add}
          labelHidden
          placeholder={strings.lists.classic.add}
          value={line}
          onChangeText={setLine}
          onSubmitEditing={() => void add()}
          submitBehavior="submit"
          onBlur={() => {
            if (!line.trim() && !adding) setLine(null);
          }}
          maxLength={LINE_MAX}
          returnKeyType="done"
          autoFocus
        />
      </View>
      <IconButton icon="plus" label={strings.lists.classic.add} variant="olive" onPress={() => void add()} disabled={!line.trim() || adding} />
    </View>
  ) : checklist ? (
    <View className="flex-row gap-10">
      <View className="min-w-0 flex-1">
        <Button label={strings.lists.classic.add} shortLabel={v.addShort} variant="olive" size="pair" icon="plus" block onPress={() => setLine('')} />
      </View>
      <Button label={v.edit} variant="soft" size="pair" icon="edit" onPress={openEditor} />
    </View>
  ) : (
    <Button label={v.edit} variant="soft" icon="edit" block onPress={openEditor} />
  );

  /** Each refusal says why; "no longer shared" shows on the refetch that follows. */
  const tick = async (line: number) => {
    const item = checklistItemAt(list.body, line);
    if (!item) return;
    const result = await onTick(line, !item.done);
    if (result === 'ok' || result === 'not_shared') return;
    const text = result === 'read_only' ? v.readOnly : result === 'too_many' ? v.tooMany : result === 'moved' ? v.moved : result === 'offline' ? v.editOffline : v.failed;
    toast.show({ text, tone: 'warn' });
  };

  return (
    <PublicListScreen eyebrow={v.sharedBy(list.shared_by)} tag={edit ? v.canEdit : ticks ? undefined : v.viewOnly} title={list.name} footer={v.footer(!ticks, ends)} bar={bar}>
      {list.body.trim() ? (
        <NoteText
          blocks={blocks}
          onOpenLink={(url) => void openNoteLink(url, { openUrl, failed: () => toast.show({ text: strings.notes.linkFailed, tone: 'warn' }) })}
          onToggleCheck={ticks ? (line) => void tick(line) : undefined}
        />
      ) : (
        <Text color="ink-muted">{v.empty}</Text>
      )}
    </PublicListScreen>
  );
}
