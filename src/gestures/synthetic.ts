import { type Landmark, type RawHand } from "./interpret";

export type FingerSpec = { extended: boolean; dir?: [number, number] };

export type HandSpec = {
  palmSize?: number;
  facing?: "palm" | "back";
  handedness?: "Right" | "Left";
  score?: number;
  shiftX?: number;
  fingers: Record<"thumb" | "index" | "middle" | "ring" | "pinky", FingerSpec>;
};

function unit(dx: number, dy: number): { x: number; y: number } {
  const m = Math.hypot(dx, dy) || 1;
  return { x: dx / m, y: dy / m };
}

function place(
  lm: Landmark[],
  mcpIndex: number,
  joints: number[],
  mcp: Landmark,
  spec: FingerSpec,
  palm: number,
) {
  lm[mcpIndex] = mcp;
  const [dx, dy] = spec.dir ?? [0, -1];
  const dir = unit(dx, dy);
  const scales = spec.extended
    ? joints.length === 2
      ? [0.5, 1.2]
      : [0.42, 0.78, 1.15]
    : joints.length === 2
      ? [0.34, 0.06]
      : [0.32, 0.16, 0.05];
  joints.forEach((index, i) => {
    lm[index] = { x: mcp.x + dir.x * palm * scales[i], y: mcp.y + dir.y * palm * scales[i], z: 0 };
  });
}

export function makeHand(spec: HandSpec): RawHand {
  const palm = spec.palmSize ?? 0.12;
  const wrist = { x: 0.5 + (spec.shiftX ?? 0), y: 0.75, z: 0 };
  const side = (spec.facing ?? "palm") === "palm" ? -1 : 1;
  const at = (x: number, y: number): Landmark => ({
    x: wrist.x + x * palm,
    y: wrist.y + y * palm,
    z: 0,
  });
  const middleMcp = at(0, -1);
  const indexMcp = at(side * 0.35, -0.92);
  const ringMcp = at(-side * 0.32, -0.9);
  const pinkyMcp = at(-side * 0.55, -0.78);
  const thumbMcp = at(side * 0.55, -0.35);
  const lm: Landmark[] = Array.from({ length: 21 }, () => ({ ...wrist }));
  lm[0] = wrist;
  lm[1] = { x: (wrist.x + thumbMcp.x) / 2, y: (wrist.y + thumbMcp.y) / 2, z: 0 };
  place(lm, 2, [3, 4], thumbMcp, spec.fingers.thumb, palm);
  place(lm, 5, [6, 7, 8], indexMcp, spec.fingers.index, palm);
  place(lm, 9, [10, 11, 12], middleMcp, spec.fingers.middle, palm);
  place(lm, 13, [14, 15, 16], ringMcp, spec.fingers.ring, palm);
  place(lm, 17, [18, 19, 20], pinkyMcp, spec.fingers.pinky, palm);
  return {
    landmarks: lm,
    handedness: spec.handedness ?? "Right",
    score: spec.score ?? 0.95,
  };
}

const UP: [number, number] = [0, -1];
const LEFT: [number, number] = [-1, 0];
const RIGHT: [number, number] = [1, 0];
const curl = (dir: [number, number] = UP): FingerSpec => ({ extended: false, dir });
const ext = (dir: [number, number]): FingerSpec => ({ extended: true, dir });

export function openPalm(over: Partial<HandSpec> = {}): RawHand {
  return makeHand({
    facing: "palm",
    ...over,
    fingers: over.fingers ?? {
      thumb: ext(LEFT),
      index: ext([-0.15, -1]),
      middle: ext([0.05, -1]),
      ring: ext([0.12, -1]),
      pinky: ext([0.2, -1]),
    },
  });
}

export function scrollUp(facing: "palm" | "back" = "back"): RawHand {
  return makeHand({
    facing,
    fingers: {
      thumb: curl(),
      index: ext([-0.35, -1]),
      middle: ext([0.35, -1]),
      ring: curl(),
      pinky: curl(),
    },
  });
}

export function scrollDown(facing: "palm" | "back" = "back"): RawHand {
  return makeHand({
    facing,
    fingers: {
      thumb: curl(),
      index: ext([1, -0.4]),
      middle: ext([1, 0.4]),
      ring: curl(),
      pinky: curl(),
    },
  });
}

export function markDone(): RawHand {
  return makeHand({
    facing: "palm",
    fingers: {
      thumb: ext(LEFT),
      index: ext(UP),
      middle: curl(),
      ring: curl(),
      pinky: curl(),
    },
  });
}

export function nextStep(): RawHand {
  return makeHand({
    facing: "back",
    fingers: {
      thumb: ext(LEFT),
      index: curl(),
      middle: curl(),
      ring: curl(),
      pinky: curl(),
    },
  });
}

export function previousStep(): RawHand {
  return makeHand({
    facing: "palm",
    fingers: {
      thumb: ext(RIGHT),
      index: curl(),
      middle: curl(),
      ring: curl(),
      pinky: curl(),
    },
  });
}

export function thumbsUp(): RawHand {
  return makeHand({
    facing: "palm",
    fingers: {
      thumb: ext(UP),
      index: curl(),
      middle: curl(),
      ring: curl(),
      pinky: curl(),
    },
  });
}

export function thumbAt(angleDeg: number): RawHand {
  const rad = (angleDeg * Math.PI) / 180;
  return makeHand({
    facing: "palm",
    fingers: {
      thumb: ext([Math.cos(rad), -Math.sin(rad)]),
      index: curl(),
      middle: curl(),
      ring: curl(),
      pinky: curl(),
    },
  });
}

export function closedFist(): RawHand {
  return makeHand({
    facing: "palm",
    fingers: {
      thumb: curl([0.2, 0.4]),
      index: curl(),
      middle: curl(),
      ring: curl(),
      pinky: curl(),
    },
  });
}
