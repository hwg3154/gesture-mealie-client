import { describe, expect, it } from "vitest";
import { sanitizeStepHtml } from "./sanitize";
import wings from "../fixtures/mealie/r-air-fried-chicken-wings.json";

describe("step html", () => {
  it("keeps a same-origin recipe image and drops hostile markup", () => {
    const step = (wings as { recipeInstructions: { text: string }[] }).recipeInstructions[0].text;
    const html = sanitizeStepHtml(
      `${step}<script>alert(1)</script><img src="https://evil.example/x.png"><img src="//evil.example/x.png"><img src="javascript:alert(1)"><img src="/api/media/recipes/00000000-0000-4000-8000-000000000001/assets/marinade.jpg" onerror="alert(1)" srcset="https://evil.example/a.jpg">`,
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("evil.example");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("srcset");
    expect(html).toContain('src="/api/media/recipes/4bac32ba-0849-4b23-a573-5f769dbd4c47/assets/img-9275-jpg.JPG"');
    expect(html).toContain('src="/api/media/recipes/00000000-0000-4000-8000-000000000001/assets/marinade.jpg"');
  });

  it("keeps http links and neutralizes other hrefs", () => {
    const html = sanitizeStepHtml('<a href="https://example.com/recipe">Recipe</a><a href="javascript:alert(1)">Bad</a>');
    expect(html).toContain('href="https://example.com/recipe"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toContain("javascript:");
  });
});
