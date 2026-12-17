import { stepId, type IngredientLike, type StepLike } from "./steps";

export const PROGRESS_KEY = "gesture-mealie.progress.v1";
export const TOKEN_KEY = "gesture-mealie.token";
export const CHEAT_KEY = "gesture-mealie.cheatsheet.dismissed";

export type RecipeProgress = {
  stepIndex: number;
  completedStepIds: string[];
  checkedIngredientRefs: string[];
  updatedAt: string;
};

type Store = Record<string, Record<string, RecipeProgress>>;

function readStore(): Store {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Store;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: Store) {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(store));
}

export function loadProgress(userId: string, recipeId: string): RecipeProgress | null {
  return readStore()[userId]?.[recipeId] ?? null;
}

export function saveProgress(userId: string, recipeId: string, progress: RecipeProgress) {
  const store = readStore();
  const user = { ...(store[userId] ?? {}), [recipeId]: progress };
  writeStore({ ...store, [userId]: user });
}

export function clearProgress(userId: string, recipeId: string) {
  const store = readStore();
  if (!store[userId]) return;
  const user = { ...store[userId] };
  delete user[recipeId];
  writeStore({ ...store, [userId]: user });
}

export function reconcileProgress(
  saved: RecipeProgress,
  steps: StepLike[],
  ingredients: IngredientLike[],
): RecipeProgress {
  const ids = new Set(steps.map((step, index) => stepId(step, index)));
  const refs = new Set(ingredients.map((item) => item.referenceId).filter((id): id is string => Boolean(id)));
  const last = Math.max(steps.length - 1, 0);
  return {
    stepIndex: Math.min(Math.max(saved.stepIndex ?? 0, 0), last),
    completedStepIds: (saved.completedStepIds ?? []).filter((id) => ids.has(id)),
    checkedIngredientRefs: (saved.checkedIngredientRefs ?? []).filter((id) => refs.has(id)),
    updatedAt: saved.updatedAt,
  };
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function forgetToken() {
  localStorage.removeItem(TOKEN_KEY);
}
