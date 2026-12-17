export type StepLike = {
  id?: string | null;
  title?: string | null;
  summary?: string | null;
  text?: string | null;
  ingredientReferences?: { referenceId?: string | null }[] | null;
};

export type IngredientLike = {
  title?: string | null;
  display?: string | null;
  referenceId?: string | null;
};

export function stepId(step: StepLike, index: number): string {
  const id = step.id?.trim();
  return id ? id : `index:${index}`;
}

/** Title wins. Summary is the heading only when title is blank. Null means no text heading. */
export function stepHeadingText(step: StepLike): string | null {
  const title = (step.title ?? "").trim();
  if (title) return title;
  const summary = (step.summary ?? "").trim();
  if (summary) return summary;
  return null;
}

export function isSectionHeader(ingredient: IngredientLike): boolean {
  return (ingredient.title ?? "").trim().length > 0 && (ingredient.display ?? "").trim().length === 0;
}

export function referencedIds(step: StepLike): Set<string> {
  const ids = new Set<string>();
  for (const ref of step.ingredientReferences ?? []) {
    if (ref.referenceId) ids.add(ref.referenceId);
  }
  return ids;
}
