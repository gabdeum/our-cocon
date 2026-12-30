import { useEffect, useRef, useState } from 'react';
import type { LinkAccess, ShareDuration } from '@cocon/schemas';
import { useSheetPresentation, type SheetPresentation } from '@cocon/ui';
import { strings } from '../../strings';
import { useFailureToast, useToast } from '../../lib/toast';
import { copyWhenReady } from '../../lib/copy-when-ready';
import { hoursActive, type GroceryShareLink } from '../../lib/grocery-share';
import { COPIED_MS } from '../recipes/ShareSheet';

const s = strings.groceryShare;

/** What a sheet can change on a link. */
export interface ShareOptions {
  duration?: ShareDuration;
  access?: LinkAccess;
}

/** A live link as the sheets show it; a list's (spec 106) also says who opened it. */
export type ShareLink = Omit<GroceryShareLink, 'can_edit'> & { access: LinkAccess; opened?: { count: number; names: readonly string[] } };

export interface ShareLinkApi {
  /** The live link, or null. */
  load: () => Promise<ShareLink | null>;
  /** The live link, or a new one with this time and access. */
  create: (duration: ShareDuration, access: LinkAccess) => Promise<ShareLink & { created: boolean }>;
  /** A change on the live link; a new time comes back with its end. */
  setOptions: (token: string, options: ShareOptions) => Promise<Pick<GroceryShareLink, 'expires_at'> | null>;
  stop: (token: string) => Promise<void>;
  copy: (text: string) => Promise<unknown>;
  /** The system share sheet with the link. */
  share: (token: string) => Promise<unknown>;
}

/** What differs between the grocery list (spec 072) and a list (spec 106): defaults, words, events. */
export interface ShareLinkKind {
  /** The time preselected before a link exists: Today for groceries, Until I stop for lists. */
  defaultDuration: ShareDuration;
  /** What people with the link can do, before one exists. */
  defaultAccess: LinkAccess;
  url: (token: string) => string;
  /** Copy as text: the toast after copying, and the one when there's nothing to copy. */
  textCopied: string;
  nothingToCopy: string;
  /** Why a change was refused, when it has words of its own. */
  refusal?: (error: unknown) => string | undefined;
  track: {
    created: (duration: ShareDuration, access: LinkAccess, presentation: SheetPresentation) => void;
    changed: (options: ShareOptions) => void;
    stopped: (hoursActive: number) => void;
    textCopied: () => void;
  };
}

type LinkState = { kind: 'loading' } | { kind: 'none' } | { kind: 'creating' } | { kind: 'failed' } | { kind: 'shared'; link: ShareLink };

/** A share link's life in its sheet: loaded, made, changed, copied, sent and stopped (specs 072, 106, 115). */
export function useShareLink(kind: ShareLinkKind, api: ShareLinkApi, listText: string | null) {
  const [state, setState] = useState<LinkState>({ kind: 'loading' });
  const [duration, setDuration] = useState<ShareDuration>(kind.defaultDuration);
  const [access, setAccess] = useState(kind.defaultAccess);
  // Read when the link is made: resizing the window mustn't change what was sent.
  const shownAs = useSheetPresentation('flow');
  const presentation = useRef(shownAs);
  useEffect(() => {
    presentation.current = shownAs;
  }, [shownAs]);
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  // A live link shows as it is (`attempt` loads again: after a failure, or once the list is public).
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    api.load().then(
      (link) => {
        if (!live) return;
        if (link) {
          setDuration(link.duration);
          setAccess(link.access);
        }
        setState(link ? { kind: 'shared', link } : { kind: 'none' });
      },
      () => {
        if (live) setState({ kind: 'failed' });
      },
    );
    return () => {
      live = false;
    };
  }, [api, attempt]);

  const link = state.kind === 'shared' ? state.link : null;
  const busy = state.kind === 'loading' || state.kind === 'creating';

  /** The live link, made now if there's none; throws when it can't be, and the toast says so. */
  const ensure = async (): Promise<ShareLink> => {
    if (link) return link;
    setState({ kind: 'creating' });
    try {
      const { created, ...made } = await api.create(duration, access);
      if (created) kind.track.created(duration, access, presentation.current);
      setDuration(made.duration);
      setAccess(made.access);
      setState({ kind: 'shared', link: made });
      return made;
    } catch (error) {
      setState({ kind: 'failed' });
      throw error;
    }
  };
  const reload = () => {
    setState({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  const copyLink = async () => {
    const made = ensure();
    // Its failure has its own toast.
    made.catch(() => undefined);
    try {
      await copyWhenReady(link ? kind.url(link.token) : made.then((m) => kind.url(m.token)), api.copy);
    } catch {
      return;
    }
    setCopied(true);
    toast.show({ text: s.copiedBanner });
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), COPIED_MS);
  };

  const send = async () => {
    try {
      // A browser without a share sheet copies the message instead.
      // With a link at hand nothing waits: a browser only opens its share sheet from the tap itself.
      const { token } = link ?? (await ensure());
      if ((await api.share(token)) === 'copied') toast.show({ text: s.copiedBanner });
    } catch {
      // Not made: the toast says so. Made but not sent: it shows in its field.
    }
  };

  const copyText = async () => {
    if (!listText) {
      toast.show({ text: kind.nothingToCopy });
      return;
    }
    await api.copy(listText);
    kind.track.textCopied();
    toast.show({ text: kind.textCopied });
  };

  /** Before a link: only what making it will use. On a live link: applied at once, put back on failure. */
  const change = async (options: ShareOptions) => {
    if (options.duration) setDuration(options.duration);
    if (options.access) setAccess(options.access);
    if (!link) return;
    try {
      const ends = await api.setOptions(link.token, options);
      setState({ kind: 'shared', link: { ...link, ...options, ...(ends ?? {}) } });
      kind.track.changed(options);
    } catch (error) {
      setDuration(link.duration);
      setAccess(link.access);
      toast.show({ text: kind.refusal?.(error) ?? s.changeFailed, tone: 'warn' });
    }
  };

  /** Stops the link; true once it's done. */
  const stop = async (): Promise<boolean> => {
    if (!link) return false;
    try {
      await api.stop(link.token);
    } catch {
      toast.show({ text: s.changeFailed, tone: 'warn' });
      return false;
    }
    kind.track.stopped(hoursActive(link.created_at));
    setState({ kind: 'none' });
    // The next link starts afresh, not with what the stopped one allowed.
    setAccess(kind.defaultAccess);
    setCopied(false);
    toast.hide();
    return true;
  };

  // Failures are warn toasts (spec 053 FR-015).
  useFailureToast(state.kind === 'failed' && s.failed, reload);

  return { status: state.kind, link, url: link ? kind.url(link.token) : null, busy, duration, access, copied, ensure, reload, copyLink, send, copyText, change, stop };
}
