import { describe, expect, it } from "vitest";
import { applyScroll, pickScrollTarget } from "./scroll";

describe("scroll target", () => {
  it("scrolls the step when it overflows and the ingredients otherwise", () => {
    expect(pickScrollTarget({ scrollTop: 0, scrollHeight: 800, clientHeight: 400 }, { scrollTop: 0, scrollHeight: 900, clientHeight: 300 })).toBe("step");
    expect(pickScrollTarget({ scrollTop: 0, scrollHeight: 400, clientHeight: 400 }, { scrollTop: 0, scrollHeight: 900, clientHeight: 300 })).toBe("ingredients");
  });

  it("moves a quarter of the pane and stops at the end without a further change", () => {
    const box = { scrollTop: 0, scrollHeight: 800, clientHeight: 400 };
    expect(applyScroll(box, "down")).toBe(true);
    expect(box.scrollTop).toBe(100);
    box.scrollTop = 400;
    expect(applyScroll(box, "down")).toBe(false);
    expect(box.scrollTop).toBe(400);
    expect(applyScroll(box, "up")).toBe(true);
    expect(box.scrollTop).toBe(300);
  });
});
