import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { scale } from '@cocon/quantity';
import { cuisineOf, MAX_VARIANTS, RecipeInput, shopUrl, type Json } from '@cocon/schemas';
import { defineTool, ToolError, type ToolContext } from '../../src/tools.js';
import { fetchPhoto } from '../photos.js';
import { ownRecipe, readRecipe, stepAddOns } from './get.js';
import {
  ADD_ON_WRITING,
  checkStep,
  INGREDIENT_WRITING,
  IngredientIn,
  ingredientRows,
  mentionsIn,
  mentionTargets,
  STEP_WRITING,
  StepIn,
  stepAmountWarning,
  stepFields,
  stepRows,
  ThermometerCheck,
  VARIANT_WRITING,
  VariantIn,
  variantRows,
  type IngredientOut,
  type StepOut,
  type VariantSaveRow,
} from './input.js';
import { assistantLabels, cuisineKey, RecipeId } from './shared.js';

/** The recipe's details as assistants send them (spec 004's RecipeInput, in their words). */
const details = {
  name: z.string().max(80).describe('The recipe’s name, in the language the member speaks with you.'),
  description: z.string().max(140).nullable().optional().describe('One short line about it, in the recipe’s language. Never numbers that scale with the servings ("500 g of pasta"): they won’t update when the cook changes the servings.'),
  serves: z.int().min(1).max(50).describe('How many it serves. If neither the member nor the source says, don’t ask: pick the number these amounts make (often 4; 1 cake may serve 8) and tell the member which one you picked.'),
  total_minutes: z.int().min(1).max(10080).nullable().optional().describe('Total time in minutes, start to finish (resting and proving included). Always send it: estimate it from the steps if the source doesn’t say.'),
  prep_minutes: z.int().min(1).max(10080).nullable().optional().describe('Hands-on time in minutes. Always send it: estimate it from the steps if the source doesn’t say.'),
  cuisine: z.string().max(40).nullable().optional().describe('A cuisine key: american, british, caribbean, chinese, french, german, greek, indian, italian, japanese, korean, latin_american, mexican, middle_eastern, moroccan, portuguese, scandinavian, spanish, thai, turkish, vietnamese, west_african. Leave empty if none fits.'),
  // Spec 051 FR-016, word for word.
  source_text: z
    .string()
    .max(200)
    .nullable()
    .optional()
    .describe(
      "Where the recipe comes from, shown to the family as its Source. Use the most specific real source you know: a book's title and page ('La Cuisine de Mamie · p. 48'), a website's name or URL, a person ('Grandma Jeanne'), a show. If the user gives you a photo or text from a book, magazine or site, put that here. Only if there's no other source, leave it empty and we use your name.",
    ),
  best_months: z
    .array(z.int().min(1).max(12))
    .max(12)
    .optional()
    .describe(
      'Months it’s at its best where the family lives, 1–12: send them for a dish built on seasonal produce (ratatouille: 6–9 in the Northern Hemisphere) or made for a season or occasion (mulled wine, Christmas pudding). Leave empty only for an all-year dish (lasagne).',
    ),
  base_name: z
    .string()
    .max(40)
    .nullable()
    .optional()
    .describe('What the recipe without any version is called next to its versions ("Original", "With meat"). Leave out, or null, for the default: Classic. Only send it when the member names it.'),
};

/** FR-007: the recipe's picture, by address. */
const ImageUrl = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .describe(
    'Highly recommended: the address (https) of a picture of the finished dish, the image file itself and not a page. JPEG or WebP, up to 5 MB. Only an address you really found, never a guessed one. Our Cocon keeps its own copy.',
  );

/** The internet, replaced in tests. */
export const recipeServices = { photo: fetchPhoto };

const PHOTO_BUCKET = 'recipe-photos';
const PHOTO_UNUSABLE =
  'The picture at image_url couldn’t be used: it has to be the public https address of a JPEG or WebP up to 5 MB (not a page or PNG), the site may block it, or 30 pictures were read this hour';

/** The picture, stored in the recipe's folder as the app does (spec 014); null when it can't be had. */
async function storedPhoto(ctx: Pick<ToolContext, 'db' | 'familyId'>, recipeId: string, imageUrl: string): Promise<string | null> {
  const url = shopUrl(imageUrl);
  const photo = url ? await recipeServices.photo(ctx, url) : null;
  if (!photo) return null;
  const path = `${ctx.familyId}/${recipeId}/${randomUUID()}.${photo.type === 'image/webp' ? 'webp' : 'jpg'}`;
  const { error } = await ctx.db.storage.from(PHOTO_BUCKET).upload(path, photo.bytes, { contentType: photo.type, upsert: false });
  return error ? null : path;
}

