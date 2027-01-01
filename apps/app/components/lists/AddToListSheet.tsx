import { useState, type ReactNode } from 'react';
import { Pressable } from 'react-native';
import type { StoredList } from '@cocon/data';
import { BottomSheet, ListGroup, ListRow, Text, cn, focusRing } from '@cocon/ui';
import { strings } from '../../strings';

const f = strings.lists.follow;

/** A list as the sheet shows it; `from`: who shares it, for another cocon's (spec 120). */
export type AddToList = Pick<StoredList, 'id' | 'name' | 'visibility'> & { from?: string };

export interface AddToListSheetProps<L extends AddToList = StoredList> {
  /** "Add Paddington 2 to…", "Add to a list". */
  title: string;
  /** Under it: "2017 · Movie · Comedy", or the recipe's name. */
  lead: string;
  /** Its poster or photo. */
  leading: ReactNode;
  kind: 'movie' | 'recipe' | 'gift';
  /** "12 titles", "14 recipes". */
  countText: (n: number) => string;
  /** Under the lists: what isn't here and why. */
  hint?: string;
  /** The family's own lists of that kind the member sees (never one they follow). */
  lists: readonly L[];
  /** How many titles or recipes each has, by list id. */
  counts: ReadonlyMap<string, number>;
  /** The lists that have this one already. */
  inLists: ReadonlySet<string>;
  /** Adds it (true) or takes it off again (NC-22); resolves false when it couldn't. */
  onChange: (list: L, add: boolean) => Promise<boolean>;
  onNewList: () => void;
  onClose: () => void;
  online: boolean;
}

/**
 * Add to a list (specs 112 FR-008, 114 FR-009 and 115 FR-009; OC-MovieAddToList, OC-RecipeAddToList): the title
 * or recipe, the family's lists of that kind with Add / Added, New list. A recipe also goes on the lists
 * other cocons share that it may edit (spec 120).
 */
export function AddToListSheet<L extends AddToList>({ title, lead, leading, kind, countText, hint, lists, counts, inLists, onChange, onNewList, onClose, online }: AddToListSheetProps<L>) {
  // What was tapped here, before the lists are read again.
  const [changed, setChanged] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [saving, setSaving] = useState<string | null>(null);
  // "New list" leaves for another sheet, once this one has gone (iOS shows one at a time).
  const [leaving, setLeaving] = useState(false);

  const toggle = async (list: L, add: boolean) => {
    if (saving) return;
    setSaving(list.id);
    const ok = await onChange(list, add);
    if (ok) setChanged((c) => new Map(c).set(list.id, add));
    setSaving(null);
  };

  return (
    <BottomSheet
      visible={!leaving}
      title={title}
      lead={lead}
      leading={leading}
      closeLabel={f.close}
      closeButton
      onClose={onClose}
      onDismissed={() => {
        if (leaving) onNewList();
      }}
    >
      {lists.length > 0 ? (
        <ListGroup>
          {lists.map((l, i) => {
            const had = inLists.has(l.id);
            const on = changed.get(l.id) ?? had;
            // The count as it will be once read again.
            const count = (counts.get(l.id) ?? 0) + (on === had ? 0 : on ? 1 : -1);
            const off = !online || saving !== null;
            return (
              <ListRow
                key={l.id}
                title={l.name}
                sub={[l.from ?? (l.visibility === 'private' ? f.onlyMe : null), countText(count)].filter(Boolean).join(strings.lists.join)}
                leading={{ kind: 'list', list: kind }}
                trailing={{
                  kind: 'node',
                  node: (
                    <Pressable
                      role="button"
                      aria-label={on ? f.addedTo(l.name) : f.addTo(l.name)}
                      aria-pressed={on}
                      aria-busy={saving === l.id}
                      disabled={off}
                      aria-disabled={off || undefined}
                      hitSlop={4}
                      onPress={() => void toggle(l, !on)}
                      className={cn('h-[40px] min-w-[76px] items-center justify-center rounded-pill px-14', on ? 'bg-sage' : 'bg-ink active:bg-ink-pressed', !online && 'opacity-50', focusRing)}
                    >
                      <Text size={15} weight="900" color={on ? 'olive-deep' : 'on-olive'}>
                        {on ? f.added : f.add}
                      </Text>
                    </Pressable>
                  ),
                }}
                last={i === lists.length - 1}
              />
            );
          })}
        </ListGroup>
      ) : null}
      <ListGroup>
        <ListRow title={f.newList} leading={{ kind: 'icon', icon: 'plus' }} trailing={{ kind: 'chevron' }} onPress={() => setLeaving(true)} disabled={!online} last />
      </ListGroup>
      {hint ? (
        <Text size={13} weight="600" color="ink-muted">
          {hint}
        </Text>
      ) : null}
    </BottomSheet>
  );
}
