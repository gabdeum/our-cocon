import { useRef, useState, type ReactNode } from 'react';
import type { HostInstance } from 'react-native';
import type { SharedListEdit } from '@cocon/schemas';
import { BottomSheet, Button, IconButton, useSheetPresentation } from '@cocon/ui';
import type { SharedEditResult } from '../../lib/shared-list';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { editRefusal } from './EditNotice';

const v = strings.sharedList;

export interface RemovableRow {
  name: string;
  out: SharedListEdit;
  /** What Undo sends. */
  back: SharedListEdit;
}

/**
 * Takes a title or a recipe off a shared list people can edit, with Undo (spec 120 FR-004): each row's ⋮ and
 * the menu sheet it opens, as the lists' own (`use-list-menu`). One change at a time.
 */
export function useRemoveRow(onEdit: (edit: SharedListEdit) => Promise<SharedEditResult>): { more: (row: RemovableRow) => ReactNode; sheet: ReactNode } {
  const toast = useToast();
  const menuAs = useSheetPresentation('menu');
  const anchor = useRef<HostInstance | null>(null);
  const [busy, setBusy] = useState(false);
  // It stays mounted while it goes, so its title doesn't empty on the way out.
  const [menu, setMenu] = useState<{ row: RemovableRow; shown: boolean } | null>(null);
  const close = () => setMenu((m) => (m ? { ...m, shown: false } : m));

  const remove = async ({ out, back }: RemovableRow) => {
    close();
    setBusy(true);
    const result = await onEdit(out);
    setBusy(false);
    if (result !== 'ok') return toast.show({ text: editRefusal(result), tone: 'warn' });
    toast.show({
      text: v.removed,
      onUndo: async () => {
        if ((await onEdit(back)) !== 'ok') throw new Error('Not restored');
      },
    });
  };

  return {
    more: (row) => (
      <IconButton
        icon="more-vertical"
        label={strings.lists.moreFor(row.name)}
        variant="card"
        aria-haspopup="dialog"
        expanded={menuAs === 'popover' && menu?.shown === true && menu.row.name === row.name}
        disabled={busy}
        onPress={(e) => {
          anchor.current = e.currentTarget as unknown as HostInstance;
          setMenu({ row, shown: true });
        }}
      />
    ),
    sheet: menu ? (
      <BottomSheet visible={menu.shown} kind="menu" anchorRef={anchor} onClose={close} onDismissed={() => setMenu((m) => (m && !m.shown ? null : m))} title={menu.row.name} closeLabel={v.closeMenu}>
        <Button label={v.remove} variant="danger" icon="trash" block onPress={() => void remove(menu.row)} />
      </BottomSheet>
    ) : null,
  };
}
