import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { PUBLIC_ABOUT_MAX, PUBLIC_MIN, PUBLIC_NAME_MAX, type ListType, type PublicListType, type Tracker } from '@cocon/schemas';
import { publicRefusal, refusedWords } from '@cocon/data';
import { BottomSheet, Button, Callout, Card, Dialog, Link, LinkField, ListRow, SegmentedControl, SettingRow, ShareTile, Text, TextField } from '@cocon/ui';
import { strings } from '../../strings';
import { endsText, expiresAtFor } from '../../lib/grocery-share';
import { listShareUrl, openedText } from '../../lib/list-share';
import { useToast } from '../../lib/toast';
import { DurationPills } from '../shared/DurationPills';
import { useShareLink, type ShareLinkApi, type ShareLinkKind } from '../shared/use-share-link';

const g = strings.groceryShare;
const s = strings.listShare;
const p = strings.lists.publicList;

/** What the choice "Public in Our Cocon" needs; null for the kinds shared by link only (FR-002). */
export interface SharePublic {
  type: PublicListType;
  on: boolean;
  /** "Shown as" and "A line about it", as saved, or the cocon's name to start with. */
  name: string;
  about: string;
  /** How many families follow it, and whether it has enough in it to be found; undefined until known. */
  followers: { follows: number; listed: boolean } | undefined;
  /** New recipes join it by themselves (spec 114). */
  autoAdd: boolean;
  onChange: (change: { public: false } | { public: true; name: string; about: string }) => Promise<void>;
  /** Its link was stopped, which made it private too (FR-004). */
  onStopped: () => void;
}

export interface ShareListSheetProps {
  name: string;
  type: ListType;
  /** A wish list in gift list mode (spec 113): off, its link is view only. */
  giftMode?: boolean;
  publicList: SharePublic | null;
  api: ShareLinkApi;
  /** The list as plain text (spec 106 FR-008), null when there's nothing in it. */
  listText: string | null;
  tracker: Tracker;
  use24h: boolean;
  online: boolean;
  onClose: () => void;
}

/**
 * Share a list (spec 115 FR-001; design/ui/OC-RecipeLists.md › Share sheet): who can see it, the link,
 * how long it works, ways to send it. Opening it makes no link; the first action that needs one does.
 */
