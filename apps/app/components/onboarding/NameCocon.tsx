import { useState } from 'react';
import { View } from 'react-native';
import { Logo, Text, TextField, useLayoutTier } from '@cocon/ui';
import { OnboardingFamilyName } from '@cocon/schemas';
import { strings } from '../../strings';
import { OnboardingFrame } from './OnboardingFrame';

const t = strings.onboarding.nameCocon;

export interface NameCoconProps {
  position: { n: number; of: number } | null;
  /** The family name typed before (going back after the family was made), without "The … Cocon". */
  initialFamily: string;
  /** The creator's name, for the preview. */
  displayName: string;
  onBack: () => void;
  /** Creates (or renames) the family as "The {name} Cocon"; false when it couldn't save. */
  onSubmit: (coconName: string, hasFamilyName: boolean) => Promise<boolean>;
}

/**
 * OC-Onboarding-NameCocon (spec 084 FR-005): the family name, a live preview card with the invite
 * message, and "Create The {name} Cocon", whose label follows the typing. Empty → "Our Cocon".
 */
export function NameCocon({ position, initialFamily, displayName, onBack, onSubmit }: NameCoconProps) {
  const [family, setFamily] = useState(initialFamily);
  const [warning, setWarning] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const typed = family.trim();
  const cocon = t.cocon(typed);
  // From 960 the field and the preview sit side by side (spec 089 FR-004).
  const wide = useLayoutTier().tier === 'expanded';

  async function submit() {
    if (!OnboardingFamilyName.safeParse(family).success) return setWarning(t.tooLong);
    setBusy(true);
    setFailed(false);
    const ok = await onSubmit(cocon, typed.length > 0);
    setBusy(false);
    if (!ok) setFailed(true);
  }

  return (
    <OnboardingFrame position={position} wide="wide" onBack={onBack} title={t.title} lead={t.lead} main={{ label: t.create(cocon), onPress: () => void submit(), busy }}>
      <View className={wide ? 'flex-row items-start gap-24' : 'gap-16'}>
      <View className={wide ? 'min-w-0 flex-1' : undefined}>
      <TextField
        label={t.label}
        hint={t.hint}
        warning={warning}
        value={family}
        maxLength={30}
        autoComplete="family-name"
        onChangeText={(v) => {
          setFamily(v);
          setWarning(undefined);
        }}
      />
      </View>
      <View className={wide ? 'min-w-0 flex-1 gap-8' : 'gap-8'}>
        <Text size={13} weight="900" color="ink-muted" uppercase>
          {t.preview}
        </Text>
        <View className="gap-14 rounded-2xl bg-surface-soft p-18">
          <View className="flex-row items-center gap-12">
            <View aria-hidden className="h-control-lg w-control-lg items-center justify-center rounded-lg bg-surface-card">
              <Logo size={32} />
            </View>
            <View className="flex-1 gap-2">
              <Text size={22} weight="900">
                {cocon}
              </Text>
              <Text size={14} weight="700" color="ink-muted">
                {t.oneMember(displayName)}
              </Text>
            </View>
          </View>
          <View className="rounded-lg bg-surface-card p-14">
            <Text size={15} weight="600">
              {t.inviteMessage(displayName, cocon)}
            </Text>
          </View>
        </View>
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
