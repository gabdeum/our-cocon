import { useState } from 'react';
import { View } from 'react-native';
import type { SharedMovieListResponse, TitleChip } from '@cocon/schemas';
import { Pill, PillRow, PublicListScreen, Tag, Text, useLayoutTier } from '@cocon/ui';
import { endsText } from '../../lib/grocery-share';
import { strings } from '../../strings';
import { Poster } from '../lists/MovieList';

const v = strings.sharedList;
const m = strings.lists.movies;

/**
 * A shared movie list's public page (spec 109 FR-009): on the 106 shell, view only: the titles with
 * their posters and the same chips (All · To watch · Series), a "Watched" tag, no eye button.
 * Without To watch when the list is or was public: what the family watched isn't said (spec 115).
 */
export function SharedMovieList({ list, use24h }: { list: SharedMovieListResponse; use24h: boolean }) {
  const [chip, setChip] = useState<TitleChip>('all');
  const { tier } = useLayoutTier();
  const ends = endsText(list.expires_at, { endsToday: v.untilToday, endsOn: v.untilOn }, use24h);
  const shown = list.titles.filter((t) => (chip === 'to_watch' ? !t.watched : chip === 'series' ? t.kind === 'series' : true));
  const columns = tier === 'compact' ? 1 : 2;
  const rows = Array.from({ length: Math.ceil(shown.length / columns) }, (_, i) => shown.slice(i * columns, i * columns + columns));

  return (
    <PublicListScreen eyebrow={v.sharedBy(list.shared_by)} tag={v.viewOnly} title={list.name} footer={v.footer(true, ends)}>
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
