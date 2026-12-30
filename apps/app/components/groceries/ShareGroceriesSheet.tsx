import { useMemo } from 'react';
import type { LinkAccess, ShareDuration, Tracker } from '@cocon/schemas';
import { strings } from '../../strings';
import { groceryShareUrl, type GroceryShareLink } from '../../lib/grocery-share';
import { ShareLinkSheet, type ShareLinkSheetProps } from '../shared/ShareLinkSheet';
import type { ShareLink, ShareLinkApi, ShareOptions } from '../shared/use-share-link';

const s = strings.groceryShare;

interface GroceryOptions {
  duration?: ShareDuration;
  can_edit?: boolean;
}

/** The groceries' link has one switch (spec 072), where a list's has levels (spec 117). */
export interface ShareGroceriesApi extends Omit<ShareLinkApi, 'load' | 'create' | 'setOptions'> {
  load: () => Promise<GroceryShareLink | null>;
  create: (duration: ShareDuration, canEdit: boolean) => Promise<GroceryShareLink & { created: boolean }>;
  setOptions: (token: string, options: GroceryOptions) => ReturnType<ShareLinkApi['setOptions']>;
}

const can = (access: LinkAccess) => access !== 'look';
const asLink = <T extends GroceryShareLink>({ can_edit, ...link }: T): Omit<T, 'can_edit'> & Pick<ShareLink, 'access'> => ({ ...link, access: can_edit ? 'tick' : 'look' });
const options = ({ access, ...rest }: ShareOptions): GroceryOptions => ({ ...rest, ...(access ? { can_edit: can(access) } : {}) });

export interface ShareGroceriesSheetProps {
  api: ShareGroceriesApi;
  /** The list as plain text (lib/groceries.ts › listText), null with nothing to buy. */
  listText: string | null;
  tracker: Tracker;
  use24h: boolean;
  onClose: () => void;
}

/** Share the grocery list by link, for a while, or copy it as text (spec 072; design/ui/OC-ShareGroceries.md). */
export function ShareGroceriesSheet({ tracker, api, ...props }: ShareGroceriesSheetProps) {
  const kind = useMemo<ShareLinkSheetProps['kind']>(
    () => ({
      title: s.title,
      info: s.info,
      editLabel: s.canEdit,
      defaultAccess: 'tick',
      defaultDuration: 'today',
      url: groceryShareUrl,
      textCopied: s.textCopied,
      nothingToCopy: s.nothingToCopy,
      track: {
        created: (duration, access) => tracker.track('grocery_share_created', { duration, can_edit: can(access) }),
        changed: (changed) => tracker.track('grocery_share_changed', options(changed)),
        stopped: (hours) => tracker.track('grocery_share_stopped', { hours_active: hours }),
        textCopied: () => tracker.track('grocery_list_copied', {}),
      },
    }),
    [tracker],
  );
  const linkApi = useMemo<ShareLinkApi>(
    () => ({
      ...api,
      load: async () => {
        const link = await api.load();
        return link && asLink(link);
      },
      create: async (duration, access) => asLink(await api.create(duration, can(access))),
      setOptions: (token, changed) => api.setOptions(token, options(changed)),
    }),
    [api],
  );
  return <ShareLinkSheet kind={kind} api={linkApi} {...props} />;
}
