import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { allSetKeys, FEEDBACK_MODULES, parseSetKey } from '@cocon/feedback';
import type { CheckinChannels, CheckinOverride } from '@cocon/data';
import type { AppLanguage, Tracker } from '@cocon/schemas';
import { AddPill, BottomSheet, Button, Callout, Card, Choice, ChoiceRow, Dialog, Link, Overline, PillRow, PushedScreen, RemovablePill, SettingRow, Stepper, Text, TopBarHeading } from '@cocon/ui';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { useSettingsBack } from './settings-frame';

const a = strings.adminCheckins;
const DEFAULT_DAYS = 14;
const CHANNELS: readonly (keyof CheckinChannels)[] = ['reminder', 'push', 'email'];

export type SendNowResult = 'sent' | 'not_founder' | 'failed';

export interface AdminCheckinsProps {
  override: CheckinOverride;
  /** Saves the whole override; false when it couldn't be saved. */
  onChange: (next: CheckinOverride) => Promise<boolean>;
  onSendNow: () => Promise<SendNowResult>;
  /** False when it couldn't be reset. */
  onReset: () => Promise<boolean>;
  /** Opens the form for one set, in preview (FR-010). */
  onPreview: (setKey: string) => void;
  language: AppLanguage;
  tracker: Tracker;
  onBack: () => void;
}

/** "Cooking mode · used a lot", and the words for its × ("Remove Cooking mode, used a lot"). */
function setWords(key: string, language: AppLanguage) {
  const ref = parseSetKey(key);
  const module = FEEDBACK_MODULES.find((m) => m.feature === ref?.feature);
  if (!ref || !module) return { label: key, remove: key };
  const feature = module.label[language];
  const scenario = a.scenarios[ref.scenario];
  return { label: a.set(feature, scenario), remove: a.remove(feature, scenario) };
}

/**
 * Menu › Family check-ins (spec 083 FR-008, OC-AdminCheckins): the app admin's override for their
 * own household. Each change saves at once; "Send a check-in now" asks the notifier for one (within
 * a minute), "Preview a form" opens any set without saving anything, and Reset asks first.
 */
export function AdminCheckins(p: AdminCheckinsProps) {
  const toast = useToast();
  const [value, setValue] = useState(p.override);
  const [picker, setPicker] = useState<'next' | 'preview' | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const keys = useMemo(() => allSetKeys(FEEDBACK_MODULES), []);
  const days = value.cadence_days ?? DEFAULT_DAYS;

  const change = async (next: CheckinOverride) => {
    const before = value;
    setValue(next);
    if (!(await p.onChange(next))) {
      setValue(before);
      toast.show({ text: a.failed, tone: 'warn' });
    }
  };
  const toggleNext = (key: string) =>
    void change({ ...value, forced_sets: value.forced_sets.includes(key) ? value.forced_sets.filter((k) => k !== key) : [...value.forced_sets, key] });

  const sendNow = async () => {
    setBusy(true);
    const result = await p.onSendNow();
    setBusy(false);
    if (result === 'sent') {
      p.tracker.track('admin_checkin_sent_now', { forced_sets: value.forced_sets });
      toast.show({ text: a.sent });
    } else toast.show({ text: result === 'not_founder' ? a.notFounder : a.failed, tone: 'warn' });
  };

  const reset = async () => {
    setConfirmReset(false);
    if (await p.onReset()) {
      p.tracker.track('admin_checkin_reset', {});
      toast.show({ text: a.resetDone });
    } else toast.show({ text: a.failed, tone: 'warn' });
  };

  const back = useSettingsBack({ label: a.back, onPress: p.onBack });
  return (
    <PushedScreen className="gap-18" topBar={{ back, title: a.title, titleMode: 'onScroll' }}>
      <TopBarHeading className="gap-2">
        <Text size={28} weight="900" role="heading" aria-level={1}>
          {a.title}
        </Text>
        <Text size={13} weight="700" color="ink-muted">
          {a.sub}
        </Text>
      </TopBarHeading>

      <Card className="px-14 py-0">
        <SettingRow label={a.pause} hint={a.pauseHint} value={value.paused} onValueChange={(paused) => void change({ ...value, paused })} />
        <SettingRow label={a.again} hint={a.againHint} value={value.ignore_coverage} onValueChange={(ignore_coverage) => void change({ ...value, ignore_coverage })} />
        <View className="flex-row items-center gap-12 py-12">
          <View className="flex-1 gap-2">
            <Text size={16} weight="800">
              {a.often}
            </Text>
            <Text size={13} weight="600" color="ink-muted">
              {a.oftenHint}
            </Text>
          </View>
          <Stepper
            value={days}
            min={1}
            max={60}
            display={a.days(days)}
            decreaseLabel={a.fewer}
            increaseLabel={a.more}
            onChange={(n) => void change({ ...value, cadence_days: n === DEFAULT_DAYS ? null : n })}
          />
        </View>
      </Card>

      <View role="region" aria-label={a.next} className="gap-10">
        <Overline>{a.next}</Overline>
        <PillRow>
          {value.forced_sets.map((key) => {
            const w = setWords(key, p.language);
            return <RemovablePill key={key} label={w.label} removeLabel={w.remove} onRemove={() => toggleNext(key)} />;
          })}
          <AddPill label={a.add} onPress={() => setPicker('next')} />
        </PillRow>
        <Text size={13} weight="600" color="ink-muted">
          {a.nextHint}
        </Text>
      </View>

      <View role="region" aria-label={a.sendBy} className="gap-10">
        <Overline>{a.sendBy}</Overline>
        <View className="flex-row gap-8">
          {CHANNELS.map((c) => (
            <Choice key={c} label={a[c]} selected={value.channels[c]} className="flex-1" onPress={() => void change({ ...value, channels: { ...value.channels, [c]: !value.channels[c] } })} />
          ))}
        </View>
      </View>

      <Callout variant="context" text={a.results} />

      <View className="items-center gap-10">
        <Button label={a.sendNow} variant="ink" size="lg" block disabled={busy} onPress={() => void sendNow()} />
        <Button label={a.preview} variant="soft" block onPress={() => setPicker('preview')} />
        <Link label={a.reset} tone="warn" onPress={() => setConfirmReset(true)} className="min-h-control-md justify-center" />
      </View>

      <BottomSheet
        visible={picker !== null}
        onClose={() => setPicker(null)}
        title={picker === 'preview' ? a.preview : a.next}
        closeLabel={a.close}
      >
        <View className="gap-8">
          {keys.map((key) => (
            <ChoiceRow
              key={key}
              label={setWords(key, p.language).label}
              mark={picker === 'next' ? 'checkbox' : undefined}
              selected={picker === 'next' && value.forced_sets.includes(key)}
              onPress={() => {
                if (picker === 'next') toggleNext(key);
                else {
                  setPicker(null);
                  p.onPreview(key);
                }
              }}
            />
          ))}
        </View>
      </BottomSheet>

      <Dialog
        visible={confirmReset}
        title={a.resetTitle}
        body={a.resetBody}
        confirmLabel={a.resetConfirm}
        onConfirm={() => void reset()}
        cancelLabel={a.cancel}
        onCancel={() => setConfirmReset(false)}
      />
    </PushedScreen>
  );
}
