import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { titleKey, type FoundTitle, type TitleSearchResult } from '@cocon/schemas';
import { BottomSheet, Icon, SearchField, Tag, Text, cn, focusRing } from '@cocon/ui';
import type { TitlesFailure } from '../../lib/movies';
import { strings } from '../../strings';
import { Poster } from './MovieList';

const s = strings.lists.movies.search;
const k = strings.lists.movies.kind;

/** Typing pauses this long before the film database is asked. */
export const SEARCH_DELAY_MS = 350;

/** `refused`: why, in words, on someone else's list (spec 120). */
export type AddOutcome = 'added' | TitlesFailure | 'failed' | { refused: string };

export interface TitleSearchSheetProps {
  /** Through the `titles` function (lib/movies.ts › searchTitles). */
  search: (query: string) => Promise<{ ok: true; result: TitleSearchResult } | { ok: false; reason: TitlesFailure }>;
  /** `titleKey`s of the titles already in the list ("In the list"). */
  inList: ReadonlySet<string>;
  /** FR-005: fetch the details and add the title. */
  onAdd: (title: FoundTitle, from: 'search' | 'person') => Promise<AddOutcome>;
  onClose: () => void;
}

type State = { kind: 'idle' } | { kind: 'searching' } | { kind: 'done'; query: string; result: TitleSearchResult } | { kind: 'failed'; reason: TitlesFailure };

/** Spec 109 FR-005: search TMDB's titles and people; a tap adds a title with its details ("Added"). */
export function TitleSearchSheet({ search, inList, onAdd, onClose }: TitleSearchSheetProps) {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const latest = useRef('');

  useEffect(() => {
    const q = query.trim();
    latest.current = q;
    if (!q) return;
    const timer = setTimeout(() => {
      setState({ kind: 'searching' });
      void search(q).then((r) => {
        if (latest.current !== q) return;
        setState(r.ok ? { kind: 'done', query: q, result: r.result } : { kind: 'failed', reason: r.reason });
      });
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query, search]);

  // An empty search shows nothing, whatever the last answer was.
  const shown: State = query.trim() ? state : { kind: 'idle' };

  const add = async (t: FoundTitle, from: 'search' | 'person') => {
    const key = titleKey(t);
    if (adding || added.has(key) || inList.has(key)) return;
    setAdding(key);
    setAddError(null);
    const outcome = await onAdd(t, from);
    setAdding(null);
    if (outcome === 'added') setAdded((a) => new Set(a).add(key));
    else setAddError(typeof outcome === 'object' ? outcome.refused : outcome === 'too_many' ? s.tooMany : outcome === 'failed' ? s.addFailed : s.unavailable);
  };

  const row = (t: FoundTitle, from: 'search' | 'person') => {
    const key = titleKey(t);
    const status = added.has(key) ? s.added : inList.has(key) ? s.inList : null;
    return (
      <Pressable
        key={`${from}-${key}`}
        role="button"
        aria-label={status ? `${t.title}, ${status}` : s.add(t.title)}
        aria-disabled={status !== null || adding !== null}
        aria-busy={adding === key}
        onPress={() => void add(t, from)}
        className={cn('flex-row items-center gap-12 rounded-lg bg-surface-card p-8 active:bg-surface-card-pressed', focusRing)}
      >
        <Poster path={t.poster_path} title={t.title} width={40} />
        <View className="min-w-0 flex-1 gap-4">
          <Text size={15} weight="900" numberOfLines={2}>
            {t.title}
          </Text>
          <Text size={13} weight="600" color="ink-muted">
            {s.line(t.year, k[t.kind])}
          </Text>
        </View>
        {status ? <Tag label={status} tone="sage" /> : <Icon name="plus" size={22} color="oliveDeep" />}
      </Pressable>
    );
  };

  return (
    <BottomSheet visible title={s.title} closeLabel={s.close} closeButton fieldFocus onClose={onClose}>
      <SearchField label={s.label} placeholder={s.placeholder} hint={s.hint} value={query} onChangeText={setQuery} autoFocus autoCorrect={false} returnKeyType="search" />
      {addError ? (
        <Text size={15} weight="700" color="warn" aria-live="assertive">
          {addError}
        </Text>
      ) : null}
      {shown.kind === 'searching' ? <View role="progressbar" aria-label={s.searching} aria-busy className="h-control-md" /> : null}
      {shown.kind === 'failed' ? (
        <Text weight="600" color="warn" aria-live="polite">
          {shown.reason === 'too_many' ? s.tooMany : s.unavailable}
        </Text>
      ) : null}
      {shown.kind === 'done' ? (
        shown.result.titles.length === 0 && shown.result.people.every((p) => p.known_for.length === 0) ? (
          <Text weight="600" color="ink-muted" aria-live="polite">
            {s.noResults(shown.query)}
          </Text>
        ) : (
          <View className="gap-8">
            {shown.result.titles.map((t) => row(t, 'search'))}
            {shown.result.people
              .filter((p) => p.known_for.length > 0)
              .map((p) => (
                <View key={`person-${p.tmdb_id}`} className="gap-8 pt-8">
                  <Text size={13} weight="900" color="ink-muted" uppercase role="heading" aria-level={3}>
                    {s.knownFor(p.name)}
                  </Text>
                  {p.known_for.map((t) => row(t, 'person'))}
                </View>
              ))}
          </View>
        )
      ) : null}
    </BottomSheet>
  );
}
