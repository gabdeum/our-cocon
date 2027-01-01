import { useRef, type RefObject } from 'react';
import type { HostInstance } from 'react-native';
import type { PublicListType } from '@cocon/schemas';
import { BottomSheet, ListGroup, ListRow } from '@cocon/ui';
import { strings } from '../../strings';

const a = strings.lists.follow.ask;
const KINDS: readonly PublicListType[] = ['recipe', 'movie', 'gift'];

/**
 * "What are you looking for?" (spec 119 FR-001; OC-FindListsAsk): the kind of lists to follow, before their page.
 * From 600 a popover from `rowRef`, the row that asked, which gets focus back. The page opens once this has gone
 * (iOS can't do both at once).
 */
export function FindListsSheet({ visible, rowRef, onClose, onPick }: { visible: boolean; rowRef: RefObject<HostInstance | null>; onClose: () => void; onPick: (kind: PublicListType) => void }) {
  const picked = useRef<PublicListType | null>(null);
  return (
    <BottomSheet
      visible={visible}
      kind="menu"
      anchorRef={rowRef}
      returnFocusRef={rowRef}
      title={a.title}
      closeLabel={a.close}
      closeButton
      onClose={onClose}
      onDismissed={() => {
        const kind = picked.current;
        picked.current = null;
        if (kind) onPick(kind);
      }}
    >
      <ListGroup>
        {KINDS.map((kind, i) => (
          <ListRow
            key={kind}
            title={a.names[kind]}
            sub={a.hints[kind]}
            leading={{ kind: 'list', list: kind }}
            trailing={{ kind: 'chevron' }}
            onPress={() => {
              picked.current = kind;
              onClose();
            }}
            last={i === KINDS.length - 1}
          />
        ))}
      </ListGroup>
    </BottomSheet>
  );
}
