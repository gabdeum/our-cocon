import { View } from 'react-native';
import { Button, Callout, InviteQr, Overline, Text } from '@cocon/ui';
import type { InviteLink } from '@cocon/schemas';
import { groupCode, inviteHost, inviteUrl } from '../../lib/invite';
import { strings } from '../../strings';

const t = strings.onboarding.invite;

/**
 * The invite to hand over (OC-Onboarding-Invite, spec 086 FR-003, FR-004): a QR code of the link,
 * the 6-digit code to say out loud, how long it works, Copy link; then who joins as what. The
 * Invite step and Settings › Family's invite sheet show the same card. `wide` (the Invite step from
 * 960, spec 089): the QR on the left, the code 40/900 and the rest beside it.
 */
export function InviteCard({ link, onCopy, wide = false }: { link: InviteLink; onCopy: () => void; wide?: boolean }) {
  const copy = <Button label={t.copyLink} variant="soft" icon="link" onPress={onCopy} />;
  return (
    <View className="gap-16">
      {wide ? (
        <View className="flex-row items-center gap-24 rounded-2xl bg-surface-card p-24">
          <InviteQr value={inviteUrl(link.token)} label={t.qrLabel} size={168} />
          <View className="min-w-0 flex-1 items-start gap-6">
            <Overline>{t.sayCode}</Overline>
            <Text size={40} weight="900" tabular aria-label={t.codeLabel(link.code)}>
              {groupCode(link.code)}
            </Text>
            <Text size={13} weight="600" color="ink-muted">
              {t.worksFor(inviteHost())}
            </Text>
            <View className="mt-8">{copy}</View>
          </View>
        </View>
      ) : (
        <View className="items-center gap-14 rounded-2xl bg-surface-card p-18">
          <InviteQr value={inviteUrl(link.token)} label={t.qrLabel} />
          <Overline>{t.sayCode}</Overline>
          <Text size={32} weight="900" tabular aria-label={t.codeLabel(link.code)}>
            {groupCode(link.code)}
          </Text>
          <Text size={13} weight="600" color="ink-muted" align="center">
            {t.worksFor(inviteHost())}
          </Text>
          {/* Button keeps itself to the left (self-start); its own box is what centres it. */}
          <View>{copy}</View>
        </View>
      )}
      <Callout variant="info" text={t.fullMember} />
    </View>
  );
}
