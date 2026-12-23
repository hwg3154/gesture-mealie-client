import { useEffect, useState } from "react";
import { createHandLandmarker, handsFromResult } from "../camera/landmarker";
import { readFrame } from "../gestures/interpret";

function round(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`image failed ${src}`));
    image.src = src;
  });
}

export function LandmarkDumpPage() {
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    let cancel = false;
    void (async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const confidence = Number(params.get("confidence") || "0.7");
        const imageMode = params.get("mode") === "image";
        const every = Math.max(1, Number(params.get("every") || 1));
        const start = Math.max(1, Number(params.get("start") || 1));
        const limit = Number(params.get("limit") || 0);
        const count = Number(params.get("count") || 371);
        const landmarker = await createHandLandmarker("CPU");
        if (cancel) return;
        if (imageMode || confidence !== 0.7) {
          await landmarker.setOptions({
            runningMode: imageMode ? "IMAGE" : "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: confidence,
            minHandPresenceConfidence: confidence,
            minTrackingConfidence: 0.5,
          });
        }
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("canvas unavailable");
        const frames = [];
        let modelTs = 0;
        let taken = 0;
        for (let index = start; index <= count; index += every) {
          if (cancel) return;
          if (limit && taken >= limit) break;
          const image = await loadImage(`/frame-dump/f${String(index).padStart(4, "0")}.jpg`);
          if (canvas.width !== image.naturalWidth) {
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
          }
          ctx.drawImage(image, 0, 0);
          const tMs = Math.round(((index - 1) / 30) * 1000);
          modelTs = Math.max(modelTs + 1, tMs);
          const result = imageMode ? landmarker.detect(canvas) : landmarker.detectForVideo(canvas, modelTs);
          const hands = handsFromResult(result);
          const read = readFrame(hands);
          frames.push({
            tMs,
            hands: result.landmarks.map((landmarks, handIndex) => ({
              handedness: result.handedness?.[handIndex]?.[0]?.categoryName ?? "",
              score: round(result.handedness?.[handIndex]?.[0]?.score ?? 0),
              landmarks: landmarks.map((point) => [round(point.x), round(point.y), round(point.z)]),
              worldLandmarks: (result.worldLandmarks?.[handIndex] ?? []).map((point) => [round(point.x), round(point.y), round(point.z)]),
            })),
            gesture: read.kind === "pose" ? read.pose.gesture : "none",
            confidence: read.kind === "pose" ? round(read.pose.confidence) : 0,
            facing: read.kind === "pose" ? read.pose.facing : null,
            thumbAngleDeg: read.kind === "pose" && read.pose.thumbAngleDeg != null ? round(read.pose.thumbAngleDeg) : null,
            palmSize: read.kind === "pose" ? round(read.pose.palmSize) : null,
          });
          taken += 1;
          if (taken % 15 === 0) setStatus(`frame ${taken}`);
        }
        window.__landmarkDump = {
          width: canvas.width,
          height: canvas.height,
          duration: 12.366,
          frames,
        };
        setStatus("done");
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "dump failed");
      }
    })();
    return () => {
      cancel = true;
    };
  }, []);

  return (
    <main className="page">
      <p data-testid="dump-status">{status}</p>
    </main>
  );
}