export function ShareListSheet({ name, type, giftMode = true, publicList, api, listText, tracker, use24h, online, onClose }: ShareListSheetProps) {
  const gifts = type === 'gift' && giftMode;
  // Gift lists (108) start with "I'm getting this" on; every other link starts on Just look (117).
  const defaultAccess = gifts ? 'tick' : 'look';
  const kind = useMemo<ShareLinkKind>(
    () => ({
      defaultDuration: 'none',
      defaultAccess,
      url: listShareUrl,
      textCopied: s.textCopied,
      nothingToCopy: s.nothingToCopy,
      refusal: (error) => ((error as { message?: unknown } | null)?.message === 'access_not_allowed' ? s.wasPublic : undefined),
      track: {
        created: (duration, access, presentation) => tracker.track('list_share_created', { type, duration, access, presentation }),
        changed: (options) => tracker.track('list_share_changed', { type, ...options }),
        stopped: (hours) => tracker.track('list_share_stopped', { type, hours_active: hours }),
        textCopied: () => undefined,
      },
    }),
    [type, defaultAccess, tracker],
  );
  const { link, url, busy, duration, access, copied, reload, copyLink, send, copyText, change, stop } = useShareLink(kind, api, listText);
  const toast = useToast();
  const [showTimes, setShowTimes] = useState(false);
  const [asking, setAsking] = useState<'private' | 'stop' | null>(null);
  // The choice as tapped, while it's being saved.
  const [saving, setSaving] = useState<boolean | null>(null);
  const [editing, setEditing] = useState(false);
  const [refused, setRefused] = useState<{ words: string | null; name: string; about: string } | null>(null);

  const isPublic = publicList?.on ?? false;
  const chosen = saving ?? isPublic;
  // FR-001: Notes and wish lists shared by link only.
  const canChoose = (type === 'classic' || (type === 'gift' && !gifts)) && !chosen;
  const off = busy || !online || saving !== null;
  const shown = refused ?? { name: publicList?.name ?? '', about: publicList?.about ?? '' };

  /** Public with this name and line. True once saved; the choice goes back otherwise. */
  const makePublic = async (as: { name: string; about: string }): Promise<boolean> => {
    if (!publicList) return false;
    setSaving(true);
    setRefused(null);
    try {
      await publicList.onChange({ public: true, ...as });
      // Being public made its link, or took the editing and the end off the one it had.
      if (!isPublic) reload();
      return true;
    } catch (error) {
      const why = publicRefusal(error);
      // The words to change may be the cocon's own name, so Shown as stays at hand.
      if (why === 'blocked_words') setRefused({ words: refusedWords(error), ...as });
      else toast.show({ text: why === 'too_many_public' ? p.tooMany : why === 'list_blocked' ? p.blocked : p.failed, tone: 'warn' });
      return false;
    } finally {
      setSaving(null);
    }
  };
  const makePrivate = async () => {
    setAsking(null);
    if (!publicList) return;
    setSaving(false);
    setRefused(null);
    try {
      await publicList.onChange({ public: false });
      setEditing(false);
    } catch {
      toast.show({ text: p.privateFailed, tone: 'warn' });
    } finally {
      setSaving(null);
    }
  };
  const follows = publicList?.followers?.follows ?? null;
  const followed = isPublic && follows !== 0;
  const pickLink = () => {
    if (!isPublic) return setRefused(null);
    if (followed) setAsking('private');
    else void makePrivate();
  };

  const until = link ? link.expires_at : (expiresAtFor(duration)?.toISOString() ?? null);
  const works = endsText(until, { endsToday: g.endsToday, endsOn: g.endsOn }, use24h) ?? s.works;
  const opened = link?.opened ? openedText(link.opened) : null;

  return (
    <>
      <BottomSheet visible title={s.title(name)} closeLabel={g.close} onClose={onClose} closeButton>
        {publicList ? (
          <View role="radiogroup" aria-label={p.who} className="overflow-hidden rounded-xl bg-surface-card">
            <ListRow title={p.link} sub={p.linkHint} leading={{ kind: 'icon', icon: 'link' }} trailing={{ kind: 'radio', checked: !chosen }} option disabled={off} onPress={pickLink} />
            <ListRow
              title={p.public}
              sub={p.publicHint}
              leading={{ kind: 'icon', icon: 'people' }}
              trailing={{ kind: 'radio', checked: chosen }}
              option
              disabled={off}
              onPress={() => {
                if (!isPublic) void makePublic({ name: publicList.name, about: publicList.about });
              }}
              last
            />
          </View>
        ) : (
          <Callout variant="info" icon="view-only" text={p.linkOnly} />
        )}

        {canChoose ? (
          <View className="gap-6">
            <Text size={15} weight="900" aria-hidden>
              {s.whatTheyCanDo}
            </Text>
            <SegmentedControl
              label={s.whatTheyCanDo}
              segments={[
                { key: 'look', label: s.justLook },
                { key: 'edit', label: s.edit },
              ]}
              // A link from before Edit only ticks (FR-002): neither, until one is picked.
              value={access === 'tick' ? null : access}
              disabled={off}
              onChange={(next) => {
                if (next !== access) void change({ access: next });
              }}
            />
            {access === 'tick' ? <Note>{s.tickOnly}</Note> : null}
          </View>
        ) : null}

        {refused ? (
          <Text size={14} weight="700" color="warn" role="alert">
            {p.otherWords(refused.words)}
          </Text>
        ) : null}
        {publicList && (isPublic || refused) ? (
          editing ? (
            <ShownAsForm
              key={`${shown.name}|${shown.about}`}
              name={shown.name}
              about={shown.about}
              disabled={off}
              onSave={(as) => {
                void makePublic(as).then((ok) => {
                  if (ok) setEditing(false);
                });
              }}
            />
          ) : (
            <View className="gap-4">
              <View className="flex-row flex-wrap items-center gap-x-8">
                <Text size={15} className="shrink">
                  {`${p.shownAs} `}
                  <Text size={15} weight="900">
                    {shown.name}
                  </Text>
                </Text>
                <Link label={p.change} underline disabled={off} onPress={() => setEditing(true)} />
              </View>
              {isPublic && publicList.followers && !publicList.followers.listed ? <Note>{p.from[publicList.type](PUBLIC_MIN[publicList.type])}</Note> : null}
              {isPublic && type === 'gift' ? <Note>{p.wishNote}</Note> : null}
              {isPublic && publicList.autoAdd ? <Note>{p.autoAdd}</Note> : null}
            </View>
          )
        ) : null}

        {gifts ? (
          <Card className="gap-0 px-16 py-4">
            <SettingRow label={s.giftCanEdit} hint={s.giftCanEditHint} value={access !== 'look'} disabled={busy || !online} onValueChange={(on) => void change({ access: on ? 'tick' : 'look' })} last />
          </Card>
        ) : null}

        <View className="gap-6">
          <LinkField label={g.linkLabel} value={url ?? (busy ? g.creating : s.noLink)} actionLabel={copied ? g.copied : g.copy} actionDisabled={busy || (!link && !online)} onAction={() => void copyLink()} />
          {isPublic ? null : (
            <View className="flex-row flex-wrap items-center gap-x-8">
              <Text size={14} color="ink-muted" className="shrink">
                {works}
              </Text>
              <Link label={s.change} size={14} underline disabled={busy || !online} aria-expanded={showTimes} onPress={() => setShowTimes((on) => !on)} />
            </View>
          )}
          {showTimes && !isPublic ? <DurationPills value={duration} disabled={busy || !online} onChange={(d) => void change({ duration: d })} /> : null}
          {opened ? <Note>{opened.charAt(0).toUpperCase() + opened.slice(1)}</Note> : null}
        </View>

        <View className="flex-row gap-10">
          <ShareTile label={g.message} icon="message" tone="honey" disabled={off} onPress={() => void send()} />
          <ShareTile label={g.email} icon="mail" disabled={off} onPress={() => void send()} />
          <ShareTile label={g.more} icon="more" disabled={off} onPress={() => void send()} />
        </View>

        <View className="flex-row flex-wrap items-center justify-center gap-x-24">
          <Link label={g.copyText} underline onPress={() => void copyText()} />
          {link ? <Link label={s.stop} tone="warn" underline disabled={off} onPress={() => setAsking('stop')} /> : null}
        </View>
      </BottomSheet>
      <Dialog
        visible={asking === 'private'}
        icon="people"
        title={p.privateTitle}
        body={p.followersKeep(follows)}
        confirmLabel={p.privateConfirm}
        onConfirm={() => void makePrivate()}
        cancelLabel={p.privateKeep}
        onCancel={() => setAsking(null)}
      />
      <Dialog
        visible={asking === 'stop'}
        icon="view-only"
        title={g.stopTitle}
        body={followed ? `${g.stopBody} ${p.followersKeep(follows)}` : g.stopBody}
        confirmLabel={g.stopConfirm}
        onConfirm={() => {
          setAsking(null);
          // A public list is private with its link (`stop_list_share`).
          void stop().then((ok) => {
            if (ok && isPublic) publicList?.onStopped();
          });
        }}
        cancelLabel={g.stopKeep}
        onCancel={() => setAsking(null)}
      />
    </>
  );
}

function Note({ children }: { children: string }) {
  return (
    <Text size={14} color="ink-muted">
      {children}
    </Text>
  );
}

/** "Shown as" and "A line about it" (FR-003), saved together. */
function ShownAsForm({ name: savedName, about: savedAbout, disabled, onSave }: { name: string; about: string; disabled: boolean; onSave: (as: { name: string; about: string }) => void }) {
  const [name, setName] = useState(savedName);
  const [about, setAbout] = useState(savedAbout);
  const save = () => {
    if (name.trim()) onSave({ name: name.trim(), about: about.trim() });
  };
  return (
    <View className="gap-14">
      <TextField label={p.shownAs} value={name} onChangeText={setName} maxLength={PUBLIC_NAME_MAX} returnKeyType="done" editable={!disabled} />
      <TextField label={p.about} optionalLabel={p.optional} value={about} onChangeText={setAbout} onSubmitEditing={save} maxLength={PUBLIC_ABOUT_MAX} returnKeyType="done" editable={!disabled} />
      <Button label={p.save} variant="soft" block disabled={disabled || !name.trim()} onPress={save} />
    </View>
  );
}
