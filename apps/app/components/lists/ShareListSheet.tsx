import { useMemo } from 'react';
import type { ListType, Tracker } from '@cocon/schemas';
import { strings } from '../../strings';
import { listShareUrl, openedText } from '../../lib/list-share';
import { ShareLinkSheet, type ShareLinkApi, type ShareLinkKind } from '../shared/ShareLinkSheet';

const s = strings.listShare;

export interface ShareListSheetProps {
  name: string;
  type: ListType;
  /** A wish list in gift list mode (spec 113): off, its link is view only. */
  giftMode?: boolean;
  api: ShareLinkApi;
  /** The list as plain text (FR-008), null when there's nothing in it. */
  listText: string | null;
  tracker: Tracker;
  use24h: boolean;
  onClose: () => void;
}

/**
 * Spec 106 FR-002: share a list by link, the grocery sheet (spec 072) titled with the list's name
 * (design/ui/OC-Lists.md › Sharing). Lists start on "Until I stop"; the switch is the type's own.
 */
export function ShareListSheet({ name, type, giftMode = true, tracker, ...props }: ShareListSheetProps) {
  const gifts = type === 'gift' && giftMode;
  const kind = useMemo<ShareLinkKind>(
    () => ({
      title: s.title(name),
      info: gifts ? s.giftInfo : s.info,
      // Classic lists tick boxes; gift lists (108) say "I'm getting this"; plain wish lists, movies and recipes: none.
      // Without the switch a link is view only, and guests get no buttons.
      editSwitch: type === 'classic' ? { label: s.canEdit, hint: s.canEditHint } : gifts ? { label: s.giftCanEdit, hint: s.giftCanEditHint } : null,
      defaultDuration: 'none',
      url: listShareUrl,
      textCopied: s.textCopied,
      nothingToCopy: s.nothingToCopy,
      opened: openedText,
      track: {
        created: (duration, canEdit, presentation) => tracker.track('list_share_created', { type, duration, can_edit: canEdit, presentation }),
        changed: (options) => tracker.track('list_share_changed', { type, ...options }),
        stopped: (hours) => tracker.track('list_share_stopped', { type, hours_active: hours }),
        textCopied: () => undefined,
      },
    }),
    [name, type, gifts, tracker],
  );
  return <ShareLinkSheet kind={kind} {...props} />;
}
