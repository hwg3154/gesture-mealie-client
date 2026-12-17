/// <reference types="vite/client" />

interface Window {
  __gestureTrace?: Array<{
    tMs: number;
    gesture: string;
    confidence: number;
    handScore: number | null;
    armed: boolean;
    palmSize: number | null;
    facing: string | null;
    thumbAngleDeg: number | null;
    videoWidth: number;
    videoHeight: number;
  }>;
  __landmarkDump?: {
    width: number;
    height: number;
    duration: number;
    frames: unknown[];
  };
  __gestureEvents?: Array<{ tMs: number; type: string; direction?: string }>;
  __cook?: {
    checkNext: () => void;
    markDone: () => void;
    undo: () => void;
  };
}
