import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ListName, OFFERED_LIST_TYPES, type ListType, type ListVisibility, type NewList } from '@cocon/schemas';
import { BottomSheet, Button, Card, cn, focusRing, Icon, ListGroup, ListRow, SegmentedControl, SettingRow, Text, TextField } from '@cocon/ui';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';

const n = strings.lists.newList;

/**
 * New list (spec 105 FR-007, OC-ListNew): the kind, the name, Gift list mode (a wish list, spec
 * 113), who sees it. A kind is offered once
 * its spec has shipped (build plan NC-13). "Create list" stays off until there's a name.
 */
export function NewListSheet({
  onCreate,
  onClose,
  online,
  initialType = OFFERED_LIST_TYPES[0],
  onFollow,
}: {
  /** `giftMode`: a wish list people outside the family can buy from (spec 113). */
  onCreate: (list: NewList, giftMode: boolean) => Promise<void>;
  onClose: () => void;
  online: boolean;
  /** Spec 112 FR-008: Movies & series, from Add to a list. */
  initialType?: ListType;
  /** FR-004: "Or follow a list people made", while Movies & series is picked. */
  onFollow?: () => void;
}) {
  const toast = useToast();
  const [type, setType] = useState<ListType>(initialType);
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<ListVisibility>('family');
  const [giftMode, setGiftMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const valid = ListName.safeParse(name).success;

  const create = async () => {
    if (!valid || saving) return;
    setSaving(true);
    try {
      await onCreate({ type, name: name.trim(), visibility }, type === 'gift' && giftMode);
    } catch {
      toast.show({ text: n.failed, tone: 'warn' });
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      visible
      kind="flow"
      title={n.title}
      onClose={onClose}
      closeLabel={strings.lists.menu.close}
      dirty={name.trim() !== ''}
      footer={<Button label={n.create} variant="olive" block onPress={() => void create()} disabled={!valid || saving || !online} />}
    >
      <View className="gap-6">
        <Text size={15} weight="900" role="heading">
          {n.kind}
        </Text>
        <ListGroup>
          {OFFERED_LIST_TYPES.map((t, i) => (
            <ListRow
              key={t}
              title={strings.lists.types[t].name}
              sub={strings.lists.types[t].hint}
              leading={{ kind: 'list', list: t }}
              trailing={t === type ? { kind: 'check' } : undefined}
              selected={t === type}
              onPress={() => setType(t)}
              last={i === OFFERED_LIST_TYPES.length - 1}
            />
          ))}
        </ListGroup>
      </View>
      {type === 'movie' && onFollow ? (
        <Pressable role="link" aria-label={`${strings.lists.follow.orFollow}, ${strings.lists.follow.findHint}`} onPress={onFollow} className={cn('min-h-control-md flex-row items-center gap-12 rounded-[18px] bg-surface-soft px-14 py-12 active:bg-surface-soft-pressed', focusRing)}>
          <View className="min-w-0 flex-1">
            <Text size={15} weight="900">
              {strings.lists.follow.orFollow}
            </Text>
            <Text size={13} weight="700" color="ink-muted">
              {strings.lists.follow.findHint}
            </Text>
          </View>
          <Icon name="chevron-right" size={18} color="inkMuted" />
        </Pressable>
      ) : null}
      <TextField label={n.name} value={name} onChangeText={setName} maxLength={80} autoFocus returnKeyType="done" onSubmitEditing={() => void create()} />
      {type === 'gift' ? (
        <Card>
          <SettingRow label={n.giftMode} hint={n.giftModeHint} value={giftMode} onValueChange={setGiftMode} last />
        </Card>
      ) : null}
      <VisibilityField value={visibility} onChange={setVisibility} label={n.who} hint={n.whoHint} />
    </BottomSheet>
  );
}

/** Who sees it: The family · Only me (FR-007, FR-008). */
export function VisibilityField({
  value,
  onChange,
  label,
  hint,
  disabled,
}: {
  value: ListVisibility;
  onChange: (v: ListVisibility) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <View className="gap-6">
      <Text size={15} weight="900" aria-hidden>
        {label}
      </Text>
      <SegmentedControl
        label={label}
        variant="light"
        segments={[
          { key: 'family', label: strings.lists.newList.family },
          { key: 'private', label: strings.lists.newList.me },
        ]}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
      {hint ? (
        <Text variant="caption" weight="600" color="ink-muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
