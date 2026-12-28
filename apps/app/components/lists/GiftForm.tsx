import { useRef, useState, type ReactNode } from 'react';
import { Image, Linking, View } from 'react-native';
import { cleanTags, currencyDigits, GIFT_TAG_MAX, GIFT_TAGS_MAX, GiftName, hasTag, giftListSettings, chipInEffective, GIFT_NOTE_MAX, parsePrice, shopUrl, type GiftInput, type GiftPreview, type Tracker } from '@cocon/schemas';
import type { StoredGift, StoredList } from '@cocon/data';
import { BottomSheet, Button, Callout, Card, Dialog, FormBar, FormScreen, Link, ListGroup, ListRow, PhotoCrop, PhotoStrip, PickerField, Pill, PillRow, SettingRow, Tag, Text, TextField, type CropRect } from '@cocon/ui';
import { currencyName, deviceCurrency, giftCurrencies, type PreviewResult } from '../../lib/gifts';
import type { PickedPhoto } from '../../lib/recipe-photo';
import { useToast } from '../../lib/toast';
import { usePastedPhoto } from '../../lib/use-pasted-photo';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';

const f = strings.lists.gifts.form;
const crop = strings.recipeForm.crop;

/** The device and server work the form does, passed in so tests can stand in for it. */
export interface GiftFormIO {
  preview: (url: string) => Promise<PreviewResult>;
  /** The picked shop photo's JPEG bytes, through our server; null when it can't be had. */
  shopPhoto: (url: string) => Promise<Uint8Array | null>;
  pickPhoto: () => Promise<PickedPhoto | 'denied' | null>;
  /** The copied picture, for Paste; null when there's none, or pasting wasn't allowed. */
  pastePhoto?: () => Promise<PickedPhoto | 'unreadable' | 'blocked' | null>;
  /** Pictures pasted with the keyboard (web); returns how to stop listening. */
  onPhotoPasted?: (use: (photo: PickedPhoto) => void) => () => void;
  preparePhoto: (uri: string, rect: CropRect) => Promise<{ uri: string; bytes: Uint8Array }>;
  /** A new path in the list's folder. */
  newPath: () => string;
  upload: (path: string, bytes: Uint8Array) => Promise<boolean>;
  remove: (paths: readonly (string | null | undefined)[]) => Promise<void>;
  /** The clipboard's text, for Paste link (expo-clipboard: the screen passes it, so tests needn't). */
  paste?: () => Promise<string>;
  /** Opens the shop's page outside the app (Linking by default). */
  openUrl?: (url: string) => unknown;
}

export interface GiftFormProps {
  list: StoredList;
  /** Editing; left out to add one. */
  gift?: StoredGift;
  /** The gift's stored photo, signed. */
  photoUri?: string;
  io: GiftFormIO;
  tracker: Tracker;
  online: boolean;
  save: (input: GiftInput) => Promise<void>;
  onDelete?: () => void;
  onClose: () => void;
  /** Spec 108 FR-010: what guests did with this gift (GiftGuests), above Delete. */
  guests?: ReactNode;
  /** Spec 113: the tags the list's items have, offered as pills. */
  tags?: readonly string[];
}

type Look = 'idle' | 'looking' | 'filled' | 'part' | 'failed' | 'notLink';
/** Which photo shows big and is kept on save: a shop photo's URL, `own`, the gift's `saved` one, or none. */
type Pick = string | null;
const OWN = 'own';
const SAVED = 'saved';

/** Every tag once, in the order given. */
const cleanAll = (tags: readonly string[]) => tags.filter((t, i) => tags.findIndex((x) => hasTag({ tags: [x] }, t)) === i);

const priceText = (cents: number | null, currency: string | null) => {
  if (cents === null) return '';
  if (currencyDigits(currency) === 0) return String(cents);
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
};

/**
 * Add or edit a gift (spec 107 FR-004–FR-006; OC-GiftAdd): the link, the big photo and its strip,
 * Name, Price, Shop, Tags (spec 113), the Most wanted and, in gift list mode, chip-in switches, the
 * note. Pasting a link fills what the shop's page gives; every field stays editable. Only the picked photo is stored.
 */
