import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { trailerUrl, type Tracker } from '@cocon/schemas';
import type { WeekStartsOn } from '@cocon/calendar';
import type { StoredTitle, TitleWatch } from '@cocon/data';
import { ActionMenu, Button, Icon, PhotoScreen, PillRow, PushedScreen, Tag, Text, TopBarHeading, cn, focusRing } from '@cocon/ui';
import { assistantName } from '../../lib/recipe-format';
import { addedMonth, titleLine, watchDay } from '../../lib/movies';
import type { Member } from '../../lib/session';
import { strings } from '../../strings';
import { Poster } from './MovieList';
import { WatchSheet, type WatchSaveOutcome } from './WatchSheet';

const p = strings.lists.movies.page;

export interface TitlePageProps {
  /** Undefined while it loads; null when it's gone (removed, or on someone else's Only me list). */
  title: StoredTitle | null | undefined;
  listName: string;
  /** This title's watches, newest first (FR-001: the family's, across lists). */
  watches: readonly TitleWatch[];
  members: readonly Member[];
  today: string;
  weekStartsOn: WeekStartsOn;
  tracker: Tracker;
  online: boolean;
  /** Left out beside the Lists column from 960. */
  onBack?: () => void;
  /** "Watched it today": resolves true once saved. */
  onWatchedToday: () => Promise<boolean>;
  onAddWatch: (change: { watched_on: string; who: string[] }) => Promise<WatchSaveOutcome>;
  onUpdateWatch: (id: string, change: { watched_on: string; who: string[] }) => Promise<WatchSaveOutcome>;
  onDeleteWatch: (id: string) => Promise<boolean>;
  /** FR-006: a cast member's or the director's name runs the list's search. */
  onFind: (name: string) => void;
  /** ⋯ › Remove from the list (Undo in the toast). */
  onRemove: () => void;
  /** On a followed list (spec 112 FR-007): "Add to a list", in place of ⋯ › Remove. */
  onAddToList?: () => void;
  openUrl?: (url: string) => unknown;
}

/**
 * A title's page (spec 109 FR-006; OC-MovieDetail): poster over a honey band, the title, "{year} ·
 * {Movie|Series} · {length}", genre pills, the overview, Cast and "Directed by" (a name runs the
 * list search), the watch log with "Watched it today" and "Other day", "Watch the trailer" only
 * when TMDB has one (SC-004), and "Added by {name} via {assistant} · {month}".
 */
