import { useState } from 'react';
import { View } from 'react-native';
import { dateLabel, type WeekStartsOn } from '@cocon/calendar';
import { giftListSettings, ListName, type GiftSettingsPatch, type ListVisibility } from '@cocon/schemas';
import { publicRefusal, refusedWords, type StoredList } from '@cocon/data';
import { BottomSheet, Button, Card, DateGrid, Dialog, Link, ListGroup, ListRow, PickerField, SegmentedControl, SettingRow, Text, TextField } from '@cocon/ui';
import { weekdayLetters } from '../../lib/calendar-month';
import { dateGridMonth, shiftMonth } from '../../lib/event-form';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { VisibilityField } from './NewListSheet';
import { AutoAddCard } from './ChooseRecipesSheet';

const s = strings.lists.settings;
const gs = strings.lists.gifts.settings;
const pub = strings.lists.publicList;

/** What `gift_list_settings_changed` reports. */
export type GiftSettingField = 'gift_mode' | 'event_date' | 'layout' | 'chip_in' | 'delivery_address' | 'delivery_phone' | 'closed';

/** A gift list's extra settings (spec 107 FR-007). */
export interface GiftSettingsProps {
  today: string;
  weekStartsOn: WeekStartsOn;
  onChange: (patch: GiftSettingsPatch, field: GiftSettingField) => Promise<void>;
  /** "{n} ways to chip in" → Ways to chip in. */
  onWays: () => void;
}

/**
 * List settings (spec 105 FR-008, OC-ListSettings): "Edit the list" (classic lists), Name, Who
 * sees it, Delete list. A name saves when the field is left; Who sees it at once. Anyone in the
 * family changes a family list's settings, but only its maker can make it Only me (the database
 * refuses anyone else, since the list would vanish for them).
 */
