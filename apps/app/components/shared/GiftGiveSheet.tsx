import { useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  CHIP_IN_APPS,
  chipInChoices,
  chipInLink,
  chipInOther,
  currencyDigits,
  formatPrice,
  type ChipInApp,
  type ChipInShare,
  type GiftDelivery,
  type GiftGuestWrite,
  type SharedGift,
  type SharedGiftListResponse,
} from '@cocon/schemas';
import { AmountPills, BottomSheet, Button, Card, DisclosureRow, GiftThumb, Icon, IconTile, Link, RaisedBar, Text, TextField, ValueActionRow, type AmountUnit } from '@cocon/ui';
import { getLanguage, strings } from '../../strings';
import type { GiftWriteAnswer, GiftWriteRefusal } from '../../lib/shared-list';

const v = strings.giftGuest;

export type GiftWriteResult = { ok: true; answer: GiftWriteAnswer } | { ok: false; reason: GiftWriteRefusal };

type Step = 'start' | 'back' | 'tell' | 'done';

export interface GiftGiveSheetProps {
  gift: SharedGift;
  list: Pick<SharedGiftListResponse, 'name' | 'shared_by' | 'event_date' | 'surprise' | 'ways' | 'delivery' | 'can_edit' | 'closed'>;
  /** Today in the guest's own calendar ("2027-01-02"): the surprise line shows before the event. */
  today: string;
  /** The long event date as the page shows it ("Saturday, Jan 10"). */
  eventLabel: string | null;
  /**
   * Where it opens: the gift, or, for a hold made earlier (the guest came back to the page),
   * "Welcome back!" when buying it or the Chip in page when chipping in.
   */
  initialStep?: 'start' | 'back' | 'chip';
  write: (write: GiftGuestWrite) => Promise<GiftWriteResult>;
  /** Says why a write didn't go through; `taken` also closes the sheet. */
  refused: (reason: GiftWriteRefusal | 'open_failed') => void;
  onClose: () => void;
  openUrl: (url: string) => Promise<unknown>;
  copy: (text: string) => Promise<unknown>;
}

/** FR-003: what a guest can do with a gift: buy it (only while nobody has chipped in), chip in, or (case 4) just say so. */
export function giveWays(gift: Pick<SharedGift, 'case' | 'raised_cents' | 'shop_url'>): { buy: boolean; chip: boolean; mark: boolean } {
  return {
    buy: gift.shop_url !== null && (gift.case === 1 || (gift.case === 2 && gift.raised_cents === 0)),
    chip: gift.case === 2 || gift.case === 3,
    mark: gift.case === 4,
  };
}

/** "lepetitatelier.com": what the buttons call the shop. */
export function shopLabel(gift: Pick<SharedGift, 'shop_url' | 'shop_name'>): string {
  if (gift.shop_url) {
    try {
      return new URL(gift.shop_url).hostname.replace(/^www\./, '');
    } catch {
      // Falls back to the name.
    }
  }
  return gift.shop_name ?? '';
}

