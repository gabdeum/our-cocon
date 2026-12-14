import { useState } from 'react';
import { View } from 'react-native';
import type { FoundFamily, FreePlan, Tracker } from '@cocon/schemas';
import { BottomSheet, Button, Card, DateGrid, Dialog, Lead, Link, ListGroup, ListRow, Overline, PushedScreen, RadioCard, Text, TextField, type DateGridDay } from '@cocon/ui';
import { planDate } from '../../lib/plan-words';
import { useFailureToast, useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { useSettingsBack } from './settings-frame';

const a = strings.adminFreePlans;

export interface AdminFreePlansProps {
  plans: FreePlan[] | null;
  loadFailed: boolean;
  onFind: (email: string) => Promise<FoundFamily | null>;
  /** `'infinity'` for good, a date for "Until…", null to remove. False when it failed. */
  onSet: (familyId: string, until: 'infinity' | Date | null) => Promise<boolean>;
  /** The date sheet's month: its title and weeks (dateGridMonth), days before tomorrow off. */
  month: (first: string) => { title: string; weeks: (DateGridDay | null)[][] };
  weekdays: readonly string[];
  /** The first of this month, and of the month `delta` from `first`. */
  thisMonth: string;
  shiftMonth: (first: string, delta: number) => string;
  tracker: Pick<Tracker, 'track'>;
  onBack: () => void;
}

/** The end of the chosen day, so "until 3 March" includes 3 March. */
const endOfDay = (date: string) => new Date(`${date}T23:59:59`);

/**
 * Spec 095 FR-019: Menu › Free plans (not drawn), app admins only. The families on a free plan, each
 * with Remove; "Add a family" finds a Cocon by a member's email, shows its name and members for a
 * check, then gives it a plan for good or until a date.
 */
export function AdminFreePlans({ plans, loadFailed, onFind, onSet, month, weekdays, thisMonth, shiftMonth, tracker, onBack }: AdminFreePlansProps) {
  const toast = useToast();
  useFailureToast(loadFailed && a.loadFailed);
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState('');
  const [finding, setFinding] = useState(false);
  const [found, setFound] = useState<FoundFamily | null | 'none'>(null);
  const [length, setLength] = useState<'forever' | 'until'>('forever');
  const [until, setUntil] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<FreePlan | null>(null);

  const reset = () => {
    setAdding(false);
    setEmail('');
    setFound(null);
    setLength('forever');
    setUntil(null);
  };

  const find = async () => {
    setFinding(true);
    try {
      setFound((await onFind(email)) ?? 'none');
    } catch {
      toast.show({ text: a.failed, tone: 'warn' });
    } finally {
      setFinding(false);
    }
  };

  const give = async (family: FoundFamily) => {
    setSaving(true);
    const forGood = length === 'forever';
    const ok = await onSet(family.family_id, forGood ? 'infinity' : endOfDay(until ?? ''));
    setSaving(false);
    if (!ok) return toast.show({ text: a.failed, tone: 'warn' });
    tracker.track('admin_free_plan_set', { for_good: forGood, removed: false });
    toast.show({ text: a.given(family.name) });
    reset();
  };

  const remove = async (plan: FreePlan) => {
    setRemoving(null);
    const ok = await onSet(plan.family_id, null);
    if (!ok) return toast.show({ text: a.failed, tone: 'warn' });
    tracker.track('admin_free_plan_set', { for_good: plan.until === 'infinity', removed: true });
    toast.show({ text: a.removed(plan.name) });
  };

  const grid = picking ? month(picking) : null;
  const family = found && found !== 'none' ? found : null;

  const back = useSettingsBack({ label: a.back, onPress: onBack });
  return (
    <PushedScreen className="gap-18" topBar={{ back, title: a.title }}>
      <Text size={13} weight="700" color="ink-muted">
        {a.sub}
      </Text>
      <Lead>{a.lead}</Lead>

      <View className="gap-6">
        <Overline>{a.families}</Overline>
        {plans && plans.length === 0 ? (
          <Text size={15} weight="600" color="ink-muted">
            {a.empty}
          </Text>
        ) : (
          <ListGroup>
            {(plans ?? []).map((plan, i) => (
              <ListRow
                key={plan.family_id}
                title={plan.name}
                sub={`${plan.members.join(', ')} · ${plan.until === 'infinity' ? a.forGood : a.until(planDate(plan.until, new Date(), true))}`}
                trailing={{ kind: 'node', node: <Link label={a.remove} tone="danger" accessibilityLabel={a.removeLabel(plan.name)} onPress={() => setRemoving(plan)} /> }}
                last={i === (plans?.length ?? 0) - 1}
              />
            ))}
          </ListGroup>
        )}
      </View>

      {adding ? (
        <Card>
          <View className="gap-14">
            <TextField
              label={a.email}
              placeholder={a.emailPlaceholder}
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                setFound(null);
              }}
              autoCapitalize="none"
              autoComplete="off"
              keyboardType="email-address"
              warning={found === 'none' ? a.notFound : undefined}
            />
            {!family ? <Button variant="olive" label={finding ? a.finding : a.find} onPress={() => void find()} disabled={finding || !email.trim()} /> : null}
            {family ? (
              <>
                <View className="gap-4" aria-live="polite">
                  <Text size={13} weight="700" color="ink-muted">
                    {a.found}
                  </Text>
                  <Text size={18} weight="900">
                    {family.name}
                  </Text>
                  <Text size={15} weight="600" color="ink-muted">
                    {family.members.join(', ')}
                  </Text>
                </View>
                <View role="radiogroup" aria-label={a.howLong} className="gap-8">
                  <RadioCard label={a.forGoodChoice} selected={length === 'forever'} onPress={() => setLength('forever')} />
                  <RadioCard
                    label={until ? a.untilDate(planDate(`${until}T12:00:00`, new Date(), true)) : a.untilChoice}
                    selected={length === 'until'}
                    onPress={() => {
                      setLength('until');
                      setPicking(until ? `${until.slice(0, 8)}01` : thisMonth);
                    }}
                  />
                </View>
                <Button label={saving ? a.giving : a.give} block onPress={() => void give(family)} disabled={saving || (length === 'until' && !until)} />
              </>
            ) : null}
            <View className="items-center">
              <Link label={a.cancel} tone="quiet" onPress={reset} />
            </View>
          </View>
        </Card>
      ) : (
        <Button variant="dashed" icon="plus" label={a.add} onPress={() => setAdding(true)} />
      )}

      {picking && grid ? (
        <BottomSheet visible onClose={() => setPicking(null)} title={a.pickDate} closeLabel={a.close}>
          <DateGrid
            title={grid.title}
            weekdays={weekdays}
            weeks={grid.weeks}
            selected={until}
            onSelect={(date) => {
              setUntil(date);
              setPicking(null);
            }}
            previous={{ label: a.previousMonth, onPress: () => setPicking(shiftMonth(picking, -1)) }}
            next={{ label: a.nextMonth, onPress: () => setPicking(shiftMonth(picking, 1)) }}
          />
        </BottomSheet>
      ) : null}

      {removing ? (
        <Dialog
          visible
          title={a.removeTitle(removing.name)}
          body={a.removeBody}
          confirmLabel={a.removeConfirm}
          onConfirm={() => void remove(removing)}
          cancelLabel={a.keep}
          onCancel={() => setRemoving(null)}
        />
      ) : null}
    </PushedScreen>
  );
}