/** RecipeInput from what was sent, on top of what's there, or the sentence to fix it. */
function recipeInput(sent: Partial<Record<keyof typeof details, unknown>>, current?: Record<string, unknown>) {
  // A stored cuisine outside the list reads as Other (spec 006), so it never blocks another change.
  const merged: Record<string, unknown> = { best_months: [], ...current, ...(current ? { cuisine: cuisineOf(current.cuisine as string | null) } : {}) };
  for (const [k, v] of Object.entries(sent)) if (v !== undefined) merged[k] = v;
  if (typeof sent.cuisine === 'string') merged.cuisine = sent.cuisine.trim() ? cuisineKey(sent.cuisine, false) : null;
  if (typeof merged.base_name === 'string' && !merged.base_name.trim()) merged.base_name = null;
  if (Array.isArray(merged.best_months)) merged.best_months = [...new Set(merged.best_months)].sort((a, b) => a - b);
  const parsed = RecipeInput.safeParse(merged);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ToolError(`${issue?.path.join('.') || 'The recipe'}: ${(issue?.message ?? 'isn’t valid').replace(/\.$/, '')}. Fix it and try again.`);
  }
  return parsed.data;
}

const detailKeys = Object.keys(details) as (keyof typeof details)[];
const pickDetails = (args: Record<string, unknown>) => Object.fromEntries(detailKeys.filter((k) => args[k] !== undefined).map((k) => [k, args[k]]));

/** Saves the whole ingredient and step lists through the app's RPCs (one transaction each). */
async function saveIngredients(ctx: Pick<ToolContext, 'db'>, recipeId: string, rows: readonly IngredientOut[]) {
  const { error } = await ctx.db.rpc('save_recipe_ingredients', { p_recipe_id: recipeId, p_ingredients: rows.map(({ plural: _p, ...r }) => r) as unknown as Json });
  if (error) throw error;
}
async function saveSteps(ctx: Pick<ToolContext, 'db'>, recipeId: string, rows: readonly StepOut[]) {
  const { error } = await ctx.db.rpc('save_recipe_steps', { p_recipe_id: recipeId, p_steps: rows as unknown as Json });
  if (error) throw error;
}
/** The whole variant list (spec 017's save_recipe_variants): variants left out are removed. */
async function saveVariants(ctx: Pick<ToolContext, 'db'>, recipeId: string, rows: readonly VariantSaveRow[]) {
  const { error } = await ctx.db.rpc('save_recipe_variants', { p_recipe_id: recipeId, p_variants: rows as unknown as Json });
  if (error) throw error;
}

const variantsField = z.array(VariantIn).max(MAX_VARIANTS);

/** The saved recipe, with amounts in its steps for the assistant to check (`stepAmountWarning`). */
const withWarnings = <R extends object>(recipe: R, warnings: readonly string[]) => (warnings.length ? { ...recipe, warnings } : recipe);

