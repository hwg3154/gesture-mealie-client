import { getToken } from "./progress";

export type RecipeSummary = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  totalTime: string | null;
  image: string | null;
};

export type Page<T> = {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
  items: T[];
  next: string | null;
  previous: string | null;
};

export type Ingredient = {
  title: string | null;
  display: string | null;
  referenceId: string;
  note?: string | null;
};

export type RecipeStep = {
  id: string | null;
  title: string | null;
  summary: string | null;
  text: string;
  ingredientReferences: { referenceId: string }[];
};

export type RecipeNote = { title?: string | null; text?: string | null };

export type Recipe = RecipeSummary & {
  recipeIngredient: Ingredient[];
  recipeInstructions: RecipeStep[];
  notes?: RecipeNote[];
};

export type User = {
  id: string;
  username: string;
  fullName: string;
  household?: unknown;
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let onUnauthorized = () => {};

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

export function isMockMode(): boolean {
  return import.meta.env.MODE === "mock";
}

const ANSWER_MS = 8000;

export async function api<T>(path: string, init?: { token?: string | null }): Promise<T> {
  const explicit = init !== undefined && "token" in init;
  const token = explicit ? init.token : getToken();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Language": "en-US",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ANSWER_MS);
  let response: Response;
  try {
    response = await fetch(path, { headers, signal: controller.signal });
  } catch {
    throw new ApiError(0, "Mealie did not answer.");
  } finally {
    window.clearTimeout(timer);
  }
  if (response.status === 401 && !explicit) onUnauthorized();
  if (!response.ok) {
    const silent = response.status === 502 || response.status === 504;
    throw new ApiError(
      response.status,
      response.status === 401 ? "Mealie rejected that token." : silent ? "Mealie did not answer." : `Request failed (${response.status}).`,
    );
  }
  return (await response.json()) as T;
}

export function recipeListPath(search: string, page: number): string {
  const params = new URLSearchParams({
    page: String(page),
    perPage: "24",
    orderBy: "name",
    orderDirection: "asc",
  });
  if (search.trim()) params.set("search", search.trim());
  return `/api/recipes?${params.toString()}`;
}
