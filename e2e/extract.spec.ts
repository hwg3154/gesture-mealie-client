import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { expect, test } from "@playwright/test";

test.skip(!process.env.UPDATE_FRAMES, "set UPDATE_FRAMES=1 to regenerate landmark fixtures");

test.beforeAll(() => {
  if (fs.existsSync("/tmp/gesture-frames/f0001.jpg")) return;
  fs.mkdirSync("/tmp/gesture-frames", { recursive: true });
  execFileSync(
    "ffmpeg",
    ["-y", "-i", "fixtures/test/gestures_sample_00a4.mp4", "-q:v", "3", "/tmp/gesture-frames/f%04d.jpg"],
    { stdio: "inherit" },
  );
});

test("writes per-frame landmarks from the sample clip", async ({ page }) => {
  test.setTimeout(300_000);
  const params = new URLSearchParams({
    every: process.env.FRAME_EVERY || "1",
    ...(process.env.FRAME_START ? { start: process.env.FRAME_START } : {}),
    ...(process.env.FRAME_LIMIT ? { limit: process.env.FRAME_LIMIT } : {}),
    ...(process.env.HAND_CONFIDENCE ? { confidence: process.env.HAND_CONFIDENCE } : {}),
    ...(process.env.HAND_MODE ? { mode: process.env.HAND_MODE } : {}),
  });
  await page.goto(`/dev/landmarks?${params.toString()}`);
  await expect(page.getByTestId("dump-status")).toHaveText("done", { timeout: 240_000 });
  const dump = await page.evaluate(() => (window as unknown as { __landmarkDump: { frames: { tMs: number; gesture: string; hands: unknown[] }[] } }).__landmarkDump);
  fs.writeFileSync(process.env.FRAME_LIMIT ? "/tmp/probe-frames.json" : "fixtures/test/gesture-frames.json", JSON.stringify(dump));
  const counts = new Map<string, number>();
  let withHands = 0;
  for (const frame of dump.frames) {
    counts.set(frame.gesture, (counts.get(frame.gesture) ?? 0) + 1);
    if (frame.hands.length > 0) withHands += 1;
  }
  console.log(JSON.stringify({ frames: dump.frames.length, withHands, counts: Object.fromEntries(counts) }));
  expect(withHands).toBeGreaterThan(process.env.FRAME_LIMIT ? 0 : 20);
});
