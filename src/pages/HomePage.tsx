import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useRecipes } from "../queries";
import { useUi } from "../ui";

function useDebounced(value: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

export function HomePage() {
  const { openSettings } = useUi();
  const [params] = useSearchParams();
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search, 250);
  const [page, setPage] = useState(1);
  const recipes = useRecipes(debounced, page);

  useEffect(() => {
    setPage(1);
  }, [debounced]);

  useEffect(() => {
    if (params.get("focus") === "1") document.getElementById("recipe-search")?.focus();
  }, [params]);

  return (
    <main className="page">
      <header className="topbar">
        <h1>Recipes</h1>
        <button type="button" onClick={openSettings}>
          Settings
        </button>
      </header>
      <label className="field">
        Search
        <input
          id="recipe-search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search recipes"
          autoComplete="off"
        />
      </label>
      {recipes.isLoading && <p>Loading recipes…</p>}
      {recipes.isError && <p role="alert">Could not load recipes.</p>}
      {recipes.data && (
        <>
          <p>
            {recipes.data.total} {recipes.data.total === 1 ? "recipe" : "recipes"}
          </p>
          {recipes.data.items.length === 0 && <p>No recipes match.</p>}
          <div className="cards">
            {recipes.data.items.map((item) => (
              <Link key={item.id} to={`/r/${item.slug}`} className="card">
                {item.image ? (
                  <img src={`/api/media/recipes/${item.id}/images/tiny-original.webp`} alt="" />
                ) : (
                  <div className="card-fallback" />
                )}
                <h2>{item.name}</h2>
                {item.description && <p>{item.description}</p>}
                {item.totalTime && <p>{item.totalTime}</p>}
              </Link>
            ))}
          </div>
          {recipes.data.total_pages > 1 && (
            <div className="row">
              <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>
                Previous page
              </button>
              <button
                type="button"
                disabled={page >= recipes.data.total_pages}
                onClick={() => setPage((current) => current + 1)}
              >
                Next page
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