export const createRecipe = defineTool({
  name: 'create_recipe',
  title: 'Save a new recipe',
  access: 'write',
  needs: 'recipes_edit',
  openWorld: true,
  description: [
    [
      'Save a new recipe. It shows in the app as added by the member, through you. Returns it with its link: share the link.',
      'You can’t see the app, so work in this order (update_recipe follows the same rules):',
      '0. Language: write everything in the language the member speaks with you (French, Spanish or English): name, description, ingredients and their details, step titles and text, tips, timer labels, variants. A source in another language is translated, unless the member wants it kept. Only cuisine keys and units stay as listed.',
      '1. Amounts and units as the member or the source gave them; ask only when one isn’t clear. No servings given: don’t ask, pick a sensible number for the amounts and say so when you reply ("I set it for 4, you can change it").',
      '2. Ingredients, most important first.',
      '3. Steps, then step by step: where a timer, a temperature check or a tip applies and helps.',
      '4. Total and hands-on time, always (estimated from the steps if not given), and best months for a seasonal dish.',
      '5. Variants: save the ones given; after saving, suggest others.',
      '6. A picture, whenever you can find one: the app shows it at the top of the recipe and in the list. Use the source page’s own picture (its og:image or the recipe’s main photo), else search the web for one of this dish, and send its address as image_url. Don’t ask the member for it, and save without one if you find none.',
    ].join('\n'),
    INGREDIENT_WRITING,
    STEP_WRITING,
    ADD_ON_WRITING,
    VARIANT_WRITING,
  ].join('\n\n'),
  input: z.strictObject({
    ...details,
    ingredients: z.array(IngredientIn).max(100).describe('Every ingredient, most important first.'),
    steps: z.array(StepIn).max(100).describe('The method, one step each, in order.'),
    variants: variantsField.optional().describe('Versions and options the member gave.'),
    image_url: ImageUrl.optional(),
  }),
  async run(args, ctx) {
    const input = recipeInput(pickDetails(args));
    // FR-016: no source given, the assistant's name is the source (an unknown one stays empty: the app says "An AI assistant").
    if (!input.source_text?.trim() && assistantLabels[ctx.assistant]) input.source_text = assistantLabels[ctx.assistant];
    const warnings: string[] = [];
    const ingredients = await ingredientRows(ctx, args.ingredients, new Set(), warnings);
    const targets = mentionTargets(ingredients);
    const steps = stepRows(args.steps, targets, undefined, warnings);
    const variants = await variantRows(ctx, args.variants ?? [], { ingredients: targets, steps }, [], warnings);

    const id = randomUUID();
    // Stored first, like the app's, so the recipe is one entry in the activity. Without it, the recipe still saves.
    const photo = args.image_url === undefined ? null : await storedPhoto(ctx, id, args.image_url);
    if (args.image_url !== undefined && !photo) warnings.push(`${PHOTO_UNUSABLE}. The recipe is saved without it: try another address with update_recipe.`);
    const { error } = await ctx.db.from('recipes').insert({ id, family_id: ctx.familyId, ...input, photo_path: photo });
    if (error) throw error;
    try {
      await saveIngredients(ctx, id, ingredients);
      await saveSteps(ctx, id, steps);
      if (variants.length) await saveVariants(ctx, id, variants);
    } catch (e) {
      // Never leave half a recipe: set it aside the app's way (Recently deleted, then gone).
      await ctx.db.from('recipes').update({ deleted_at: new Date().toISOString() }).eq('id', id);
      throw e;
    }
    const saved = withWarnings(await readRecipe(ctx, id), warnings);
    return args.image_url === undefined ? { ...saved, picture: 'None yet. If you can find one of this dish, add it with update_recipe’s image_url.' } : saved;
  },
});

const StepChange = z.strictObject({
  step: z.int().min(1).max(100).describe('The step’s number in for_editing.'),
  name: z.string().max(60).nullable().optional().describe('A new title, or null to remove it.'),
  text: z.string().min(1).max(2000).optional().describe('New text. Start from the step’s text in for_editing.'),
  timer_minutes: z.number().positive().max(1440).nullable().optional().describe('A new timer, or null to remove it.'),
  timer_label: z.string().max(40).nullable().optional(),
  tip: z.string().max(200).nullable().optional().describe('A new tip, or null to remove it.'),
  thermometer_check: ThermometerCheck.nullable().optional().describe('A new temperature check, or null to remove it.'),
});

