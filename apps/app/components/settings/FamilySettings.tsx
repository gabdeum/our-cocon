import { useState } from 'react';
import { View } from 'react-native';
import { BottomSheet, Button, ColorSwatch, Dialog, Lead, Link, ListGroup, ListRow, PushedScreen, SheetFooter, Text, TextField, type SwatchOption } from '@cocon/ui';
import { DisplayName, FamilyName, MEMBER_COLORS, isFounder, memberInitials, memberKind, nextMemberColor, nextOwner, type InviteLink, type MemberColor, type Tracker } from '@cocon/schemas';
import { strings } from '../../strings';
import { useToast } from '../../lib/toast';
import type { FamilyApi } from '../../lib/family';
import type { AccountMember, Family, Member } from '../../lib/session';
import { copyInvite, shareInvite, type ShareDeps } from '../../lib/invite';
import { systemShare } from '../../lib/system-share';
import { InviteCard } from '../onboarding/InviteCard';
import { OfflineBanner } from '../sync/OfflineBanner';

const f = strings.settings.family;
const a = strings.settings.account;

export interface FamilySettingsProps {
  me: Member;
  family: Family;
  members: Member[];
  api: Omit<FamilyApi, 'createFamily' | 'inviteStatus' | 'acceptInvite'>;
  tracker: Tracker;
  /** Reload the family after a change. */
  onChanged: () => void | Promise<void>;
  onSignOut: () => void | Promise<void>;
  shareDeps?: ShareDeps;
  /** Offline (spec 004): everything stays readable, changes are disabled. Sign out still works. */
  readOnly?: boolean;
  /**
   * Spec 095 FR-017: the person pays for an App Store subscription, which deleting the account
   * doesn't stop: the dialog says so, with "Manage subscription" (Apple's page).
   */
  onManageSubscription?: () => void;
}

type Confirm =
  | { kind: 'remove' | 'owner'; member: AccountMember }
  | { kind: 'removeManaged'; member: Member; upcoming: number }
  | { kind: 'deleteFamily' }
  | { kind: 'deleteAccount' }
  | { kind: 'leaveFounders' }
  | null;

/** Spec 086: the invite being shown (the family's, or one member's without the app); `link` once it's in. */
type InviteSheet = { member: Member | null; link: InviteLink | null; warning?: string };

/** A name being typed: a new member without the app (with their color), or a rename. */
type NameSheet = { kind: 'add'; name: string; color: MemberColor; warning?: string } | { kind: 'rename'; member: Member; name: string; warning?: string };

function isAccount(m: Member): m is AccountMember {
  return m.user_id !== null;
}

function Heading({ children }: { children: string }) {
  return (
    <Text size={18} weight="900" role="heading" aria-level={2}>
      {children}
    </Text>
  );
}

/**
 * The 8 swatches for `target` (null: someone being added): taken by anyone else, the picked one,
 * or free. The Add sheet lists free ones first (OC-SettingsFamily › Add without app).
 */
function swatches(members: readonly Member[], initials: Map<string, string>, target: Member | null, picked: MemberColor, mine: boolean, freeFirst = false): SwatchOption[] {
  const options = MEMBER_COLORS.map((color): SwatchOption => {
    const name = f.colorNames[color];
    const holder = members.find((m) => m.color === color && m.id !== target?.id);
    if (color === picked) return { color, state: 'selected', initial: target ? initials.get(target.id) : undefined, accessibilityLabel: mine ? f.swatchMine(name) : f.swatchPicked(name) };
    if (holder) return { color, state: 'taken', initial: initials.get(holder.id), accessibilityLabel: f.swatchTaken(name) };
    return { color, state: 'free', accessibilityLabel: f.swatchFree(name) };
  });
  return freeFirst ? [...options.filter((o) => o.state !== 'taken'), ...options.filter((o) => o.state === 'taken')] : options;
}

/** Menu › Family (`/settings/family`, spec 029): the page around Members, My color and Your account. */
export function FamilyPage({ onBack, ...props }: FamilySettingsProps & { onBack: () => void }) {
  return (
    <PushedScreen className="gap-18" topBar={{ back: { label: f.back, onPress: onBack }, title: f.title }}>
      <Lead>{f.lead}</Lead>
      <OfflineBanner screen="settings" tracker={props.tracker} />
      <FamilySettings {...props} />
    </PushedScreen>
  );
}

