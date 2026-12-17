import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { calmFrame, readFrame, type Landmark, type RawHand } from "./interpret";
import { initialSession, stepSession, type SessionEvent } from "./session";

type DumpFrame = {
  tMs: number;
  hands: { handedness: string; score: number; landmarks: number[][] }[];
};

const dump = JSON.parse(readFileSync(path.join(process.cwd(), "fixtures/test/gesture-frames.json"), "utf8")) as {
  frames: DumpFrame[];
};

function handsAt(tMs: number): RawHand[] {
  let chosen: DumpFrame | null = null;
  for (const frame of dump.frames) {
    if (frame.tMs > tMs) break;
    chosen = frame;
  }
  if (!chosen || tMs - chosen.tMs > 50) return [];
  return chosen.hands.map((hand) => ({
    handedness: hand.handedness,
    score: hand.score,
    landmarks: hand.landmarks.map(([x, y, z]) => ({ x, y, z })),
  }));
}

function replay(interval: number, phase: number): SessionEvent[] {
  let state = { ...initialSession(), armed: true, mode: "listening" as const };
  let previous: Landmark[] | null = null;
  let previousT: number | null = null;
  const events: SessionEvent[] = [];
  const end = dump.frames[dump.frames.length - 1].tMs + interval;
  for (let tMs = phase; tMs <= end; tMs += interval) {
    const raw = readFrame(handsAt(tMs));
    const read = calmFrame(previous, raw, previousT == null ? 0 : tMs - previousT);
    if (raw.kind === "pose") previous = raw.landmarks;
    previousT = tMs;
    const out = stepSession(state, { tMs, read, sampleMs: interval });
    state = out.state;
    events.push(...out.events);
  }
  return events;
}

function actionNames(events: SessionEvent[]): string[] {
  return events.map((event) => (event.type === "scroll" ? `scroll-${event.direction}` : event.type));
}

describe("resampled clip at a coarse analysis rate", () => {
  for (const interval of [33, 67, 100, 133]) {
    it(`fires the five actions once, in order, at ${interval}ms`, () => {
      for (let phase = 0; phase < interval; phase += 1) {
        const names = actionNames(replay(interval, phase));
        expect(names, `phase ${phase}`).toEqual(["mark-done", "scroll-up", "scroll-down", "next", "previous"]);
      }
    });
  }
});
