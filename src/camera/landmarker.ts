import { FilesetResolver, HandLandmarker, type HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { type RawHand } from "../gestures/interpret";

const MODEL = "/mediapipe/models/hand_landmarker.task";

function webgl2Available(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    return Boolean(gl && typeof gl.activeTexture === "function");
  } catch {
    return false;
  }
}

// MediaPipe otherwise creates an OffscreenCanvas. That canvas exists in Safari and some Chrome builds, but its WebGL context does not, and detectForVideo then throws reading activeTexture.
function taskCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  // Safari can drop the WebGL context, or upload a blank frame, when the task canvas is not in the document.
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
  document.body.appendChild(canvas);
  return canvas;
}

async function create(delegate: "CPU" | "GPU"): Promise<HandLandmarker> {
  const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
  return HandLandmarker.createFromOptions(vision, {
    canvas: taskCanvas(),
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.7,
    minHandPresenceConfidence: 0.7,
    minTrackingConfidence: 0.6,
  });
}

/** GPU only when a document canvas can create WebGL2. Automation skips GPU because headless WebGL often hangs instead of throwing. */
export async function createHandLandmarker(force?: "CPU" | "GPU"): Promise<HandLandmarker> {
  if (force === "CPU" || force === "GPU") return create(force);
  if (navigator.webdriver || !webgl2Available()) return create("CPU");
  try {
    return await create("GPU");
  } catch {
    return create("CPU");
  }
}

export function useCpuLandmarker(): Promise<HandLandmarker> {
  const next = create("CPU");
  cached = next.catch((error) => {
    cached = null;
    throw error;
  });
  return cached;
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
