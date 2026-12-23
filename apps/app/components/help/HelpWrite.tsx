import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, FormScreen, Link, SegmentedControl, SettingRow, Text, TextField } from '@cocon/ui';
import { CONTACT_MESSAGE_MAX, HelpTopic, type AppDetails, type Tracker } from '@cocon/schemas';
import type { SendResult } from '../../lib/help';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';

const w = strings.help.form;

export interface HelpWriteProps {
  /** The topic the row picked (`?topic=`); "A problem" otherwise. */
  initialTopic: HelpTopic;
  /** Filled in already, the cursor after it (spec 112 FR-012, Report this list). */
  initialMessage?: string;
  /** The account's email, for "We'll reply to …"; the line is left out until it's known. */
  email?: string | null;
  /** FR-004: the details "Include app details" adds. */
  details: AppDetails;
  send: (input: { topic: HelpTopic; message: string; appDetails?: AppDetails }) => Promise<SendResult>;
  /** Cancel, or sent. */
  onClose: () => void;
  tracker: Tracker;
}

/**
 * Write to us (`/settings/help/write`, spec 103 FR-002; OC-MenuSettings › Write to us, OC-HelpWrite):
 * full screen on a phone, a centred card from 600. The topic, the message (1–5,000 characters) and
 * "Include app details" (on). Sent: the sheet closes and a toast thanks them; failed: a toast, the
 * text stays.
 */
export function HelpWrite({ initialTopic, initialMessage = '', email, details, send, onClose, tracker }: HelpWriteProps) {
  const toast = useToast();
  const [topic, setTopic] = useState<HelpTopic>(initialTopic);
  const [message, setMessage] = useState(initialMessage);
  // Where the cursor starts; it's the member's from the first move on.
  const [cursor, setCursor] = useState(initialMessage ? { start: initialMessage.length, end: initialMessage.length } : undefined);
  const [withDetails, setWithDetails] = useState(true);
  const [sending, setSending] = useState(false);
  const empty = message.trim() === '';

  async function submit() {
    if (empty || sending) return;
    setSending(true);
    const result = await send({ topic, message: message.trim(), appDetails: withDetails ? details : undefined });
    setSending(false);
    if (result === 'sent') {
      tracker.track('help_message_sent', { topic, app_details: withDetails });
      onClose();
      toast.show({ text: w.sent, tone: 'sage' });
      return;
    }
    toast.show({ text: result === 'limited' ? w.limited : w.failed, tone: 'warn' });
  }

  return (
    <FormScreen
      card
      onDismiss={onClose}
      bar={
        <View className="flex-row items-center gap-8">
          <View className="flex-1 items-start">
            <Link label={w.cancel} size={16} onPress={onClose} />
          </View>
          <Text size={17} weight="900" role="heading" aria-level={1} numberOfLines={1} align="center" className="shrink">
            {w.title}
          </Text>
          <View className="flex-1" />
        </View>
      }
      footer={<Button label={w.send} variant="ink" size="lg" block onPress={() => void submit()} disabled={empty} busy={sending} />}
    >
      <SegmentedControl
        label={w.topic}
        value={topic}
        onChange={setTopic}
        segments={HelpTopic.options.map((key) => ({ key, label: w.topics[key] }))}
      />
      <TextField
        label={w.label[topic]}
        hint={topic === 'problem' ? w.problemHint : undefined}
        value={message}
        onChangeText={setMessage}
        autoFocus={initialMessage !== ''}
        selection={cursor}
        onSelectionChange={cursor ? () => setCursor(undefined) : undefined}
        multiline
        numberOfLines={6}
        tall
        maxLength={CONTACT_MESSAGE_MAX}
      />
      <Card className="gap-0 px-16 py-4">
        <SettingRow label={w.details} hint={w.detailsSub} value={withDetails} onValueChange={setWithDetails} last />
      </Card>
      {email ? (
        <Text size={13} weight="700" color="ink-muted" className="px-4">
          {w.replyTo(email)}
        </Text>
      ) : null}
    </FormScreen>
  );
}
