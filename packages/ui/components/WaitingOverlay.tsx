import { useId } from 'react';
import { ActivityIndicator, Modal, View } from 'react-native';
import { useReduceMotion } from '../reduceMotion';
import { theme } from '../theme';
import { Text } from './Text';

export interface WaitingOverlayProps {
  visible: boolean;
  /** "Setting up your subscription…" */
  title: string;
  /** "This can take a few seconds. Keep the app open." */
  body?: string;
}

/**
 * WaitingOverlay README: over the whole screen while something that mustn't be interrupted runs
 * (spec 095: the App Store purchase and our server's check of it). Nothing to tap: it closes itself.
 */
export function WaitingOverlay({ visible, title, body }: WaitingOverlayProps) {
  const titleId = useId();
  const reduceMotion = useReduceMotion();
  return (
    <Modal transparent visible={visible} animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={() => undefined}>
      <View className="flex-1 items-center justify-center bg-scrim px-20">
        <View
          role="progressbar"
          aria-busy
          aria-modal
          aria-labelledby={titleId}
          aria-live="polite"
          className="w-full max-w-frame items-center gap-14 rounded-[30px] bg-surface-page px-20 pb-24 pt-24"
        >
          <ActivityIndicator size="large" color={theme.color.olive} aria-hidden />
          <Text size={22} weight="900" align="center" nativeID={titleId} role="heading">
            {title}
          </Text>
          {body ? (
            <Text size={16} weight="600" color="ink-muted" align="center" style={{ lineHeight: 16 * 1.45 }}>
              {body}
            </Text>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}
