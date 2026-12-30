import { useState } from 'react';
import { View } from 'react-native';
import { GIFT_NOTE_MAX, GiftName, listTags, parsePrice, shopUrl, type LinkAccess, type SharedGift, type SharedGiftListResponse, type SharedListEdit } from '@cocon/schemas';
import { Button, Dialog, FormBar, FormScreen, Link, TextField } from '@cocon/ui';
import { deviceCurrency } from '../../lib/gifts';
import type { SharedEditResult } from '../../lib/shared-list';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { offeredTags, PriceFields, priceText, TagsField, withTyped } from '../lists/GiftFields';
import { editRefusal, EditNotice } from './EditNotice';

const f = strings.lists.gifts.form;

export interface SharedItemFormProps {
  /** The item tapped; null to add one. */
  gift: SharedGift | null;
  list: Pick<SharedGiftListResponse, 'gifts'>;
  /** What the link allows now; null once it stopped. */
  access: LinkAccess | null;
  onEdit: (edit: SharedListEdit) => Promise<SharedEditResult>;
  copy: (text: string) => Promise<unknown>;
  openUrl: (url: string) => unknown;
  onClose: () => void;
}

/**
 * A guest adds or changes an item of a shared wish list (spec 117 FR-004): name, price, shop link,
 * note and tags, and Delete with Undo. No photo, and nothing is filled in from the link.
 */
export function SharedItemForm({ gift, list, access, onEdit, copy, openUrl, onClose }: SharedItemFormProps) {
  const toast = useToast();
  const [name, setName] = useState(gift?.name ?? '');
  const [price, setPrice] = useState(priceText(gift?.price_cents ?? null, gift?.currency ?? null));
  const [currency, setCurrency] = useState<string | null>(gift?.currency ?? null);
  const shownCurrency = currency ?? deviceCurrency();
  const [link, setLink] = useState(gift?.shop_url ?? '');
  const [note, setNote] = useState(gift?.note ?? '');
  const [tags, setTags] = useState<readonly string[]>(gift?.tags ?? []);
  const [newTag, setNewTag] = useState('');
  const offered = offeredTags(listTags(list.gifts), gift?.tags ?? [], tags);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [asking, setAsking] = useState(false);
  // It was deleted meanwhile, so it can't be saved over.
  const [gone, setGone] = useState(false);

  const nameOk = GiftName.safeParse(name).success;
  const priceCents = parsePrice(price, currency);
  const url = shopUrl(link);
  const linkOk = !link.trim() || url !== null;
  const dirty =
    name !== (gift?.name ?? '') ||
    price !== priceText(gift?.price_cents ?? null, gift?.currency ?? null) ||
    currency !== (gift?.currency ?? null) ||
    link !== (gift?.shop_url ?? '') ||
    note !== (gift?.note ?? '') ||
    newTag.trim() !== '' ||
    tags.join('\n') !== (gift?.tags ?? []).join('\n');
  const why = access === null ? 'not_shared' : access !== 'edit' ? 'read_only' : gone ? 'gone' : null;

  /** True once saved. "View only" and "no longer shared" show over the fields, the rest in a toast. */
  const send = async (change: SharedListEdit): Promise<boolean> => {
    const result = await onEdit(change);
    if (result === 'ok') return true;
    if (result === 'gone') setGone(true);
    else if (result !== 'read_only' && result !== 'not_shared') toast.show({ text: result === 'too_long' ? strings.sharedList.itemTooLong : editRefusal(result), tone: 'warn' });
    return false;
  };
  const save = async () => {
    setTried(true);
    if (!nameOk || priceCents === 'invalid' || !linkOk || busy) return;
    if (gift && !dirty) return onClose();
    setBusy('save');
    const item = { name: name.trim(), price_cents: priceCents, currency: priceCents === null ? null : shownCurrency, shop_url: url, note, tags: withTyped(tags, newTag, offered) };
    const saved = await send(gift ? { op: 'item_edit', gift: gift.id, item } : { op: 'item_add', item });
    setBusy(null);
    if (saved) onClose();
  };
  const remove = async () => {
    if (!gift || busy) return;
    setBusy('delete');
    const deleted = await send({ op: 'item_delete', gift: gift.id });
    setBusy(null);
    if (!deleted) return;
    onClose();
    toast.show({
      text: f.deleted,
      undoFailed: f.undoFailed,
      onUndo: async () => {
        if ((await onEdit({ op: 'item_restore', gift: gift.id })) !== 'ok') throw new Error('Not restored');
      },
    });
  };
  const cancel = () => (dirty ? setAsking(true) : onClose());
  const typed = [name, [price.trim(), price.trim() ? shownCurrency : ''].join(' '), link, note, withTyped(tags, newTag, offered).join(', ')].map((x) => x.trim()).filter(Boolean).join('\n');

  return (
    <>
      <FormScreen
        card
        onDismiss={cancel}
        bar={
          <FormBar
            cancelLabel={f.cancel}
            onCancel={cancel}
            title={gift ? f.editTitle : f.addTitle}
            saveLabel={f.save}
            onSave={() => void save()}
            saveDisabled={why !== null || busy === 'delete'}
            saving={busy === 'save'}
            savingLabel={f.saving}
          />
        }
      >
        {why ? <EditNotice why={why} text={typed} copy={copy} /> : null}
        <TextField label={f.name} value={name} onChangeText={setName} maxLength={120} warning={tried && !nameOk ? f.nameRequired : undefined} />
        <PriceFields price={price} onPrice={setPrice} invalid={priceCents === 'invalid'} currency={shownCurrency} onCurrency={setCurrency} />
        <View>
          <TextField
            label={f.link}
            placeholder={f.linkPlaceholder}
            value={link}
            onChangeText={setLink}
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            warning={tried && !linkOk ? f.notLink : undefined}
          />
          {url ? <Link label={f.openLink} icon="external" className="-mt-4 self-start" onPress={() => void openUrl(url)} /> : null}
        </View>
        <TagsField tags={tags} onTags={setTags} newTag={newTag} onNewTag={setNewTag} offered={offered} />
        <TextField label={f.notePlain} value={note} onChangeText={setNote} multiline tall maxLength={GIFT_NOTE_MAX} />
        {gift ? (
          <View className="pt-6">
            <Button label={f.delete} variant="danger-outline" icon="trash" block busy={busy === 'delete'} onPress={() => void remove()} disabled={why !== null || busy === 'save'} />
          </View>
        ) : null}
      </FormScreen>
      <Dialog
        visible={asking}
        title={f.discardTitle}
        body={f.discardBody}
        confirmLabel={f.discard}
        onConfirm={() => {
          setAsking(false);
          onClose();
        }}
        cancelLabel={f.keepEditing}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
