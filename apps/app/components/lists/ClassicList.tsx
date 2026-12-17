import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { appendToChecklist, checklistCount, checklistCounts, LIST_BODY_MAX, ListName, type Tracker } from '@cocon/schemas';
import type { StoredList } from '@cocon/data';
import { Button, Dialog, IconButton, Meta, PushedScreen, Text, TextField, TopBarHeading, theme, useLayoutTier } from '@cocon/ui';
import { editedLine } from '../../lib/lists';
import type { NoteChecklistSave } from '../../lib/note-checklist';
import type { Member } from '../../lib/session';
import { useClock } from '../../lib/use-clock';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { Notes } from '../shared/Notes';
import { NotesField } from '../shared/NotesField';
import { OfflineBanner } from '../sync/OfflineBanner';

const c = strings.lists.classic;
const e = strings.lists.editor;
/** Two presses this close together are a double-click (FR-012, with a mouse). */
const DOUBLE_CLICK_MS = 400;

export type ListEditFrom = 'long_press' | 'settings' | 'edit_bar';

/** A mouse or trackpad is the main pointer: "Double-click" rather than "Press and hold" (FR-013). */
export function finePointer(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  return window.matchMedia?.('(pointer: fine)').matches ?? false;
}

export interface ClassicListProps {
  /** Undefined while it loads; null when it's gone (deleted, or someone else's Only me list). */
  list: StoredList | null | undefined;
  failed?: boolean;
  onRetry?: () => void;
  members: readonly Pick<Member, 'user_id' | 'display_name'>[];
  me: string;
  tracker: Tracker;
  online: boolean;
  /** Undefined while it loads: the hint waits rather than flashing (FR-013). */
  hintDone: boolean | undefined;
  /** Left out beside the Lists column from 960 (FR-015). */
  onBack?: () => void;
  /** Spec 106 shares lists; until then the top bar has List settings only (build plan NC-5). */
  onShare?: () => void;
  onSettings: () => void;
  /** Ticks: compare-and-set on the body (lib/note-checklist.ts). */
  checklist: Omit<NoteChecklistSave, 'disabled'>;
  /** "Add to the checklist": saves `to` over `from`; false when the body moved on meanwhile. */
  onAppend: (from: string, to: string) => Promise<boolean>;
  /** ✓: last save wins; the name of whoever edited it meanwhile, for the toast. */
  onSave: (name: string, body: string, seen: string) => Promise<string | null>;
  /** After the first edit, the hint goes on every device. */
  onEdited: () => void;
  /** Opened from List settings › Edit the list. */
  editFrom?: ListEditFrom | null;
  onEditOpened?: () => void;
  now?: number;
}

/**
 * A classic list (spec 105 FR-010–FR-013; OC-ListClassic, OC-ListClassicEdit): a note, rendered
 * by `NoteText` like Plan and To-do notes. Ticking saves at once; a long press (a double-click with
 * a mouse), the "Edit the text" bar or List settings opens the editor in place.
 */
