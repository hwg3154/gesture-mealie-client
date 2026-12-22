import { useEffect, useRef, useState } from "react";

export type CommandKind = "mark-done" | "next" | "previous" | "scroll-up" | "scroll-down" | "check-ingredient";

export type CommandFlash = {
  id: number;
  kind: CommandKind;
  label: string;
};

const POPUP_MS = 1400;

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

function FastForward({ reverse }: { reverse: boolean }) {
  return (
    <svg
      className={reverse ? "ff-arrows reverse" : "ff-arrows"}
      data-testid={reverse ? "command-prev-arrows" : "command-next-arrows"}
      viewBox="0 0 72 40"
      aria-hidden="true"
    >
      <path d="M4 4 L28 20 L4 36 Z" />
      <path d="M32 4 L56 20 L32 36 Z" />
    </svg>
  );
}

export function HoldBar({ progress }: { progress: number }) {
  const width = Math.max(0, Math.min(1, progress)) * 100;
  return (
    <div className="hold-bar" data-testid="hold-bar" aria-hidden="true">
      <div className="hold-bar-fill" data-testid="hold-bar-fill" style={{ width: `${width}%` }} />
    </div>
  );
}

export function CommandPopup({ flash, onDone }: { flash: CommandFlash | null; onDone: () => void }) {
  const reduced = useReducedMotion();
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    if (!flash) return;
    const handle = window.setTimeout(() => doneRef.current(), POPUP_MS);
    return () => window.clearTimeout(handle);
  }, [flash]);

  if (!flash) return null;
  return (
    <div
      key={flash.id}
      className={reduced ? "command-popup fade" : "command-popup pop"}
      data-testid="command-popup"
      data-kind={flash.kind}
      data-motion={reduced ? "fade" : "pop"}
      aria-hidden="true"
    >
      {flash.kind === "mark-done" && (
        <span className="mark-check" data-testid="command-check">
          ✓
        </span>
      )}
      {flash.kind === "next" && <FastForward reverse={false} />}
      {flash.kind === "previous" && <FastForward reverse />}
      <span className="command-popup-label">{flash.label}</span>
    </div>
  );
}
