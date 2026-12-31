import { z } from 'zod';
import { addTitle, loadTitle, loadTitles, loadTitleWatches, markWatched, removeTitle, type StoredTitle, type TitleWatch } from '@cocon/data';
import { normalizeText, TMDB_ID, TitleKind, type FoundTitle } from '@cocon/schemas';
import { defineTool, ToolError, type ToolContext } from '../../src/tools.js';
import { Day, loadCalendar, member, type Calendar } from '../calendar/shared.js';
import { byWhom, findList, followed, listLink, ListRef, services, TitleId, titleLink, titlesWords } from './shared.js';

// Spec 111 FR-006: a movies & series list's titles and the family's watches (spec 109: one log per
// title for the whole family, across lists).

export const TITLES_MAX = 50;

const RECOMMEND =
  'Recommending what to watch is yours to do from what this returns (genres, cast, directors, what the family watched and when); there’s no tool for it. Add what the member picks with add_titles.';

const key = (t: { tmdb_id: number; kind: string }) => `${t.kind}:${t.tmdb_id}`;
const names = (cal: Calendar, ids: readonly string[]) => ids.map((id) => cal.members.find((m) => m.id === id)?.name ?? 'A former member');

function shownTitle(t: StoredTitle, watches: readonly TitleWatch[], cal: Calendar, appUrl: string, theirs = false) {
  return {
    id: t.id,
    kind: t.kind,
    title: t.title,
    year: t.year,
    ...(t.kind === 'movie' ? { runtime_min: t.runtime_min } : { seasons: t.seasons }),
    genres: t.genres,
    cast: t.top_cast,
    ...(t.director ? { [t.kind === 'movie' ? 'director' : 'created_by']: t.director } : {}),
    overview: t.overview,
    // A followed list's titles are its maker's: nobody here added them.
    ...(theirs ? {} : { added_by: byWhom(t.created_by, t.source, cal.members) }),
    watched: watches.map((w) => ({ date: w.watched_on, who: names(cal, w.who) })),
    link: titleLink({ appUrl }, t.list_id, t.id),
  };
}

export const getTitlesTool = defineTool({
  name: 'get_titles',
  title: 'Read a movies & series list',
  access: 'read',
  needs: 'lists',
  description: [
    'A movies & series list’s titles: movie or series, year, genres, main cast, director, overview, who added it, and the family’s watch log (each day watched and who). A title watched from another list counts here too.',
    RECOMMEND,
  ].join('\n'),
  input: z.strictObject({ list_id: ListRef }),
  async run(args, ctx) {
    const list = await findList(ctx, args.list_id, 'movie');
    const [titles, watches, cal] = await Promise.all([loadTitles(ctx.db, list.id), loadTitleWatches(ctx.db), loadCalendar(ctx)]);
    const byTitle = new Map<string, TitleWatch[]>();
    for (const w of watches) byTitle.set(key(w), [...(byTitle.get(key(w)) ?? []), w]);
    return {
      list: { id: list.id, name: list.name, ...followed(list), visibility: list.visibility === 'private' ? 'only_me' : 'family', link: listLink(ctx, list.id) },
      today: cal.today,
      titles: titles.map((t) => shownTitle(t, byTitle.get(key(t)) ?? [], cal, ctx.appUrl, list.follows_source !== null)),
      ...(titles.length === 0 ? { note: 'No titles yet. add_titles adds them.' } : {}),
    };
  },
});

const NewTitle = z
  .strictObject({
    tmdb_id: TMDB_ID.optional().describe('The film database’s (TMDB) id, when you know it. Needs kind.'),
    title: z.string().trim().min(1).max(300).optional().describe('Its title, when you don’t have the id: "The Bear".'),
    year: z.int().min(1870).max(2100).optional().describe('Its year, to tell remakes apart.'),
    kind: TitleKind.optional().describe('movie or series.'),
  })
  .refine((t) => t.tmdb_id !== undefined || t.title !== undefined, { message: 'Each title needs a tmdb_id or a title' })
  .refine((t) => t.tmdb_id === undefined || t.kind !== undefined, { message: 'A tmdb_id needs its kind (movie or series)' });
type NewTitle = z.output<typeof NewTitle>;

type Found = { ok: true; title: { tmdb_id: number; kind: 'movie' | 'series' } } | { ok: false; reason: string; candidates?: FoundTitle[] };

/** FR-006: the title a name means, through the film database; several that fit are returned to pick from, never guessed. */
async function resolve(ctx: Parameters<typeof services.search>[0], t: NewTitle): Promise<Found> {
  if (t.tmdb_id !== undefined && t.kind) return { ok: true, title: { tmdb_id: t.tmdb_id, kind: t.kind } };
  const query = t.title ?? '';
  const searched = await services.search(ctx, query);
  if (!searched.ok) return { ok: false, reason: searched.reason === 'not_found' ? `Nothing called “${query}” in the film database.` : titlesWords[searched.reason] };
  const fits = searched.result.titles.filter((f) => (!t.kind || f.kind === t.kind) && (t.year === undefined || f.year === t.year));
  const exact = fits.filter((f) => normalizeText(f.title) === normalizeText(query));
  const pick = exact.length > 0 ? exact : fits;
  if (pick.length === 1 && pick[0]) return { ok: true, title: { tmdb_id: pick[0].tmdb_id, kind: pick[0].kind } };
  if (pick.length === 0) return { ok: false, reason: `Nothing called “${query}”${t.year ? ` from ${t.year}` : ''} in the film database. Check the title or year.` };
  return { ok: false, reason: 'Several titles fit: send the one the member means again with its tmdb_id and kind.', candidates: pick.slice(0, 5) };
}

