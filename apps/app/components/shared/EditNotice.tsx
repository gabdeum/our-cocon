import { View } from 'react-native';
import { Callout, Link } from '@cocon/ui';
import { useToast } from '../../lib/toast';
import type { SharedEditResult } from '../../lib/shared-list';
import { strings } from '../../strings';

const v = strings.sharedList;

/** Why a guest's change didn't go through (spec 117 › Warnings and errors). */
export function editRefusal(why: Exclude<SharedEditResult, 'ok'>): string {
  return {
    moved: v.editMoved,
    not_shared: v.editNotShared,
    read_only: v.editReadOnly,
    too_many: v.editTooMany,
    too_long: v.editTooLong,
    full: v.editFull,
    gone: v.itemGone,
    offline: v.editOffline,
    failed: v.failed,
  }[why];
}

export interface EditNoticeProps {
  why: Exclude<SharedEditResult, 'ok'>;
  /** What was typed, to copy. */
  text: string;
  copy: (text: string) => Promise<unknown>;
  /** Starts again from the list as it is now. */
  onReload?: () => void;
}

/** Over a guest's text that can't be saved any more: why, "Copy my text", and Reload when the list only moved on. */
export function EditNotice({ why, text, copy, onReload }: EditNoticeProps) {
  const toast = useToast();
  const copyText = async () => {
    await copy(text);
    toast.show({ text: v.textCopied });
  };
  return (
    <View className="gap-4">
      <Callout variant="warn" text={editRefusal(why)} />
      <View className="flex-row flex-wrap gap-x-20">
        {text.trim() ? <Link label={v.copyText} underline onPress={() => void copyText().catch(() => toast.show({ text: v.failed, tone: 'warn' }))} /> : null}
        {onReload ? <Link label={v.reload} underline onPress={onReload} /> : null}
      </View>
    </View>
  );
}
