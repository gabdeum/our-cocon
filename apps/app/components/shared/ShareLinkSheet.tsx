import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { BottomSheet, Button, Callout, Card, Dialog, Link, LinkField, Overline, Pill, PillRow, SettingRow, ShareTile, Text, useSheetPresentation, type SheetPresentation } from '@cocon/ui';
import type { ShareDuration } from '@cocon/schemas';
import { strings } from '../../strings';
import { useFailureToast, useToast } from '../../lib/toast';
import { endsText, hoursActive, type GroceryShareLink } from '../../lib/grocery-share';
import { COPIED_MS } from '../recipes/ShareSheet';

const s = strings.groceryShare;
const DURATIONS: readonly ShareDuration[] = ['1h', 'today', 'week', 'none'];

/** A live link as the sheet shows it; a list's (spec 106) also says who opened it. */
export type ShareLink = GroceryShareLink & { opened?: { count: number; names: readonly string[] } };

export interface ShareLinkApi {
  /** The live link, or null. */
  load: () => Promise<ShareLink | null>;
  /** "Create link": the live link, or a new one with this time and switch. */
  create: (duration: ShareDuration, canEdit: boolean) => Promise<ShareLink & { created: boolean }>;
  /** A change on the live link; a new time comes back with its end. */
  setOptions: (token: string, options: { duration?: ShareDuration; can_edit?: boolean }) => Promise<Pick<GroceryShareLink, 'expires_at'> | null>;
  stop: (token: string) => Promise<void>;
  copy: (text: string) => Promise<unknown>;
  /** The system share sheet with the link. */
  share: (token: string) => Promise<unknown>;
}

/** What differs between the grocery list (spec 072) and a list (spec 106): words, defaults, events. */
export interface ShareLinkKind {
  title: string;
  info: (canEdit: boolean) => string;
  /** The type's permission switch; null when links are always view-only (movies, places). */
  editSwitch: { label: string; hint?: string } | null;
  /** The pill preselected before a link exists: Today for groceries, Until I stop for lists. */
  defaultDuration: ShareDuration;
  url: (token: string) => string;
  /** Copy as text: the toast after copying, and the one when there's nothing to copy. */
  textCopied: string;
  nothingToCopy: string;
  /** "opened by …" after the end, for links that count their guests. */
  opened?: (opened: NonNullable<ShareLink['opened']>) => string;
  track: {
    created: (duration: ShareDuration, canEdit: boolean, presentation: SheetPresentation) => void;
    changed: (options: { duration?: ShareDuration; can_edit?: boolean }) => void;
    stopped: (hoursActive: number) => void;
    textCopied: () => void;
  };
}

export interface ShareLinkSheetProps {
  kind: ShareLinkKind;
  api: ShareLinkApi;
  /** The list as plain text, null with nothing to copy. */
  listText: string | null;
  use24h: boolean;
  onClose: () => void;
}

type LinkState = { kind: 'loading' } | { kind: 'none' } | { kind: 'creating' } | { kind: 'failed' } | { kind: 'shared'; link: ShareLink };

/**
 * Share a list by link, for a while, or copy it as text: the grocery list (spec 072;
 * design/ui/OC-ShareGroceries.md) and every other list (spec 106; design/ui/OC-Lists.md › Sharing).
 */
