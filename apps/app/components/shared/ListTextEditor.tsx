import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { LIST_BODY_MAX, ListName, type Tracker } from '@cocon/schemas';
import { Dialog, IconButton, PushedScreen, TextField, theme } from '@cocon/ui';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { NotesField } from './NotesField';

const e = strings.lists.editor;

export interface ListTextEditorProps {
  /** The list's name in the top bar. */
  title: string;
  backLabel: string;
  /** The name to edit; left out for a guest, who changes only the text (spec 117 FR-006). */
  name?: string;
  body: string;
  tracker?: Tracker;
  online: boolean;
  /** Why it can't be saved, over the text, which stays to copy (spec 117). */
  notice?: (body: string) => ReactNode;
  blocked?: boolean;
  onClose: () => void;
  /** Throws when nothing was saved: the editor stays open with the text. */
  onSave: (name: string, body: string) => Promise<void>;
}

/**
 * The Notes list editor (spec 105 FR-012; OC-ListClassicEdit): the name and the body as a note with
 * the formatting bar, ✓ saves. Back with changes asks first. People with the link use it too (spec 117).
 */
export function ListTextEditor({ title, backLabel, name: savedName, body: savedBody, tracker, online, notice, blocked = false, onClose, onSave }: ListTextEditorProps) {
  const toast = useToast();
  // What it was when it opened: the list may change under the editor.
  const [from] = useState({ name: savedName, body: savedBody });
  const [name, setName] = useState(from.name ?? '');
  const [body, setBody] = useState(from.body);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const dirty = (from.name !== undefined && name !== from.name) || body !== from.body;
  const valid = (from.name === undefined || ListName.safeParse(name).success) && body.length <= LIST_BODY_MAX;

  const save = async () => {
    if (!valid || saving) return;
    if (!dirty) return onClose();
    setSaving(true);
    try {
      await onSave(name.trim(), body);
    } catch {
      // The editor stays open with the text (spec 105 › Warnings and errors).
      toast.show({ text: strings.lists.classic.saveFailed, tone: 'warn' });
    }
    setSaving(false);
  };

  return (
    <>
      <PushedScreen
        topBar={{
          back: { label: backLabel, onPress: () => (dirty ? setAsking(true) : onClose()) },
          title,
          actions: <IconButton icon="check" label={e.done} variant="round" iconColor="olive" onPress={() => void save()} disabled={!valid || saving || !online || blocked} />,
        }}
      >
        <View className="w-full gap-18 self-center" style={{ maxWidth: theme.layout.listBody }}>
          {notice?.(body)}
          {from.name === undefined ? null : <TextField label={e.name} value={name} onChangeText={setName} maxLength={80} returnKeyType="next" />}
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
