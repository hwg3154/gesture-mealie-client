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
});
