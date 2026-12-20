import { useMemo, useState, type ReactNode, type RefObject } from 'react';
import { View, type HostInstance } from 'react-native';
import {
  arrangeTitles,
  DECADES,
  decadesRange,
  listGenres,
  NO_TITLE_FILTERS,
  rangeDecades,
  type Decade,
  type ListedTitle,
  type TitleChip,
  type TitleFilters,
  type WatchSummary,
} from '@cocon/schemas';
import { BottomSheet, Button, Pill, PillRow, SegmentedControl, Text, TextField } from '@cocon/ui';
import { strings } from '../../strings';

const f = strings.lists.movies.filtersSheet;

function Group({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return (
    <View className="gap-8">
      <Text size={15} weight="800" role="heading" aria-level={3}>
        {title}
        {detail ? (
          <Text size={15} weight="600" color="ink-muted">
            {` ${detail}`}
          </Text>
        ) : null}
      </Text>
      {children}
    </View>
  );
}

/** A year typed in From / to: four digits in range, else none. */
function year(text: string): number | null {
  const n = Number(text.trim());
  return /^\d{4}$/.test(text.trim()) && n >= 1870 && n <= 2100 ? n : null;
}

export interface MovieFiltersSheetProps {
  titles: readonly ListedTitle[];
  watches: ReadonlyMap<string, WatchSummary>;
  /** The list's chip and search, so the count matches what the list will show. */
  chip: TitleChip;
  query: string;
  /** In force when the sheet opens; edits are a draft until "Show {n} titles". */
  filters: TitleFilters;
  /** The Filters button: from 600 the sheet is a popover pointing at it (spec 065). */
  anchorRef: RefObject<HostInstance | null>;
  onApply: (filters: TitleFilters) => void;
  onClose: () => void;
}

/**
 * The Filters sheet (spec 109 FR-007; OC-MovieFilters): Type (Both · Movies · Series), Release year
 * (decade chips that set From / to), Genre (pick any), Sort by (Recently added · Last watched · Year ·
 * A–Z), then Clear and "Show {n} titles".
 */
export function MovieFiltersSheet({ titles, watches, chip, query, filters, anchorRef, onApply, onClose }: MovieFiltersSheetProps) {
  const [draft, setDraft] = useState(filters);
  const [fromText, setFromText] = useState(filters.from === null ? '' : String(filters.from));
  const [toText, setToText] = useState(filters.to === null ? '' : String(filters.to));
  const genres = useMemo(() => listGenres(titles), [titles]);
  const count = useMemo(() => arrangeTitles(titles, watches, { chip, query, filters: draft }).length, [titles, watches, chip, query, draft]);
  const picked = rangeDecades(draft.from, draft.to);

  const setYears = (from: number | null, to: number | null) => {
    setDraft((d) => ({ ...d, from, to }));
    setFromText(from === null ? '' : String(from));
    setToText(to === null ? '' : String(to));
  };
  const toggleDecade = (id: Decade) => {
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
    const range = decadesRange(next);
    setYears(range.from, range.to);
  };
  const toggleGenre = (g: string) => setDraft((d) => ({ ...d, genres: d.genres.includes(g) ? d.genres.filter((x) => x !== g) : [...d.genres, g] }));

  const footer = (
    <View className="flex-row gap-10">
      <Button
        label={f.clear}
        variant="soft"
        onPress={() => {
          setDraft(NO_TITLE_FILTERS);
          setFromText('');
          setToText('');
        }}
      />
      <View className="flex-1">
        {count === 0 ? <Button label={f.none} variant="ink" block disabled /> : <Button label={f.show(count)} variant="ink" block onPress={() => onApply(draft)} />}
      </View>
    </View>
  );

  return (
    <BottomSheet visible kind="menu" anchorRef={anchorRef} returnFocusRef={anchorRef} title={f.title} closeLabel={f.close} onClose={onClose} footer={footer}>
      <Group title={f.type}>
        <SegmentedControl
          label={f.type}
          segments={(['both', 'movie', 'series'] as const).map((k) => ({ key: k, label: f.types[k] }))}
          value={draft.type}
          onChange={(type) => setDraft((d) => ({ ...d, type }))}
        />
      </Group>
      <Group title={f.year}>
        <PillRow>
          {DECADES.map((d) => (
            <Pill key={d.id} label={f.decades[d.id]} selected={picked.includes(d.id)} onPress={() => toggleDecade(d.id)} />
          ))}
        </PillRow>
        <View className="flex-row items-end gap-8">
          <TextField
            label={f.from}
            placeholder={f.any}
            inputMode="numeric"
            maxLength={4}
            value={fromText}
            onChangeText={(t) => {
              setFromText(t);
              setDraft((d) => ({ ...d, from: year(t) }));
            }}
            className="flex-1"
          />
          <TextField
            label={f.to}
            placeholder={f.any}
            inputMode="numeric"
            maxLength={4}
            value={toText}
            onChangeText={(t) => {
              setToText(t);
              setDraft((d) => ({ ...d, to: year(t) }));
            }}
            className="flex-1"
          />
        </View>
      </Group>
      {genres.length > 0 ? (
        <Group title={f.genre} detail={f.pickAny}>
          <PillRow>
            {genres.map((g) => (
              <Pill key={g} label={g} selected={draft.genres.includes(g)} onPress={() => toggleGenre(g)} />
            ))}
          </PillRow>
        </Group>
      ) : null}
      <Group title={f.sort}>
        <PillRow>
          {(['added', 'watched', 'year', 'az'] as const).map((s) => (
            <Pill key={s} label={f.sorts[s]} selected={draft.sort === s} onPress={() => setDraft((d) => ({ ...d, sort: s }))} />
          ))}
        </PillRow>
      </Group>
    </BottomSheet>
  );
}
