import { useState } from 'react';
import type { SharedListEdit } from '@cocon/schemas';
import type { SharedEditResult } from '../../lib/shared-list';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { editRefusal } from './EditNotice';

/** Takes a title or a recipe off a shared list people can edit, with Undo (spec 120 FR-004). One at a time. */
export function useRemoveRow(onEdit: (edit: SharedListEdit) => Promise<SharedEditResult>) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const remove = async (out: SharedListEdit, back: SharedListEdit) => {
    setBusy(true);
    const result = await onEdit(out);
    setBusy(false);
    if (result !== 'ok') return toast.show({ text: editRefusal(result), tone: 'warn' });
    toast.show({
      text: strings.sharedList.removed,
      onUndo: async () => {
        if ((await onEdit(back)) !== 'ok') throw new Error('Not restored');
      },
    });
  };
  return { busy, remove };
}
