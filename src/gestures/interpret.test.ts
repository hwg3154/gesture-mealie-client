import { describe, expect, it } from "vitest";
import { angleDelta, horizontalBand, palmSizeOf, readFrame, THUMB_BAND_DEG, THUMB_HORIZONTAL_DEG } from "./interpret";
import {
  closedFist,
  fistThumbBarelyUp,
  fistThumbFoldedSideways,
  makeHand,
  markDone,
  nextStep,
  openPalm,
  previousStep,
  scrollDown,
  scrollUp,
  thumbAt,
  thumbsUp,
} from "./synthetic";

function gestureOf(hand: ReturnType<typeof openPalm>) {
  const read = readFrame([hand]);
  expect(read.kind).toBe("pose");
  if (read.kind !== "pose") throw new Error("expected a pose");
  return read.pose;
}

describe("geometric classifier", () => {
  it("does not call a near-vertical thumb plus an upright index an L", () => {
    const hand = makeHand({
      facing: "palm",
      fingers: {
        thumb: { extended: true, dir: [0, -1] },
        index: { extended: true, dir: [0, -1] },
        middle: { extended: false },
        ring: { extended: false },
        pinky: { extended: false },
      },
    });
    expect(gestureOf(hand).gesture).not.toBe("mark-done");
  });

  it("keeps thumbs-up out of the horizontal next and previous bands", () => {
    for (let angle = -179; angle <= 180; angle += 1) {
      const up = angleDelta(angle, 90) <= THUMB_BAND_DEG;
      const side = horizontalBand(angle);
      expect(up && side != null).toBe(false);
    }
    expect(THUMB_HORIZONTAL_DEG).toBe(52);
    expect(horizontalBand(52)).toBe("right");
    expect(horizontalBand(53)).toBeNull();
    expect(horizontalBand(128)).toBe("left");
    expect(horizontalBand(127)).toBeNull();
  });

  it("reads an L as mark-done, palm toward the camera, thumb camera-left", () => {
    const pose = gestureOf(markDone());
    expect(pose.gesture).toBe("mark-done");
    expect(pose.facing).toBe("palm");
    expect(pose.thumbAngleDeg).not.toBeNull();
    expect(pose.thumbAngleDeg!).toBeGreaterThan(150);
    expect(pose.gesture).not.toBe("next");
  });

  it("reads a narrow V as scroll-up for either facing, and not as an open palm or an L", () => {
    for (const facing of ["palm", "back"] as const) {
      const pose = gestureOf(scrollUp(facing));
      expect(pose.gesture).toBe("scroll-up");
      expect(pose.facing).toBe(facing);
    }
  });

  it("reads two fingers pointing camera-right as scroll-down", () => {
    const pose = gestureOf(scrollDown());
    expect(pose.gesture).toBe("scroll-down");
    expect(pose.facing).toBe("back");
  });

  it("reads a camera-left fist thumb as next and a camera-right thumb as previous", () => {
    const next = gestureOf(nextStep());
    expect(next.gesture).toBe("next");
    expect(next.facing).toBe("back");
    expect(next.thumbAngleDeg!).toBeGreaterThan(150);
    const previous = gestureOf(previousStep());
    expect(previous.gesture).toBe("previous");
    expect(previous.facing).toBe("palm");
    expect(Math.abs(previous.thumbAngleDeg!)).toBeLessThan(25);
  });

  it("treats an open palm as arming, not scroll-up", () => {
    expect(gestureOf(openPalm()).gesture).toBe("open-palm");
  });

  it("checks an ingredient at 80 degrees and ignores the empty band at 58 degrees", () => {
    expect(gestureOf(thumbsUp()).gesture).toBe("thumbs-up");
    expect(gestureOf(thumbAt(80)).gesture).toBe("thumbs-up");
    expect(gestureOf(thumbAt(58)).gesture).toBe("none");
    expect(gestureOf(thumbAt(122)).gesture).toBe("none");
    expect(gestureOf(thumbAt(-80)).gesture).toBe("none");
    expect(gestureOf(thumbAt(46)).gesture).toBe("previous");
    expect(gestureOf(thumbAt(140)).gesture).toBe("next");
  });

  it("reads a tucked fist as pause and a thumb stuck out as a step change", () => {
    expect(gestureOf(closedFist()).gesture).toBe("pause");
    expect(gestureOf(nextStep()).gesture).not.toBe("pause");
  });

  it("classifies a curled-thumb fist as pause, not thumbs-up or previous", () => {
    const sideways = gestureOf(fistThumbFoldedSideways());
    expect(sideways.fingers.thumb).toBe(true);
    expect(sideways.gesture).toBe("pause");
    expect(sideways.gesture).not.toBe("previous");
    expect(sideways.gesture).not.toBe("thumbs-up");

    const barelyUp = gestureOf(fistThumbBarelyUp());
    expect(barelyUp.fingers.thumb).toBe(true);
    expect(barelyUp.gesture).toBe("pause");
    expect(barelyUp.gesture).not.toBe("thumbs-up");
    expect(barelyUp.gesture).not.toBe("previous");

    expect(gestureOf(previousStep()).gesture).toBe("previous");
    expect(gestureOf(thumbsUp()).gesture).toBe("thumbs-up");
    expect(gestureOf(nextStep()).gesture).toBe("next");
  });

  it("ignores a tiny palm, a left hand, and two similar hands", () => {
    expect(readFrame([openPalm({ palmSize: 0.04 })]).kind).toBe("absent");
    expect(palmSizeOf(openPalm({ palmSize: 0.04 }).landmarks)).toBeLessThan(0.06);
    expect(readFrame([openPalm({ handedness: "Left" })]).kind).toBe("rejected");
    const left = openPalm({ shiftX: -0.2 });
    const right = openPalm({ shiftX: 0.2 });
    expect(readFrame([left, right]).kind).toBe("rejected");
  });

  it("keeps the larger right hand when it is at least 1.8 times the other", () => {
    const big = openPalm({ palmSize: 0.2 });
    const small = scrollUp("back");
    small.landmarks = small.landmarks.map((point) => ({ ...point, x: point.x + 0.35 }));
    const read = readFrame([
      { ...small, landmarks: small.landmarks.map((point) => ({ ...point, x: point.x * 0.5, y: point.y * 0.5 })) },
      big,
    ]);
    expect(read.kind).toBe("pose");
    if (read.kind === "pose") expect(read.pose.gesture).toBe("open-palm");
  });
});