export function ListSettingsSheet({
  list,
  me,
  online,
  onClose,
  onEdit,
  onChange,
  onDelete,
  gift,
  follows,
  visible = true,
  onDismissed,
}: {
  list: StoredList;
  me: string;
  online: boolean;
  onClose: () => void;
  onEdit: () => void;
  onChange: (change: { name?: string; visibility?: ListVisibility; auto_add?: boolean }) => Promise<void>;
  onDelete: () => void;
  /** False while a screen pushed from it (Ways to chip in) is on top: the sheet would cover it. */
  visible?: boolean;
  /** Once it has gone from the screen (BottomSheet `onDismissed`). */
  onDismissed?: () => void;
  /** A wish list: Gift list mode with its Date, chip in, delivery and close, and Show items as (spec 107 FR-007, spec 113). */
  gift?: GiftSettingsProps;
  /** A public list: how many families follow it, null until known (spec 115 FR-004: what makes it private asks first). */
  follows?: number | null;
}) {
  const toast = useToast();
  const [name, setName] = useState(list.name);
  const [visibility, setVisibility] = useState(list.visibility);
  const [giftMode, setGiftMode] = useState(() => giftListSettings(list.settings).gift_mode);
  // Spec 114 FR-008: a recipe list's switch, in Who sees it's place (a recipe list is always the family's).
  const [autoAdd, setAutoAdd] = useState(list.auto_add);
  const mine = list.created_by === me;
  // What the family tapped that would make a public list private, until they say so.
  const [asking, setAsking] = useState<(() => void) | null>(null);
  const askFirst = (go: () => void) => (follows === undefined ? go() : setAsking(() => go));

  const save = async (change: { name?: string; visibility?: ListVisibility; auto_add?: boolean }) => {
    try {
      await onChange(change);
    } catch (error) {
      // Spec 112 FR-012: a public list's name goes through the word filter too.
      const words = publicRefusal(error) === 'blocked_words';
      toast.show({ text: words ? pub.otherWords(refusedWords(error)) : s.saveFailed, tone: 'warn' });
      if (words) setName(list.name);
      if (change.visibility) setVisibility(list.visibility);
      if (change.auto_add !== undefined) setAutoAdd(list.auto_add);
    }
  };
  const saveName = () => {
    const next = name.trim();
    if (next === list.name) return;
    if (!ListName.safeParse(next).success) return setName(list.name);
    void save({ name: next });
  };

  return (
    <BottomSheet visible={visible} kind="flow" title={s.title} onClose={onClose} onDismissed={onDismissed} closeLabel={strings.lists.menu.close}>
      {list.type === 'classic' ? (
        <ListGroup>
          <ListRow title={s.edit} leading={{ kind: 'icon', icon: 'edit' }} trailing={{ kind: 'chevron' }} onPress={onEdit} disabled={!online} last />
        </ListGroup>
      ) : null}
      <TextField label={s.name} value={name} onChangeText={setName} onBlur={saveName} onSubmitEditing={saveName} maxLength={80} returnKeyType="done" editable={online} />
      {list.type === 'gift' && gift ? (
        <>
          <Card>
            <SettingRow
              label={gs.giftMode}
              hint={gs.giftModeHint}
              value={giftMode}
              onValueChange={(next) => {
                const go = () => {
                  setGiftMode(next);
                  gift.onChange({ gift_mode: next }, 'gift_mode').catch(() => {
                    setGiftMode(!next);
                    toast.show({ text: s.saveFailed, tone: 'warn' });
                  });
                };
                if (next) askFirst(go);
                else go();
              }}
              disabled={!online}
              last
            />
          </Card>
          {giftMode ? <GiftDate list={list} gift={gift} online={online} /> : null}
        </>
      ) : null}
      {list.type === 'recipe' ? (
        <AutoAddCard
          value={autoAdd}
          isPublic={list.public}
          onChange={(on) => {
            setAutoAdd(on);
            void save({ auto_add: on });
          }}
          disabled={!online}
        />
      ) : (
        <VisibilityField
          label={s.who}
          value={visibility}
          onChange={(v) => {
            const go = () => {
              setVisibility(v);
              void save({ visibility: v });
            };
            if (v === 'private' && v !== visibility) askFirst(go);
            else go();
          }}
          hint={visibility === 'private' ? s.meHint : mine ? s.familyHint : s.notYours}
          disabled={!online || (!mine && visibility === 'family')}
        />
      )}
      {list.type === 'gift' && gift ? <GiftSettings list={list} gift={gift} online={online} giftMode={giftMode} /> : null}
      <View className="pt-6">
        <Button label={s.delete} variant="danger-outline" icon="trash" block onPress={onDelete} disabled={!online} />
      </View>
      <Dialog
        visible={asking !== null}
        icon="people"
        title={pub.privateTitle}
        body={[follows === 0 ? null : pub.followersKeep(follows ?? null), pub.linkStops].filter(Boolean).join(' ')}
        confirmLabel={pub.privateConfirm}
        onConfirm={() => {
          asking?.();
          setAsking(null);
        }}
        cancelLabel={pub.privateKeep}
        onCancel={() => setAsking(null)}
      />
    </BottomSheet>
  );
}

/** FR-007: the gift list's Date, under Name, picked from a month (spec 041's DateGrid); "No date" clears it. */
function GiftDate({ list, gift, online }: { list: StoredList; gift: GiftSettingsProps; online: boolean }) {
  const toast = useToast();
  const saved = giftListSettings(list.settings).event_date ?? null;
  const [date, setDate] = useState<string | null>(saved);
  const [month, setMonth] = useState<string | null>(null);
  const grid = month ? dateGridMonth(month, gift.today, gift.weekStartsOn) : null;
  const pick = (next: string | null) => {
    setMonth(null);
    if (next === date) return;
    setDate(next);
    gift.onChange({ event_date: next }, 'event_date').catch(() => {
      setDate(date);
      toast.show({ text: s.saveFailed, tone: 'warn' });
    });
  };
  return (
    <>
      <PickerField
        label={`${gs.date} ${gs.optional}`}
        value={date ? dateLabel(date, 'long') : null}
        placeholder={gs.noDate}
        onPress={() => setMonth(`${(date ?? gift.today).slice(0, 7)}-01`)}
        disabled={!online}
      />
      {month && grid ? (
        <BottomSheet visible onClose={() => setMonth(null)} title={gs.pickDate} closeLabel={strings.lists.menu.close}>
          <DateGrid
            title={grid.title}
            weekdays={weekdayLetters(gift.weekStartsOn)}
            weeks={grid.weeks}
            selected={date}
            onSelect={pick}
            previous={{ label: gs.previousMonth, onPress: () => setMonth(shiftMonth(month, -1)) }}
            next={{ label: gs.nextMonth, onPress: () => setMonth(shiftMonth(month, 1)) }}
          />
          {date ? <Button label={gs.clearDate} variant="soft" block onPress={() => pick(null)} /> : null}
        </BottomSheet>
      ) : null}
    </>
  );
}

