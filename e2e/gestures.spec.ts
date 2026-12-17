import { expect, test } from "@playwright/test";
import { gestureRuns, type GestureFrame } from "../src/gestures/runs";
import type { GestureName } from "../src/gestures/interpret";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("gesture-mealie.cheatsheet.dismissed", "1");
  });
});

test("classifies the sample video and does not act while unarmed", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/r/air-fried-chicken-wings");
  await expect(page.getByRole("heading", { name: /Buttermilk Marinade/ })).toBeVisible();
  await page.getByRole("button", { name: "Start camera" }).click();
  await page.waitForFunction(() => (window.__gestureTrace?.length ?? 0) > 3, undefined, { timeout: 30_000 });
  await page.waitForFunction(() => (window.__gestureTrace ?? []).some((frame) => frame.tMs > 11000), undefined, { timeout: 30_000 });
  const trace = await page.evaluate(() => window.__gestureTrace ?? []);
  const frames: GestureFrame[] = trace.map((frame) => ({
    tMs: frame.tMs,
    gesture: frame.gesture as GestureName,
    confidence: frame.confidence,
    handScore: frame.handScore,
  }));
  const runs = gestureRuns(frames).filter((run) => run.gesture !== "none" && run.durationMs >= 250);
  console.log(
    JSON.stringify(
      {
        video: { width: trace[0]?.videoWidth, height: trace[0]?.videoHeight },
        armed: trace.some((frame) => frame.armed),
        runs: runs.map((run) => ({
          gesture: run.gesture,
          start: Number((run.startMs / 1000).toFixed(2)),
          hold: Number((run.durationMs / 1000).toFixed(2)),
          confidence: Number(run.meanConfidence.toFixed(2)),
          handScore: run.meanHandScore == null ? null : Number(run.meanHandScore.toFixed(2)),
        })),
      },
      null,
      2,
    ),
  );
  expect(trace.every((frame) => frame.armed === false)).toBe(true);
  expect(await page.getByTestId("step-position").innerText()).toContain("Step 1 of");
  expect(await page.locator("[data-ingredient-check]:checked").count()).toBe(0);
  expect(await page.getByTestId("camera-state").innerText()).not.toBe("Paused");
  const names = runs.map((run) => run.gesture);
  expect(names).toContain("mark-done");
  expect(names).toContain("scroll-up");
  expect(names).toContain("scroll-down");
  expect(names).toContain("next");
  expect(names).toContain("previous");
  expect(names.indexOf("mark-done")).toBeLessThan(names.indexOf("scroll-up"));
  expect(names.indexOf("scroll-up")).toBeLessThan(names.indexOf("scroll-down"));
  expect(names.indexOf("scroll-down")).toBeLessThan(names.indexOf("next"));
  expect(names.indexOf("next")).toBeLessThan(names.indexOf("previous"));
  const after = frames.filter((frame) => frame.tMs > 10800 && frame.gesture !== "none");
  expect(after).toEqual([]);
});
