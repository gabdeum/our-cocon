import { createContext, useContext } from 'react';

/** Where a settings page is drawn (spec 101), for SettingsPage and the pages that draw their own bar. */
export interface SettingsFrame {
  /** From 960: in the panel beside the Menu pane, where a page has no way back but the pane. */
  split: boolean;
  /** A page pushed from another (Language, a connected calendar): it keeps its back link, in the panel too. */
  sub: boolean;
  /** FR-006: a panel 880+ wide flows the page's groups into 2 columns. */
  columns: 1 | 2;
}

const Frame = createContext<SettingsFrame>({ split: false, sub: false, columns: 1 });
export const SettingsFrameProvider = Frame.Provider;
export const useSettingsFrame = () => useContext(Frame);

/**
 * A page that draws its own bar (Plan, Recently deleted, the admin pages): its back link, or none
 * in the panel beside the Menu pane (spec 101, SplitView rules: the pane is the way out).
 */
export function useSettingsBack<T>(back: T): T | undefined {
  const { split, sub } = useSettingsFrame();
  return split && !sub ? undefined : back;
}
