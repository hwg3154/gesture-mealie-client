import { useEffect, useState, type RefObject } from "react";
import type { CameraSnap } from "../camera/useCamera";

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

export function CameraStrip({
  snap,
  videoRef,
  canvasRef,
}: {
  snap: CameraSnap;
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
}) {
  const reduced = useReducedMotion();
  const border = snap.phase === "live" && snap.charging ? "charging" : snap.phase === "live" && snap.armed ? "listening" : "idle";
  const stateWord = snap.phase === "paused" ? "Paused" : snap.armed ? "Listening" : "Idle";
  const circumference = 2 * Math.PI * 15;
  const filled = Math.max(0, Math.min(1, snap.hold)) * circumference;

  return (
    <div className="camera-bar">
      <div className="thumb" data-border={border} data-testid="camera-thumb">
        <div className="thumb-mirror">
          <video ref={videoRef} muted playsInline aria-hidden="true" />
          <canvas ref={canvasRef} aria-hidden="true" />
        </div>
      </div>
      <div className="camera-meta">
        <p className="state-word" data-testid="camera-state">
          {stateWord}
        </p>
        <p data-testid="gesture-chip">{snap.chip}</p>
        <p data-testid="gesture-label" className={snap.dim ? "dim" : undefined} data-armed={snap.armed ? "true" : "false"}>
          {snap.label}
        </p>
        {snap.score != null && <p data-testid="gesture-score">{snap.score.toFixed(2)}</p>}
        <p data-testid="hold-progress">{Math.round(snap.hold * 100)}%</p>
      </div>
      {reduced ? null : (
        <svg className="ring" viewBox="0 0 36 36" aria-hidden="true">
          <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="3" opacity="0.25" />
          <circle
            cx="18"
            cy="18"
            r="15"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeDasharray={`${filled} ${circumference}`}
            transform="rotate(-90 18 18)"
          />
        </svg>
      )}
    </div>
  );
}
