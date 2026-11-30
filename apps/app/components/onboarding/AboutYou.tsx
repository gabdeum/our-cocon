import { useState } from 'react';
import { View } from 'react-native';
import { Avatar, ColorSwatch, Text, TextField, useLayoutTier } from '@cocon/ui';
import { OnboardingName, type MemberColor } from '@cocon/schemas';
import { colourChoices, firstName, preselectedColour, type ColourOwner, type OnboardingKind } from '../../lib/onboarding';
import { strings } from '../../strings';
import { OnboardingFrame } from './OnboardingFrame';

const t = strings.onboarding.aboutYou;

export type AboutYouResult = 'ok' | 'color_taken' | 'failed';

export interface AboutYouProps {
  kind: OnboardingKind;
  position: { n: number; of: number } | null;
  initialName: string;
  /** The person's colour already (a joiner, or a managed member being linked), else null. */
  initialColour: MemberColor | null;
  /** Everyone else in the family (join path); nobody on the create path. */
  others: readonly ColourOwner[];
  /** Left out for a joiner, who is already in the family. */
  onBack?: () => void;
  /** Saves and moves on; `color_taken` keeps the screen with its message (FR-004c). */
  onSubmit: (name: string, colour: MemberColor, meta: { wasPreselected: boolean; freeCount: number }) => Promise<AboutYouResult>;
}

/**
 * OC-Onboarding-AboutYou and OC-Onboarding-JoinAboutYou (spec 084 FR-003, FR-004): your name and
 * your colour, with a live preview row. On the join path colours someone has are marked with their
 * initial and first name and can't be picked, unless every colour is taken.
 */
export function AboutYou({ kind, position, initialName, initialColour, others, onBack, onSubmit }: AboutYouProps) {
  const { tier } = useLayoutTier();
  const join = kind === 'join';
  const { choices, free, allTaken } = colourChoices(others);
  const preselected = preselectedColour(initialColour, others);
  const [name, setName] = useState(initialName);
  const [colour, setColour] = useState<MemberColor>(preselected);
  const [warning, setWarning] = useState<string | undefined>();
  const [colourWarning, setColourWarning] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit() {
    const parsed = OnboardingName.safeParse(name);
    if (!parsed.success) return setWarning(name.trim() ? t.nameTooLong : t.nameMissing);
    setBusy(true);
    setFailed(false);
    const result = await onSubmit(parsed.data, colour, { wasPreselected: colour === preselected, freeCount: free });
    setBusy(false);
    if (result === 'color_taken') setColourWarning(t.colourTaken);
    else if (result === 'failed') setFailed(true);
  }

  const shown = firstName(name) || initialName;
  const hint = !join ? t.colourHint : allTaken ? t.allTaken : t.joinColourHint;
  return (
    <OnboardingFrame
      position={position}
      onBack={onBack}
      title={t.title}
      lead={join ? t.joinLead : t.lead}
      main={{ label: strings.onboarding.continue, onPress: () => void submit(), busy }}
    >
      <TextField
        label={t.nameLabel}
        hint={join ? undefined : t.nameHint}
        warning={warning}
        value={name}
        maxLength={30}
        autoComplete="given-name"
        onChangeText={(v) => {
          setName(v);
          setWarning(undefined);
        }}
      />
      <View className="gap-10">
        <View className="flex-row items-center justify-between">
          <Text size={16} weight="800">
            {t.colourLabel}
          </Text>
          {join ? (
            <Text size={13} weight="700" color="ink-muted">
              {t.free(free)}
            </Text>
          ) : null}
        </View>
        <ColorSwatch
          variant="round"
          wide={tier === 'expanded'}
          label={t.colourLabel}
          onSelect={(c) => {
            setColour(c);
            setColourWarning(undefined);
          }}
          options={choices.map((c) => {
            const label = t.colours[c.color];
            return c.takenBy
              ? { color: c.color, state: 'taken' as const, initial: c.takenBy.slice(0, 1).toUpperCase(), caption: c.takenBy, accessibilityLabel: t.takenBy(label, c.takenBy) }
              : { color: c.color, state: c.color === colour ? ('selected' as const) : ('free' as const), caption: label, accessibilityLabel: label };
          })}
        />
        {colourWarning ? (
          <Text role="alert" size={14} weight="700" color="warn">
            {colourWarning}
          </Text>
        ) : (
          <Text size={13} weight="600" color="ink-muted">
            {hint}
          </Text>
        )}
      </View>
      <View aria-hidden className="flex-row items-center gap-12 rounded-xl bg-surface-card p-14">
        <Avatar initial={shown.slice(0, 1).toUpperCase()} color={colour} size="xl" />
        <View className="flex-1 gap-2">
          <Text size={16} weight="800">
            {join ? t.previewEvent : t.previewRecipe}
          </Text>
          <Text size={13} weight="600" color="ink-muted">
            {join ? t.previewWhen(shown) : t.previewAddedBy(shown)}
          </Text>
        </View>
      </View>
      {failed ? (
        <Text role="alert" size={14} weight="700" color="warn">
          {strings.onboarding.saveFailed}
        </Text>
      ) : null}
    </OnboardingFrame>
  );
}
