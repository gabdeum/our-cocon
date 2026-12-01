import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Avatar, Callout, RadioCard, Text, useLayoutTier } from '@cocon/ui';
import type { KnownAssistant } from '@cocon/schemas';
import type { FamilyAssistant } from '../../lib/family';
import { ASSISTANTS } from '../../lib/assistants';
import { firstName } from '../../lib/home';
import { analyticsPath } from '../../lib/onboarding';
import { systemShare } from '../../lib/system-share';
import { useToast } from '../../lib/toast';
import { config } from '../../lib/tracker';
import { strings } from '../../strings';
import { ConnectSheet } from '../settings/ConnectSheet';
import { OnboardingFrame } from './OnboardingFrame';
import { useOnboardingFlow } from './useOnboardingFlow';
import { onboardingRun, useOnboardingStep } from './useOnboardingStep';

const t = strings.onboarding.assistant;

/** The screen's order (OC-Onboarding-Assistant, FR-001), with Settings › AI assistants' tiles. */
const ORDER: readonly KnownAssistant[] = ['chatgpt', 'claude', 'gemini'];
const CHOICES = ORDER.flatMap((key) => ASSISTANTS.filter((a) => a.key === key));

export interface FamilyUse {
  name: string;
  color: Parameters<typeof Avatar>[0]['color'];
  assistant: KnownAssistant;
}

/**
 * Who in the family uses what (FR-005), one line per member (their latest), and the assistant most
 * of them use: the join path's pre-selection (build plan Q6). Rows come latest use first, so ties go
 * to the assistant used last.
 */
export function familyUse(rows: readonly FamilyAssistant[], members: readonly { id: string; display_name: string; color: FamilyUse['color'] }[]) {
  const seen = new Set<string>();
  const uses: FamilyUse[] = [];
  for (const row of rows) {
    const m = members.find((x) => x.id === row.memberId);
    if (!m || seen.has(m.id)) continue;
    seen.add(m.id);
    uses.push({ name: firstName(m.display_name), color: m.color, assistant: row.assistant });
  }
  const count = (a: KnownAssistant) => uses.filter((u) => u.assistant === a).length;
  const top = uses.reduce<KnownAssistant | null>((best, u) => (best === null || count(u.assistant) > count(best) ? u.assistant : best), null);
  return { uses, top };
}

/**
 * /onboarding/assistant and /onboarding/join-assistant (spec 087): pick ChatGPT, Claude or Gemini
 * and connect it through Settings › AI assistants' guided sheet; coming back to the app checks
 * again, and once it's connected the next step opens. Optional: Skip, or "I'll do it later".
 */
