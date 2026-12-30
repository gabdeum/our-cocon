import { useMemo } from 'react';
import type { Tracker } from '@cocon/schemas';
import { strings } from '../../strings';
import { groceryShareUrl } from '../../lib/grocery-share';
import { ShareLinkSheet, type ShareLinkSheetProps } from '../shared/ShareLinkSheet';
import type { ShareLinkApi } from '../shared/use-share-link';

const s = strings.groceryShare;

export type ShareGroceriesApi = ShareLinkApi;

export interface ShareGroceriesSheetProps {
  api: ShareGroceriesApi;
  /** The list as plain text (lib/groceries.ts › listText), null with nothing to buy. */
  listText: string | null;
  tracker: Tracker;
  use24h: boolean;
  onClose: () => void;
}

/** Share the grocery list by link, for a while, or copy it as text (spec 072; design/ui/OC-ShareGroceries.md). */
export function ShareGroceriesSheet({ tracker, ...props }: ShareGroceriesSheetProps) {
  const kind = useMemo<ShareLinkSheetProps['kind']>(
    () => ({
      title: s.title,
      info: s.info,
      editLabel: s.canEdit,
      defaultCanEdit: true,
      defaultDuration: 'today',
      url: groceryShareUrl,
      textCopied: s.textCopied,
      nothingToCopy: s.nothingToCopy,
      track: {
        created: (duration, canEdit) => tracker.track('grocery_share_created', { duration, can_edit: canEdit }),
        changed: (options) => tracker.track('grocery_share_changed', options),
        stopped: (hours) => tracker.track('grocery_share_stopped', { hours_active: hours }),
        textCopied: () => tracker.track('grocery_list_copied', {}),
      },
    }),
    [tracker],
  );
  return <ShareLinkSheet kind={kind} {...props} />;
}
