import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { CHIP_IN_APPS, CHIP_IN_GROUPS, chipInAppRepeats, chipInValue, giftListSettings, GIFT_WAYS_MAX, type ChipInApp, type ChipInWay, type Tracker } from '@cocon/schemas';
import type { StoredList } from '@cocon/data';
import { BottomSheet, Button, ChipInAppBadge, ChipInWayRow, cn, focusRing, PushedScreen, Tag, Text, TopBarHeading, type ChipInWayTone } from '@cocon/ui';

import { useToast } from '../../lib/toast';
import { OfflineBanner } from '../sync/OfflineBanner';
import { strings } from '../../strings';

const w = strings.lists.gifts.ways;

/** ChipInWayRow README: each app keeps its own tone. */
export const CHIP_IN_TONES: Readonly<Record<ChipInApp, ChipInWayTone>> = {
  paypal: 'sky',
  venmo: 'sky',
  revolut: 'lilac',
  zelle: 'lilac',
  lydia: 'mint',
  bizum: 'mint',
  wero: 'peach',
  mercado_pago: 'honey',
  other: 'soft',
};

interface Row {
  id: string;
  app: ChipInApp;
  text: string;
  error: string | null;
}

export interface ChipInWaysProps {
  /** Undefined while it loads; null when it's gone. */
  list: StoredList | null | undefined;
  online: boolean;
  tracker: Tracker;
  onBack: () => void;
  /** Saves the list's ways (a merge into its settings). */
  save: (ways: ChipInWay[]) => Promise<void>;
}

/**
 * Ways to chip in (spec 107 FR-008; OC-GiftChipInWays, OC-GiftChipInAdd): one card per way, its
 * value checked and saved when the field is left; remove saves at once. "Add another way" opens
 * the app picker in three groups; an app already added is greyed ("Added"), except Another app.
 */
export function ChipInWays({ list, online, tracker, onBack, save }: ChipInWaysProps) {
  const toast = useToast();
  const stored = list ? giftListSettings(list.settings).ways : [];
  const [rows, setRows] = useState<Row[] | null>(null);
  const [picking, setPicking] = useState(false);
  const shown: Row[] = rows ?? stored.map((way) => ({ id: way.id, app: way.app, text: way.value, error: null }));
  // The ways as last saved, so a field left unchanged doesn't save again.
  const savedRef = useRef<readonly ChipInWay[] | null>(null);

  const back = { label: w.back, onPress: onBack };
  if (!list) {
    return (
      <PushedScreen topBar={{ back, titleMode: 'onScroll' }}>
        {list === null ? (
          <Text size={17} weight="900">
            {w.notFound}
          </Text>
        ) : (
          <View role="progressbar" aria-label={w.loading} aria-busy className="h-control-md" />
        )}
      </PushedScreen>
    );
  }

  const store = async (next: Row[]) => {
    const saved = savedRef.current ?? stored;
    const ways: ChipInWay[] = [];
    for (const row of next) {
      const checked = chipInValue(row.app, row.text);
      if ('value' in checked) ways.push({ id: row.id, app: row.app, value: checked.value });
    }
    if (JSON.stringify(ways) === JSON.stringify(saved)) return;
    try {
      await save(ways);
      savedRef.current = ways;
      const before = new Set(saved.map((x) => x.id));
      const after = new Set(ways.map((x) => x.id));
      for (const way of ways) if (!before.has(way.id)) tracker.track('chip_in_way_added', { app: way.app, kind: CHIP_IN_APPS[way.app].kind });
      for (const way of saved) if (!after.has(way.id)) tracker.track('chip_in_way_removed', { app: way.app, kind: CHIP_IN_APPS[way.app].kind });
    } catch {
      toast.show({ text: w.saveFailed, tone: 'warn' });
    }
  };

  const leave = (row: Row) => {
    const checked = chipInValue(row.app, row.text);
    const error = 'error' in checked ? (checked.error === 'link' && row.app === 'revolut' ? w.errors.revolut : w.errors[checked.error]) : null;
    const next = shown.map((r) => (r.id === row.id ? { ...r, text: 'value' in checked ? checked.value : r.text, error } : r));
    setRows(next);
    void store(next);
  };

  const remove = (row: Row) => {
    const next = shown.filter((r) => r.id !== row.id);
    setRows(next);
    void store(next);
  };

  const add = (app: ChipInApp) => {
    setPicking(false);
    setRows([...shown, { id: randomUUID(), app, text: '', error: null }]);
  };

  const added = new Set(shown.map((r) => r.app));
  const full = shown.length >= GIFT_WAYS_MAX;

  return (
    <>
      <PushedScreen topBar={{ back, title: w.title, titleMode: 'onScroll' }}>
        <View className="gap-16">
          <OfflineBanner screen="list" tracker={tracker} />
          <TopBarHeading className="gap-6">
            <Text variant="displayLg" role="heading" aria-level={1}>
              {w.title}
            </Text>
            <Text size={15} weight="600" color="ink-muted">
              {w.lead}
            </Text>
          </TopBarHeading>
          {shown.map((row) => {
            const app = w.apps[row.app];
            return (
              <ChipInWayRow
                key={row.id}
                app={CHIP_IN_APPS[row.app].name}
                tone={CHIP_IN_TONES[row.app]}
                removeLabel={w.remove(CHIP_IN_APPS[row.app].name)}
                onRemove={() => remove(row)}
                disabled={!online}
                field={{
                  label: app.field,
                  placeholder: app.placeholder,
                  hint: app.hint,
                  warning: row.error ?? undefined,
                  value: row.text,
                  onChangeText: (text) => setRows(shown.map((r) => (r.id === row.id ? { ...r, text } : r))),
                  onBlur: () => leave(row),
                  autoCapitalize: 'none',
                  autoCorrect: false,
                  keyboardType: CHIP_IN_APPS[row.app].value === 'phone' ? 'phone-pad' : CHIP_IN_APPS[row.app].value === 'link' ? 'url' : 'default',
                  returnKeyType: 'done',
                }}
              />
            );
          })}
          <Button label={shown.length === 0 ? w.addFirst : w.add} variant="dashed" icon="plus" block onPress={() => setPicking(true)} disabled={!online || full} />
          <Text variant="caption" color="ink-muted">
            {w.footer}
          </Text>
        </View>
      </PushedScreen>
      <BottomSheet visible={picking} kind="flow" title={w.pickerTitle} onClose={() => setPicking(false)} closeLabel={strings.lists.menu.close}>
        {CHIP_IN_GROUPS.map((group) => (
          <View key={group.kind} className="gap-6">
            <Text variant="overline" color="ink-muted" uppercase role="heading" aria-level={2}>
              {w.groups[group.kind]}
            </Text>
            {group.apps.map((app) => {
              const taken = added.has(app) && !chipInAppRepeats(app);
              return (
                <Pressable
                  key={app}
                  role="button"
                  aria-disabled={taken}
                  disabled={taken}
                  onPress={() => add(app)}
                  className={cn('min-h-touch-min flex-row items-center gap-12 rounded-lg py-6', focusRing, taken && 'opacity-dimmed')}
                >
                  <ChipInAppBadge name={CHIP_IN_APPS[app].name} tone={CHIP_IN_TONES[app]} />
                  <View className="min-w-0 flex-1">
                    <Text size={16} weight="800">
                      {CHIP_IN_APPS[app].name}
                    </Text>
                    <Text variant="caption" color="ink-muted">
                      {w.apps[app].where}
                    </Text>
                  </View>
                  {taken ? <Tag label={w.added} tone="soft" /> : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </BottomSheet>
    </>
  );
}
