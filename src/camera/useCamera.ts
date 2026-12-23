import { useCallback, useRef, useState, type RefObject } from "react";
import { calmFrame, GESTURE_LABELS, readFrame, type FrameRead, type GestureName, type Landmark } from "../gestures/interpret";
import { initialSession, stepSession, type SessionEvent, type SessionState } from "../gestures/session";
import { isMockMode } from "../api";
import { handsFromResult, loadHandLandmarker, useCpuLandmarker } from "./landmarker";

export type CameraPhase = "off" | "starting" | "live" | "paused";

export type CameraSnap = {
  phase: CameraPhase;
  armed: boolean;
  charging: boolean;
  chip: string;
  label: string;
  dim: boolean;
  score: number | null;
  hold: number;
  error: string | null;
};

const INITIAL: CameraSnap = {
  phase: "off",
  armed: false,
  charging: false,
  chip: "Hold an open palm",
  label: "No hand",
  dim: false,
  score: null,
  hold: 0,
  error: null,
};

function describe(read: FrameRead, session: SessionState): Pick<CameraSnap, "chip" | "label" | "dim" | "score" | "armed" | "charging"> {
  const armed = session.armed;
  const charging = session.mode === "arming" || session.mode === "holding" || session.mode === "stopping";
  if (read.kind === "absent") {
    return { chip: armed ? "No hand" : "Hold an open palm", label: "No hand", dim: false, score: null, armed, charging };
  }
  if (read.kind === "rejected") {
    const label = read.reason === "two-hands" ? "Two hands" : "Ignored hand";
    return { chip: armed ? label : "Hold an open palm", label, dim: !armed, score: null, armed, charging: false };
  }
  const gesture = read.pose.gesture;
  const label = gesture === "none" ? "No pose" : GESTURE_LABELS[gesture];
  const dim = !armed && gesture !== "open-palm" && gesture !== "none";
  return {
    chip: armed ? label : "Hold an open palm",
    label,
    dim,
    score: read.handScore,
    armed,
    charging,
  };
}

