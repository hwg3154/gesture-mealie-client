import { describe, expect, it } from "vitest";
import { isSectionHeader, referencedIds, stepHeadingText, stepId } from "./steps";

describe("recipe text rules", () => {
  it("uses summary only when title is blank, and the number when both are blank", () => {
    expect(stepHeadingText({ title: "", summary: "Buttermilk Marinade" })).toBe("Buttermilk Marinade");
    expect(stepHeadingText({ title: "Make the rice", summary: "Do not show this summary" })).toBe("Make the rice");
    expect(stepHeadingText({ title: null, summary: null })).toBeNull();
    expect(stepHeadingText({ title: "  ", summary: "  " })).toBeNull();
  });

  it("treats a null title with a display as a checkable row", () => {
    expect(isSectionHeader({ title: null, display: "1 onion" })).toBe(false);
    expect(isSectionHeader({ title: "Aromatics", display: "" })).toBe(true);
    expect(isSectionHeader({ title: "Aromatics", display: "1 onion" })).toBe(false);
  });

  it("falls back to the step index when the id is missing and highlights only real references", () => {
    expect(stepId({ id: null }, 3)).toBe("index:3");
    expect(stepId({ id: "abc" }, 3)).toBe("abc");
    expect([...referencedIds({ ingredientReferences: [] })]).toEqual([]);
    expect([...referencedIds({ ingredientReferences: [{ referenceId: "ing-1" }] })]).toEqual(["ing-1"]);
  });
});