/** A way's value as the guest reads it: "@name", "paypal.me/name", a link without its https. */
function wayText(app: ChipInApp, value: string): string {
  if (app === 'venmo') return `@${value}`;
  if (app === 'paypal') return `paypal.me/${value}`;
  return CHIP_IN_APPS[app].kind === 'link' ? value.replace(/^https:\/\//, '').replace(/\/$/, '') : value;
}

/**
 * The guest's sheet for a gift (spec 108 FR-004–FR-006; OC-GiftGive), opened by tapping it. Changed
 * 2026-12-18: the gift and its note, then "Buy on {shop}" (opens the shop and holds the gift for an
 * hour, then "Welcome back!") and "Chip in" (holds it for an hour and opens the Chip in page in the
 * sheet's place); when someone else has it, the list is closed or the gift is fully chipped in, it
 * says so instead. Then the guest tells the family who it's from. Cocon never handles the money.
 */
export function GiftGiveSheet({ gift, list, today, eventLabel, initialStep = 'start', write, refused, onClose, openUrl, copy }: GiftGiveSheetProps) {
  const ways = giveWays(gift);
  const family = v.family(list.shared_by);
  const shop = shopLabel(gift);
  const currency = gift.currency ?? 'USD';
  const language = getLanguage();
  const money = (cents: number) => formatPrice(cents, currency, language);

  const [step, setStep] = useState<Step>(initialStep === 'chip' ? 'start' : initialStep);
  const [chipping, setChipping] = useState(initialStep === 'chip');
  const [via, setVia] = useState<'shop' | 'chip'>(initialStep === 'chip' ? 'chip' : 'shop');
  const [busy, setBusy] = useState(false);
  const [delivery, setDelivery] = useState<GiftDelivery | null>(list.delivery);
  const [infoOpen, setInfoOpen] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);
  const [chipIn, setChipIn] = useState<string | null>(null);
  const [told, setTold] = useState(false);

  // Why the guest can't give it, if they can't: shown in place of the buttons.
  const full = gift.price_cents !== null && gift.raised_cents >= gift.price_cents;
  const blocked = list.closed
    ? v.closedNote(family)
    : gift.mine
      ? null
      : gift.taken
        ? gift.held
          ? v.heldOther
          : gift.taken_by
            ? v.takenOtherName(gift.taken_by)
            : v.takenOther
        : full
          ? v.funded
          : null;
  const canGive = list.can_edit && !list.closed && blocked === null && gift.mine !== 'ordered';

  const fail = (reason: GiftWriteRefusal) => {
    refused(reason);
    if (reason === 'taken' || reason === 'gone' || reason === 'not_shared' || reason === 'read_only') onClose();
  };

  // "Buy on {shop}": the shop opens at once (a browser only opens a tab straight from the tap),
  // and the gift is held for this guest for an hour (FR-004) while they order it.
  const goShop = () => {
    if (gift.shop_url) void openUrl(gift.shop_url).catch(() => refused('open_failed'));
    setStep('back');
    void write({ op: 'claim', gift: gift.id }).then((r) => {
      if (!r.ok) return fail(r.reason);
      if (r.answer.delivery) setDelivery(r.answer.delivery);
    });
  };

  // "Chip in": held for this guest for an hour while they send their part, on its own page.
  const startChip = async () => {
    setBusy(true);
    const r = await write({ op: 'chip_hold', gift: gift.id });
    setBusy(false);
    if (!r.ok) return fail(r.reason);
    setVia('chip');
    setChipping(true);
  };
  // Back from the Chip in page: the gift is free for others again.
  const leaveChip = () => {
    setChipping(false);
    void write({ op: 'release', gift: gift.id });
  };

  // Case 4: no shop and no chipping in, so it's the guest's at once (FR-003).
  const mark = async () => {
    setBusy(true);
    const r = await write({ op: 'claim', gift: gift.id });
    setBusy(false);
    if (!r.ok) return fail(r.reason);
    setVia('shop');
    setStep('tell');
  };

  const release = async () => {
    setBusy(true);
    const r = await write({ op: 'release', gift: gift.id });
    setBusy(false);
    if (!r.ok) refused(r.reason);
    onClose();
  };

  const confirm = async () => {
    setBusy(true);
    const r = await write({ op: 'confirm', gift: gift.id });
    setBusy(false);
    if (!r.ok) return fail(r.reason);
    setVia('shop');
    setStep('tell');
  };

  const doCopy = (key: string, text: string) => {
    void copy(text).then(() => setCopied(key));
  };

  // --- Chip in (FR-005) ---------------------------------------------------------------------------
  const choices = useMemo(() => chipInChoices(gift.price_cents, gift.raised_cents, gift.currency), [gift.price_cents, gift.raised_cents, gift.currency]);
  const [share, setShare] = useState<ChipInShare>(choices[0]?.share ?? 'other');
  const [otherText, setOtherText] = useState('');
  const [unit, setUnit] = useState<AmountUnit>('money');
  const [usedApp, setUsedApp] = useState<ChipInApp | null>(null);
  const [failedApps, setFailedApps] = useState<ReadonlySet<string>>(new Set());
  const amount = share === 'other' ? chipInOther(otherText, unit, gift.price_cents, gift.raised_cents, gift.currency) : (choices.find((c) => c.share === share)?.cents ?? null);
  const amountText = amount ? money(amount) : null;
  const price = gift.price_cents !== null ? money(gift.price_cents) : null;
  const detail =
    amount === null || price === null || gift.price_cents === null
      ? null
      : share === 'full'
        ? gift.raised_cents > 0
          ? v.allLeft
          : v.fullPrice
        : v.pctOf(Math.round((amount / gift.price_cents) * 100), price);
  const options = [
    ...choices.map((c) => ({ key: c.share, label: c.share === 'full' ? (gift.raised_cents > 0 ? v.allLeftPill : v.full) : `${c.share}%` })),
    { key: 'other' as const, label: v.other },
  ];
  const units = { money: (formatPrice(0, currency, language).replace(/[\d\s.,\u00a0]/g, '') || currency) as string, percent: '%' };

  const hint = (() => {
    const by = (k: 'fill' | 'link' | 'copy') => list.ways.filter((w) => CHIP_IN_APPS[w.app].kind === k).map((w) => CHIP_IN_APPS[w.app].name);
    const shown = amountText ?? '';
    const fill = [...new Set(by('fill'))];
    const link = [...new Set(by('link'))];
    const copyApps = [...new Set(by('copy'))];
    return [
      fill.length ? v.hintFill(v.apps(fill), fill.length > 1, shown, list.ways.some((w) => w.app === 'venmo')) : null,
      link.length ? v.hintLink(v.apps(link), shown) : null,
      copyApps.length ? v.hintCopy(v.apps(copyApps), shown) : null,
      v.hintEnd,
    ]
      .filter(Boolean)
      .join(' ');
  })();

  const sendChipIn = async () => {
    // The app the guest opened or copied; without one, the family's first way.
    const app = usedApp ?? list.ways[0]?.app;
    if (!amount || !app) return;
    setBusy(true);
    const r = await write({ op: 'chip_in', gift: gift.id, amount_cents: amount, currency, app, share });
    setBusy(false);
    if (!r.ok) return fail(r.reason);
    setChipIn(r.answer.chipIn);
    setVia('chip');
    setChipping(false);
    setStep('tell');
  };

  // --- Tell (FR-006) ------------------------------------------------------------------------------
  const [tracking, setTracking] = useState('');
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [message, setMessage] = useState('');
  const surpriseAhead = list.surprise && list.event_date !== null && list.event_date >= today;
  const send = async () => {
    if (!tracking.trim() && !name.trim() && !contact.trim() && !message.trim()) {
      setStep('done');
      return;
    }
    setBusy(true);
    const r = await write({ op: 'tell', gift: gift.id, chip_in: via === 'chip' ? chipIn : null, name, contact, tracking: via === 'shop' ? tracking : '', message });
    setBusy(false);
    if (!r.ok) {
      refused(r.reason);
      return;
    }
    setTold(true);
    setStep('done');
  };

  const sub = [price, gift.shop_url ? shop : null].filter(Boolean).join(' · ');
  const photo = <GiftThumb photoUri={gift.photo ?? undefined} />;
  const start = step === 'start';
  const copyAction = (key: string, text: string, what: string) => ({
    label: copied === key ? v.copied : v.copy,
    accessibilityLabel: v.copyLabel(what),
    tone: copied === key ? ('done' as const) : ('soft' as const),
    onPress: () => doCopy(key, text),
  });
  const details: { key: string; label: string; value: string }[] = [];
  if (delivery?.name) details.push({ key: 'name', label: v.name, value: delivery.name });
  if (delivery?.address) details.push({ key: 'address', label: v.address, value: delivery.address });
  if (delivery?.phone) details.push({ key: 'phone', label: v.phone, value: delivery.phone });

  const chipPage = (
    <BottomSheet visible title={v.chipIn} lead={gift.name} closeLabel={v.close} onClose={onClose} closeButton>
      {gift.raised_cents > 0 && gift.price_cents ? (
        <View className="gap-6">
          <RaisedBar size="md" value={gift.raised_cents / gift.price_cents} />
          <Text size={14} weight="800" color="ink-muted">
            {v.raisedLine(money(gift.raised_cents), money(gift.price_cents), gift.chip_in_count)}
          </Text>
        </View>
      ) : null}
      <AmountPills
        title={v.howMuch}
        amount={amountText}
        detail={detail}
        label={v.howMuch.replace(/[?¿؟]/g, '').trim()}
        options={options}
        value={share}
        onChange={setShare}
        otherKey="other"
        other={{
          value: otherText,
          onChange: (t) => setOtherText(t.replace(/[^0-9.,]/g, '')),
          label: unit === 'percent' ? v.otherPercent : v.otherMoney,
          unit,
          onUnit: setUnit,
          units,
          unitLabel: v.unitLabel,
          percent: gift.price_cents !== null,
        }}
      />
      <View className="gap-8">
        <Text size={15} weight="800">
          {v.sendWith}
        </Text>
        <Card className="gap-0 py-0">
          {list.ways.map((w, i) => {
            const def = CHIP_IN_APPS[w.app];
            const text = wayText(w.app, w.value);
            const units10 = 10 ** currencyDigits(currency);
            const href = def.kind === 'copy' ? null : chipInLink(w, { amount: (amount ?? 0) / units10, currency, note: gift.name });
            const action =
              href && !failedApps.has(w.id)
                ? {
                    label: def.kind === 'fill' && amountText ? v.openWith(amountText) : v.open,
                    accessibilityLabel: v.openLabel(def.name, def.kind === 'fill' ? amountText : null),
                    tone: 'olive' as const,
                    onPress: () => {
                      setUsedApp(w.app);
                      void openUrl(href).catch(() => {
                        setFailedApps((s) => new Set(s).add(w.id));
                        refused('open_failed');
                      });
                    },
                  }
                : {
                    ...copyAction(w.id, w.value, def.name),
                    onPress: () => {
                      setUsedApp(w.app);
                      doCopy(w.id, w.value);
                    },
                  };
            return <ValueActionRow key={w.id} label={def.name} value={text} action={action} divided={i > 0} />;
          })}
        </Card>
        <Text size={13} weight="600" color="ink-muted">
          {hint}
        </Text>
      </View>
      <Button label={amountText ? v.sent(amountText) : v.sentNone} variant="olive" block disabled={!amount || busy || list.ways.length === 0} busy={busy} onPress={() => void sendChipIn()} />
      <Text size={13} weight="600" color="ink-muted" className="text-center">
        {v.chipStays}
      </Text>
    </BottomSheet>
  );

  return (
    <BottomSheet
      visible
      title={gift.name}
      lead={sub || undefined}
      leading={photo}
      closeLabel={v.close}
      onClose={onClose}
      closeButton
      page={chipping ? { key: 'chip', node: chipPage, back: { label: strings.sheets.back, onPress: leaveChip } } : undefined}
    >
      {start && gift.note.trim() ? (
        <View className="gap-2 rounded-md bg-surface-soft px-14 py-10">
          <Text variant="overline" color="ink-muted" uppercase>
            {v.noteFrom(family)}
          </Text>
          <Text size={15} weight="600">
            {gift.note}
          </Text>
        </View>
      ) : null}

      {start && blocked ? (
        <View className="flex-row gap-10 rounded-md bg-surface-soft px-14 py-12">
          <Icon name="gift" size={18} color="inkMuted" />
          <Text size={15} weight="700" color="ink-muted" className="min-w-0 flex-1">
            {blocked}
          </Text>
        </View>
      ) : null}

      {start && gift.mine === 'ordered' ? (
        <View className="flex-row flex-wrap items-center gap-10">
          <View className="flex-row items-center gap-6">
            <Icon name="check" size={16} color="oliveDeep" />
            <Text size={15} weight="900" color="olive-deep">
              {v.yours}
            </Text>
          </View>
          {list.can_edit && !list.closed ? <Link label={v.undo} aria-label={v.undoLabel(gift.name)} disabled={busy} onPress={() => void release()} /> : null}
        </View>
      ) : null}

      {start && canGive && (ways.buy || ways.chip || ways.mark) ? (
        <View className="gap-8">
          {ways.buy ? <Button label={v.buyOn(shop)} variant="olive" block onPress={goShop} /> : null}
          {ways.chip ? <Button label={v.chipIn} variant={ways.buy ? 'soft' : 'olive'} block disabled={busy} busy={busy && !ways.buy} onPress={() => void startChip()} /> : null}
          {ways.mark ? <Button label={v.getting} variant="olive" block disabled={busy} busy={busy} onPress={() => void mark()} /> : null}
          {ways.buy || ways.chip ? (
            <Text size={13} weight="600" color="ink-muted" className="text-center">
              {v.holdHint}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* View only: the shop's page, nothing held (spec 113). */}
      {start && !list.can_edit && gift.shop_url ? (
        <Button label={v.seeOn(shop)} variant="olive" block onPress={() => void openUrl(gift.shop_url ?? '').catch(() => refused('open_failed'))} />
      ) : null}

      {step === 'back' ? (
        <View className="gap-12">
          <View>
            <Text size={22} weight="900" role="heading" aria-level={2}>
              {v.welcome}
            </Text>
            <Text size={15} weight="600" color="ink-muted">
              {v.didYouOrder(shop)}
            </Text>
          </View>
          {details.length > 0 ? (
            <Card className="gap-0 py-0">
              <DisclosureRow icon="home" label={v.deliveryPanel} expanded={infoOpen} onPress={() => setInfoOpen((o) => !o)} />
              {infoOpen ? details.map((d) => <ValueActionRow key={d.key} label={d.label} value={d.value} action={copyAction(d.key, d.value, d.label)} divided />) : null}
            </Card>
          ) : null}
          <Button label={v.ordered} variant="olive" block disabled={busy} onPress={() => void confirm()} />
          <Button label={v.notYet} variant="soft" block onPress={goShop} />
          <Link label={v.changedMind} className="self-center" disabled={busy} onPress={() => void release()} />
          <Text size={13} weight="600" color="ink-muted" className="text-center">
            {v.staysYours}
          </Text>
        </View>
      ) : null}

      {step === 'tell' ? (
        <View className="gap-14">
          <View>
            <Text size={22} weight="900" role="heading" aria-level={2}>
              {via === 'shop' ? v.tellShopTitle : v.tellChipTitle}
            </Text>
            <Text size={15} weight="600" color="ink-muted">
              {via === 'shop' ? v.tellShopSub : v.tellChipSub}
            </Text>
          </View>
          {via === 'shop' && gift.shop_url ? (
            <TextField label={v.tracking} optionalLabel={v.optional} placeholder={v.trackingPlaceholder} value={tracking} onChangeText={setTracking} maxLength={300} autoCapitalize="none" />
          ) : null}
          <TextField label={v.yourName} placeholder={v.namePlaceholder} value={name} onChangeText={setName} maxLength={60} autoComplete="name" />
          <TextField label={v.contact} optionalLabel={v.optional} placeholder={v.contactPlaceholder(family)} value={contact} onChangeText={setContact} maxLength={120} autoCapitalize="none" />
          <TextField label={v.word(list.name)} optionalLabel={v.optional} placeholder={v.wordPlaceholder} value={message} onChangeText={setMessage} maxLength={500} multiline />
          {surpriseAhead && eventLabel ? (
            <View className="flex-row gap-10 rounded-md bg-surface-soft px-14 py-12">
              <Icon name="gift" size={18} color="inkMuted" />
              <Text size={13} weight="700" color="ink-muted" className="min-w-0 flex-1">
                {v.surpriseLine(eventLabel)}
              </Text>
            </View>
          ) : null}
          <Button label={v.send(family)} variant="olive" block disabled={busy} busy={busy} onPress={() => void send()} />
          <Link label={v.skip} className="self-center" disabled={busy} onPress={() => setStep('done')} />
        </View>
      ) : null}

      {step === 'done' ? (
        <View className="items-center gap-10 py-8">
          <IconTile icon="check" tone="sage" size="xl" round iconColor="oliveDeep" />
          <Text size={22} weight="900" role="heading" aria-level={2}>
            {v.thanks}
          </Text>
          <Text size={15} weight="600" color="ink-muted" className="text-center">
            {[via === 'shop' ? v.doneShop(gift.name) : v.doneChip, told ? (surpriseAhead && eventLabel ? v.noteAfter(family, eventLabel) : v.noteNow(family)) : null].filter(Boolean).join(' ')}
          </Text>
          <Button label={v.backToList} variant="soft" block onPress={onClose} />
        </View>
      ) : null}
    </BottomSheet>
  );
}