/** Members, My color and Your account (specs 003, 033 and 029; design/ui/OC-SettingsFamily.md). */
export function FamilySettings({ me, family, members, api, tracker, onChanged, onSignOut, shareDeps = systemShare, readOnly = false, onManageSubscription }: FamilySettingsProps) {
  const isOwner = me.role === 'owner';
  // Spec 092: who takes over if the owner deletes their account (none: the Cocon goes with them).
  const heir = isOwner ? nextOwner(members, me) : null;
  const initials = memberInitials(members);
  const toast = useToast();
  const [inviteSheet, setInviteSheet] = useState<InviteSheet | null>(null);
  const [stopping, setStopping] = useState(false);
  const [selected, setSelected] = useState<Member | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [editingName, setEditingName] = useState<string | null>(null);
  const [nameWarning, setNameWarning] = useState<string | undefined>();
  const [savingName, setSavingName] = useState(false);
  const [nameSheet, setNameSheet] = useState<NameSheet | null>(null);
  const [savingSheet, setSavingSheet] = useState(false);
  const [recoloring, setRecoloring] = useState<Member | null>(null);
  // 032-later L187: the owner renames the family (rename_family is owner only).
  const [familySheet, setFamilySheet] = useState<{ name: string; warning?: string } | null>(null);
  const [savingFamily, setSavingFamily] = useState(false);

  const managed = (m: Member) => memberKind(m) === 'managed';
  const roleLabel = (m: Member) => (managed(m) ? f.noAccount : m.role === 'owner' ? f.owner : f.editor);
  const subLine = (m: Member) => {
    if (!managed(m)) return f.hasApp;
    const by = members.find((x) => x.id === m.managed_by);
    return by ? f.addedBy(by.display_name) : f.addedByFormer;
  };

  /** Spec 086: the open invite (made when there's none) in a sheet: QR code, code, Copy link, Send, Stop. */
  async function invite(forMember?: Member) {
    setSelected(null);
    setInviteSheet({ member: forMember ?? null, link: null });
    const link = await api.currentInvite(forMember?.id);
    if (!link.ok) return setInviteSheet({ member: forMember ?? null, link: null, warning: link.error === 'rate_limited' ? f.inviteRateLimited : f.inviteFailed });
    setInviteSheet({ member: forMember ?? null, link: link.data });
    if (link.data.created) tracker.track('invite_created', { source: 'settings', auto_renewed: link.data.renewed });
  }

  async function sendInvite({ member, link }: InviteSheet) {
    if (!link) return;
    const outcome = await shareInvite(link.token, family.name, shareDeps, member?.display_name);
    if (outcome === 'dismissed') return;
    tracker.track('invite_shared', { method: 'share_sheet', source: 'settings' });
    if (outcome === 'copied') toast.show({ text: f.inviteCopied });
  }

  async function copyLink(link: InviteLink) {
    await copyInvite(link.token, shareDeps);
    tracker.track('invite_shared', { method: 'copy_link', source: 'settings' });
    toast.show({ text: strings.onboarding.invite.linkCopied });
  }

  /** FR-002: "Stop this invite"; its code and link fail at once. */
  async function stopInvite(member: Member | null) {
    setStopping(true);
    const stopped = await api.revokeInvite(member?.id);
    setStopping(false);
    if (!stopped.ok) return toast.show({ text: f.actionFailed, tone: 'warn' });
    setInviteSheet(null);
    toast.show({ text: f.inviteStopped });
  }

  /** Their upcoming events move to Everyone, so the dialog says how many first (032-later L78). */
  async function confirmRemoveManaged(member: Member) {
    const upcoming = await api.managedMemberUpcomingEvents(member.id);
    if (!upcoming.ok) {
      setSelected(null);
      return toast.show({ text: f.actionFailed, tone: 'warn' });
    }
    setConfirm({ kind: 'removeManaged', member, upcoming: upcoming.data });
  }

  async function run<T>(action: () => Promise<{ ok: true; data: T } | { ok: false }>, after?: (data: T) => void) {
    setConfirm(null);
    setSelected(null);
    const result = await action();
    if (!result.ok) return toast.show({ text: f.actionFailed, tone: 'warn' });
    after?.(result.data);
    await onChanged();
  }

  async function setColor(member: Member, color: MemberColor) {
    if (color === member.color) return;
    setRecoloring(null);
    const result = await api.setMemberColor(member.id, color);
    if (!result.ok) return toast.show({ text: result.error === 'color_taken' ? f.colorTaken : f.actionFailed, tone: 'warn' });
    tracker.track('member_color_changed', { color });
    await onChanged();
  }

  function startAdd() {
    setNameSheet({ kind: 'add', name: '', color: nextMemberColor(members.map((m) => m.color)) });
  }

  async function saveNameSheet() {
    if (!nameSheet) return;
    const name = DisplayName.safeParse(nameSheet.name);
    if (!name.success) return setNameSheet({ ...nameSheet, warning: f.nameMissing });
    setSavingSheet(true);
    // Past 8 members every color is taken: the database picks the next one round the palette.
    const free = !members.some((m) => nameSheet.kind === 'add' && m.color === nameSheet.color);
    const result =
      nameSheet.kind === 'add'
        ? await api.addManagedMember(name.data, free ? nameSheet.color : undefined)
        : await api.renameManagedMember(nameSheet.member.id, name.data);
    setSavingSheet(false);
    // A taken color is the field's; a failed save is a warn toast (spec 053 FR-015).
    if (!result.ok) return result.error === 'color_taken' ? setNameSheet({ ...nameSheet, warning: f.colorTaken }) : toast.show({ text: f.actionFailed, tone: 'warn' });
    if (nameSheet.kind === 'add') tracker.track('member_added_without_app', {});
    setNameSheet(null);
    await onChanged();
  }

  function confirmed() {
    if (!confirm) return;
    switch (confirm.kind) {
      case 'remove':
        return void run(() => api.removeMember(confirm.member.user_id), () => tracker.track('member_removed', {}));
      case 'removeManaged':
        return void run(() => api.removeManagedMember(confirm.member.id), () => tracker.track('member_removed', {}));
      case 'owner':
        return void run(() => api.makeOwner(confirm.member.user_id));
      case 'deleteFamily':
        return void (async () => {
          setConfirm(null);
          const result = await api.deleteFamily();
          if (!result.ok) return toast.show({ text: a.failed, tone: 'warn' });
          tracker.track('family_deleted', { member_count: result.data });
          await onChanged();
        })();
      case 'leaveFounders':
        return void run(api.leaveFoundersCircle, (days) => tracker.track('founders_left', { days_in_circle: days }));
      case 'deleteAccount':
        return void (async () => {
          setConfirm(null);
          const result = await api.deleteMyAccount();
          if (!result.ok) return toast.show({ text: a.failed, tone: 'warn' });
          tracker.track('account_deleted', { was_owner: isOwner, family_deleted: isOwner && heir === null });
          await onSignOut();
        })();
    }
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

  async function saveFamilyName() {
    if (!familySheet) return;
    const name = FamilyName.safeParse(familySheet.name);
    if (!name.success) return setFamilySheet({ ...familySheet, warning: f.familyNameMissing });
    if (name.data === family.name) return setFamilySheet(null);
    setSavingFamily(true);
    const result = await api.renameFamily(name.data);
    setSavingFamily(false);
    // Inside the sheet: a StatusBanner would be hidden behind it.
    if (!result.ok) return setFamilySheet({ ...familySheet, warning: f.actionFailed });
    setFamilySheet(null);
    await onChanged();
  }

  const dialog = (() => {
    switch (confirm?.kind) {
      case 'remove':
        return {
          icon: 'trash' as const,
          title: f.removeTitle(confirm.member.display_name),
          body: f.removeBody,
          confirmLabel: f.removeConfirm,
          cancelLabel: f.removeCancel(confirm.member.display_name),
        };
      case 'removeManaged':
        return {
          icon: 'trash' as const,
          title: confirm.upcoming > 0 ? f.removeManagedMoveTitle(confirm.member.display_name, confirm.upcoming) : f.removeManagedTitle(confirm.member.display_name),
          body: confirm.upcoming > 0 ? f.removeManagedMoveBody : f.removeManagedBody,
          confirmLabel: f.removeConfirm,
          cancelLabel: f.removeCancel(confirm.member.display_name),
        };
      case 'owner':
        return { icon: 'warning' as const, title: f.ownerTitle(confirm.member.display_name), body: f.ownerBody, confirmLabel: f.ownerConfirm, cancelLabel: f.ownerCancel };
      case 'deleteFamily':
        return { icon: 'trash' as const, title: a.deleteFamilyTitle(family.name), body: a.deleteFamilyBody(members.length), confirmLabel: a.deleteFamilyConfirm, cancelLabel: a.keep };
      case 'leaveFounders':
        return { icon: 'warning' as const, title: f.foundersLeaveTitle, body: f.foundersLeaveBody, confirmLabel: f.foundersLeaveConfirm, cancelLabel: f.foundersStay };
      case 'deleteAccount':
        return {
          icon: 'trash' as const,
          title: isOwner && !heir ? a.deleteAccountLastTitle : a.deleteAccountTitle,
          body: [!isOwner ? a.deleteAccountBody : heir ? a.deleteAccountOwnerBody(heir.display_name) : a.deleteAccountLastBody, onManageSubscription ? a.deleteAccountSubscription : null]
            .filter(Boolean)
            .join('\n\n'),
          confirmLabel: a.deleteAccountConfirm,
          cancelLabel: a.keep,
          ...(onManageSubscription ? { secondaryLabel: a.manageSubscription, onSecondary: onManageSubscription } : {}),
        };
      default:
        return null;
    }
  })();

  const nameSheetDirty = nameSheet !== null && (nameSheet.kind === 'add' ? nameSheet.name.trim() !== '' : nameSheet.name !== nameSheet.member.display_name);

  return (
    <>
      <ListGroup>
        <ListRow
          title={f.familyName}
          trailing={readOnly || !isOwner ? { kind: 'value', text: family.name } : { kind: 'chevron', text: family.name }}
          onPress={readOnly || !isOwner ? undefined : () => setFamilySheet({ name: family.name })}
          last
        />
      </ListGroup>

      <View className="gap-8">
        <Heading>{f.heading}</Heading>
        <ListGroup>
          {members.map((m, i) => {
            // Members without the app: anyone can manage them. Account members: only the owner,
            // and never their own row (edge case: hand over first).
            const manageable = !readOnly && (managed(m) || (isOwner && m.id !== me.id));
            return (
              <ListRow
                key={m.id}
                title={m.display_name}
                sub={subLine(m)}
                leading={{ kind: 'avatar', initial: initials.get(m.id) ?? '?', color: m.color }}
                trailing={{ kind: 'status', text: roleLabel(m) }}
                accessibilityLabel={f.memberLabel(m.display_name, subLine(m), roleLabel(m))}
                onPress={manageable ? () => setSelected(m) : undefined}
                last={i === members.length - 1}
              />
            );
          })}
        </ListGroup>
        <View className="flex-row gap-8">
          <Button
            label={f.invite}
            variant="dashed"
            icon="plus"
            className="flex-1"
            disabled={readOnly}
            onPress={() => void invite()}
          />
          <Button label={f.addWithoutApp} variant="dashed" icon="plus" className="flex-1" disabled={readOnly} onPress={startAdd} />
        </View>
        <Text size={14} weight="600" color="ink-muted">
          {f.withoutAppHint}
        </Text>
      </View>

      <View className="gap-8">
        <Heading>{f.myColor}</Heading>
        <Text size={14} weight="600" color="ink-muted">
          {f.myColorLead}
        </Text>
        <ColorSwatch label={f.myColor} options={swatches(members, initials, me, me.color, true)} disabled={readOnly} onSelect={(c) => void setColor(me, c)} />
      </View>

      {/* Spec 080 FR-008: founders only (build plan Q9); gone once they leave. */}
      {isFounder(family) ? (
        <View className="gap-8">
          <Heading>{f.foundersHeading}</Heading>
          <ListGroup>
            <ListRow title={f.foundersTitle} sub={f.foundersSub} leading={{ kind: 'icon', icon: 'chat' }} last />
          </ListGroup>
          <Link label={f.foundersLeave} tone="danger" disabled={readOnly} onPress={() => setConfirm({ kind: 'leaveFounders' })} />
        </View>
      ) : null}

      <View className="gap-8">
        <Heading>{a.heading}</Heading>
        <ListGroup>
          <ListRow
            title={a.yourName}
            trailing={readOnly ? { kind: 'value', text: me.display_name } : { kind: 'chevron', text: me.display_name }}
            onPress={
              readOnly
                ? undefined
                : () => {
                    setNameWarning(undefined);
                    setEditingName(me.display_name);
                  }
            }
          />
          <View role="listitem" className="justify-center px-14 py-6">
            <Link
              label={a.signOut}
              onPress={() => {
                tracker.track('signed_out', {});
                void onSignOut();
              }}
            />
          </View>
        </ListGroup>
        {/* Spec 092: the owner keeps Delete family, above Delete my account (everyone's, last). */}
        {isOwner ? <Link label={a.deleteFamily} tone="danger" disabled={readOnly} onPress={() => setConfirm({ kind: 'deleteFamily' })} /> : null}
        <Link label={a.deleteAccount} tone="danger" disabled={readOnly} onPress={() => setConfirm({ kind: 'deleteAccount' })} />
      </View>

      <BottomSheet visible={selected !== null} onClose={() => setSelected(null)} title={selected?.display_name ?? ''} closeLabel={f.close}>
        {selected && managed(selected) ? (
          <View className="gap-10">
            <Button label={f.rename} variant="outline" block onPress={() => (setSelected(null), setNameSheet({ kind: 'rename', member: selected, name: selected.display_name }))} />
            <Button label={f.changeColor} variant="outline" block onPress={() => (setSelected(null), setRecoloring(selected))} />
            <Button label={f.inviteManaged(selected.display_name)} variant="outline" block onPress={() => void invite(selected)} />
            <Link label={f.removeManaged} tone="danger" onPress={() => void confirmRemoveManaged(selected)} />
          </View>
        ) : selected && isAccount(selected) ? (
          <View className="gap-10">
            <Button label={f.makeOwner} variant="outline" block onPress={() => setConfirm({ kind: 'owner', member: selected })} />
            <Link label={f.remove} tone="danger" onPress={() => setConfirm({ kind: 'remove', member: selected })} />
          </View>
        ) : null}
      </BottomSheet>

      <BottomSheet
        visible={nameSheet !== null}
        onClose={() => setNameSheet(null)}
        title={nameSheet?.kind === 'add' ? f.addTitle : f.rename}
        closeLabel={f.cancel}
        dirty={nameSheetDirty}
        footer={
          nameSheet?.kind === 'rename' ? (
            <SheetFooter
              cancel={{ label: f.cancel, onPress: () => setNameSheet(null) }}
              primary={{ label: f.save, busy: savingSheet, busyLabel: f.saving, onPress: () => void saveNameSheet() }}
            />
          ) : (
            <Button label={f.add} block busy={savingSheet} busyLabel={f.adding} onPress={() => void saveNameSheet()} />
          )
        }
      >
        {nameSheet ? (
          <View className="gap-14">
            {nameSheet.kind === 'add' ? (
              <Text size={15} weight="600" color="ink-muted">
                {f.addLead}
              </Text>
            ) : null}
            <TextField
              label={f.nameLabel}
              warning={nameSheet.warning}
              value={nameSheet.name}
              maxLength={40}
              onChangeText={(v) => setNameSheet({ ...nameSheet, name: v, warning: undefined })}
            />
            {nameSheet.kind === 'add' ? (
              <View className="gap-8">
                <Text size={15} weight="800">
                  {f.colorLabel}
                </Text>
                <ColorSwatch
                  label={f.colorLabel}
                  options={swatches(members, initials, null, nameSheet.color, false, true)}
                  onSelect={(color) => setNameSheet({ ...nameSheet, color })}
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </BottomSheet>

      <BottomSheet visible={recoloring !== null} onClose={() => setRecoloring(null)} title={f.changeColor} closeLabel={f.close}>
        {recoloring ? (
          <ColorSwatch label={f.changeColor} options={swatches(members, initials, recoloring, recoloring.color, false)} onSelect={(c) => void setColor(recoloring, c)} />
        ) : null}
      </BottomSheet>

      {inviteSheet ? (
        <BottomSheet
          visible
          onClose={() => setInviteSheet(null)}
          title={inviteSheet.member ? f.inviteManaged(inviteSheet.member.display_name) : f.invite}
          closeLabel={f.close}
          footer={
            inviteSheet.link ? (
              <View className="items-center gap-4">
                <Button label={strings.onboarding.invite.send} variant="ink" icon="share" block onPress={() => void sendInvite(inviteSheet)} />
                <Link label={f.stopInvite} tone="danger" disabled={stopping} onPress={() => void stopInvite(inviteSheet.member)} />
              </View>
            ) : undefined
          }
        >
          {inviteSheet.link ? (
            <InviteCard link={inviteSheet.link} onCopy={() => void copyLink(inviteSheet.link as InviteLink)} />
          ) : inviteSheet.warning ? (
            <Text role="alert" size={14} weight="700" color="warn">
              {inviteSheet.warning}
            </Text>
          ) : (
            <Text size={15} weight="600" color="ink-muted" aria-live="polite">
              {f.inviting}
            </Text>
          )}
        </BottomSheet>
      ) : null}

      <BottomSheet
        visible={familySheet !== null}
        onClose={() => setFamilySheet(null)}
        title={f.familyName}
        closeLabel={f.cancel}
        dirty={familySheet !== null && familySheet.name !== family.name}
        footer={
          <SheetFooter
            cancel={{ label: f.cancel, onPress: () => setFamilySheet(null) }}
            primary={{ label: f.save, busy: savingFamily, busyLabel: f.saving, onPress: () => void saveFamilyName() }}
          />
        }
      >
        <TextField
          label={f.familyName}
          hint={f.familyNameHint}
          warning={familySheet?.warning}
          value={familySheet?.name ?? ''}
          maxLength={60}
          onChangeText={(v) => setFamilySheet({ name: v })}
        />
      </BottomSheet>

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