export const updateRecipe = defineTool({
  name: 'update_recipe',
  title: 'Change a recipe',
  access: 'write',
  needs: 'recipes_edit',
  openWorld: true,
  description: [
    'Change a recipe. Send only what changes: details, the whole ingredient list, the whole step list, step_changes (some steps, by number: "add a tip to step 5") or the whole variant list. Write them by create_recipe’s rules, in the language the recipe is already in.',
    '- scale_to makes it serve more or fewer by default, rescaling every amount. serves alone corrects the number only.',
    '- Start from get_recipe’s for_editing. Whole lists replace what’s there: items with an id are kept, items without one are new, items left out are removed (a removed ingredient leaves the steps too). Send kept ingredients complete. A kept step keeps its title, timer, tip and temperature check unless you send a new one, or null to remove it. Variants are matched by name; [] removes them all.',
    '- Keep source_text as it is once set; change it only if the member asks.',
    '- A recipe without total_minutes, prep_minutes or (for a seasonal dish) best_months: add them with your change. The same for a picture (image_url) when has_photo is false and you can find one. image_url replaces the picture it has: only when the member asks.',
    '- Every change shows in the app’s activity, where the member can undo it. Returns the updated recipe.',
  ].join('\n'),
  input: z.strictObject({
    id: RecipeId,
    ...Object.fromEntries(Object.entries(details).map(([k, v]) => [k, v.optional()])),
    ingredients: z.array(IngredientIn).max(100).optional().describe('The whole new ingredient list.'),
    steps: z.array(StepIn).max(100).optional().describe('The whole new step list.'),
    step_changes: z.array(StepChange).max(100).optional().describe('Changes to some steps, by their number in for_editing. Not with steps.'),
    scale_to: z.int().min(1).max(50).optional().describe('Make the recipe for this many by default: sets serves and rescales every amount. Not with serves or ingredients.'),
    variants: variantsField.optional().describe('The whole new variant list.'),
    image_url: ImageUrl.optional(),
  }) as z.ZodObject<{ id: typeof RecipeId } & { [K in keyof typeof details]: z.ZodOptional<(typeof details)[K]> } & {
    ingredients: z.ZodOptional<z.ZodArray<typeof IngredientIn>>;
    steps: z.ZodOptional<z.ZodArray<typeof StepIn>>;
    step_changes: z.ZodOptional<z.ZodArray<typeof StepChange>>;
    scale_to: z.ZodOptional<z.ZodInt>;
    variants: z.ZodOptional<typeof variantsField>;
    image_url: z.ZodOptional<typeof ImageUrl>;
  }>,
  async run(args, ctx) {
    if (args.steps && args.step_changes) throw new ToolError('Send either steps (the whole list) or step_changes (some steps), not both.');
    if (args.scale_to !== undefined && (args.serves !== undefined || args.ingredients)) throw new ToolError('Send scale_to on its own, without serves or ingredients: it sets both.');
    const before = await ownRecipe(ctx, args.id);
    const sent = pickDetails(args);
    if (args.scale_to !== undefined) sent.serves = args.scale_to;
    const changingDetails = Object.keys(sent).length > 0;
    if (!changingDetails && !args.ingredients && !args.steps && !args.step_changes && !args.variants && args.image_url === undefined) throw new ToolError('Nothing to change: send the fields that change.');

    // Read and check everything before writing anything.
    const { id: _id, ingredients: _i, steps: _s, variants: _v, facts: _f, created_by: _c, source: _src, deleted_at: _d, deleted_by: _db, overrides: _o, followed_from: _ff, followed_maker: _fm, saved_from: _sf, ...current } = before;
    const input = changingDetails ? recipeInput(sent, current) : null;
    const warnings: string[] = [];
    let ingredients = args.ingredients ? await ingredientRows(ctx, args.ingredients, new Set(before.ingredients.map((i) => i.id)), warnings) : null;
    if (args.scale_to !== undefined && args.scale_to !== before.serves) {
      // FR-003: the quantity engine rescales, as the app's servings do; the rows keep everything else.
      const scaled = scale(
        { serves: before.serves, ingredients: before.ingredients.map((i) => ({ ...i, facts: i.catalog_key ? before.facts[i.catalog_key] : null })) },
        { servings: args.scale_to },
      );
      ingredients = scaled.ingredients.map(({ facts, ...row }) => ({ ...row, plural: facts?.plural ?? null }));
    }
    const targets = mentionTargets(ingredients ?? before.ingredients.map((i) => ({ ...i, plural: i.catalog_key ? (before.facts[i.catalog_key]?.plural ?? null) : null })));
    let steps: StepOut[] | null = null;
    if (args.steps) {
      // A kept step keeps its photo: assistants can't add or change step photos (spec 016's are the app's).
      const photos = new Map(before.steps.map((s) => [s.id, s.photo_path ?? null]));
      // A kept step keeps its title and add-ons unless the assistant sends new ones (or null).
      const stored = new Map(before.steps.map((s) => [s.id, stepAddOns(s)]));
      const sent = args.steps.map((st) => (typeof st === 'object' && st.id && stored.has(st.id) ? { ...stored.get(st.id), ...st } : st));
      steps = stepRows(sent, targets, new Set(photos.keys()), warnings).map((s) => ({ ...s, photo_path: photos.get(s.id) ?? null }));
    }
    if (args.step_changes) {
      const rows: StepOut[] = before.steps.map((s) => ({
        id: s.id,
        name: s.name ?? null,
        body: s.body,
        timer_seconds: s.timer_seconds ?? null,
        timer_label: s.timer_label ?? null,
        temp_check_c: s.temp_check_c ?? null,
        temp_check_text: s.temp_check_text ?? null,
        tip: s.tip ?? null,
        photo_path: s.photo_path ?? null,
      }));
      for (const change of args.step_changes) {
        const at = change.step - 1;
        const row = rows[at];
        if (!row) throw new ToolError(`This recipe has ${rows.length} steps, so there’s no step ${change.step}.`);
        const where = `Step ${change.step}`;
        let warning: string | null = null;
        if (change.text !== undefined) {
          // Each ingredient goes in one step: what the other steps mention stays theirs.
          const fields = stepFields({ text: change.text }, where, targets, mentionsIn(rows, at));
          warning = fields.warning;
          row.body = fields.body;
        }
        if (change.name !== undefined) row.name = change.name?.trim() || null;
        if (change.timer_minutes !== undefined) row.timer_seconds = change.timer_minutes === null ? null : Math.round(change.timer_minutes * 60);
        if (change.timer_label !== undefined) row.timer_label = change.timer_label?.trim() || null;
        if (!row.timer_seconds) row.timer_label = null;
        if (change.tip !== undefined) row.tip = change.tip?.trim() || null;
        // The text was checked with its tokens above; a new title or tip here. One warning per step.
        warning ??= stepAmountWarning(where, '', change.name, change.tip);
        if (warning) warnings.push(warning);
        if (change.thermometer_check !== undefined) {
          row.temp_check_c = change.thermometer_check?.celsius ?? null;
          row.temp_check_text = change.thermometer_check?.text?.trim() || null;
        }
        checkStep(row, where, at);
      }
      steps = rows;
    }
    const variants = args.variants
      ? await variantRows(ctx, args.variants, { ingredients: targets, steps: steps ?? before.steps }, before.variants, warnings)
      : null;

    // Last of the checks: it reaches the internet. The photo it had stays stored, for Undo.
    const photo = args.image_url === undefined ? null : await storedPhoto(ctx, args.id, args.image_url);
    if (args.image_url !== undefined && !photo) throw new ToolError(`${PHOTO_UNUSABLE}. Nothing was changed: try another address, or leave image_url out.`);

    const saved: string[] = [];
    const parts: [string, () => Promise<void>][] = [];
    if (input || photo)
      parts.push([
        input ? 'details' : 'picture',
        async () => {
          const { photo_path: _photo, ...fields } = input ?? {};
          const { error } = await ctx.db.from('recipes').update({ ...fields, ...(photo ? { photo_path: photo } : {}) }).eq('id', args.id);
          if (error) throw error;
        },
      ]);
    if (ingredients) parts.push(['ingredients', () => saveIngredients(ctx, args.id, ingredients)]);
    if (steps) parts.push(['steps', () => saveSteps(ctx, args.id, steps)]);
    if (variants) parts.push(['variants', () => saveVariants(ctx, args.id, variants)]);
    for (const [part, save] of parts) {
      try {
        await save();
      } catch {
        if (!saved.length) throw new ToolError(`Couldn’t save the ${part}. Nothing changed; try again.`);
        // What did save is in the activity log (the database logs every write), so it can be undone.
        throw new ToolError(`Saved the ${saved.join(' and ')}, but couldn’t save the ${part}. Try that part again.`);
      }
      saved.push(part);
    }
    return withWarnings(await readRecipe(ctx, args.id), warnings);
  },
});

export const deleteRecipe = defineTool({
  name: 'delete_recipe',
  title: 'Delete a recipe',
  access: 'delete',
  needs: 'recipes_delete',
  description:
    'Delete a recipe. It goes to Recently deleted in the app for 30 days, where the member can restore it (Settings › Recently deleted); after that it’s gone. Make sure the member means this recipe.',
  input: z.strictObject({ id: RecipeId }),
  async run(args, ctx) {
    const recipe = await ownRecipe(ctx, args.id);
    // The app's soft delete (spec 018): the database stamps who and when.
    const { data, error } = await ctx.db.from('recipes').update({ deleted_at: new Date().toISOString() }).eq('id', args.id).is('deleted_at', null).select('id');
    if (error) throw error;
    if (data.length === 0) throw new ToolError('There’s no recipe with that id in this family. Use search_recipes to find it.');
    ctx.tracker.track('recipe_deleted', { source: ctx.assistant });
    return { deleted: true, name: recipe.name, restore: 'It’s in Recently deleted for 30 days: the member can restore it from Settings › Recently deleted in the app.' };
  },
});
