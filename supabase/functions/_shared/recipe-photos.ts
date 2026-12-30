// Specs 019 and 114: a shared recipe as the database gives it, and which of its photos may be signed.
// Shared by the functions that open one: `shared-recipe` and `shared-list`.

/** A stored photo (packages/schemas/recipes.ts PhotoPath). */
const PHOTO = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|webp)$/;

export interface Shared {
  photo_prefix: string;
  recipe: {
    photo_path: string | null;
    steps: { photo_path: string | null }[];
    variants: { changes: unknown }[];
  } & Record<string, unknown>;
}

/** A photo in this folder, whatever a row says. */
export const ownPhoto = (path: unknown, folder: string): path is string => typeof path === 'string' && PHOTO.test(path) && path.startsWith(folder);

/** Every photo the page can show: the header, the steps and the steps variants add. */
export function photoPaths(shared: Shared): string[] {
  const added = shared.recipe.variants.flatMap((v) =>
    Array.isArray(v.changes)
      ? v.changes.flatMap((c: unknown) => {
          const step = (c as { type?: unknown; step?: { photo_path?: unknown } } | null)?.step;
          return (c as { type?: unknown })?.type === 'add_step' && typeof step?.photo_path === 'string' ? [step.photo_path] : [];
        })
      : [],
  );
  const all = [shared.recipe.photo_path, ...shared.recipe.steps.map((s) => s.photo_path), ...added];
  return [...new Set(all.filter((p) => ownPhoto(p, shared.photo_prefix)))];
}
