import { useState } from 'react';
import { View } from 'react-native';
import { Avatar, BottomSheet, ColorSwatch, Dialog, ListGroup, ListRow, SheetFooter, Text, TextField } from '@cocon/ui';
import { DisplayName, memberInitials, nextOwner, type MemberColor, type Tracker } from '@cocon/schemas';
import { strings } from '../../strings';
import { useToast } from '../../lib/toast';
import type { FamilyApi } from '../../lib/family';
import type { Family, Member } from '../../lib/session';
import { SettingsFlow, SettingsGroup, SettingsPage } from './SettingsPage';
import { swatches } from './swatches';

const a = strings.settings.account;
const f = strings.settings.family;

export interface AccountSettingsProps {
  me: Member;
  family: Family;
  members: Member[];
  api: Pick<FamilyApi, 'setDisplayName' | 'setMemberColor' | 'deleteFamily' | 'deleteMyAccount'>;
  tracker: Tracker;
  /** Reload the family after a change. */
  onChanged: () => void | Promise<void>;
  onSignOut: () => void | Promise<void>;
  /** Offline (spec 004): everything stays readable, changes are disabled. Sign out still works. */
  readOnly?: boolean;
  /**
   * Spec 095 FR-017: the person pays for an App Store subscription, which deleting the account
   * doesn't stop: the dialog says so, with "Manage subscription" (Apple's page).
   */
  onManageSubscription?: () => void;
}

type Confirm = 'deleteFamily' | 'deleteAccount' | null;

/**
 * Menu › Your account (`/settings/account`, spec 100 FR-003; OC-SettingsAccount): my name, my
 * color, sign out and the deletions. Moved from Family as they were (specs 003, 029, 033, 092).
 */
