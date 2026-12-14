import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import { BottomSheet, Button, Callout, LinkField, StepText, Text } from '@cocon/ui';
import type { AssistantConnections } from '@cocon/data';
import { CLAUDE_DIRECTORY_URL, type KnownAssistant, type Tracker } from '@cocon/schemas';
import { strings } from '../../strings';
import { highlightParts } from '../../lib/assistants';

const c = strings.aiConnections;

export interface ConnectSheetProps {
  assistant: KnownAssistant | null;
  visible: boolean;
  address: string;
  tracker: Tracker;
  /** The member's connections, loaded again; throws when they can't be. */
  onCheck: () => Promise<AssistantConnections>;
  onCopy: (text: string) => Promise<unknown>;
  onClose: () => void;
  /** The check found the assistant (onboarding moves on, spec 087 US1). */
  onConnected?: () => void;
  /**
   * Spec 087 (build plan Q6): coming back to the app from the assistant checks again on its own;
   * found, it's connected; not yet, nothing is said.
   */
  checkOnReturn?: boolean;
  /** Spec 100 FR-011: Claude's directory opens in the browser. */
  onOpenUrl?: (url: string) => void;
}

/**
 * The guided Connect sheet (OC-Connect.md › Connect sheet, spec 025): steps, the address with Copy,
 * then a check. Claude has no address: its first step opens its directory (spec 100 FR-011). Settings › AI assistants and onboarding's Assistant step (087) open it.
 */
export function ConnectSheet({ assistant, visible, address, tracker, onCheck, onCopy, onClose, onConnected, checkOnReturn = false, onOpenUrl = (url) => void Linking.openURL(url) }: ConnectSheetProps) {
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<'connected' | 'notYet' | null>(null);
  const connected = useRef(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  /** `quiet`: the return-to-app check, which says nothing when it isn't there yet. */
  const check = async (quiet = false) => {
    if (!assistant || connected.current) return;
    if (!quiet) setChecking(true);
    const found = await onCheck().then(
      (r) => r.known[assistant] !== undefined,
      () => false,
    );
    if (!quiet) setChecking(false);
    if (found) {
      connected.current = true;
      setResult('connected');
      tracker.track('ai_connected', { assistant });
      onConnected?.();
    } else if (!quiet) {
      setResult('notYet');
      tracker.track('ai_connect_failed', { assistant, step: c.checkStep });
    }
  };

  // Kept current for the AppState listener below without re-subscribing on each render.
  const checkRef = useRef(check);
  useEffect(() => {
    checkRef.current = check;
  });
  useEffect(() => {
    if (!checkOnReturn || !visible) return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void checkRef.current(true);
    });
    return () => sub.remove();
  }, [checkOnReturn, visible]);

  const assistantName = assistant ? strings.assistants[assistant] : '';
  const note = assistant ? c.notes[assistant] : undefined;
  const directory = assistant === 'claude';
  return (
    <BottomSheet
      visible={visible && assistant !== null}
      onClose={onClose}
      title={c.connectTitle(assistantName)}
      closeLabel={c.close}
      footer={
        result === 'connected' ? (
          <Button label={c.close} variant="ink" block onPress={onClose} />
        ) : (
          <Button label={c.check} variant="ink" block busy={checking} busyLabel={c.checking} onPress={() => void check()} />
        )
      }
    >
      {assistant ? (
        <View className="gap-14">
          <View role="list" className="gap-10">
            {c.steps[assistant].map((step, i) => (
              <View key={step} role="listitem" className="flex-row gap-10">
                <Text size={16} weight="900" color="olive-deep">
                  {`${i + 1}.`}
                </Text>
                <View className="min-w-0 flex-1 gap-10">
                  <StepText parts={highlightParts(step)} />
                  {directory && i === 0 ? <Button label={c.openDirectory} variant="olive" onPress={() => onOpenUrl(CLAUDE_DIRECTORY_URL)} /> : null}
                </View>
              </View>
            ))}
          </View>
          {note ? (
            <Text variant="caption" color="ink-muted">
              {note}
            </Text>
          ) : null}
          {directory ? (
            <View className="rounded-lg bg-surface-soft px-14 py-12">
              <Text size={13} weight="700" color="ink-muted">
                {c.directoryNote}
              </Text>
            </View>
          ) : (
            <LinkField
              value={address}
              label={c.addressLabel}
              actionLabel={copied ? c.copied : c.copy}
              onAction={() => void onCopy(address).then(() => setCopied(true))}
            />
          )}
          {result === 'connected' ? <Callout variant="info" text={c.connectedResult} /> : null}
          {result === 'notYet' ? <Callout variant="warn" text={c.notYet(c.checkStep)} /> : null}
        </View>
      ) : null}
    </BottomSheet>
  );
}