export function AssistantStep() {
  const { session, kind, position, advance, back } = useOnboardingFlow();
  const { state, api, tracker } = session;
  const join = kind === 'join';
  const step = join ? 'join-assistant' : 'assistant';
  const path = analyticsPath(kind, onboardingRun.fromLink);
  const complete = useOnboardingStep(tracker, kind, step);
  const toast = useToast();
  const [uses, setUses] = useState<FamilyUse[]>([]);
  const [preselected, setPreselected] = useState<KnownAssistant | null>(null);
  const [picked, setPicked] = useState<KnownAssistant | null>(null);
  // `run` starts each opening of the sheet afresh, as in Settings.
  const [sheet, setSheet] = useState({ open: false, run: 0 });
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  // Set once the sheet found it, so closing the sheet then doesn't say it failed.
  const done = useRef(false);
  // From 960 the three cards sit in a row (spec 089 FR-004).
  const wide = useLayoutTier().tier === 'expanded';

  const members = state.status === 'ready' ? state.members : null;
  // Join only: create has nobody else yet, and pre-selects nothing (Q6).
  useEffect(() => {
    if (!join || !members) return;
    let live = true;
    void api.familyAssistants().then((r) => {
      if (!live || !r.ok) return;
      const found = familyUse(r.data, members);
      setUses(found.uses);
      setPreselected(found.top);
      setPicked((p) => p ?? found.top);
    });
    return () => {
      live = false;
    };
  }, [api, join, members]);

  if (state.status !== 'ready') return null;
  const me = firstName(state.me.display_name);
  const at = position(step);
  const name = (a: KnownAssistant) => strings.assistants[a];
  // Nothing picked yet (create, Q6): "via an AI assistant", not one the person didn't choose.
  const shown = picked ? name(picked) : strings.assistants.other;

  async function moveOn(skipped: boolean) {
    setBusy(true);
    complete(skipped);
    const ok = await advance(step);
    setBusy(false);
    if (!ok) toast.show({ text: strings.onboarding.saveFailed, tone: 'warn' });
  }

  function skip(how: 'skip' | 'later') {
    tracker.track('onboarding_assistant_skipped', { path, how });
    void moveOn(true);
  }

  function connect() {
    if (!picked) return;
    setFailed(false);
    tracker.track('onboarding_assistant_selected', { assistant: picked, path, preselected: picked === preselected });
    tracker.track('ai_connect_started', { assistant: picked });
    setSheet((s) => ({ open: true, run: s.run + 1 }));
  }

  function connected() {
    if (!picked) return;
    done.current = true;
    setSheet((s) => ({ ...s, open: false }));
    tracker.track('onboarding_assistant_connected', { assistant: picked, path });
    onboardingRun.assistantConnected = true;
    void moveOn(false);
  }

  return (
    <>
      <OnboardingFrame
        position={at}
        wide="cards"
        overline={at ? (join ? strings.onboarding.lastOptional : strings.onboarding.stepOptional(at.n, at.of)) : undefined}
        onBack={() => back(join ? '/onboarding/join-settings' : '/onboarding/settings')}
        onSkip={() => skip('skip')}
        title={join ? t.joinTitle : t.title}
        lead={join ? t.joinLead(state.family.name) : t.lead}
        main={{ label: picked ? t.connect(name(picked)) : t.pick, onPress: connect, busy, inactive: !picked }}
        secondary={{ label: t.later, onPress: () => skip('later') }}
      >
        {join ? <FamilyCallout uses={uses} /> : <Callout variant="info" icon="chat" text={t.example} />}
        <View role="radiogroup" aria-label={t.choices} className={wide ? 'flex-row items-stretch gap-10' : 'gap-10'}>
          {CHOICES.map((a) => {
            const user = uses.find((u) => u.assistant === a.key);
            return (
              <View key={a.key} className={wide ? 'min-w-0 flex-1' : undefined}>
              <RadioCard
                label={name(a.key)}
                sub={user ? t.sameAs(user.name) : t.takesAMinute}
                tile={{ letters: a.letters, tone: a.tone }}
                selected={picked === a.key}
                onPress={() => {
                  setPicked(a.key);
                  setFailed(false);
                }}
              />
              </View>
            );
          })}
        </View>
        {failed ? (
          <Text role="alert" size={14} weight="700" color="warn">
            {t.failed}
          </Text>
        ) : null}
        <Text size={13} weight="600" color="ink-muted">
          {join ? t.joinFooter(me, shown) : t.footer(me, shown)}
        </Text>
      </OnboardingFrame>
      <ConnectSheet
        key={sheet.run}
        assistant={picked}
        visible={sheet.open}
        address={`${config.mcpUrl}/mcp`}
        tracker={tracker}
        onCheck={async () => {
          const r = await api.myAssistants();
          if (!r.ok) throw new Error(r.error);
          return r.data;
        }}
        onCopy={systemShare.copy}
        onConnected={connected}
        checkOnReturn
        onClose={() => {
          setSheet((s) => ({ ...s, open: false }));
          if (!done.current) setFailed(true);
        }}
      />
    </>
  );
}

/** Join: "Gabriel already uses **Claude** with your Cocon.", or two members' (FR-005); nothing when nobody has one. */
function FamilyCallout({ uses }: { uses: FamilyUse[] }) {
  const first = uses[0];
  if (!first) return null;
  const [before, after] = t.alreadyUses(first.name);
  return (
    <View className="flex-row items-center gap-10 rounded-lg bg-surface-soft px-14 py-12">
      <Avatar initial={first.name.slice(0, 1).toUpperCase()} color={first.color} size="md" />
      <Text size={15} weight="600" className="min-w-0 flex-1">
        {uses.length === 1 ? (
          <>
            {before}
            <Text size={15} weight="900">
              {strings.assistants[first.assistant]}
            </Text>
            {after}
          </>
        ) : (
          `${uses
            .slice(0, 2)
            .map((u) => t.uses(u.name, strings.assistants[u.assistant]))
            .join(', ')}.`
        )}
      </Text>
    </View>
  );
}
