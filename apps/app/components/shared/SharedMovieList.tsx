import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { titleKey, type FoundTitle, type SharedListEdit, type SharedMovieListResponse, type TitleChip } from '@cocon/schemas';
import { ActionMenu, Button, Pill, PillRow, PublicListScreen, Tag, Text, useLayoutTier } from '@cocon/ui';
import { endsText } from '../../lib/grocery-share';
import { titleLanguage } from '../../lib/movies';
import type { SharedEditResult } from '../../lib/shared-list';
import { strings } from '../../strings';
import { Poster } from '../lists/MovieList';
import { TitleSearchSheet, type TitleSearchSheetProps } from '../lists/TitleSearchSheet';
import { editRefusal } from './EditNotice';
import { useRemoveRow } from './use-remove-row';

const v = strings.sharedList;
const m = strings.lists.movies;

export interface SharedMovieListProps {
  list: SharedMovieListResponse;
  use24h: boolean;
  /** One change through the link (spec 120). */
  onEdit: (edit: SharedListEdit) => Promise<SharedEditResult>;
  search: TitleSearchSheetProps['search'];
}

/**
 * A shared movie list's public page (spec 109 FR-009): on the 106 shell: the titles with
 * their posters and the same chips (All · To watch · Series), a "Watched" tag, no eye button.
 * Without To watch when the list is or was public: what the family watched isn't said (spec 115).
 * With Edit (spec 120), anyone with the link adds titles and takes them off.
 */
export function SharedMovieList({ list, use24h, onEdit, search }: SharedMovieListProps) {
  const [chip, setChip] = useState<TitleChip>('all');
  const { tier } = useLayoutTier();
  const edit = list.access === 'edit';
  const [adding, setAdding] = useState(false);
  const inList = useMemo(() => new Set(list.titles.flatMap((t) => (t.tmdb_id ? [titleKey({ tmdb_id: t.tmdb_id, kind: t.kind })] : []))), [list.titles]);
  const removing = useRemoveRow(onEdit);
  const add = async (t: FoundTitle) => {
    const result = await onEdit({ op: 'title_add', tmdb_id: t.tmdb_id, kind: t.kind, language: titleLanguage() });
    return result === 'ok' ? 'added' : result === 'gone' ? 'not_found' : result === 'failed' || result === 'too_many' ? result : { refused: editRefusal(result) };
  };
  const ends = endsText(list.expires_at, { endsToday: v.untilToday, endsOn: v.untilOn }, use24h);
  const shown = list.titles.filter((t) => (chip === 'to_watch' ? !t.watched : chip === 'series' ? t.kind === 'series' : true));
  const columns = tier === 'compact' ? 1 : 2;
  const rows = Array.from({ length: Math.ceil(shown.length / columns) }, (_, i) => shown.slice(i * columns, i * columns + columns));

  return (
    <PublicListScreen
      eyebrow={v.sharedBy(list.shared_by)}
      tag={edit ? v.canEdit : v.viewOnly}
      title={list.name}
      footer={v.footer(!edit, ends)}
      bar={edit ? <Button label={m.add} variant="olive" icon="plus" block onPress={() => setAdding(true)} /> : undefined}
    >
      {adding && edit ? <TitleSearchSheet search={search} inList={inList} onAdd={add} onClose={() => setAdding(false)} /> : null}
      {list.titles.length === 0 ? (
        <Text color="ink-muted">{v.empty}</Text>
      ) : (
        <View className="gap-12">
          <PillRow wrap={false}>
            {(list.public ? (['all', 'series'] as const) : (['all', 'to_watch', 'series'] as const)).map((k) => (
              <Pill key={k} label={m.chips[k]} selected={chip === k} onPress={() => setChip(k)} />
            ))}
          </PillRow>
          {shown.length === 0 ? <Text color="ink-muted">{v.noneHere}</Text> : null}
          <View role="list" className="gap-10">
            {rows.map((r, i) => (
              <View key={i} className="flex-row gap-10">
                {r.map((t) => (
                  <View key={t.id} role="listitem" className="min-w-0 flex-1 flex-row items-center gap-12 rounded-xl bg-surface-card p-12">
                    <Poster path={t.poster_path} title={t.title} width={60} />
                    <View className="min-w-0 flex-1 gap-4">
                      <Text size={16} weight="900" numberOfLines={2}>
                        {t.title}
                      </Text>
                      <Text size={13} weight="600" color="ink-muted" numberOfLines={1}>
                        {m.meta(m.kind[t.kind], t.genres[0] ?? null)}
                      </Text>
                      {t.top_cast.length > 0 ? (
                        <Text size={13} weight="600" color="ink-muted" numberOfLines={1}>
                          {m.withCast(t.top_cast.slice(0, 2).join(', '))}
                        </Text>
                      ) : null}
                      {t.watched ? <Tag label={v.watched} tone="sage" className="self-start" /> : null}
                    </View>
                    {edit ? (
                      <ActionMenu
                        trigger="dots"
                        label={strings.lists.moreFor(t.title)}
                        closeLabel={v.closeMenu}
                        disabled={removing.busy}
                        items={[{ label: v.remove, tone: 'danger', onPress: () => void removing.remove({ op: 'title_delete', title: t.id }, { op: 'title_restore', title: t.id }) }]}
                      />
                    ) : null}
                  </View>
                ))}
                {r.length < columns ? <View className="flex-1" /> : null}
              </View>
            ))}
          </View>
        </View>
      )}
    </PublicListScreen>
  );
}
