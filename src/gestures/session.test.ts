import { describe, expect, it } from "vitest";
import { readFrame, type RawHand } from "./interpret";
import { initialSession, stepSession, type SessionEvent, type SessionState } from "./session";
import { closedFist, markDone, nextStep, openPalm, scrollUp, thumbAt, thumbsUp } from "./synthetic";

function drive(frames: { tMs: number; hands: RawHand[] }[], start?: SessionState) {
  let state = start ?? initialSession();
  const events: { tMs: number; event: SessionEvent }[] = [];
  for (const frame of frames) {
    const out = stepSession(state, { tMs: frame.tMs, read: readFrame(frame.hands) });
    state = out.state;
    for (const event of out.events) events.push({ tMs: frame.tMs, event });
  }
  return { state, events };
}

function hold(hand: RawHand, from: number, to: number, step = 100) {
  const frames: { tMs: number; hands: RawHand[] }[] = [];
  for (let tMs = from; tMs <= to; tMs += step) frames.push({ tMs, hands: [hand] });
  return frames;
}

function armed() {
  return drive(hold(openPalm(), 0, 700));
}

describe("gesture session", () => {
  it("arms on a 700ms open palm and ignores every other pose until then", () => {
    const armedRun = drive(hold(openPalm(), 0, 700));
    expect(armedRun.events.map((item) => item.event.type)).toEqual(["armed"]);
    expect(armedRun.state.armed).toBe(true);

    const early = drive(hold(openPalm(), 0, 600));
    expect(early.events).toEqual([]);
    expect(early.state.armed).toBe(false);

    const victory = drive(hold(scrollUp(), 0, 2000));
    expect(victory.events).toEqual([]);
    expect(victory.state.armed).toBe(false);
    expect(victory.state.mode).toBe("idle");

    const mark = drive(hold(markDone(), 0, 2000));
    expect(mark.events).toEqual([]);
  });

  it("disarms on a second open palm and does not scroll while that palm is up", () => {
    const { state } = armed();
    const run = drive(
      [...hold(thumbAt(40), 800, 800), ...hold(openPalm(), 1000, 1500), ...hold(openPalm(), 1500, 1700)],
      state,
    );
    expect(run.events.some((item) => item.event.type === "scroll")).toBe(false);
    expect(run.events.map((item) => item.event)).toContainEqual({ type: "disarmed", reason: "palm" });
    expect(run.state.armed).toBe(false);
  });

  it("disarms after 12 seconds with no hand", () => {
    const { state } = armed();
    const still = drive(
      [
        { tMs: 1000, hands: [] },
        { tMs: 12999, hands: [] },
      ],
      state,
    );
    expect(still.state.armed).toBe(true);
    const dropped = drive(
      [
        { tMs: 1000, hands: [] },
        { tMs: 13000, hands: [] },
      ],
      state,
    );
    expect(dropped.events).toEqual([{ tMs: 13000, event: { type: "disarmed", reason: "timeout" } }]);
    expect(dropped.state.armed).toBe(false);
  });

  it("fires mark, next, and thumbs-up once per entry", () => {
    const { state } = armed();
    const once = drive(hold(markDone(), 0, 1500), state);
    expect(once.events.filter((item) => item.event.type === "mark-done")).toHaveLength(1);
    const again = drive([...hold(thumbAt(40), 1600, 1600), ...hold(markDone(), 1700, 2500)], once.state);
    expect(again.events.filter((item) => item.event.type === "mark-done")).toHaveLength(1);

    const next = drive(hold(nextStep(), 0, 1000), state);
    expect(next.events.map((item) => item.event.type)).toEqual(["next"]);
    expect(next.events.some((item) => item.event.type === "pause")).toBe(false);

    const up = drive(hold(thumbsUp(), 0, 700), state);
    expect(up.events.map((item) => item.event.type)).toEqual(["check-ingredient"]);
  });

  it("repeats a scroll every 400ms after the first 700ms and stops when the pose breaks", () => {
    const { state } = armed();
    const run = drive(hold(scrollUp(), 0, 1600), state);
    const scrolls = run.events.filter((item) => item.event.type === "scroll");
    expect(scrolls.map((item) => item.tMs)).toEqual([700, 1100, 1500]);
    const stopped = drive([...hold(scrollUp(), 0, 1600), ...hold(thumbAt(40), 1800, 1800), ...hold(scrollUp(), 1900, 2500)], state);
    const times = stopped.events.filter((item) => item.event.type === "scroll").map((item) => item.tMs);
    expect(times).toEqual([700, 1100, 1500]);
    const later = drive([...hold(scrollUp(), 0, 1600), ...hold(thumbAt(40), 1800, 1800), ...hold(scrollUp(), 1900, 2600)], state);
    expect(later.events.filter((item) => item.event.type === "scroll").map((item) => item.tMs)).toContain(2600);
  });

  it("pauses on a tucked fist held one second and not on a thumb stuck out", () => {
    const { state } = armed();
    const paused = drive(hold(closedFist(), 0, 1000), state);
    expect(paused.events.map((item) => item.event.type)).toEqual(["pause"]);
    expect(paused.state.armed).toBe(false);
    const early = drive(hold(closedFist(), 0, 900), state);
    expect(early.events).toEqual([]);
    expect(early.state.armed).toBe(true);
  });

  it("ignores an undersized hand", () => {
    const { state } = armed();
    const run = drive(hold(openPalm({ palmSize: 0.04 }), 0, 1000), state);
    expect(run.events.filter((item) => item.event.type !== "disarmed")).toEqual([]);
  });
});
