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
  const events = await page.evaluate(() => window.__gestureEvents ?? []);
  expect(events).toEqual([]);
});

test("pre-armed playback fires each of the five actions once", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/r/air-fried-chicken-wings?arm=1");
  await expect(page.getByRole("heading", { name: /Buttermilk Marinade/ })).toBeVisible();
  await page.getByRole("button", { name: "Start camera" }).click();
  await page.waitForFunction(
    () => (window.__gestureTrace ?? []).some((frame) => frame.tMs > 11000),
    undefined,
    { timeout: 30_000 },
  );
  const events = await page.evaluate(() => window.__gestureEvents ?? []);
  const trace = await page.evaluate(() => window.__gestureTrace ?? []);
  const liveRuns = gestureRuns(
    trace.map((frame) => ({
      tMs: frame.tMs,
      gesture: frame.gesture as GestureName,
      confidence: frame.confidence,
      handScore: frame.handScore,
    })),
  ).filter((run) => run.gesture !== "none" && run.durationMs >= 200);
  console.log(
    JSON.stringify(
      {
        events,
        runs: liveRuns.map((run) => ({ gesture: run.gesture, start: Math.round(run.startMs), hold: Math.round(run.durationMs) })),
        aroundNext: trace
          .filter((frame) => frame.tMs > 6800 && frame.tMs < 8600)
          .map((frame) => `${Math.round(frame.tMs)} ${frame.gesture} ${frame.thumbAngleDeg ?? ""}`),
      },
      null,
      2,
    ),
  );
  const actions = events.map((event) => (event.type === "scroll" ? `scroll-${event.direction}` : event.type));
  expect(actions).toEqual(["mark-done", "scroll-up", "scroll-down", "next", "previous"]);
  const at = (type: string, direction?: string) => events.find((event) => event.type === type && (direction == null || event.direction === direction))!.tMs;
  expect(at("mark-done")).toBeGreaterThan(400);
  expect(at("mark-done")).toBeLessThan(2600);
  expect(at("scroll", "up")).toBeGreaterThan(2400);
  expect(at("scroll", "up")).toBeLessThan(5200);
  expect(at("scroll", "down")).toBeGreaterThan(4800);
  expect(at("scroll", "down")).toBeLessThan(7600);
  expect(at("next")).toBeGreaterThan(6400);
  expect(at("next")).toBeLessThan(9200);
  expect(at("previous")).toBeGreaterThan(8200);
  expect(at("previous")).toBeLessThan(11200);
});
