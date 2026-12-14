import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import { Linking } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { isFounder, type HelpTopic } from '@cocon/schemas';
import { openCheckin } from '../../lib/checkins';
import { appDetails, appDetailsText } from '../../lib/app-details';
import { checkinStatusKey, daysUntil, loadCheckinStatus } from '../../lib/help';
import { useLanguage } from '../../lib/language';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { config } from '../../lib/tracker';
import { strings } from '../../strings';
import { HelpPage, type HelpFounders } from './HelpPage';

/** `/settings/help` (spec 103): the page's data and actions. */
export function HelpRoute() {
  const { state, client, tracker } = useSession();
  const { language } = useLanguage();
  const toast = useToast();
  const family = state.status === 'ready' ? state.family : null;
  const founder = family !== null && isFounder(family);
  // FR-005, SC-004: asked only for a founder household (the function answers null for anyone else).
  const status = useQuery({ queryKey: checkinStatusKey(family?.id ?? ''), queryFn: () => loadCheckinStatus(client), enabled: founder });
  const s = status.data;
  const founders: HelpFounders | null =
    founder && s ? { days: s.next_on === null ? null : Math.max(0, daysUntil(s.today, s.next_on)), openInstanceId: s.open_instance_id } : null;

  return (
    <HelpPage
      founders={founders}
      appStoreUrl={config.appStoreUrl}
      version={Constants.expoConfig?.version}
      onWrite={(topic: HelpTopic) => router.push(`/settings/help/write?topic=${topic}` as Href)}
      onOpenUrl={(url) => void Linking.openURL(url)}
      onAnswer={openCheckin}
      onCopyDetails={() => {
        void Clipboard.setStringAsync(appDetailsText(appDetails(language))).then(
          () => toast.show({ text: strings.help.copied, tone: 'sage' }),
          () => undefined,
        );
      }}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/menu' as Href))}
      tracker={tracker}
    />
  );
}
