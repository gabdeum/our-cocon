import { useState } from 'react';
import { View } from 'react-native';
import { cleanTags, currencyDigits, GIFT_TAG_MAX, GIFT_TAGS_MAX, hasTag } from '@cocon/schemas';
import { BottomSheet, Link, ListGroup, ListRow, PickerField, Pill, PillRow, TextField } from '@cocon/ui';
import { currencyName, giftCurrencies } from '../../lib/gifts';
import { strings } from '../../strings';

const f = strings.lists.gifts.form;

// Fields the family's item form (spec 107) and a guest's (spec 117) share.

export const priceText = (cents: number | null, currency: string | null) => {
  if (cents === null) return '';
  if (currencyDigits(currency) === 0) return String(cents);
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
};

/** The list's tags, then the item's, then the ones added here: every tag once. */
export function offeredTags(...all: (readonly string[])[]): string[] {
  const tags = all.flat();
  return tags.filter((t, i) => tags.findIndex((x) => hasTag({ tags: [x] }, t)) === i);
}

/** The tags with the one typed but not added yet, which is saved too. */
export const withTyped = (tags: readonly string[], typed: string, offered: readonly string[]) => cleanTags([...tags, ...typed.split(',')], offered);

export interface PriceFieldsProps {
  price: string;
  onPrice: (text: string) => void;
  invalid: boolean;
  currency: string;
  onCurrency: (code: string) => void;
}

/** Price, and the currency it's in. */
export function PriceFields({ price, onPrice, invalid, currency, onCurrency }: PriceFieldsProps) {
  const [picking, setPicking] = useState(false);
  return (
    <>
      <View className="flex-row gap-12">
        <View className="min-w-0 flex-1">
          <TextField label={f.price} value={price} onChangeText={onPrice} keyboardType="decimal-pad" warning={invalid && price.trim() ? f.priceInvalid : undefined} />
        </View>
        <View className="min-w-0 flex-1">
          <PickerField label={f.currency} value={currency} placeholder={f.currency} onPress={() => setPicking(true)} />
        </View>
      </View>
      <BottomSheet visible={picking} title={f.currencyPick} onClose={() => setPicking(false)} closeLabel={strings.lists.menu.close}>
        <ListGroup>
          {giftCurrencies().map((code, i, all) => (
            <ListRow
              key={code}
              title={code}
              sub={currencyName(code) ?? undefined}
              trailing={code === currency ? { kind: 'check' } : undefined}
              selected={code === currency}
              onPress={() => {
                // The price as typed keeps its number; only what it's counted in changes.
                onCurrency(code);
                setPicking(false);
              }}
              last={i === all.length - 1}
            />
          ))}
        </ListGroup>
      </BottomSheet>
    </>
  );
}

export interface TagsFieldProps {
  tags: readonly string[];
  onTags: (tags: readonly string[]) => void;
  newTag: string;
  onNewTag: (text: string) => void;
  offered: readonly string[];
}

/** Tags (spec 113): a new one typed, and the list's as pills. */
export function TagsField({ tags, onTags, newTag, onNewTag, offered }: TagsFieldProps) {
  const full = tags.length >= GIFT_TAGS_MAX;
  const add = () => {
    if (!newTag.trim()) return;
    onTags(withTyped(tags, newTag, offered));
    onNewTag('');
  };
  return (
    <View className="gap-10">
      <TextField
        label={f.tags}
        optionalLabel={strings.lists.gifts.settings.optional}
        placeholder={f.newTag}
        hint={full ? f.tagsFull : f.tagsHint}
        value={newTag}
        onChangeText={onNewTag}
        onSubmitEditing={add}
        submitBehavior="submit"
        maxLength={GIFT_TAG_MAX}
        returnKeyType="done"
        editable={!full}
      />
      {newTag.trim() ? <Link label={f.addTag} icon="plus" onPress={add} /> : null}
      {offered.length > 0 ? (
        <PillRow>
          {offered.map((tag) => {
            const on = hasTag({ tags }, tag);
            return <Pill key={tag} label={tag} selected={on} disabled={!on && full} onPress={() => onTags(on ? tags.filter((t) => !hasTag({ tags: [t] }, tag)) : cleanTags([...tags, tag], offered))} />;
          })}
        </PillRow>
      ) : null}
    </View>
  );
}
