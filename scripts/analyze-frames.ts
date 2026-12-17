import { readFileSync } from "node:fs";
import { debugHand, type Landmark } from "../src/gestures/interpret.ts";

const file = process.argv[2] || "/tmp/probe-frames.json";
const dump = JSON.parse(readFileSync(file, "utf8")) as {
  frames: {
    tMs: number;
    gesture: string;
    hands: { handedness: string; score: number; landmarks: number[][] }[];
  }[];
};

for (const frame of dump.frames) {
  if (frame.hands.length === 0) {
    console.log(frame.tMs, "no-hand");
    continue;
  }
  const hand = frame.hands[0];
  const landmarks = hand.landmarks.map(([x, y, z]) => ({ x, y, z })) as Landmark[];
  const info = debugHand(landmarks);
  console.log(
    String(frame.tMs).padStart(5),
    hand.handedness,
    hand.score.toFixed(2),
    info.gesture.padEnd(12),
    `palm ${info.palm.toFixed(3)}`,
    info.facing,
    `idx ${info.indexAngle}`,
    `mid ${info.middleAngle}`,
    `th ${info.thumbAngle}`,
    `spread ${info.spread}`,
    JSON.stringify(info.fingers),
  );
}
