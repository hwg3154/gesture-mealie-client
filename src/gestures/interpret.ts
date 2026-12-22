// Geometric hand poses. Image +x is camera-right, +y is down.
// Thresholds follow docs/design.md. Facing is reported and only used when two
// classes would otherwise be the same shape.

export const MIN_PALM = 0.06;
export const PALM_RATIO = 1.8;
// Ratio-only extension. The wrist-distance test marks straight sideways fingers as
// curled on this clip, which turned the move into the V into a false scroll.
export const EXTENDED_RATIO = 1.35;
export const CURLED_RATIO = 1.2;
export const APART_DEG = 8;
export const THUMB_BAND_DEG = 25;
// The design's 25° horizontal band misses this clip: next sits at 136–144°
// and previous at 44–49°. 52° still leaves a gap before the thumbs-up band.
export const THUMB_HORIZONTAL_DEG = 52;
// Image-horizontal 52° does not describe this clip's L: landmark 2→4 sits near 103–109°.
// The thumb still has to leave the upright index, to either side, or lie in the horizontal band.
export const L_THUMB_SEPARATION_DEG = 32;
// A tucked or barely visible thumb can still score as extended from the tip/IP ratio.
// It is not a thumbs-up or a sideways thumb unless the tip has cleared the IP away
// from the wrist and left the fist: above the curled fingers, or past the side of the hand.
export const THUMB_CLEAR_ABOVE = 0.15;
export const THUMB_CLEAR_SIDE = 0.2;
export const MAX_WRIST_SPEED = 0.25;
export const MAX_TIP_SPEED = 1;

export type Landmark = { x: number; y: number; z: number };

export type GestureName =
  | "none"
  | "mark-done"
  | "scroll-up"
  | "scroll-down"
  | "next"
  | "previous"
  | "open-palm"
  | "pause"
  | "thumbs-up";

export type Facing = "palm" | "back";

export type FingerName = "thumb" | "index" | "middle" | "ring" | "pinky";

export type Interpretation = {
  gesture: GestureName;
  confidence: number;
  palmSize: number;
  facing: Facing;
  thumbAngleDeg: number | null;
  fingers: Record<FingerName, boolean>;
};

export type RawHand = {
  landmarks: Landmark[];
  handedness: string;
  score: number;
};

export type FrameRead =
  | { kind: "absent" }
  | { kind: "rejected"; reason: "two-hands" | "handedness" }
  | { kind: "pose"; pose: Interpretation; landmarks: Landmark[]; handScore: number };

export const GESTURE_LABELS: Record<GestureName, string> = {
  none: "No pose",
  "mark-done": "Mark done",
  "scroll-up": "Scroll up",
  "scroll-down": "Scroll down",
  next: "Next step",
  previous: "Previous step",
  "open-palm": "Open palm",
  pause: "Pause",
  "thumbs-up": "Thumbs up",
};

const FINGERS: Record<FingerName, { tip: number; pip: number; mcp: number }> = {
  thumb: { tip: 4, pip: 3, mcp: 2 },
  index: { tip: 8, pip: 6, mcp: 5 },
  middle: { tip: 12, pip: 10, mcp: 9 },
  ring: { tip: 16, pip: 14, mcp: 13 },
  pinky: { tip: 20, pip: 18, mcp: 17 },
};

