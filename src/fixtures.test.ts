import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("committed mealie fixtures", () => {
  it("keeps the captured list and search envelopes", () => {
    const list = JSON.parse(readFileSync(path.join(process.cwd(), "fixtures/mealie/list.json"), "utf8")) as { items: unknown[] };
    const search = JSON.parse(readFileSync(path.join(process.cwd(), "fixtures/mealie/search.json"), "utf8")) as { items: unknown[] };
    expect(list.items).toHaveLength(7);
    expect(search.items.length).toBeGreaterThan(0);
  });

  it("has a full capture for every listed recipe", () => {
    const list = JSON.parse(readFileSync(path.join(process.cwd(), "fixtures/mealie/list.json"), "utf8")) as {
      items: { id: string; slug: string; name: string }[];
    };
    expect(list.items).toHaveLength(7);
    for (const item of list.items) {
      const recipe = JSON.parse(readFileSync(path.join(process.cwd(), "fixtures/mealie", `r-${item.slug}.json`), "utf8")) as {
        id: string;
        slug: string;
        name: string;
        recipeInstructions: unknown[];
      };
      expect(recipe.id).toBe(item.id);
      expect(recipe.slug).toBe(item.slug);
      expect(recipe.name).toBe(item.name);
      expect(recipe.recipeInstructions.length).toBeGreaterThan(0);
    }
  });
});