/**
 * FR-007: Show items as and, in gift list mode (spec 113), Let guests chip in (off and disabled
 * until a way exists) with its "{n} ways to chip in" row, the delivery address and phone, then Close
 * the list (guests only look; the family sees who, changed 2026-12-18). Each saves on its own
 * (a merge into the list's settings), at once or when the field is left.
 */
function GiftSettings({ list, gift, online, giftMode }: { list: StoredList; gift: GiftSettingsProps; online: boolean; giftMode: boolean }) {
  const toast = useToast();
  const saved = giftListSettings(list.settings);
  const [layout, setLayout] = useState(saved.layout);
  const [chipIn, setChipIn] = useState(saved.chip_in);
  const [address, setAddress] = useState(saved.delivery.address ?? '');
  const [phone, setPhone] = useState(saved.delivery.phone ?? '');
  const [closed, setClosed] = useState(saved.closed_at !== null);
  const ways = saved.ways.length;

  const save = (patch: GiftSettingsPatch, field: GiftSettingField, undo: () => void) =>
    gift.onChange(patch, field).catch(() => {
      undo();
      toast.show({ text: s.saveFailed, tone: 'warn' });
    });
  const saveDelivery = () => {
    const next = { ...saved.delivery, address: address.trim() || undefined, phone: phone.trim() || undefined };
    const addressChanged = (next.address ?? '') !== (saved.delivery.address ?? '');
    if (!addressChanged && (next.phone ?? '') === (saved.delivery.phone ?? '')) return;
    void save({ delivery: next }, addressChanged ? 'delivery_address' : 'delivery_phone', () => {
      setAddress(saved.delivery.address ?? '');
      setPhone(saved.delivery.phone ?? '');
    });
  };

  return (
    <>
      <View className="gap-6">
        <SegmentedControl
          label={gs.layout}
          value={layout}
          onChange={(next) => {
            const before = layout;
            setLayout(next);
            void save({ layout: next }, 'layout', () => setLayout(before));
          }}
          segments={[
            { key: 'boxes', label: gs.boxes },
            { key: 'list', label: gs.list },
          ]}
          disabled={!online}
        />
        <Text variant="caption" color="ink-muted">
          {gs.layoutHint}
        </Text>
      </View>
      {giftMode ? (
        <>
          <Card>
            <SettingRow
              label={gs.chipIn}
              hint={ways === 0 ? gs.chipInNeedsWay : gs.chipInHint}
              value={ways > 0 && chipIn}
              onValueChange={(next) => {
                setChipIn(next);
                void save({ chip_in: next }, 'chip_in', () => setChipIn(!next));
              }}
              disabled={!online || ways === 0}
              last
            />
          </Card>
          {/* The canvas puts it in the chip-in hint; a link of its own keeps the switch's tap target whole. */}
          <Link label={gs.ways(ways)} icon={ways === 0 ? 'plus' : 'chevron-right'} onPress={gift.onWays} disabled={!online} className="-mt-8" />
          <TextField
            label={gs.address}
            optionalLabel={gs.optional}
            value={address}
            onChangeText={setAddress}
            onBlur={saveDelivery}
            multiline
            maxLength={300}
            editable={online}
          />
          <TextField
            label={gs.phone}
            optionalLabel={gs.optional}
            hint={gs.deliveryHint}
            value={phone}
            onChangeText={setPhone}
            onBlur={saveDelivery}
            onSubmitEditing={saveDelivery}
            keyboardType="phone-pad"
            maxLength={40}
            returnKeyType="done"
            editable={online}
          />
          <Card>
            <SettingRow
              label={gs.closeList}
              hint={gs.closeHint}
              value={closed}
              onValueChange={(next) => {
                setClosed(next);
                void save({ closed_at: next ? new Date().toISOString() : null }, 'closed', () => setClosed(!next));
              }}
              disabled={!online}
              last
            />
          </Card>
        </>
      ) : null}
    </>
  );
}