export function useCamera(
  videoRef: RefObject<HTMLVideoElement | null>,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  onEvent: (event: SessionEvent) => void,
) {
  const [snap, setSnap] = useState<CameraSnap>(INITIAL);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const generation = useRef(0);
  const sessionRef = useRef<SessionState>(initialSession());

  const halt = useCallback((phase: "off" | "paused") => {
    generation.current += 1;
    sessionRef.current = initialSession();
    const video = videoRef.current;
    const stream = video?.srcObject;
    if (stream instanceof MediaStream) stream.getTracks().forEach((track) => track.stop());
    if (video) video.srcObject = null;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setSnap({
      ...INITIAL,
      phase,
      label: phase === "paused" ? "Paused" : "No hand",
      chip: phase === "paused" ? "Paused" : "Hold an open palm",
    });
  }, [canvasRef, videoRef]);

  const start = useCallback(async () => {
    const my = ++generation.current;
    sessionRef.current = initialSession();
    setSnap({ ...INITIAL, phase: "starting" });
    try {
      let landmarker = await loadHandLandmarker();
      let usingCpu = Boolean(navigator.webdriver);
      if (my !== generation.current) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
          resizeMode: "none",
        } as MediaTrackConstraints,
      });
      if (my !== generation.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const video = videoRef.current;
      if (!video) throw new Error("Camera preview is missing.");
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      if (my !== generation.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const prearmed = isMockMode() && new URLSearchParams(window.location.search).get("arm") === "1";
      sessionRef.current = prearmed ? { ...initialSession(), armed: true, mode: "listening" } : initialSession();
      if (isMockMode()) {
        window.__gestureTrace = [];
        window.__gestureEvents = [];
      }
      setSnap({ ...INITIAL, phase: "live", armed: prearmed });

      let interval = 80;
      let fast = 0;
      let lastUi = 0;
      let modelClock = performance.now();
      let lastRead: FrameRead = { kind: "absent" };
      let lastHold = 0;
      let prevLandmarks: Landmark[] | null = null;
      let prevMediaMs: number | null = null;
      let lastDecisionMedia = -1;

      const draw = (landmarks: { x: number; y: number }[] | null) => {
        const canvas = canvasRef.current;
        if (!canvas || !video.videoWidth) return;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!landmarks) return;
        ctx.fillStyle = "#c2410c";
        for (const point of landmarks) {
          ctx.beginPath();
          ctx.arc(point.x * canvas.width, point.y * canvas.height, Math.max(3, canvas.width / 160), 0, Math.PI * 2);
          ctx.fill();
        }
      };

      let polling = false;
      let busy = false;
      let lastDelivered = performance.now();
      const frameCanvas = document.createElement("canvas");
      const frameCtx = frameCanvas.getContext("2d");
      const videoFrame = () => {
        if (!frameCtx || video.videoWidth < 1 || video.videoHeight < 1) return null;
        if (frameCanvas.width !== video.videoWidth || frameCanvas.height !== video.videoHeight) {
          frameCanvas.width = video.videoWidth;
          frameCanvas.height = video.videoHeight;
        }
        // Safari's WebGL upload of a video element can be blank even while the preview is live.
        frameCtx.drawImage(video, 0, 0, frameCanvas.width, frameCanvas.height);
        return frameCanvas;
      };
      const schedule = () => {
        if (my !== generation.current || polling) return;
        if (typeof video.requestVideoFrameCallback === "function") {
          video.requestVideoFrameCallback((_now, metadata) => onFrame(metadata));
        } else {
          window.setTimeout(() => onFrame(), 80);
        }
      };
      const onFrame = async (_metadata?: VideoFrameCallbackMetadata) => {
          if (my !== generation.current || busy) return;
          busy = true;
          let stop = false;
          try {
          lastDelivered = performance.now();
          // Safari's requestVideoFrameCallback mediaTime can stall or jump backward.
          // The hold clock has to follow real time, or the bar stays on the first label.
          const mediaMs = performance.now();
          const now = performance.now();
          // Track on every delivered frame so the landmarker follows the hand between
          // decisions. The hold clock still steps on the 80/125ms budget below.
          if (video.readyState >= 2 && video.videoWidth > 0) {
            modelClock = Math.max(modelClock + 1, now);
            const started = performance.now();
            let result;
            const frame = videoFrame();
            if (!frame) return;
            try {
              result = landmarker.detectForVideo(frame, modelClock);
            } catch (error) {
              if (usingCpu) throw error;
              usingCpu = true;
              try {
                landmarker.close();
              } catch {
                // The broken GPU graph may already be closed.
              }
              landmarker = await useCpuLandmarker();
              modelClock = Math.max(modelClock + 1, performance.now());
              result = landmarker.detectForVideo(frame, modelClock);
            }
            const elapsed = performance.now() - started;
              if (elapsed > 50) {
                interval = 125;
                fast = 0;
              } else if (++fast >= 3) interval = 80;
              const raw = readFrame(handsFromResult(result));
              const decide = lastDecisionMedia < 0 || mediaMs - lastDecisionMedia >= interval;
              if (!decide) {
                draw(raw.kind === "pose" ? raw.landmarks : null);
                return;
              }
              const gap = mediaMs - lastDecisionMedia;
              const sampleMs = lastDecisionMedia < 0 ? interval : Math.min(Math.max(gap, interval), interval * 2);
              lastDecisionMedia = mediaMs;
              const read = calmFrame(prevLandmarks, raw, prevMediaMs == null ? 0 : mediaMs - prevMediaMs);
              if (raw.kind === "pose") prevLandmarks = raw.landmarks;
              prevMediaMs = mediaMs;
              lastRead = read;
              const stepped = stepSession(sessionRef.current, { tMs: mediaMs, read, sampleMs });
              sessionRef.current = stepped.state;
              lastHold = stepped.holdProgress;
              let paused = false;
              for (const event of stepped.events) {
                if (event.type === "pause") paused = true;
                if (isMockMode()) {
                  window.__gestureEvents = window.__gestureEvents ?? [];
                  window.__gestureEvents.push({
                    tMs: mediaMs,
                    type: event.type,
                    direction: event.type === "scroll" ? event.direction : undefined,
                  });
                }
                onEventRef.current(event);
              }
              if (paused) {
                stop = true;
                halt("paused");
                return;
              }
              if (isMockMode()) {
                const gesture: GestureName = read.kind === "pose" ? read.pose.gesture : "none";
                window.__gestureTrace = window.__gestureTrace ?? [];
                window.__gestureTrace.push({
                  tMs: mediaMs,
                  gesture,
                  confidence: read.kind === "pose" ? read.pose.confidence : 0,
                  handScore: read.kind === "pose" ? read.handScore : null,
                  armed: stepped.state.armed,
                  palmSize: read.kind === "pose" ? read.pose.palmSize : null,
                  facing: read.kind === "pose" ? read.pose.facing : null,
                  thumbAngleDeg: read.kind === "pose" ? read.pose.thumbAngleDeg : null,
                  videoWidth: video.videoWidth,
                  videoHeight: video.videoHeight,
                });
              }
              draw(read.kind === "pose" ? read.landmarks : null);
              const view = describe(read, stepped.state);
              if (performance.now() - lastUi >= 125) {
                lastUi = performance.now();
                setSnap((current) => (current.phase === "live" ? { ...current, phase: "live", error: null, ...view, hold: lastHold } : current));
              }
          } else if (performance.now() - lastUi >= 125) {
            lastUi = performance.now();
            const view = describe(lastRead, sessionRef.current);
            setSnap((current) => (current.phase === "live" ? { ...current, ...view, hold: lastHold } : current));
          }
          } catch (error) {
            console.error("hand-detector", error instanceof Error ? error.message : error);
            setSnap((current) =>
              current.phase === "live" ? { ...current, label: "Hand detector failed", score: null, hold: 0 } : current,
            );
          } finally {
            busy = false;
            if (!stop) schedule();
          }
      };
      schedule();
      const watchdog = window.setInterval(() => {
        if (my !== generation.current) {
          window.clearInterval(watchdog);
          return;
        }
        // Safari can deliver one video frame callback and then stop. Keep reading the preview.
        if (!busy && performance.now() - lastDelivered > 250) void onFrame();
      }, 100);
    } catch (error) {
      if (my !== generation.current) return;
      const message = error instanceof Error ? error.message : "Camera failed.";
      setSnap({ ...INITIAL, phase: "off", error: message });
    }
  }, [canvasRef, halt, videoRef]);

  return { snap, start, stop: () => halt("paused") };
}
