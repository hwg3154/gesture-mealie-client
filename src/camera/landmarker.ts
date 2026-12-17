import { FilesetResolver, HandLandmarker, type HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { type RawHand } from "../gestures/interpret";

const MODEL = "/mediapipe/models/hand_landmarker.task";

async function create(delegate: "CPU" | "GPU"): Promise<HandLandmarker> {
  const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
  return HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.7,
    minHandPresenceConfidence: 0.7,
    minTrackingConfidence: 0.6,
  });
}

/** GPU first, then CPU. Automation skips GPU because headless WebGL often hangs instead of throwing. */
export async function createHandLandmarker(force?: "CPU" | "GPU"): Promise<HandLandmarker> {
  if (force === "CPU" || force === "GPU") return create(force);
  if (navigator.webdriver) return create("CPU");
  try {
    return await create("GPU");
  } catch {
    return create("CPU");
  }
}

let cached: Promise<HandLandmarker> | null = null;

export function loadHandLandmarker(): Promise<HandLandmarker> {
  if (!cached) {
    cached = createHandLandmarker().catch((error) => {
      cached = null;
      throw error;
    });
  }
  return cached;
}

export function handsFromResult(result: HandLandmarkerResult): RawHand[] {
  return result.landmarks.map((landmarks, index) => {
    const category = result.handedness?.[index]?.[0] ?? result.handednesses?.[index]?.[0];
    return {
      landmarks: landmarks.map((point) => ({ x: point.x, y: point.y, z: point.z })),
      handedness: category?.categoryName ?? "",
      score: category?.score ?? 0,
    };
  });
}