export const addTitlesTool = defineTool({
  name: 'add_titles',
  title: 'Add movies or series to a list',
  access: 'write',
  needs: 'lists',
  openWorld: true,
  description: [
    `Add up to ${TITLES_MAX} movies or series to a movies & series list in one go, by tmdb_id and kind, or by title (with year and kind when you know them). Our Cocon fills in the poster, cast, genres and overview from the film database.`,
    'When a title matches several, it comes back under ambiguous with candidates: ask the member which one (or pick the obvious one) and send it again by tmdb_id. Titles already on the list are left as they are.',
    'They show straight away in the app as added via you, and the family can undo it. Reply with the list’s link.',
  ].join('\n'),
  input: z.strictObject({
    list_id: ListRef,
    titles: z.array(NewTitle).min(1).max(TITLES_MAX, `Add up to ${TITLES_MAX} titles at once; send the rest in another call.`),
  }),
  async run(args, ctx) {
    const list = await findList(ctx, args.list_id, 'movie');
    const already = new Set((await loadTitles(ctx.db, list.id)).map(key));
    const added: { title: string; kind: string; year: number | null; link: string }[] = [];
    const skipped: { title: string; reason: string }[] = [];
    const failed: { title: number; what: string; reason: string }[] = [];
    const ambiguous: { title: number; what: string; candidates: { tmdb_id: number; kind: string; title: string; year: number | null }[] }[] = [];
    for (const [i, t] of args.titles.entries()) {
      const what = t.title ?? `${t.kind} ${t.tmdb_id}`;
      const found = await resolve(ctx, t);
      if (!found.ok) {
        if (found.candidates) ambiguous.push({ title: i + 1, what, candidates: found.candidates.map((c) => ({ tmdb_id: c.tmdb_id, kind: c.kind, title: c.title, year: c.year })) });
        else failed.push({ title: i + 1, what, reason: found.reason });
        continue;
      }
      if (already.has(key(found.title))) {
        skipped.push({ title: what, reason: 'Already on the list.' });
        continue;
      }
      const details = await services.details(ctx, found.title);
      if (!details.ok) {
        failed.push({ title: i + 1, what, reason: details.reason === 'not_found' ? 'The film database has no title with that id and kind.' : titlesWords[details.reason] });
        continue;
      }
      const id = await addTitle(ctx.db, list.id, details.details);
      already.add(key(found.title));
      added.push({ title: details.details.title, kind: details.details.kind, year: details.details.year, link: titleLink(ctx, list.id, id) });
    }
    return {
      list: { id: list.id, name: list.name, link: listLink(ctx, list.id) },
      added,
      ...(ambiguous.length ? { ambiguous } : {}),
      ...(skipped.length ? { skipped } : {}),
      ...(failed.length ? { failed } : {}),
    };
  },
});

async function storedTitle(ctx: Pick<ToolContext, 'db'>, id: string): Promise<StoredTitle> {
  const title = await loadTitle(ctx.db, id);
  if (!title) throw new ToolError('That title isn’t on the list any more. Use get_titles to find it.');
  return title;
}

export const markWatchedTool = defineTool({
  name: 'mark_watched',
  title: 'Mark a title watched',
  access: 'write',
  needs: 'lists',
  openWorld: true,
  description: [
    'Log that the family watched a movie or series: today unless a date is given, by the whole family unless who says otherwise. One watch per title per day: a second one that day adds who watched to it.',
    'It counts in every list that has the title. The family can undo it in the app.',
  ].join('\n'),
  input: z.strictObject({
    title_id: TitleId,
    date: Day.optional().describe('The day they watched it, YYYY-MM-DD (not in the future). Left out: today.'),
    who: z.array(z.string().trim().min(1).max(80)).min(1).max(50).optional().describe('Who watched: names or ids from list_members. Left out: the whole family.'),
  }),
  async run(args, ctx) {
    const title = await storedTitle(ctx, args.title_id);
    const cal = await loadCalendar(ctx);
    if (args.date && args.date > cal.today) throw new ToolError(`That date is in the future: today is ${cal.today}.`);
    const who = args.who?.map((w) => member(cal, w).id);
    // Today with no one named is a tap on the eye; a date, or people, is "Other day" (it joins that day's watch).
    const on = args.date ?? (who ? cal.today : undefined);
    const result = await markWatched(ctx.db, title, { ...(on ? { on } : {}), ...(who ? { who } : {}) }).catch((error: unknown) => {
      const e = error as { message?: unknown } | null;
      if (e?.message === 'title_not_found') throw new ToolError('That title isn’t on the list any more. Use get_titles to find it.');
      if (e?.message === 'watch_in_future') throw new ToolError(`That date is in the future: today is ${cal.today}.`);
      throw error;
    });
    return {
      title: title.title,
      date: on ?? cal.today,
      result: result === 'added' ? 'Logged.' : result === 'merged' ? 'Added to that day’s watch.' : 'Already marked watched today: nothing changed.',
      link: titleLink(ctx, title.list_id, title.id),
    };
  },
});

export const removeTitleTool = defineTool({
  name: 'remove_title',
  title: 'Remove a title from a list',
  access: 'delete',
  needs: 'lists',
  openWorld: true,
  description: 'Take a movie or series off its list. Its watches stay. It goes to Recently deleted: the family can restore it for 30 days. Ask the member before removing one they didn’t name.',
  input: z.strictObject({ title_id: TitleId }),
  async run(args, ctx) {
    const title = await storedTitle(ctx, args.title_id);
    await removeTitle(ctx.db, title.id);
    return { removed: title.title, note: 'It’s in Recently deleted: the family can restore it from the app for 30 days.', list: listLink(ctx, title.list_id) };
  },
});
