import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AvatarStack, CodeInput, Tag, Text } from '@cocon/ui';
import { InviteToken, type InviteStatus } from '@cocon/schemas';
import { firstName, tokenFromLink } from '../../lib/onboarding';
import type { FamilyApi } from '../../lib/family';
import { strings } from '../../strings';
import { OnboardingFrame } from './OnboardingFrame';

const t = strings.onboarding.join;

type ValidInvite = Extract<InviteStatus, { status: 'valid' }>;

export interface JoinCodeProps {
  /** From an invite link (US3): the card shows straight away. */
  initialToken: string | null;
  position: { n: number; of: number } | null;
  api: Pick<FamilyApi, 'inviteStatus'>;
  onBack: () => void;
  /** "Join the {family} Cocon": joins with this token. Returns an error message to show, or null. */
  onJoin: (token: string, invite: ValidInvite) => Promise<string | null>;
}

/**
 * OC-Onboarding-JoinCode (spec 084 US2, US3): six code boxes, or a pasted link; once the invite is
 * found, its card (family, who invited you, who's in) and "Join the {family} Cocon". Typed codes are
 * looked up from spec 086; until then only links find an invite.
 */
export function JoinCode({ initialToken, position, api, onBack, onJoin }: JoinCodeProps) {
  const [digits, setDigits] = useState('');
  const [token, setToken] = useState<string | null>(initialToken && InviteToken.safeParse(initialToken).success ? initialToken : null);
  const [invite, setInvite] = useState<ValidInvite | null>(null);
  const [warning, setWarning] = useState<string | undefined>(initialToken && !token ? t.expiredNoName : undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    let live = true;
    void api.inviteStatus(token).then((r) => {
      if (!live) return;
      if (r.ok && r.data.status === 'valid') {
        setInvite(r.data);
        setWarning(undefined);
      } else {
        setInvite(null);
        setWarning(r.ok ? t.expiredNoName : strings.onboarding.saveFailed);
      }
    });
    return () => {
      live = false;
    };
  }, [api, token]);

  function typed(next: string) {
    setDigits(next);
    setToken(null);
    setInvite(null);
    // Spec 086 looks codes up; with no lookup yet a full code can't be found.
    setWarning(next.length === 6 ? t.notFound : undefined);
  }

  function pasted(text: string): boolean {
    const found = tokenFromLink(text);
    if (!found) return false;
    setDigits('');
    setToken(found);
    return true;
  }

  async function join() {
    if (!token || !invite) return;
    setBusy(true);
    const error = await onJoin(token, invite);
    setBusy(false);
    if (error) setWarning(error);
  }

  const members = invite?.members ?? [];
  return (
    <OnboardingFrame
      position={position}
      noOverline
      onBack={onBack}
      title={t.title}
      lead={t.lead}
      main={{ label: invite ? t.join(invite.family_name) : t.title, onPress: () => void join(), busy, inactive: !invite }}
      note={invite ? undefined : t.noCode}
    >
      <CodeInput label={t.codeLabel} value={digits} onChange={typed} onPaste={pasted} digitLabel={t.digit} hint={t.hint} warning={warning} />
      {invite ? (
        <View className="gap-12 rounded-2xl bg-surface-soft p-18" aria-live="polite">
          <Tag label={`✓ ${t.found}`} tone="sage" />
          <View className="gap-2">
            <Text size={22} weight="900">
              {invite.member_name ? t.joinAs(invite.member_name) : invite.family_name}
            </Text>
            <Text size={14} weight="700" color="ink-muted">
              {t.invitedBy(invite.inviter_name, members.length)}
            </Text>
          </View>
          {members.length ? (
            <View className="flex-row items-center gap-10">
              <AvatarStack
                members={members.map((m) => ({ initial: m.name.slice(0, 1).toUpperCase(), color: m.color }))}
                moreLabel={(n) => `+${n}`}
                label={t.names(members.map((m) => firstName(m.name)))}
              />
              <Text size={14} weight="700" className="flex-1">
                {t.names(members.map((m) => firstName(m.name)))}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </OnboardingFrame>
  );
}
