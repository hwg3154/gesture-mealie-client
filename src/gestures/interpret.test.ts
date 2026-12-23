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

  it("reads the screenshot palm as open-palm even though the fingers are nearly parallel", () => {
    // Landmarks from Harrison's open-palm screenshot, unmirrored to match the camera frame.
    const landmarks = [
      [0.185, 1.04, 0],
      [0.2852, 0.9604, -0.0329],
      [0.3594, 0.8289, -0.0373],
      [0.3993, 0.6936, -0.041],
      [0.4413, 0.6065, -0.0448],
      [0.2978, 0.6293, 0.0007],
      [0.3161, 0.4647, -0.0148],
      [0.3194, 0.3721, -0.0342],
      [0.3225, 0.2889, -0.0505],
      [0.236, 0.6162, -0.0006],
      [0.2454, 0.4372, -0.0126],
      [0.2507, 0.3316, -0.0349],
      [0.2549, 0.2422, -0.0543],
      [0.1773, 0.6392, -0.0081],
      [0.1782, 0.4719, -0.0242],
      [0.183, 0.3753, -0.0422],
      [0.1897, 0.2913, -0.0566],
      [0.12, 0.6889, -0.0197],
      [0.1087, 0.5648, -0.0373],
      [0.1063, 0.4865, -0.0471],
      [0.1087, 0.4122, -0.0544],
    ].map(([x, y, z]) => ({ x, y, z }));
    const read = readFrame([{ landmarks, handedness: "Right", score: 0.98 }]);
    expect(read.kind).toBe("pose");
    if (read.kind !== "pose") throw new Error("expected a pose");
    expect(read.pose.fingers.index).toBe(true);
    expect(read.pose.fingers.middle).toBe(true);
    expect(read.pose.fingers.ring).toBe(true);
    expect(read.pose.fingers.pinky).toBe(true);
    expect(read.pose.gesture).toBe("open-palm");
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