function clamp01(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function dist2(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function palmSizeOf(lm: Landmark[]): number {
  return dist2(lm[0], lm[9]);
}

type Dir = { dx: number; dy: number; length: number };

function direction(from: Landmark, to: Landmark): Dir {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return { dx, dy, length: Math.hypot(dx, dy) };
}

/** Degrees from image +x. Straight up is 90. Range is -180..180. */
export function vectorAngleDeg(d: Dir): number {
  const degrees = (Math.atan2(-d.dy, d.dx) * 180) / Math.PI;
  return degrees <= -180 ? degrees + 360 : degrees;
}

export function angleDelta(a: number, target: number): number {
  let d = Math.abs(a - target) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

function angleBetween(a: Dir, b: Dir): number {
  const denom = a.length * b.length;
  if (denom < 1e-8) return 0;
  const cos = Math.min(1, Math.max(-1, (a.dx * b.dx + a.dy * b.dy) / denom));
  return (Math.acos(cos) * 180) / Math.PI;
}

function pointsUp(d: Dir): boolean {
  return d.length >= 0.02 && -d.dy > Math.abs(d.dx);
}

function pointsRight(d: Dir): boolean {
  return d.length >= 0.02 && d.dx > Math.abs(d.dy);
}

export function horizontalBand(angle: number): "left" | "right" | null {
  if (angleDelta(angle, 0) <= THUMB_HORIZONTAL_DEG) return "right";
  if (angleDelta(angle, 180) <= THUMB_HORIZONTAL_DEG) return "left";
  return null;
}

/**
 * Palm toward the camera is a positive z component of
 * (index MCP − wrist) × (pinky MCP − wrist) in image x/y.
 * Confirmed on the right-hand fixture: mark-done and previous are palm.
 */
export function palmFacing(lm: Landmark[]): Facing {
  const v1x = lm[5].x - lm[0].x;
  const v1y = lm[5].y - lm[0].y;
  const v2x = lm[17].x - lm[0].x;
  const v2y = lm[17].y - lm[0].y;
  const cz = v1x * v2y - v1y * v2x;
  return cz > 0 ? "palm" : "back";
}

type Finger = { extended: boolean; curled: boolean; confidence: number; ratio: number };

function fingerState(lm: Landmark[], tip: number, pip: number, mcp: number): Finger {
  const tipMcp = dist2(lm[tip], lm[mcp]);
  const pipMcp = dist2(lm[pip], lm[mcp]);
  const ratio = tipMcp / Math.max(pipMcp, 1e-4);
  const extended = ratio >= EXTENDED_RATIO;
  const curled = ratio < CURLED_RATIO;
  const confidence = extended
    ? clamp01((ratio - EXTENDED_RATIO) / EXTENDED_RATIO)
    : curled
      ? clamp01((CURLED_RATIO - ratio) / CURLED_RATIO)
      : 0;
  return { extended, curled, confidence, ratio };
}

function axisSlack(d: Dir, mode: "up" | "right"): number {
  if (mode === "up") return clamp01((-d.dy - Math.abs(d.dx)) / Math.max(-d.dy, 1e-6));
  return clamp01((d.dx - Math.abs(d.dy)) / Math.max(d.dx, 1e-6));
}

function thumbClearsFist(lm: Landmark[], palm: number): boolean {
  const ids = [0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const index of ids) {
    minX = Math.min(minX, lm[index].x);
    maxX = Math.max(maxX, lm[index].x);
    minY = Math.min(minY, lm[index].y);
    maxY = Math.max(maxY, lm[index].y);
  }
  const scale = Math.max(palm, 1e-4);
  const above = (minY - lm[4].y) / scale;
  const below = (lm[4].y - maxY) / scale;
  const side = lm[4].x < minX ? (minX - lm[4].x) / scale : lm[4].x > maxX ? (lm[4].x - maxX) / scale : 0;
  // A thumb pointing down has left the fist too. That stays no command, not a pause.
  return above >= THUMB_CLEAR_ABOVE || below >= THUMB_CLEAR_ABOVE || side >= THUMB_CLEAR_SIDE;
}

/** Tip has folded back: it is no farther from the wrist than the thumb IP joint. */
function thumbFoldedTowardWrist(lm: Landmark[]): boolean {
  return dist2(lm[4], lm[0]) <= dist2(lm[3], lm[0]);
}

function matchConfidence(parts: number[]): number {
  if (parts.length === 0) return 0;
  return 0.5 + 0.5 * Math.min(...parts.map(clamp01));
}

export function debugHand(lm: Landmark[]) {
  const fingers = {
    thumb: fingerState(lm, FINGERS.thumb.tip, FINGERS.thumb.pip, FINGERS.thumb.mcp),
    index: fingerState(lm, FINGERS.index.tip, FINGERS.index.pip, FINGERS.index.mcp),
    middle: fingerState(lm, FINGERS.middle.tip, FINGERS.middle.pip, FINGERS.middle.mcp),
    ring: fingerState(lm, FINGERS.ring.tip, FINGERS.ring.pip, FINGERS.ring.mcp),
    pinky: fingerState(lm, FINGERS.pinky.tip, FINGERS.pinky.pip, FINGERS.pinky.mcp),
  };
  const indexDir = direction(lm[5], lm[8]);
  const middleDir = direction(lm[9], lm[12]);
  const thumbDir = direction(lm[2], lm[4]);
  return {
    palm: palmSizeOf(lm),
    facing: palmFacing(lm),
    gesture: classifyLandmarks(lm).gesture,
    fingers: Object.fromEntries(
      Object.entries(fingers).map(([name, finger]) => [name, { extended: finger.extended, ratio: Number(finger.ratio.toFixed(2)) }]),
    ),
    indexAngle: Number(vectorAngleDeg(indexDir).toFixed(1)),
    middleAngle: Number(vectorAngleDeg(middleDir).toFixed(1)),
    thumbAngle: thumbDir.length >= 0.02 ? Number(vectorAngleDeg(thumbDir).toFixed(1)) : null,
    spread: Number(angleBetween(indexDir, middleDir).toFixed(1)),
  };
}

export function classifyLandmarks(lm: Landmark[]): Interpretation {
  const fingers = {
    thumb: fingerState(lm, FINGERS.thumb.tip, FINGERS.thumb.pip, FINGERS.thumb.mcp),
    index: fingerState(lm, FINGERS.index.tip, FINGERS.index.pip, FINGERS.index.mcp),
    middle: fingerState(lm, FINGERS.middle.tip, FINGERS.middle.pip, FINGERS.middle.mcp),
    ring: fingerState(lm, FINGERS.ring.tip, FINGERS.ring.pip, FINGERS.ring.mcp),
    pinky: fingerState(lm, FINGERS.pinky.tip, FINGERS.pinky.pip, FINGERS.pinky.mcp),
  };
  const indexDir = direction(lm[5], lm[8]);
  const middleDir = direction(lm[9], lm[12]);
  const pinkyDir = direction(lm[17], lm[20]);
  const thumbDir = direction(lm[2], lm[4]);
  const thumbAngleDeg = thumbDir.length >= 0.02 ? vectorAngleDeg(thumbDir) : null;
  const facing = palmFacing(lm);
  const palmSize = palmSizeOf(lm);
  const fingerFlags: Record<FingerName, boolean> = {
    thumb: fingers.thumb.extended,
    index: fingers.index.extended,
    middle: fingers.middle.extended,
    ring: fingers.ring.extended,
    pinky: fingers.pinky.extended,
  };

  const base = { palmSize, facing, thumbAngleDeg, fingers: fingerFlags };

  const done = (gesture: GestureName, parts: number[]): Interpretation => ({
    gesture,
    confidence: gesture === "none" ? 0 : matchConfidence(parts),
    ...base,
  });

  const fan = angleBetween(indexDir, pinkyDir);
  // Fingers have to point up. The clip's flat hand under the chin extends every finger
  // horizontally; that must not arm or disarm.
  if (
    fingers.index.extended &&
    fingers.middle.extended &&
    fingers.ring.extended &&
    fingers.pinky.extended &&
    pointsUp(indexDir) &&
    pointsUp(middleDir) &&
    fan >= 18
  ) {
    return done("open-palm", [
      fingers.index.confidence,
      fingers.middle.confidence,
      fingers.ring.confidence,
      fingers.pinky.confidence,
      clamp01((fan - 18) / 20),
    ]);
  }

  // The clip's V and sideways pair keep the thumb out, so the thumb is not required to be curled.
  const two =
    fingers.index.extended &&
    fingers.middle.extended &&
    fingers.ring.curled &&
    fingers.pinky.curled;
  if (two && pointsUp(indexDir) && pointsUp(middleDir)) {
    const spread = angleBetween(indexDir, middleDir);
    if (spread >= APART_DEG) {
      return done("scroll-up", [
        fingers.index.confidence,
        fingers.middle.confidence,
        fingers.ring.confidence,
        fingers.pinky.confidence,
        fingers.thumb.confidence,
        axisSlack(indexDir, "up"),
        axisSlack(middleDir, "up"),
        clamp01((spread - APART_DEG) / 20),
      ]);
    }
  }
  if (two && pointsRight(indexDir) && pointsRight(middleDir) && angleBetween(indexDir, middleDir) >= 28) {
    return done("scroll-down", [
      fingers.index.confidence,
      fingers.middle.confidence,
      fingers.ring.confidence,
      fingers.pinky.confidence,
      fingers.thumb.confidence,
      axisSlack(indexDir, "right"),
      axisSlack(middleDir, "right"),
    ]);
  }

  const lShape =
    fingers.index.extended &&
    fingers.middle.curled &&
    fingers.ring.curled &&
    fingers.pinky.curled &&
    fingers.thumb.extended;
  const thumbSep = angleBetween(thumbDir, indexDir);
  const thumbSides =
    thumbAngleDeg != null &&
    (horizontalBand(thumbAngleDeg) != null || thumbSep >= L_THUMB_SEPARATION_DEG);
  const thumbNotDown = thumbAngleDeg != null && angleDelta(thumbAngleDeg, -90) > 50;
  if (lShape && pointsUp(indexDir) && thumbSides && thumbNotDown) {
    return done("mark-done", [
      fingers.index.confidence,
      fingers.middle.confidence,
      fingers.ring.confidence,
      fingers.pinky.confidence,
      fingers.thumb.confidence,
      axisSlack(indexDir, "up"),
      fingers.thumb.confidence,
    ]);
  }

  const fingersCurled =
    fingers.index.curled && fingers.middle.curled && fingers.ring.curled && fingers.pinky.curled;
  // Ratio alone marks a tucked thumb as extended. A fist thumb has to clear the
  // wrist past the IP joint and sit off the curled fingers before it can be
  // thumbs-up, next, or previous.
  const thumbOut =
    fingers.thumb.extended && !thumbFoldedTowardWrist(lm) && thumbClearsFist(lm, palmSize);
  const thumbOnly = thumbOut && fingersCurled;
  if (thumbOnly && thumbAngleDeg != null) {
    const fingerConf = [
      fingers.thumb.confidence,
      fingers.index.confidence,
      fingers.middle.confidence,
      fingers.ring.confidence,
      fingers.pinky.confidence,
    ];
    if (angleDelta(thumbAngleDeg, 90) <= THUMB_BAND_DEG) {
      return done("thumbs-up", [
        ...fingerConf,
        clamp01((THUMB_BAND_DEG - angleDelta(thumbAngleDeg, 90)) / THUMB_BAND_DEG),
      ]);
    }
    const band = horizontalBand(thumbAngleDeg);
    if (band) {
      const target = band === "left" ? 180 : 0;
      return done(band === "left" ? "next" : "previous", [
        ...fingerConf,
        clamp01((THUMB_HORIZONTAL_DEG - angleDelta(thumbAngleDeg, target)) / THUMB_HORIZONTAL_DEG),
      ]);
    }
  }

  if (fingersCurled && !thumbOut) {
    return done("pause", [
      fingers.thumb.confidence,
      fingers.index.confidence,
      fingers.middle.confidence,
      fingers.ring.confidence,
      fingers.pinky.confidence,
    ]);
  }

  return done("none", []);
}

export function readFrame(hands: RawHand[]): FrameRead {
  const usable = hands.filter((hand) => hand.landmarks.length >= 21 && palmSizeOf(hand.landmarks) >= MIN_PALM);
  if (usable.length === 0) return { kind: "absent" };

  let chosen: RawHand;
  if (usable.length === 1) {
    chosen = usable[0];
  } else {
    const sorted = [...usable].sort((a, b) => palmSizeOf(b.landmarks) - palmSizeOf(a.landmarks));
    const big = palmSizeOf(sorted[0].landmarks);
    const small = palmSizeOf(sorted[1].landmarks);
    if (big < PALM_RATIO * small) return { kind: "rejected", reason: "two-hands" };
    chosen = sorted[0];
  }

  if (chosen.handedness !== "Right") return { kind: "rejected", reason: "handedness" };
  return {
    kind: "pose",
    pose: classifyLandmarks(chosen.landmarks),
    landmarks: chosen.landmarks,
    handScore: chosen.score,
  };
}

/** A fast hand does not count toward a hold. The label becomes none; the landmarks stay. */
export function calmFrame(previous: Landmark[] | null, read: FrameRead, dtMs: number): FrameRead {
  if (read.kind !== "pose" || !previous || dtMs <= 0 || dtMs > 400) return read;
  const dt = dtMs / 1000;
  const wrist = dist2(previous[0], read.landmarks[0]) / dt;
  let tip = 0;
  for (const index of [4, 8, 12, 16, 20]) tip = Math.max(tip, dist2(previous[index], read.landmarks[index]) / dt);
  if (read.pose.gesture !== "open-palm" && read.pose.gesture !== "thumbs-up") return read;
  if (wrist <= MAX_WRIST_SPEED && tip <= MAX_TIP_SPEED) return read;
  return { ...read, pose: { ...read.pose, gesture: "none", confidence: 0 } };
}
