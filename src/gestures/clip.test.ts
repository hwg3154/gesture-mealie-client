import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readFrame, type GestureName, type RawHand } from "./interpret";
import { gestureRuns } from "./runs";
import { initialSession, stepSession } from "./session";

type Dump = {
  frames: {
    tMs: number;
    hands: { handedness: string; score: number; landmarks: number[][] }[];
  }[];
};

const dump = JSON.parse(readFileSync(path.join(process.cwd(), "fixtures/test/gesture-frames.json"), "utf8")) as Dump;

const frames = dump.frames.map((frame) => {
  const hands: RawHand[] = frame.hands.map((hand) => ({
    handedness: hand.handedness,
    score: hand.score,
    landmarks: hand.landmarks.map(([x, y, z]) => ({ x, y, z })),
  }));
  const read = readFrame(hands);
  return {
    tMs: frame.tMs,
    gesture: (read.kind === "pose" ? read.pose.gesture : "none") as GestureName,
    confidence: read.kind === "pose" ? read.pose.confidence : 0,
    handScore: read.kind === "pose" ? read.handScore : null,
    facing: read.kind === "pose" ? read.pose.facing : null,
    thumbAngleDeg: read.kind === "pose" ? read.pose.thumbAngleDeg : null,
    hands,
  };
});

function majority(start: number, end: number): GestureName {
  const counts = new Map<GestureName, number>();
  for (const frame of frames) {
    if (frame.tMs < start || frame.tMs > end) continue;
    counts.set(frame.gesture, (counts.get(frame.gesture) ?? 0) + 1);
  }
  let best: GestureName = "none";
  let n = 0;
  for (const [gesture, count] of counts) {
    if (count > n) {
      best = gesture;
      n = count;
    }
  }
  return best;
}

describe("gesture clip", () => {
  it("labels the five holds and does not arm or act while disarmed", () => {
    expect(majority(1100, 1700)).toBe("mark-done");
    expect(majority(3500, 4000)).toBe("scroll-up");
    expect(majority(5800, 6500)).toBe("scroll-down");
    expect(majority(7600, 8100)).toBe("next");
    expect(majority(9500, 10200)).toBe("previous");

    const l = frames.filter((frame) => frame.tMs >= 1100 && frame.tMs <= 1700 && frame.gesture === "mark-done");
    expect(l.length).toBeGreaterThan(0);
    expect(l.every((frame) => (frame.thumbAngleDeg ?? 0) > 90 && (frame.thumbAngleDeg ?? 0) < 125)).toBe(true);
    expect(l.every((frame) => frame.facing === "palm")).toBe(true);

    const next = frames.filter((frame) => frame.tMs >= 7600 && frame.tMs <= 8100 && frame.gesture === "next");
    expect(next.every((frame) => (frame.thumbAngleDeg ?? 0) > 125)).toBe(true);
    const previous = frames.filter((frame) => frame.tMs >= 9500 && frame.tMs <= 10200 && frame.gesture === "previous");
    expect(previous.every((frame) => Math.abs(frame.thumbAngleDeg ?? 90) < 60)).toBe(true);

    const runs = gestureRuns(frames).filter((run) => run.gesture !== "none" && run.durationMs >= 400);
    const collapsed = runs.map((run) => run.gesture).filter((gesture, index, all) => index === 0 || gesture !== all[index - 1]);
    expect(collapsed).toEqual([
      "mark-done",
      "open-palm",
      "scroll-up",
      "open-palm",
      "scroll-down",
      "next",
      "previous",
    ]);
    expect(runs.filter((run) => run.gesture === "open-palm").every((run) => run.durationMs < 700)).toBe(true);
    expect(runs.find((run) => run.gesture === "scroll-up")!.startMs).toBeGreaterThan(3000);
    expect(runs.find((run) => run.gesture === "scroll-down")!.startMs).toBeGreaterThan(5000);

    let state = initialSession();
    const events = [];
    for (const frame of frames) {
      const out = stepSession(state, { tMs: frame.tMs, read: readFrame(frame.hands) });
      state = out.state;
      events.push(...out.events);
    }
    expect(events).toEqual([]);
    expect(state.armed).toBe(false);

    const table = runs.map((run) => ({
      gesture: run.gesture,
      start: (run.startMs / 1000).toFixed(2),
      end: (run.endMs / 1000).toFixed(2),
      hold: (run.durationMs / 1000).toFixed(2),
      confidence: run.meanConfidence.toFixed(2),
      handScore: run.meanHandScore == null ? "" : run.meanHandScore.toFixed(2),
    }));
    console.log(JSON.stringify(table, null, 2));
  });
});
