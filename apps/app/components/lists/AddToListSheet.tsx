import { useState } from 'react';
import { Pressable } from 'react-native';
import { titleKey, type TitleDetails } from '@cocon/schemas';
import type { StoredList } from '@cocon/data';
import { BottomSheet, ListGroup, ListRow, Text, cn, focusRing } from '@cocon/ui';
import { strings } from '../../strings';
import { Poster } from './MovieList';

const f = strings.lists.follow;

export interface AddToListSheetProps {
  title: Pick<TitleDetails, 'title' | 'year' | 'kind' | 'genres' | 'poster_path' | 'tmdb_id'>;
  /** The family's own movie lists the member sees (never one they follow). */
  lists: readonly StoredList[];
  /** How many titles each has, by list id. */
  counts: ReadonlyMap<string, number>;
  /** The lists that have this title already. */
  inLists: ReadonlySet<string>;
  /** Adds it (true) or takes it off again (NC-22); resolves false when it couldn't. */
  onChange: (list: StoredList, add: boolean) => Promise<boolean>;
  onNewList: () => void;
  onClose: () => void;
  online: boolean;
}

/** Add to a list (spec 112 FR-008, OC-MovieAddToList): the title, the family's movie lists with Add / Added, New list. */
export function AddToListSheet({ title, lists, counts, inLists, onChange, onNewList, onClose, online }: AddToListSheetProps) {
  // What was tapped here, before the lists are read again.
  const [changed, setChanged] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [saving, setSaving] = useState<string | null>(null);
  // "New list" leaves for another sheet, once this one has gone (iOS shows one at a time).
  const [leaving, setLeaving] = useState(false);

  const toggle = async (list: StoredList, add: boolean) => {
    if (saving) return;
    setSaving(list.id);
    const ok = await onChange(list, add);
    if (ok) setChanged((c) => new Map(c).set(list.id, add));
    setSaving(null);
  };

  return (
    <BottomSheet
      visible={!leaving}
      title={f.addTitle(title.title)}
      lead={[title.year ? String(title.year) : null, strings.lists.movies.kind[title.kind], title.genres[0]].filter(Boolean).join(strings.lists.join)}
      leading={<Poster path={title.poster_path} title={title.title} width={40} />}
      closeLabel={f.close}
      closeButton
      onClose={onClose}
      onDismissed={() => {
        if (leaving) onNewList();
      }}
    >
      {lists.length > 0 ? (
        <ListGroup key={titleKey(title)}>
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
                sub={[l.visibility === 'private' ? f.onlyMe : null, strings.lists.titles(count)].filter(Boolean).join(strings.lists.join)}
                leading={{ kind: 'list', list: 'movie' }}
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
      <Text size={13} weight="600" color="ink-muted">
        {f.addHint}
      </Text>
    </BottomSheet>
  );
}