export function TitlePage({ title, listName, watches, members, today, weekStartsOn, tracker, online, onBack, onWatchedToday, onAddWatch, onUpdateWatch, onDeleteWatch, onFind, onRemove, onAddToList, openUrl = (url) => Linking.openURL(url) }: TitlePageProps) {
  const [sheet, setSheet] = useState<null | 'new' | TitleWatch>(null);
  const [saving, setSaving] = useState(false);
  const back = onBack ? { label: p.back(listName), onPress: onBack } : undefined;

  if (!title) {
    return (
      <PushedScreen topBar={{ back, titleMode: 'onScroll' }}>
        {title === null ? (
          <View className="gap-6">
            <Text size={17} weight="900">
              {p.notFound}
            </Text>
            <Text color="ink-muted">{p.notFoundBody}</Text>
          </View>
        ) : (
          <View role="progressbar" aria-label={strings.lists.movies.loading} aria-busy className="h-control-md" />
        )}
      </PushedScreen>
    );
  }

  const names = (ids: readonly string[]) =>
    ids
      .map((id) => members.find((m) => m.id === id)?.display_name)
      .filter((n): n is string => Boolean(n))
      .join(', ');
  const doneToday = watches.some((w) => w.watched_on === today) || saving;
  const last = watches[0];
  const creator = members.find((m) => m.user_id !== null && m.user_id === title.created_by)?.display_name ?? null;
  const name = (n: string) => (
    <Pressable key={n} role="button" aria-label={p.findIn(n)} onPress={() => onFind(n)} className={cn('min-w-0 flex-1 items-center gap-4 rounded-md', focusRing)}>
      <View aria-hidden className="h-control-md w-control-md items-center justify-center rounded-full bg-surface-soft">
        <Text size={17} weight="900">
          {n.charAt(0).toUpperCase()}
        </Text>
      </View>
      <Text size={12} weight="800" align="center" numberOfLines={2}>
        {n}
      </Text>
    </Pressable>
  );

  return (
    <>
      <PhotoScreen
        photo={<View className="h-full w-full bg-honey" />}
        photoHeight={220}
        topBar={{
          back,
          title: title.title,
          titleMode: 'onScroll',
          actions: onAddToList ? undefined : <ActionMenu label={p.more(title.title)} closeLabel={p.close} disabled={!online} items={[{ label: p.remove, tone: 'danger', onPress: onRemove }]} />,
        }}
      >
        <View className="-mt-control-xl flex-row items-end gap-14">
          <View className="rounded-xl border-4 border-surface-page">
            <Poster path={title.poster_path} title={title.title} width={104} />
          </View>
          <TopBarHeading className="min-w-0 flex-1 gap-4 pb-4">
            <Text size={24} weight="900" role="heading" aria-level={1}>
              {title.title}
            </Text>
            <Text size={15} weight="600" color="ink-muted">
              {titleLine(title)}
            </Text>
            {title.genres.length > 0 ? (
              <PillRow>
                {title.genres.map((g) => (
                  <Tag key={g} label={g} tone="sage" />
                ))}
              </PillRow>
            ) : null}
          </TopBarHeading>
        </View>
        {title.overview ? (
          <Text size={16} weight="600">
            {title.overview}
          </Text>
        ) : null}
        {title.top_cast.length > 0 || title.director ? (
          <View className="gap-8">
            {title.top_cast.length > 0 ? (
              <>
                <Text variant="overline" color="ink-muted" uppercase role="heading" aria-level={2}>
                  {p.cast}
                </Text>
                <View className="flex-row gap-12">{title.top_cast.map(name)}</View>
              </>
            ) : null}
            {title.director ? (
              <Pressable role="button" aria-label={p.findIn(title.director)} onPress={() => onFind(title.director ?? '')} className={cn('rounded-md', focusRing)}>
                <Text size={13} weight="600" color="ink-muted">
                  {title.kind === 'series' ? p.createdBy(title.director) : p.directedBy(title.director)}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <View className="gap-12 rounded-xl bg-surface-card p-16">
          <View className="flex-row items-center justify-between gap-12">
            <View className="min-w-0 flex-1">
              <Text size={17} weight="900" role="heading" aria-level={2}>
                {p.watchedTimes(watches.length)}
              </Text>
              <Text size={15} weight="600" color="ink-muted">
                {last ? p.lastTime(watchDay(last.watched_on)) : p.neverHint}
              </Text>
            </View>
            <View aria-hidden className="h-control-md w-control-md items-center justify-center rounded-full bg-surface-soft">
              <Icon name="view-only" size={22} color="ink" />
            </View>
          </View>
          {watches.length > 0 ? (
            <View>
              {watches.map((w) => (
                <Pressable
                  key={w.id}
                  role="button"
                  aria-label={p.editWatch(watchDay(w.watched_on))}
                  disabled={!online}
                  onPress={() => setSheet(w)}
                  className={cn('min-h-control-md flex-row items-center justify-between gap-10 border-t-[1.5px] border-line py-8', focusRing)}
                >
                  <Text size={15} weight="800">
                    {watchDay(w.watched_on)}
                  </Text>
                  <View className="min-w-0 flex-1 flex-row flex-wrap justify-end gap-4">
                    {w.who.map((id) => {
                      const m = members.find((x) => x.id === id);
                      return m ? <Tag key={id} label={m.display_name} tone="soft" /> : null;
                    })}
                    {w.who.every((id) => !members.some((x) => x.id === id)) ? (
                      <Text size={15} weight="600" color="ink-muted">
                        {names(w.who)}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View className="flex-row gap-8">
            <View className="flex-1">
              <Button
                label={doneToday ? p.watchedToday : p.watchedItToday}
                variant={doneToday ? 'soft' : 'olive'}
                block
                disabled={doneToday || !online}
                onPress={() => {
                  setSaving(true);
                  void onWatchedToday()
                    .then((ok) => {
                      if (ok) tracker.track('title_watched', { from: 'page' });
                    })
                    .finally(() => setSaving(false));
                }}
              />
            </View>
            <Button label={p.otherDay} variant="soft" disabled={!online} onPress={() => setSheet('new')} />
          </View>
        </View>
        {title.trailer_youtube_key ? (
          <Button
            label={p.trailer}
            variant="outline"
            icon="play"
            block
            onPress={() => {
              tracker.track('title_trailer_opened', {});
              void openUrl(trailerUrl(title.trailer_youtube_key ?? ''));
            }}
          />
        ) : null}
        {onAddToList ? <Button label={strings.lists.follow.addToList} variant="outline" icon="plus" block onPress={onAddToList} disabled={!online} /> : null}
        {/* Nobody here added a followed list's titles. */}
        {onAddToList ? null : <Text size={13} weight="600" color="ink-muted">
          {p.addedBy(creator, assistantName(title.source), addedMonth(title.created_at))}
        </Text>}
      </PhotoScreen>
      {sheet !== null ? (
        <WatchSheet
          watch={sheet === 'new' ? null : sheet}
          members={members}
          today={today}
          weekStartsOn={weekStartsOn}
          online={online}
          onSave={async (change) => {
            if (sheet === 'new') {
              const outcome = await onAddWatch(change);
              if (outcome === 'saved') tracker.track('title_watched', { from: 'other_day' });
              return outcome;
            }
            return onUpdateWatch(sheet.id, change);
          }}
          onDelete={sheet === 'new' ? undefined : () => onDeleteWatch(sheet.id)}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </>
  );
}
