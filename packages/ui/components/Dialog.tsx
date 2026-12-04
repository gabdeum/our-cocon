import { useEffect, useId, useRef, type RefObject } from 'react';
import { Modal, View, type HostInstance } from 'react-native';
import { useReturnFocus } from '../a11y';
import { useDismissible } from '../overlays';
import { useReduceMotion } from '../reduceMotion';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { ToastHost } from './Toast';

export interface DialogProps {
  visible: boolean;
  /** The action as a question: "Delete “Leek & bacon quiche”?" */
  title: string;
  /** The consequence and the way back: "…for 30 days." */
  body: string;
  /** A part of the body shown in bold ink: "Recently deleted" (OC-Delete). */
  emphasis?: string;
  /** "Delete recipe". */
  confirmLabel: string;
  onConfirm: () => void;
  /** A second, wider destructive choice under the first, as a danger outline: "This and all future ones" (OC-CalEventDelete). */
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** "Keep it": the safe choice, focused first. */
  cancelLabel: string;
  onCancel: () => void;
  icon?: IconName;
  /** The button that opened the dialog: focus goes back to it on close (spec 030 FR-003). */
  returnFocusRef?: RefObject<HostInstance | null>;
}

/** Centred confirmation for destructive or irreversible actions only (Dialog README). */
export function Dialog({ visible, title, body, confirmLabel, onConfirm, secondaryLabel, onSecondary, cancelLabel, onCancel, icon = 'trash', emphasis, returnFocusRef }: DialogProps) {
  useReturnFocus(visible, returnFocusRef);
  useDismissible(visible, onCancel);
  const titleId = useId();
  const bodyId = useId();
  const safeRef = useRef<HostInstance>(null);
  const at = emphasis ? body.indexOf(emphasis) : -1;
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => (safeRef.current as unknown as { focus?: () => void } | null)?.focus?.(), 0);
    return () => clearTimeout(t);
  }, [visible]);

  return (
    <Modal transparent visible={visible} animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={onCancel}>
      <View className="flex-1 items-center justify-center bg-scrim px-20">
        <View
          role="alertdialog"
          aria-modal
          aria-labelledby={titleId}
          aria-describedby={bodyId}
          className="w-full max-w-frame items-center gap-14 rounded-[30px] bg-surface-page px-20 pb-20 pt-24"
        >
          <View aria-hidden className="h-[60px] w-[60px] items-center justify-center rounded-full bg-warn-soft">
            <Icon name={icon} size={28} color="danger" />
          </View>
          <Text size={22} weight="900" align="center" nativeID={titleId} role="heading">
            {title}
          </Text>
          <Text size={16} weight="600" color="ink-muted" align="center" nativeID={bodyId} style={{ lineHeight: 16 * 1.45 }}>
            {emphasis && at >= 0 ? (
              <>
                {body.slice(0, at)}
                <Text size={16} weight="700" color="ink">
                  {emphasis}
                </Text>
                {body.slice(at + emphasis.length)}
              </>
            ) : (
              body
            )}
          </Text>
          <View className="gap-10 self-stretch">
            <Button label={confirmLabel} variant="danger" size="dialog" block onPress={onConfirm} />
            {secondaryLabel && onSecondary ? <Button label={secondaryLabel} variant="danger-outline" size="dialog" block onPress={onSecondary} /> : null}
            <View ref={safeRef} tabIndex={-1} className="web:outline-none">
              <Button label={cancelLabel} variant="soft" size="dialog" block onPress={onCancel} />
            </View>
          </View>
        </View>
        {visible ? <ToastHost /> : null}
      </View>
    </Modal>
  );
}