export function AccountSettings({ me, family, members, api, tracker, onChanged, onSignOut, readOnly = false, onManageSubscription }: AccountSettingsProps) {
  const isOwner = me.role === 'owner';
  // Spec 092: who takes over if the owner deletes their account (none: the Cocon goes with them).
  const heir = isOwner ? nextOwner(members, me) : null;
  const initials = memberInitials(members);
  const toast = useToast();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [editingName, setEditingName] = useState<string | null>(null);
  const [nameWarning, setNameWarning] = useState<string | undefined>();
  const [savingName, setSavingName] = useState(false);

  async function setColor(color: MemberColor) {
    if (color === me.color) return;
    const result = await api.setMemberColor(me.id, color);
    if (!result.ok) return toast.show({ text: result.error === 'color_taken' ? f.colorTaken : f.actionFailed, tone: 'warn' });
    tracker.track('member_color_changed', { color });
    await onChanged();
  }

  async function saveName() {
    const name = DisplayName.safeParse(editingName ?? '');
    if (!name.success) return setNameWarning(strings.welcome.yourNameMissing);
    setSavingName(true);
    const result = await api.setDisplayName(name.data);
    setSavingName(false);
    if (!result.ok) return toast.show({ text: a.failed, tone: 'warn' });
    setEditingName(null);
    await onChanged();
  }

  function confirmed() {
    const kind = confirm;
    setConfirm(null);
    if (kind === 'deleteFamily')
      return void (async () => {
        const result = await api.deleteFamily();
        if (!result.ok) return toast.show({ text: a.failed, tone: 'warn' });
        tracker.track('family_deleted', { member_count: result.data });
        await onChanged();
      })();
    if (kind === 'deleteAccount')
      return void (async () => {
        const result = await api.deleteMyAccount();
        if (!result.ok) return toast.show({ text: a.failed, tone: 'warn' });
        tracker.track('account_deleted', { was_owner: isOwner, family_deleted: isOwner && heir === null });
        await onSignOut();
      })();
  }

  const dialog =
    confirm === 'deleteFamily'
      ? { icon: 'trash' as const, title: a.deleteFamilyTitle(family.name), body: a.deleteFamilyBody(members.length), confirmLabel: a.deleteFamilyConfirm, cancelLabel: a.keep }
      : confirm === 'deleteAccount'
        ? {
            icon: 'trash' as const,
            title: isOwner && !heir ? a.deleteAccountLastTitle : a.deleteAccountTitle,
            body: [!isOwner ? a.deleteAccountBody : heir ? a.deleteAccountOwnerBody(heir.display_name) : a.deleteAccountLastBody, onManageSubscription ? a.deleteAccountSubscription : null]
              .filter(Boolean)
              .join('\n\n'),
            confirmLabel: a.deleteAccountConfirm,
            cancelLabel: a.keep,
            ...(onManageSubscription ? { secondaryLabel: a.manageSubscription, onSecondary: onManageSubscription } : {}),
          }
        : null;

  return (
    <>
      <View className="flex-row items-center gap-14">
        <Avatar initial={initials.get(me.id) ?? '?'} color={me.color} size="header" />
        <View className="shrink gap-2">
          <Text size={22} weight="900" fit="wrap">
            {me.display_name}
          </Text>
          <Text size={14} weight="700" color="ink-muted">
            {isOwner ? a.ownerRole : a.editorRole}
          </Text>
        </View>
      </View>

      <SettingsFlow>
        <SettingsGroup title={a.aboutYou}>
          <ListGroup>
            <ListRow
              title={a.yourName}
              sub={a.yourNameHint}
              trailing={readOnly ? { kind: 'value', text: me.display_name } : { kind: 'chevron', text: me.display_name }}
              onPress={
                readOnly
                  ? undefined
                  : () => {
                      setNameWarning(undefined);
                      setEditingName(me.display_name);
                    }
              }
              last
            />
          </ListGroup>
        </SettingsGroup>

        <SettingsGroup title={a.yourColor} hint={a.yourColorHint}>
          <ColorSwatch label={a.yourColor} options={swatches(members, initials, me, me.color, true)} disabled={readOnly} onSelect={(c) => void setColor(c)} />
        </SettingsGroup>

        <SettingsGroup hint={isOwner ? a.deleteFamilyHint : undefined}>
          <ListGroup>
            <ListRow
              title={a.signOut}
              onPress={() => {
                tracker.track('signed_out', {});
                void onSignOut();
              }}
            />
            <ListRow title={a.deleteAccount} danger disabled={readOnly} onPress={() => setConfirm('deleteAccount')} last={!isOwner} />
            {/* Spec 092: only the owner deletes the family. */}
            {isOwner ? <ListRow title={a.deleteFamily} danger disabled={readOnly} onPress={() => setConfirm('deleteFamily')} last /> : null}
          </ListGroup>
        </SettingsGroup>
      </SettingsFlow>

      <BottomSheet
        visible={editingName !== null}
        onClose={() => setEditingName(null)}
        title={a.yourName}
        closeLabel={a.nameCancel}
        dirty={editingName !== null && editingName !== me.display_name}
        footer={
          <SheetFooter
            cancel={{ label: a.nameCancel, onPress: () => setEditingName(null) }}
            primary={{ label: a.nameSave, busy: savingName, busyLabel: a.nameSaving, onPress: () => void saveName() }}
          />
        }
      >
        <TextField
          label={a.yourName}
          hint={strings.welcome.yourNameHint}
          warning={nameWarning}
          value={editingName ?? ''}
          maxLength={40}
          onChangeText={(v) => {
            setEditingName(v);
            setNameWarning(undefined);
          }}
        />
      </BottomSheet>

      {dialog ? <Dialog visible {...dialog} onConfirm={confirmed} onCancel={() => setConfirm(null)} /> : null}
    </>
  );
}

/** Menu › Your account, as a page. */
export function AccountPage({ onBack, ...props }: AccountSettingsProps & { onBack: () => void }) {
  return (
    <SettingsPage title={a.heading} scope="you" onBack={onBack} tracker={props.tracker}>
      <AccountSettings {...props} />
    </SettingsPage>
  );
}