export function GiftForm({ list, gift, photoUri, io, tracker, online, save, onDelete, onClose, guests, tags: listed = [] }: GiftFormProps) {
  const toast = useToast();
  const settings = giftListSettings(list.settings);
  const listChipIn = chipInEffective(settings);
  const [link, setLink] = useState(gift?.shop_url ?? '');
  const [look, setLook] = useState<Look>('idle');
  const [images, setImages] = useState<readonly string[]>([]);
  const [own, setOwn] = useState<{ uri: string; bytes: Uint8Array } | null>(null);
  const [picked, setPicked] = useState<Pick>(gift?.photo_path ? SAVED : null);
  const [name, setName] = useState(gift?.name ?? '');
  const [currency, setCurrency] = useState<string | null>(gift?.currency ?? null);
  const [pickingCurrency, setPickingCurrency] = useState(false);
  const shownCurrency = currency ?? deviceCurrency();
  const [price, setPrice] = useState(priceText(gift?.price_cents ?? null, gift?.currency ?? null));
  const [shop, setShop] = useState(gift?.shop_name ?? '');
  const [mostWanted, setMostWanted] = useState(gift?.most_wanted ?? false);
  const [chipIn, setChipIn] = useState(gift?.chip_in ?? listChipIn);
  const [note, setNote] = useState(gift?.note ?? '');
  const [tags, setTags] = useState<readonly string[]>(gift?.tags ?? []);
  const [newTag, setNewTag] = useState('');
  // The list's tags, then the ones added here.
  const offered = cleanAll([...listed, ...(gift?.tags ?? []), ...tags]);
  const withNewTag = () => cleanTags([...tags, ...newTag.split(',')], offered);
  const addTag = () => {
    if (!newTag.trim()) return;
    setTags(withNewTag());
    setNewTag('');
  };
  const [cropping, setCropping] = useState<PickedPhoto | null>(null);
  const [denied, setDenied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // What the last preview filled in, for `gift_added`; the URL it read, so a blur doesn't read it twice.
  const filled = useRef<('photo' | 'name' | 'price')[]>([]);
  const looked = useRef<string | null>(gift?.shop_url ?? null);
  const seq = useRef(0);

  const priceCents = parsePrice(price, currency);
  const nameOk = GiftName.safeParse(name).success;
  const dirty =
    link !== (gift?.shop_url ?? '') ||
    name !== (gift?.name ?? '') ||
    price !== priceText(gift?.price_cents ?? null, gift?.currency ?? null) ||
    currency !== (gift?.currency ?? null) ||
    shop !== (gift?.shop_name ?? '') ||
    mostWanted !== (gift?.most_wanted ?? false) ||
    chipIn !== (gift?.chip_in ?? listChipIn) ||
    note !== (gift?.note ?? '') ||
    newTag.trim() !== '' ||
    tags.join('\n') !== (gift?.tags ?? []).join('\n') ||
    picked !== (gift?.photo_path ? SAVED : null);

  const lookUp = async (raw: string, again = false) => {
    if (!raw.trim()) return setLook('idle');
    const url = shopUrl(raw);
    if (!url) return setLook('notLink');
    if (!again && url === looked.current) return;
    looked.current = url;
    const mine = ++seq.current;
    setLook('looking');
    const result = await io.preview(url);
    if (mine !== seq.current) return;
    if (!result.ok) {
      setLook('failed');
      tracker.track('gift_preview_failed', { reason: result.reason });
      return;
    }
    if (result.unread) tracker.track('gift_preview_failed', { reason: result.unread });
    apply(result.preview);
  };

  const linkUrl = shopUrl(link);
  const openLink = async (url: string) => {
    try {
      // Called on Linking itself: taken off it, React Native's openURL loses its `this` and crashes.
      await (io.openUrl ? io.openUrl(url) : Linking.openURL(url));
    } catch {
      toast.show({ text: strings.notes.linkFailed, tone: 'warn' });
    }
  };
  const pasteLink = async () => {
    const text = (await (io.paste?.() ?? Promise.resolve('')).catch(() => '')).trim();
    if (!text) return;
    setLink(text);
    void lookUp(text);
  };

  const apply = (p: GiftPreview) => {
    const got: ('photo' | 'name' | 'price')[] = [];
    if (p.name && !name.trim()) {
      setName(p.name);
      got.push('name');
    }
    if (p.price_cents !== null && !price.trim()) {
      setCurrency(p.currency);
      setPrice(priceText(p.price_cents, p.currency));
      got.push('price');
    }
    if (p.shop_name && !shop.trim()) setShop(p.shop_name);
    setImages(p.images);
    if (p.images[0] && picked === null) {
      setPicked(p.images[0]);
      got.push('photo');
    }
    filled.current = got;
    // The shop's name alone says nothing about the product.
    const found = [p.images.length > 0, p.name !== null, p.price_cents !== null].filter(Boolean).length;
    setLook(found === 3 ? 'filled' : found > 0 ? 'part' : 'failed');
  };

  const pickOwn = async () => {
    const photo = await io.pickPhoto();
    if (photo === 'denied') setDenied(true);
    else if (photo) setCropping(photo);
  };

  const pasteOwn = async () => {
    const photo = await (io.pastePhoto?.() ?? Promise.resolve(null)).catch(() => null);
    if (photo === 'unreadable') toast.show({ text: f.pastePhotoUnreadable, tone: 'warn' });
    else if (photo === 'blocked') toast.show({ text: f.pastePhotoBlocked, tone: 'warn' });
    else if (photo) setCropping(photo);
    else toast.show({ text: f.pastePhotoEmpty, tone: 'warn' });
  };
  usePastedPhoto(io.onPhotoPasted, (photo) => {
    if (online && !saving && !cropping) setCropping(photo);
  });

  const applyCrop = async (rect: CropRect) => {
    const photo = cropping;
    setCropping(null);
    if (!photo) return;
    try {
      setOwn(await io.preparePhoto(photo.uri, rect));
      setPicked(OWN);
    } catch {
      toast.show({ text: f.photoFailed, tone: 'warn' });
    }
  };

  /** FR-005: only the picked photo is stored; the shop's others are dropped. */
  const storePhoto = async (): Promise<{ path: string | null; failed: boolean }> => {
    if (picked === SAVED) return { path: gift?.photo_path ?? null, failed: false };
    if (picked === null) return { path: null, failed: false };
    const bytes = picked === OWN ? (own?.bytes ?? null) : await io.shopPhoto(picked);
    if (!bytes) return { path: null, failed: true };
    const path = io.newPath();
    return (await io.upload(path, bytes)) ? { path, failed: false } : { path: null, failed: true };
  };

  const submit = async () => {
    setTried(true);
    if (!nameOk || priceCents === 'invalid' || saving) return;
    if (gift && !dirty) return onClose();
    setSaving(true);
    const photo = await storePhoto();
    // A photo that didn't upload on an edit keeps the one the gift had.
    const photoPath = photo.failed && gift ? (gift.photo_path ?? null) : photo.path;
    const url = shopUrl(link);
    const input: GiftInput = {
      name: name.trim(),
      price_cents: priceCents,
      currency: priceCents === null ? null : shownCurrency,
      shop_url: url,
      shop_name: shop.trim() || null,
      photo_path: photoPath,
      note,
      most_wanted: mostWanted,
      chip_in: chipIn,
      // A tag typed but not added yet is saved too.
      tags: withNewTag(),
    };
    try {
      await save(input);
    } catch {
      if (photoPath && photoPath !== gift?.photo_path) void io.remove([photoPath]);
      setSaving(false);
      toast.show({ text: f.saveFailed, tone: 'warn' });
      return;
    }
    if (gift?.photo_path && gift.photo_path !== photoPath) void io.remove([gift.photo_path]);
    if (photo.failed) toast.show({ text: f.photoFailed, tone: 'warn' });
    if (!gift) {
      const kind = photoPath === null ? 'none' : picked === OWN ? 'own' : 'shop';
      tracker.track('gift_added', { from_link: url !== null, filled: filled.current.filter((x) => x !== 'photo' || kind === 'shop'), photo: kind });
    }
    onClose();
  };

  const cancel = () => (dirty ? setAsking(true) : onClose());

  if (cropping) {
    return (
      <PhotoCrop
        source={{ uri: cropping.uri }}
        image={{ width: cropping.width, height: cropping.height }}
        aspect={1}
        title={crop.title}
        hint={f.cropHint}
        zoomInLabel={crop.zoomIn}
        zoomOutLabel={crop.zoomOut}
        confirmLabel={crop.use}
        onConfirm={(rect) => void applyCrop(rect)}
        cancelLabel={crop.cancel}
        onCancel={() => setCropping(null)}
      />
    );
  }

  const bigUri = picked === OWN ? own?.uri : picked === SAVED ? photoUri : (picked ?? undefined);
  const strip = [
    ...(own ? [{ key: OWN, uri: own.uri, label: f.yourPhoto }] : []),
    ...(gift?.photo_path && photoUri ? [{ key: SAVED, uri: photoUri, label: f.photos }] : []),
    ...images.map((uri, i) => ({ key: uri, uri, label: f.shopPhoto(i + 1) })),
  ];
  const chipHint = chipIn === listChipIn ? (chipIn ? f.chipSameOn : f.chipSameOff) : chipIn ? f.chipOnlyOn : f.chipOnlyOff;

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
            onSave={() => void submit()}
            saveDisabled={!online || look === 'looking'}
            saving={saving}
            savingLabel={f.saving}
          />
        }
      >
        <OfflineBanner screen="list" tracker={tracker} />
        <View className="gap-8">
          <View>
            <TextField
              label={f.link}
              placeholder={f.linkPlaceholder}
              value={link}
              onChangeText={(text) => {
                const pasted = text.length - link.length > 8;
                setLink(text);
                if (pasted) void lookUp(text);
              }}
              onBlur={() => void lookUp(link)}
              onSubmitEditing={() => void lookUp(link)}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              warning={look === 'notLink' ? f.notLink : undefined}
            />
            {/* No link yet: Paste link. A link: Fetch again, and Open link to check the page. Right under the box: their 44 touch area is the space. */}
            {!link.trim() && io.paste ? (
              <Link label={f.pasteLink} icon="paste" className="-mt-4" onPress={() => void pasteLink()} />
            ) : look !== 'looking' && linkUrl ? (
              <View className="-mt-4 flex-row flex-wrap gap-x-20">
                <Link label={f.fetchAgain} icon="retry" onPress={() => void lookUp(link, true)} />
                <Link label={f.openLink} icon="external" onPress={() => void openLink(linkUrl)} />
              </View>
            ) : null}
          </View>
          {look === 'looking' ? <Callout variant="context" icon="search" text={f.looking} /> : null}
          {look === 'filled' ? <Callout variant="context" icon="check" text={f.filled} /> : null}
          {look === 'part' ? <Callout variant="context" icon="check" text={f.filledPart} /> : null}
          {look === 'failed' ? <Callout variant="warn" text={f.failed} /> : null}
        </View>
        <View className="gap-10">
          <Text size={15} weight="900">
            {f.photos}
          </Text>
          {look === 'looking' ? (
            <View testID="gift-photo-skeleton" className="h-gift-photo w-full rounded-xl bg-surface-soft" />
          ) : bigUri ? (
            <View className="h-gift-photo w-full overflow-hidden rounded-xl bg-surface-soft">
              <Image source={{ uri: bigUri }} resizeMode="cover" aria-hidden className="h-full w-full" />
              {/* The saved photo needs no tag: the title above already says "Photo". */}
              {picked === SAVED ? null : (
                <View className="absolute left-12 top-12">
                  <Tag label={picked === OWN ? f.yourPhoto : f.fromShop} tone="white" />
                </View>
              )}
            </View>
          ) : null}
          <PhotoStrip
            label={f.photos}
            items={strip}
            selected={picked}
            onSelect={(key) => setPicked(key === picked ? null : key)}
            uploadText={f.upload}
            uploadLabel={f.uploadLabel}
            onUpload={() => void pickOwn()}
            paste={io.pastePhoto ? { text: f.pastePhoto, label: f.pastePhotoLabel, onPress: () => void pasteOwn() } : undefined}
            disabled={!online}
          />
          {/* The hint is about choosing: only with several photos to choose from. */}
          {denied || strip.length > 1 ? (
            <Text variant="caption" color="ink-muted">
              {denied ? f.photoDenied : f.photoHint}
            </Text>
          ) : null}
        </View>
        <TextField label={f.name} value={name} onChangeText={setName} maxLength={120} warning={tried && !nameOk ? f.nameRequired : undefined} />
        <View className="flex-row gap-12">
          <View className="min-w-0 flex-1">
            <TextField
              label={f.price}
              value={price}
              onChangeText={setPrice}
              keyboardType="decimal-pad"
              warning={priceCents === 'invalid' && price.trim() ? f.priceInvalid : undefined}
            />
          </View>
          <View className="min-w-0 flex-1">
            <PickerField label={f.currency} value={shownCurrency} placeholder={f.currency} onPress={() => setPickingCurrency(true)} />
          </View>
        </View>
        <TextField label={f.shop} value={shop} onChangeText={setShop} maxLength={80} />
        <View className="gap-10">
          <TextField
            label={f.tags}
            optionalLabel={strings.lists.gifts.settings.optional}
            placeholder={f.newTag}
            hint={tags.length >= GIFT_TAGS_MAX ? f.tagsFull : f.tagsHint}
            value={newTag}
            onChangeText={setNewTag}
            onSubmitEditing={addTag}
            submitBehavior="submit"
            maxLength={GIFT_TAG_MAX}
            returnKeyType="done"
            editable={tags.length < GIFT_TAGS_MAX}
          />
          {newTag.trim() ? <Link label={f.addTag} icon="plus" onPress={addTag} /> : null}
          {offered.length > 0 ? (
            <PillRow>
              {offered.map((tag) => {
                const on = hasTag({ tags }, tag);
                return <Pill key={tag} label={tag} selected={on} disabled={!on && tags.length >= GIFT_TAGS_MAX} onPress={() => setTags(on ? tags.filter((t) => !hasTag({ tags: [t] }, tag)) : cleanTags([...tags, tag], offered))} />;
              })}
            </PillRow>
          ) : null}
        </View>
        <Card>
          <SettingRow label={f.mostWanted} hint={f.mostWantedHint} value={mostWanted} onValueChange={setMostWanted} last={!settings.gift_mode} />
          {settings.gift_mode ? <SettingRow label={f.chipIn} hint={chipHint} value={chipIn} onValueChange={setChipIn} last /> : null}
        </Card>
        <TextField label={settings.gift_mode ? f.note : f.notePlain} value={note} onChangeText={setNote} multiline tall maxLength={GIFT_NOTE_MAX} />
        {guests}
        {gift && onDelete ? (
          <View className="pt-6">
            <Button
              label={f.delete}
              variant="danger-outline"
              icon="trash"
              block
              busy={deleting}
              onPress={() => {
                setDeleting(true);
                onDelete();
              }}
              disabled={!online}
            />
          </View>
        ) : null}
      </FormScreen>
      <BottomSheet visible={pickingCurrency} title={f.currencyPick} onClose={() => setPickingCurrency(false)} closeLabel={strings.lists.menu.close}>
        <ListGroup>
          {giftCurrencies().map((code, i, all) => (
            <ListRow
              key={code}
              title={code}
              sub={currencyName(code) ?? undefined}
              trailing={code === shownCurrency ? { kind: 'check' } : undefined}
              selected={code === shownCurrency}
              onPress={() => {
                // The price as typed keeps its number; only what it's counted in changes.
                setCurrency(code);
                setPickingCurrency(false);
              }}
              last={i === all.length - 1}
            />
          ))}
        </ListGroup>
      </BottomSheet>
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
