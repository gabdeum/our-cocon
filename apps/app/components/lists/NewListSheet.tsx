import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ListName, OFFERED_LIST_TYPES, type ListType, type ListVisibility, type NewList, type PublicListType } from '@cocon/schemas';
import type { RecipeListItem } from '@cocon/data';
import { BottomSheet, Button, Card, cn, focusRing, Icon, ListGroup, ListRow, SegmentedControl, SettingRow, Text, TextField } from '@cocon/ui';
import type { PhotoUrls } from '../../lib/recipe-photo';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { AutoAddCard, ChooseRecipesSheet } from './ChooseRecipesSheet';

const n = strings.lists.newList;
const t = strings.lists.recipes;

/** What a recipe list starts with (spec 114 FR-005). */
export interface NewRecipeList {
  recipeIds: string[];
  autoAdd: boolean;
}

/**
 * New list (spec 105 FR-007, OC-ListNew): the kind, the name, Gift list mode (a wish list, spec
 * 113), who sees it. A kind is offered once
 * its spec has shipped (build plan NC-13). "Create list" stays off until there's a name. Recipes
 * (spec 114) goes on in the same sheet: "Choose recipes", then "New recipes", which creates it.
 */
export function NewListSheet({
  onCreate,
  onClose,
  online,
  initialType = OFFERED_LIST_TYPES[0],
  onFollow,
  recipes,
  onCreateRecipes,
}: {
  /** `giftMode`: a wish list people outside the family can buy from (spec 113). */
  onCreate: (list: NewList, giftMode: boolean) => Promise<void>;
  onClose: () => void;
  online: boolean;
  /** Spec 112 FR-008: Movies & series, from Add to a list. */
  initialType?: ListType;
  /** Spec 119 FR-004: "Or follow a recipe list", for the kind picked; not for Notes. */
  onFollow?: (type: PublicListType) => void;
  /** Spec 114: the family's recipes, for Choose recipes; `initial` starts ticked (from a recipe's Add to a list). */
  recipes: { list: readonly RecipeListItem[] | undefined; photoUrls: PhotoUrls; failed?: boolean; onRetry?: () => void; initial?: string };
  /** Creates a recipe list with its recipes, in one call. Resolves false when it couldn't (it has said so). */
  onCreateRecipes: (name: string, list: NewRecipeList) => Promise<boolean>;
}) {
  const toast = useToast();
  const [type, setType] = useState<ListType>(initialType);
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<ListVisibility>('family');
  const [giftMode, setGiftMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const valid = ListName.safeParse(name).success;
  // Spec 114: the two steps after the name, in this sheet's place, and what was ticked there.
  const [step, setStep] = useState<'choose' | 'auto' | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(recipes.initial ? [recipes.initial] : []));
  const [autoAdd, setAutoAdd] = useState<boolean | null>(null);
  const chosen = (recipes.list ?? []).filter((r) => picked.has(r.id)).map((r) => r.id);
  // FR-005: on by itself when every recipe is in it, until the switch is touched.
  const auto = autoAdd ?? (chosen.length > 0 && chosen.length === recipes.list?.length);
  const recipeKind = type === 'recipe';

  const createRecipes = async () => {
    if (!valid || saving) return;
    setSaving(true);
    // On success the route has moved on to the list.
    if (!(await onCreateRecipes(name.trim(), { recipeIds: chosen, autoAdd: auto }))) setSaving(false);
  };
  const create = async () => {
    if (!valid || saving) return;
    if (recipeKind) return setStep('choose');
    setSaving(true);
    try {
      await onCreate({ type, name: name.trim(), visibility }, type === 'gift' && giftMode);
    } catch {
      toast.show({ text: n.failed, tone: 'warn' });
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      visible
      kind="flow"
      title={n.title}
      onClose={onClose}
      closeLabel={strings.lists.menu.close}
      dirty={name.trim() !== ''}
      footer={<Button label={recipeKind ? t.choose : n.create} variant="olive" block onPress={() => void create()} disabled={!valid || saving || !online} />}
      page={
        step === null
          ? undefined
          : {
              key: step,
              back: { label: strings.sheets.back, onPress: () => setStep(step === 'auto' ? 'choose' : null) },
              node:
                step === 'choose' ? (
                  <ChooseRecipesSheet
                    listName={name.trim()}
                    recipes={recipes.list}
                    photoUrls={recipes.photoUrls}
                    failed={recipes.failed}
                    onRetry={recipes.onRetry}
                    picked={picked}
                    onPick={setPicked}
                    action={t.next}
                    onAction={() => setStep('auto')}
                    dirty
                    online={online}
                    onClose={onClose}
                  />
                ) : (
                  <BottomSheet
                    visible
                    kind="flow"
                    title={t.newTitle}
                    lead={name.trim()}
                    onClose={onClose}
                    closeLabel={strings.lists.menu.close}
                    dirty
                    footer={<Button label={n.create} variant="olive" block busy={saving} onPress={() => void createRecipes()} disabled={saving || !online} />}
                  >
                    <AutoAddCard value={auto} onChange={setAutoAdd} disabled={saving} />
                  </BottomSheet>
                ),
            }
      }
    >
      <View className="gap-6">
        <Text size={15} weight="900" role="heading">
          {n.kind}
        </Text>
        <ListGroup>
          {OFFERED_LIST_TYPES.map((t, i) => (
            <ListRow
              key={t}
              title={strings.lists.types[t].name}
              sub={strings.lists.types[t].hint}
              leading={{ kind: 'list', list: t }}
              trailing={t === type ? { kind: 'check' } : undefined}
              selected={t === type}
              onPress={() => setType(t)}
              last={i === OFFERED_LIST_TYPES.length - 1}
            />
          ))}
        </ListGroup>
      </View>
      {type !== 'classic' && onFollow ? (
        <Pressable role="link" aria-label={`${strings.lists.follow.orFollow[type]}, ${strings.lists.follow.findKindHint[type]}`} onPress={() => onFollow(type)} className={cn('min-h-control-md flex-row items-center gap-12 rounded-[18px] bg-surface-soft px-14 py-12 active:bg-surface-soft-pressed', focusRing)}>
          <View className="min-w-0 flex-1">
            <Text size={15} weight="900">
              {strings.lists.follow.orFollow[type]}
            </Text>
            <Text size={13} weight="700" color="ink-muted">
              {strings.lists.follow.findKindHint[type]}
            </Text>
          </View>
          <Icon name="chevron-right" size={18} color="inkMuted" />
        </Pressable>
      ) : null}
      <TextField label={n.name} value={name} onChangeText={setName} maxLength={80} autoFocus returnKeyType="done" onSubmitEditing={() => void create()} />
      {type === 'gift' ? (
        <Card>
          <SettingRow label={n.giftMode} hint={n.giftModeHint} value={giftMode} onValueChange={setGiftMode} last />
        </Card>
      ) : null}
      {/* A recipe list is always the family's (spec 114 FR-001). */}
      {recipeKind ? null : <VisibilityField value={visibility} onChange={setVisibility} label={n.who} hint={n.whoHint} />}
    </BottomSheet>
  );
}

/** Who sees it: The family · Only me (FR-007, FR-008). */
export function VisibilityField({
  value,
  onChange,
  label,
  hint,
  disabled,
}: {
  value: ListVisibility;
  onChange: (v: ListVisibility) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <View className="gap-6">
      <Text size={15} weight="900" aria-hidden>
        {label}
      </Text>
      <SegmentedControl
        label={label}
        variant="light"
        segments={[
          { key: 'family', label: strings.lists.newList.family },
          { key: 'private', label: strings.lists.newList.me },
        ]}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
      {hint ? (
        <Text variant="caption" weight="600" color="ink-muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