export function ShareLinkSheet({ kind, api, listText, use24h, onClose }: ShareLinkSheetProps) {
  const [state, setState] = useState<LinkState>({ kind: 'loading' });
  const [duration, setDuration] = useState<ShareDuration>(kind.defaultDuration);
  const [canEdit, setCanEdit] = useState(kind.editSwitch !== null);
  // Read when the link is made: resizing the window mustn't change what was sent.
  const shownAs = useSheetPresentation('flow');
  const presentation = useRef(shownAs);
  useEffect(() => {
    presentation.current = shownAs;
  }, [shownAs]);
  const [copied, setCopied] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const toast = useToast();
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  // A live link shows as it is; without one, "Create link" makes it (`attempt` loads again after a failure).
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    api.load().then(
      (link) => {
        if (!live) return;
        if (link) {
          setDuration(link.duration);
          setCanEdit(link.can_edit);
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
  const url = link ? kind.url(link.token) : null;

  const create = async () => {
    setState({ kind: 'creating' });
    try {
      const { created, ...made } = await api.create(duration, canEdit);
      if (created) kind.track.created(duration, canEdit, presentation.current);
      setDuration(made.duration);
      setCanEdit(made.can_edit);
      setState({ kind: 'shared', link: made });
    } catch {
      setState({ kind: 'failed' });
    }
  };
  const retry = () => {
    setState({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  const copyLink = async () => {
    if (!url) return;
    await api.copy(url);
    setCopied(true);
    toast.show({ text: s.copiedBanner });
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), COPIED_MS);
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

  /** Before a link: only what "Create link" will use. On a live link: applied at once, put back on failure. */
  const change = async (options: { duration?: ShareDuration; can_edit?: boolean }) => {
    if (options.duration) setDuration(options.duration);
    if (options.can_edit !== undefined) setCanEdit(options.can_edit);
    if (!link) return;
    try {
      const ends = await api.setOptions(link.token, options);
      setState({ kind: 'shared', link: { ...link, ...options, ...(ends ?? {}) } });
      kind.track.changed(options);
    } catch {
      setDuration(link.duration);
      setCanEdit(link.can_edit);
      toast.show({ text: s.changeFailed, tone: 'warn' });
    }
  };

  const stop = async () => {
    setConfirmStop(false);
    if (!link) return;
    try {
      await api.stop(link.token);
      kind.track.stopped(hoursActive(link.created_at));
      setState({ kind: 'none' });
      setCopied(false);
      toast.hide();
    } catch {
      toast.show({ text: s.changeFailed, tone: 'warn' });
    }
  };

  // Failures are warn toasts (spec 053 FR-015).
  useFailureToast(state.kind === 'failed' && s.failed, retry);

  const field = state.kind === 'shared' ? (url ?? '') : state.kind === 'creating' || state.kind === 'loading' ? s.creating : s.notShared;
  const ends = link ? (endsText(link.expires_at, { endsToday: s.endsToday, endsOn: s.endsOn }, use24h) ?? s.untilStopped) : null;
  const status = ends && link?.opened && kind.opened ? `${ends} · ${kind.opened(link.opened)}` : ends;
  const busy = state.kind === 'loading' || state.kind === 'creating';

  return (
    <>
      <BottomSheet visible title={kind.title} closeLabel={s.close} onClose={onClose} closeButton>
        <Callout variant="info" icon="view-only" text={kind.info(canEdit)} />

        <View className="gap-8">
          <Overline>{s.howLong}</Overline>
          <PillRow>
            {DURATIONS.map((d) => (
              <Pill key={d} label={s.durations[d]} selected={duration === d} disabled={busy} onPress={() => void change({ duration: d })} />
            ))}
          </PillRow>
        </View>

        {kind.editSwitch ? (
          <Card className="gap-0 px-16 py-4">
            <SettingRow label={kind.editSwitch.label} hint={kind.editSwitch.hint} value={canEdit} disabled={busy} onValueChange={(on) => void change({ can_edit: on })} last />
          </Card>
        ) : null}

        <View className="gap-6">
          {link ? (
            <LinkField label={s.linkLabel} value={field} actionLabel={copied ? s.copied : s.copy} onAction={() => void copyLink()} />
          ) : (
            <LinkField label={s.linkLabel} value={field} actionLabel={s.create} actionDisabled={busy} onAction={() => void create()} />
          )}
          {status ? (
            <Text size={14} color="ink-muted">
              {status}
            </Text>
          ) : null}
        </View>

        <View className="flex-row gap-10">
          <ShareTile label={s.message} icon="message" tone="honey" disabled={!link} onPress={() => link && void api.share(link.token)} />
          <ShareTile label={s.email} icon="mail" disabled={!link} onPress={() => link && void api.share(link.token)} />
          <ShareTile label={s.more} icon="more" disabled={!link} onPress={() => link && void api.share(link.token)} />
        </View>

        <Button label={s.copyText} variant="soft" block onPress={() => void copyText()} />

        {link ? <Link label={s.stop} tone="warn" className="self-center px-8" onPress={() => setConfirmStop(true)} /> : null}
      </BottomSheet>
      <Dialog
        visible={confirmStop}
        icon="view-only"
        title={s.stopTitle}
        body={s.stopBody}
        confirmLabel={s.stopConfirm}
        onConfirm={() => void stop()}
        cancelLabel={s.stopKeep}
        onCancel={() => setConfirmStop(false)}
      />
    </>
  );
}
