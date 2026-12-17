import { type GestureName } from "./interpret";

export type GestureFrame = {
  tMs: number;
  gesture: GestureName;
  confidence: number;
  handScore?: number | null;
};

export type GestureRun = {
  gesture: GestureName;
  startMs: number;
  endMs: number;
  durationMs: number;
  frames: number;
  meanConfidence: number;
  meanHandScore: number | null;
};

export function gestureRuns(frames: GestureFrame[]): GestureRun[] {
  if (frames.length === 0) return [];
  const gaps: number[] = [];
  for (let i = 1; i < frames.length; i++) gaps.push(frames[i].tMs - frames[i - 1].tMs);
  const spacing = median(gaps.filter((gap) => gap > 0));

  type Acc = GestureRun & { confSum: number; scoreSum: number; scoreCount: number };
  const runs: Acc[] = [];
  for (const frame of frames) {
    const last = runs[runs.length - 1];
    if (last && last.gesture === frame.gesture) {
      last.endMs = frame.tMs;
      last.frames += 1;
      last.confSum += frame.confidence;
      if (frame.handScore != null) {
        last.scoreSum += frame.handScore;
        last.scoreCount += 1;
      }
    } else {
      runs.push({
        gesture: frame.gesture,
        startMs: frame.tMs,
        endMs: frame.tMs,
        durationMs: 0,
        frames: 1,
        meanConfidence: 0,
        meanHandScore: null,
        confSum: frame.confidence,
        scoreSum: frame.handScore ?? 0,
        scoreCount: frame.handScore == null ? 0 : 1,
      });
    }
  }
  return runs.map((run) => ({
    gesture: run.gesture,
    startMs: run.startMs,
    endMs: run.endMs,
    durationMs: run.endMs - run.startMs + (run.frames > 1 ? spacing : 0),
    frames: run.frames,
    meanConfidence: run.confSum / run.frames,
    meanHandScore: run.scoreCount ? run.scoreSum / run.scoreCount : null,
  }));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function actionRuns(frames: GestureFrame[], minDurationMs = 200): GestureRun[] {
  return gestureRuns(frames).filter((run) => run.gesture !== "none" && run.durationMs >= minDurationMs);
}
