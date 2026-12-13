import { useState } from 'react';
import { View } from 'react-native';
import type { OutgoingCalendarSettings, OutgoingCalendarSource } from '@cocon/schemas';
import { Callout, Card, Choice, DisclosureButton, FieldWarning, ListGroup, ListRow, PillRow, SettingRow, Text } from '@cocon/ui';
import { strings } from '../../strings';

const c = strings.connectedCalendars;

export type WhoChoice = Pick<OutgoingCalendarSettings, 'people_member_ids' | 'include_everyone' | 'include_others'>;
export type OptionChoice = Pick<OutgoingCalendarSettings, 'include_own_private' | 'include_secret' | 'include_notes' | 'include_sources'>;
export type OptionField = 'own_private' | 'secret' | 'notes' | 'sources';

export const nobody = (w: WhoChoice) => w.people_member_ids.length === 0 && !w.include_everyone && !w.include_others;

/** Section title, as the settings pages' headings. */
export function ChoicesHeading({ children }: { children: string }) {
  return (
    <Text size={18} weight="900" role="heading" aria-level={2}>
      {children}
    </Text>
  );
}

/**
 * "Whose plans?" (099 FR-004): the presets, then a tick for me, each other member, Everyone and
 * Other. A tick matches the Plan's own people (build plan Q8), so Me and Everyone are separate ticks,
 * unlike the event form's Who. "Kids" is hidden: the app doesn't know who the children are.
 * With nothing ticked it says so; the screen decides what that blocks.
 */
export function WhoChoices({
  value,
  members,
  myMemberId,
  onChange,
  disabled,
}: {
  value: WhoChoice;
  members: readonly { id: string; display_name: string }[];
  myMemberId: string;
  onChange: (next: WhoChoice) => void;
  disabled?: boolean;
}) {
  const ids = new Set(value.people_member_ids);
  const others = members.filter((m) => m.id !== myMemberId);
  // Family order, so a saved choice reads the same each time.
  const ordered = (next: Set<string>) => [myMemberId, ...others.map((m) => m.id)].filter((id) => next.has(id));
  const toggle = (id: string) => {
    const next = new Set(ids);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({ ...value, people_member_ids: ordered(next) });
  };
  const mine: WhoChoice = { people_member_ids: [myMemberId], include_everyone: false, include_others: false };
  const all: WhoChoice = { people_member_ids: ordered(new Set([myMemberId, ...others.map((m) => m.id)])), include_everyone: true, include_others: true };
  const same = (a: WhoChoice, b: WhoChoice) =>
    a.include_everyone === b.include_everyone && a.include_others === b.include_others && a.people_member_ids.length === b.people_member_ids.length && a.people_member_ids.every((id) => b.people_member_ids.includes(id));

  const rows: { key: string; title: string; sub?: string; checked: boolean; press: () => void }[] = [
    { key: myMemberId, title: c.me, checked: ids.has(myMemberId), press: () => toggle(myMemberId) },
    ...others.map((m) => ({ key: m.id, title: m.display_name, checked: ids.has(m.id), press: () => toggle(m.id) })),
    { key: 'everyone', title: c.everyone, sub: c.everyoneHint, checked: value.include_everyone, press: () => onChange({ ...value, include_everyone: !value.include_everyone }) },
    { key: 'others', title: c.other, sub: c.otherHint, checked: value.include_others, press: () => onChange({ ...value, include_others: !value.include_others }) },
  ];
  return (
    <View className="gap-12">
      <View role="group" aria-label={c.presets}>
        <PillRow>
          <Choice label={c.myPlans} selected={same(value, mine)} disabled={disabled} onPress={() => onChange(mine)} />
          <Choice label={c.wholeFamily} selected={same(value, all)} disabled={disabled} onPress={() => onChange(all)} />
        </PillRow>
      </View>
      <ListGroup>
        {rows.map((r, i) => (
          <ListRow
            key={r.key}
            title={r.title}
            sub={r.sub}
            leading={{ kind: 'checkbox', checked: r.checked }}
            onPress={r.press}
            disabled={disabled}
            last={i === rows.length - 1}
          />
        ))}
      </ListGroup>
      {nobody(value) ? <FieldWarning text={c.pickOne} /> : null}
    </View>
  );
}

/**
 * "What to include" (099 FR-005): my private Plans, surprises (with a warning once on), notes, and
 * under "More options" who added them. At least one source stays on (097's rule).
 */
export function OptionChoices({ value, onChange, disabled }: { value: OptionChoice; onChange: (change: Partial<OptionChoice>, field: OptionField) => void; disabled?: boolean }) {
  const [more, setMore] = useState(false);
  const [lastSource, setLastSource] = useState(false);
  const source = (key: OutgoingCalendarSource, on: boolean) => {
    const next = on ? [...new Set([...value.include_sources, key])] : value.include_sources.filter((s) => s !== key);
    if (next.length === 0) {
      setLastSource(true);
      return;
    }
    setLastSource(false);
    // The database keeps them in this order.
    onChange({ include_sources: (['app', 'assistant'] as const).filter((s) => next.includes(s)) }, 'sources');
  };
  return (
    <View className="gap-12">
      <Card className="gap-0 px-16 py-4">
        <SettingRow label={c.ownPrivate} hint={c.ownPrivateHint} value={value.include_own_private} onValueChange={(on) => onChange({ include_own_private: on }, 'own_private')} disabled={disabled} />
        <SettingRow label={c.surprises} hint={c.surprisesHint} value={value.include_secret} onValueChange={(on) => onChange({ include_secret: on }, 'secret')} disabled={disabled} />
        <SettingRow label={c.notes} hint={c.notesHint} value={value.include_notes} onValueChange={(on) => onChange({ include_notes: on }, 'notes')} disabled={disabled} last />
      </Card>
      {value.include_secret ? <Callout variant="warn" text={c.surprisesWarning} /> : null}
      <DisclosureButton label={c.moreOptions} sub={more ? c.moreHide : c.moreShow} expanded={more} onPress={() => setMore(!more)} />
      {more ? (
        <Card className="gap-0 px-16 py-4">
          <SettingRow label={c.fromApp} value={value.include_sources.includes('app')} onValueChange={(on) => source('app', on)} disabled={disabled} />
          <SettingRow label={c.fromAssistant} value={value.include_sources.includes('assistant')} onValueChange={(on) => source('assistant', on)} disabled={disabled} last />
        </Card>
      ) : null}
      {more && lastSource ? <FieldWarning text={c.keepOneSource} /> : null}
    </View>
  );
}