export function ClassicList(props: ClassicListProps) {
  const { list, members, me, tracker, online } = props;
  const now = useClock(props.now);
  const { tier } = useLayoutTier();
  // The home indicator's room (none beside the Lists column, where SplitView clears it).
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const toast = useToast();
  const [editing, setEditing] = useState<ListEditFrom | null>(null);
  // List settings › Edit the list: open the editor once the list is here, then the route forgets it.
  const [asked, setAsked] = useState<ListEditFrom | null>(null);
  if (props.editFrom && list && props.editFrom !== asked) {
    setAsked(props.editFrom);
    setEditing(props.editFrom);
  }
  const { editFrom, onEditOpened } = props;
  useEffect(() => {
    if (editFrom && asked === editFrom) onEditOpened?.();
  }, [editFrom, asked, onEditOpened]);
  const lastPress = useRef(0);
  const pointer = finePointer();
  const [item, setItem] = useState('');
  const [adding, setAdding] = useState(false);

  const back = props.onBack ? { label: c.back, onPress: props.onBack } : undefined;
  const actions = (
    <>
      {props.onShare && list ? <IconButton icon="share" label={c.share(list.name)} variant="round" onPress={props.onShare} /> : null}
      <IconButton icon="settings" label={c.settings} variant="round" onPress={props.onSettings} disabled={!list || !online} />
    </>
  );

  if (list === undefined || list === null) {
    return (
      <PushedScreen topBar={{ back, titleMode: 'onScroll' }}>
        {list === null ? (
          <View className="gap-6">
            <Text size={17} weight="900">
              {c.notFound}
            </Text>
            <Text color="ink-muted">{c.notFoundBody}</Text>
          </View>
        ) : props.failed ? (
          <Button label={strings.toast.tryAgain} variant="soft" size="sm" icon="retry" onPress={props.onRetry} />
        ) : (
          <View role="progressbar" aria-label={c.loading} aria-busy className="h-control-md" />
        )}
      </PushedScreen>
    );
  }

  if (editing) {
    return (
      <ClassicListEditor
        list={list}
        tracker={tracker}
        online={online}
        onClose={() => setEditing(null)}
        onSave={async (name, body) => {
          const other = await props.onSave(name, body, list.edited_at);
          tracker.track('list_edited', { from: editing, checklists: checklistCount(body) });
          props.onEdited();
          setEditing(null);
          if (other) {
            const who = members.find((m) => m.user_id === other)?.display_name ?? strings.recipe.formerMember;
            toast.show({ text: e.overwrote(who) });
          }
        }}
      />
    );
  }

  const counts = checklistCounts(list.body);
  const runs = checklistCount(list.body);
  const edit = (from: ListEditFrom) => {
    if (online) setEditing(from);
  };
  // FR-012: long press, or a double-click with a mouse; a tap does nothing, and a scroll cancels the
  // press. A checkbox takes the touch, so it passes its own long press on.
  const pressBody = () => {
    if (!pointer) return;
    const at = Date.now();
    if (at - lastPress.current < DOUBLE_CLICK_MS) {
      lastPress.current = 0;
      edit('long_press');
    } else lastPress.current = at;
  };

  const add = async () => {
    const text = item.trim();
    if (!text || adding) return;
    const to = appendToChecklist(list.body, text);
    if (to === null) return;
    setAdding(true);
    try {
      if (await props.onAppend(list.body, to)) {
        setItem('');
        tracker.track('list_item_added', { type: 'classic' });
      } else toast.show({ text: strings.notes.changed, tone: 'warn' });
    } catch {
      toast.show({ text: c.saveFailed, tone: 'warn' });
    } finally {
      setAdding(false);
    }
  };

  const bar: ReactNode =
    runs === '1' ? (
      <View className="flex-row gap-8">
        <View className="min-w-0 flex-1">
          <TextField
            label={c.add}
            labelHidden
            placeholder={c.add}
            value={item}
            onChangeText={setItem}
            onSubmitEditing={() => void add()}
            returnKeyType="done"
            editable={online}
          />
        </View>
        <IconButton icon="plus" label={c.add} variant="olive" onPress={() => void add()} disabled={!online || !item.trim() || adding} />
      </View>
    ) : (
      <Button label={c.editText} variant="soft" icon="edit" block onPress={() => edit('edit_bar')} disabled={!online} />
    );

  const wide = tier !== 'compact';
  return (
    <View className="flex-1 bg-surface-page">
      <PushedScreen topBar={{ back, title: list.name, titleMode: 'onScroll', actions }}>
        <View className="w-full gap-18 self-center" style={wide ? { maxWidth: theme.layout.listBody } : undefined}>
          <OfflineBanner screen="list" tracker={tracker} />
          <TopBarHeading className="gap-6">
            <Text variant="displayLg" role="heading" aria-level={1}>
              {list.name}
            </Text>
            <Text variant="caption" weight="700" color="ink-muted">
              {editedLine(list, members, me, now)}
            </Text>
          </TopBarHeading>
          {counts.total > 0 ? <Meta label={strings.lists.progress(counts.checked, counts.total)} tone="sage" icon="check" /> : null}
          <Pressable
            testID="list-body"
            accessible={false}
            onPress={pressBody}
            onLongPress={() => edit('long_press')}
            delayLongPress={450}
            className="gap-12"
          >
            {list.body.trim() ? (
              <Notes notes={list.body} entity="list" itemId={list.id} tracker={tracker} checklist={{ ...props.checklist, disabled: !online }} onLongPress={() => edit('long_press')} />
            ) : (
              <Text color="ink-muted">{c.empty}</Text>
            )}
          </Pressable>
          {runs === '1' && props.hintDone === false ? (
            <Text variant="caption" weight="600" color="ink-faint" align="center">
              {pointer ? c.hintPointer : c.hintTouch}
            </Text>
          ) : null}
        </View>
      </PushedScreen>
      <View className="bg-surface-page px-20 pt-12" style={{ paddingBottom: Math.max(12, bottomInset), boxShadow: theme.shadow.bar }}>
        <View className="w-full self-center" style={wide ? { maxWidth: theme.layout.listBody } : undefined}>
          {bar}
        </View>
      </View>
    </View>
  );
}

/**
 * FR-012 (OC-ListClassicEdit): the name and the body as a note with the formatting bar, ✓ saves.
 * Back with changes asks first.
 */
function ClassicListEditor({
  list,
  tracker,
  online,
  onClose,
  onSave,
}: {
  list: StoredList;
  tracker: Tracker;
  online: boolean;
  onClose: () => void;
  onSave: (name: string, body: string) => Promise<void>;
}) {
  const toast = useToast();
  const [name, setName] = useState(list.name);
  const [body, setBody] = useState(list.body);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const dirty = name !== list.name || body !== list.body;
  const valid = ListName.safeParse(name).success && body.length <= LIST_BODY_MAX;

  const save = async () => {
    if (!valid || saving) return;
    if (!dirty) return onClose();
    setSaving(true);
    try {
      await onSave(name.trim(), body);
    } catch {
      // The editor stays open with the text (spec 105 › Warnings and errors).
      toast.show({ text: strings.lists.classic.saveFailed, tone: 'warn' });
      setSaving(false);
    }
  };

  return (
    <>
      <PushedScreen
        topBar={{
          back: { label: strings.lists.classic.back, onPress: () => (dirty ? setAsking(true) : onClose()) },
          title: list.name,
          actions: <IconButton icon="check" label={e.done} variant="round" iconColor="olive" onPress={() => void save()} disabled={!valid || saving || !online} />,
        }}
      >
        <View className="w-full gap-18 self-center" style={{ maxWidth: theme.layout.listBody }}>
          <TextField label={e.name} value={name} onChangeText={setName} maxLength={80} returnKeyType="next" />
          <NotesField
            label={e.body}
            placeholder={e.placeholder}
            value={body}
            onChange={setBody}
            entity="list"
            tracker={tracker}
            max={LIST_BODY_MAX}
            tooLongText={e.tooLong}
          />
        </View>
      </PushedScreen>
      <Dialog
        visible={asking}
        title={e.discardTitle}
        body={e.discardBody}
        confirmLabel={e.discard}
        onConfirm={() => {
          setAsking(false);
          onClose();
        }}
        cancelLabel={e.keepEditing}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
