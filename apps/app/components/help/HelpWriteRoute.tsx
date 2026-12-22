import { useMemo, useState } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { HelpTopic } from '@cocon/schemas';
import { appDetails } from '../../lib/app-details';
import { sendHelpMessage } from '../../lib/help';
import { useLanguage } from '../../lib/language';
import { takeReportDraft } from '../../lib/list-sources';
import { useSession } from '../../lib/session';
import { HelpWrite } from './HelpWrite';

/** `/settings/help/write?topic=` (spec 103 FR-002): Write to us, with the member's account email for the note. */
export function HelpWriteRoute() {
  const { state, client, tracker } = useSession();
  const { language } = useLanguage();
  const params = useLocalSearchParams<{ topic?: string }>();
  // Spec 112 FR-012: Report this list fills the message in.
  const [draft] = useState(takeReportDraft);
  const topic = HelpTopic.safeParse(params.topic);
  const userId = state.status === 'ready' ? state.userId : '';
  const email = useQuery({
    queryKey: ['account_email', userId],
    queryFn: async () => (await client.auth.getSession()).data.session?.user.email ?? null,
    enabled: userId !== '',
  });
  const details = useMemo(() => appDetails(language), [language]);
  return (
    <HelpWrite
      initialTopic={topic.success ? topic.data : 'problem'}
      initialMessage={draft ?? undefined}
      email={email.data}
      details={details}
      send={(input) => sendHelpMessage(client, input)}
      onClose={() => (router.canGoBack() ? router.back() : router.replace('/settings/help' as Href))}
      tracker={tracker}
    />
  );
}
