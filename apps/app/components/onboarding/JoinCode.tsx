import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AvatarStack, CodeInput, Tag, Text, useLayoutTier } from '@cocon/ui';
import { InviteToken, type InviteStatus } from '@cocon/schemas';
import { firstName, tokenFromLink } from '../../lib/onboarding';
import type { FamilyApi } from '../../lib/family';
import { strings } from '../../strings';
import { OnboardingFrame } from './OnboardingFrame';

const t = strings.onboarding.join;

type ValidInvite = Extract<InviteStatus, { status: 'valid' }>;
export type LookupResult = 'found' | 'not_found' | 'expired' | 'rate_limited';

export interface JoinCodeProps {
  /** From an invite link (US3): the card shows straight away. */
  initialToken: string | null;
  position: { n: number; of: number } | null;
  api: Pick<FamilyApi, 'inviteStatus' | 'lookupInvite'>;
  onBack: () => void;
  /** Each answer, for `invite_lookup` (spec 086 Tracking). */
  onLookup?: (result: LookupResult, via: 'code' | 'link') => void;
  /** "Join the {family} Cocon": joins with this token. Returns an error message to show, or null. */
  onJoin: (token: string, invite: ValidInvite) => Promise<string | null>;
}

/**
 * OC-Onboarding-JoinCode (spec 084 US2, US3; spec 086 US2, US3): six code boxes, or a pasted link;
 * once the invite is found, its card (family, who invited you, who's in) and "Join the {family}
 * Cocon". A full code is looked up at once (rate-limited per account in the database).
 */
export function JoinCode({ initialToken, position, api, onBack, onLookup, onJoin }: JoinCodeProps) {
  const [digits, setDigits] = useState('');
  const [link, setLink] = useState<string | null>(initialToken && InviteToken.safeParse(initialToken).success ? initialToken : null);
  const [found, setFound] = useState<{ token: string; invite: ValidInvite } | null>(null);
  const [warning, setWarning] = useState<string | undefined>(initialToken && !link ? t.expiredNoName : undefined);
  const [busy, setBusy] = useState(false);
  // Only the latest lookup counts when digits change while one is on its way.
  const asked = useRef(0);
  const report = useRef(onLookup);
  useEffect(() => {
    report.current = onLookup;
  });

  // A link that isn't the right shape reads like an old one (spec 086 Tracking: still a lookup).
  useEffect(() => {
    if (initialToken && !InviteToken.safeParse(initialToken).success) report.current?.('expired', 'link');
  }, [initialToken]);

  useEffect(() => {
    if (!link) return;
    let live = true;
    void api.inviteStatus(link).then((r) => {
      if (!live) return;
      if (r.ok && r.data.status === 'valid') {
        setFound({ token: link, invite: r.data });
        setWarning(undefined);
      } else {
        setFound(null);
        setWarning(r.ok ? t.expiredNoName : strings.onboarding.saveFailed);
      }
      if (r.ok) report.current?.(r.data.status === 'valid' ? 'found' : 'expired', 'link');
    });
    return () => {
      live = false;
    };
  }, [api, link]);

  async function lookUp(code: string) {
    const n = ++asked.current;
    const r = await api.lookupInvite(code);
    if (n !== asked.current) return;
    if (!r.ok) return setWarning(strings.onboarding.saveFailed);
    report.current?.(r.data.status, 'code');
    if (r.data.status === 'found') {
      const { token, family_name, inviter_name, member_name, members } = r.data;
      setFound({ token, invite: { status: 'valid', family_name, inviter_name, members, ...(member_name === undefined ? {} : { member_name }) } });
      setWarning(undefined);
      return;
    }
    setWarning(
      r.data.status === 'rate_limited' ? t.rateLimited : r.data.status === 'expired' ? (r.data.inviter_name ? t.expired(firstName(r.data.inviter_name)) : t.expiredNoName) : t.notFound,
    );
  }

  function typed(next: string) {
    setDigits(next);
    setLink(null);
    setFound(null);
    setWarning(undefined);
    asked.current++;
    if (next.length === 6) void lookUp(next);
  }

  function pasted(text: string): boolean {
    const token = tokenFromLink(text);
    if (!token) return false;
    setDigits('');
    setLink(token);
    return true;
  }

  async function join() {
    if (!found) return;
    setBusy(true);
    const error = await onJoin(found.token, found.invite);
    setBusy(false);
    if (error) setWarning(error);
  }

  const { tier } = useLayoutTier();
  const invite = found?.invite ?? null;
  const members = invite?.members ?? [];
  return (
    <OnboardingFrame
      position={position}
      // The phone shows only the bar; from 600 "Step 1 of 4" is drawn (OC-Onboarding-Medium/Wide-JoinCode).
      noOverline={tier === 'compact'}
      onBack={onBack}
      title={t.title}
      lead={t.lead}
      main={{ label: invite ? t.join(invite.family_name) : t.title, onPress: () => void join(), busy, inactive: !invite }}
      note={invite ? undefined : t.noCode}
    >
      <CodeInput label={t.codeLabel} value={digits} onChange={typed} onPaste={pasted} digitLabel={t.digit} hint={t.hint} warning={warning} tall={tier !== 'compact'} />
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
