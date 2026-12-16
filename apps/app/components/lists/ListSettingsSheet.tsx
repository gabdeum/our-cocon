import { useState } from 'react';
import { View } from 'react-native';
import { ListName, type ListVisibility } from '@cocon/schemas';
import type { StoredList } from '@cocon/data';
import { BottomSheet, Button, ListGroup, ListRow, TextField } from '@cocon/ui';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { VisibilityField } from './NewListSheet';

const s = strings.lists.settings;

/**
 * List settings (spec 105 FR-008, OC-ListSettings): "Edit the list" (classic lists), Name, Who
 * sees it, Delete list. A name saves when the field is left; Who sees it at once. Anyone in the
 * family changes a family list's settings, but only its maker can make it Only me (the database
 * refuses anyone else, since the list would vanish for them).
 */
export function ListSettingsSheet({
  list,
  me,
  online,
  onClose,
  onEdit,
  onChange,
  onDelete,
}: {
  list: StoredList;
  me: string;
  online: boolean;
  onClose: () => void;
  onEdit: () => void;
  onChange: (change: { name?: string; visibility?: ListVisibility }) => Promise<void>;
  onDelete: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(list.name);
  const [visibility, setVisibility] = useState(list.visibility);
  const mine = list.created_by === me;

  const save = async (change: { name?: string; visibility?: ListVisibility }) => {
    try {
      await onChange(change);
    } catch {
      toast.show({ text: s.saveFailed, tone: 'warn' });
      if (change.visibility) setVisibility(list.visibility);
    }
  };
  const saveName = () => {
    const next = name.trim();
    if (next === list.name) return;
    if (!ListName.safeParse(next).success) return setName(list.name);
    void save({ name: next });
  };

  return (
    <BottomSheet visible kind="flow" title={s.title} onClose={onClose} closeLabel={strings.lists.menu.close}>
      {list.type === 'classic' ? (
        <ListGroup>
          <ListRow title={s.edit} leading={{ kind: 'icon', icon: 'edit' }} trailing={{ kind: 'chevron' }} onPress={onEdit} disabled={!online} last />
        </ListGroup>
      ) : null}
      <TextField label={s.name} value={name} onChangeText={setName} onBlur={saveName} onSubmitEditing={saveName} maxLength={80} returnKeyType="done" editable={online} />
      <VisibilityField
        label={s.who}
        value={visibility}
        onChange={(v) => {
          setVisibility(v);
          void save({ visibility: v });
        }}
        hint={visibility === 'private' ? s.meHint : mine ? s.familyHint : s.notYours}
        disabled={!online || (!mine && visibility === 'family')}
      />
      <View className="pt-6">
        <Button label={s.delete} variant="danger-outline" icon="trash" block onPress={onDelete} disabled={!online} />
      </View>
    </BottomSheet>
  );
}
