import { useQuery } from "@tanstack/react-query";
import { api, recipeListPath, type Page, type Recipe, type RecipeSummary, type User } from "./api";
import { useAuth } from "./auth";

export function useMe() {
  const { loggedIn } = useAuth();
  return useQuery({
    queryKey: ["me"],
    queryFn: () => api<User>("/api/users/self"),
    staleTime: 5 * 60 * 1000,
    retry: false,
    enabled: loggedIn,
  });
}

export function useRecipes(search: string, page: number) {
  const { loggedIn } = useAuth();
  return useQuery({
    queryKey: ["recipes", { search, page }],
    queryFn: () => api<Page<RecipeSummary>>(recipeListPath(search, page)),
    staleTime: 5 * 60 * 1000,
    retry: false,
    enabled: loggedIn,
  });
}

export function useRecipe(slug: string) {
  const { loggedIn } = useAuth();
  return useQuery({
    queryKey: ["recipe", slug],
    queryFn: () => api<Recipe>(`/api/recipes/${encodeURIComponent(slug)}`),
    staleTime: 5 * 60 * 1000,
    retry: false,
    enabled: loggedIn && slug.length > 0,
  });
}
