import { type FrameRead, type GestureName } from "./interpret";

export const HOLD_MS = 700;
export const SCROLL_REPEAT_MS = 400;
export const FIST_HOLD_MS = 1000;
export const NO_HAND_DISARM_MS = 12_000;
export const POSE_GRACE_MS = 100;

export type SessionMode = "idle" | "arming" | "listening" | "holding" | "fired" | "repeating" | "stopping";

export type SessionState = {
  armed: boolean;
  mode: SessionMode;
  pose: GestureName | null;
  since: number;
  lastFired: GestureName | null;
  noHandSince: number | null;
  lastScrollAt: number | null;
  lastPoseAt: number | null;
};

export type SessionEvent =
  | { type: "armed" }
  | { type: "disarmed"; reason: "palm" | "timeout" }
  | { type: "mark-done" }
  | { type: "next" }
  | { type: "previous" }
  | { type: "scroll"; direction: "up" | "down" }
  | { type: "check-ingredient" }
  | { type: "pause" };

export function initialSession(): SessionState {
  return {
    armed: false,
    mode: "idle",
    pose: null,
    since: 0,
    lastFired: null,
    noHandSince: null,
    lastScrollAt: null,
    lastPoseAt: null,
  };
}

function clamp01(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function holdProgress(state: SessionState, tMs: number): number {
  if (state.mode === "arming" || state.mode === "holding") return clamp01((tMs - state.since) / HOLD_MS);
  if (state.mode === "stopping") return clamp01((tMs - state.since) / FIST_HOLD_MS);
  if (state.mode === "repeating" || state.mode === "fired") return 1;
  return 0;
}

function finish(state: SessionState, events: SessionEvent[], tMs: number) {
  return { state, events, holdProgress: holdProgress(state, tMs) };
}

function listeningOrIdle(state: SessionState): SessionState {
  return {
    ...state,
    mode: state.armed ? "listening" : "idle",
    pose: null,
    lastFired: null,
    lastScrollAt: null,
  };
}

export function stepSession(state: SessionState, frame: { tMs: number; read: FrameRead }) {
  const tMs = frame.tMs;
  let s: SessionState = { ...state };
  const events: SessionEvent[] = [];

  if (frame.read.kind === "absent") {
    if (s.armed) {
      if (s.noHandSince == null) s.noHandSince = tMs;
      if (tMs - s.noHandSince >= NO_HAND_DISARM_MS) {
        events.push({ type: "disarmed", reason: "timeout" });
        return finish(initialSession(), events, tMs);
      }
    } else {
      s.noHandSince = null;
    }
    if (s.mode !== "idle" && s.mode !== "listening") s = listeningOrIdle(s);
    return finish(s, events, tMs);
  }

  s.noHandSince = null;
  const gesture: GestureName = frame.read.kind === "pose" ? frame.read.pose.gesture : "none";
  if (gesture === "none") {
    const bridging =
      (s.mode === "holding" || s.mode === "arming" || s.mode === "stopping" || s.mode === "repeating") &&
      s.lastPoseAt != null &&
      tMs - s.lastPoseAt <= POSE_GRACE_MS;
    if (bridging) return finish(s, events, tMs);
    return finish(listeningOrIdle(s), events, tMs);
  }
  s.lastPoseAt = tMs;

  if (!s.armed && gesture !== "open-palm") {
    return finish({ ...listeningOrIdle(s), armed: false, mode: "idle" }, events, tMs);
  }

  if (gesture === "open-palm") {
    if (s.mode !== "arming" || s.pose !== "open-palm") {
      s.mode = "arming";
      s.pose = "open-palm";
      s.since = tMs;
      s.lastFired = null;
      s.lastScrollAt = null;
    } else if (tMs - s.since >= HOLD_MS) {
      if (s.armed) {
        s.armed = false;
        s.mode = "idle";
        s.pose = null;
        events.push({ type: "disarmed", reason: "palm" });
      } else {
        s.armed = true;
        s.mode = "listening";
        s.pose = null;
        events.push({ type: "armed" });
      }
    }
    return finish(s, events, tMs);
  }

  if (gesture === "pause") {
    if (s.mode !== "stopping" || s.pose !== "pause") {
      s.mode = "stopping";
      s.pose = "pause";
      s.since = tMs;
      s.lastFired = null;
      s.lastScrollAt = null;
    } else if (tMs - s.since >= FIST_HOLD_MS) {
      events.push({ type: "pause" });
      s = initialSession();
    }
    return finish(s, events, tMs);
  }

  const scroll = gesture === "scroll-up" || gesture === "scroll-down";
  if (scroll) {
    if (s.pose !== gesture || (s.mode !== "holding" && s.mode !== "repeating")) {
      s.mode = "holding";
      s.pose = gesture;
      s.since = tMs;
      s.lastScrollAt = null;
      s.lastFired = null;
    } else if (s.mode === "holding" && tMs - s.since >= HOLD_MS) {
      s.mode = "repeating";
      s.lastScrollAt = tMs;
      events.push({ type: "scroll", direction: gesture === "scroll-up" ? "up" : "down" });
    } else if (s.mode === "repeating" && s.lastScrollAt != null && tMs - s.lastScrollAt >= SCROLL_REPEAT_MS) {
      s.lastScrollAt = tMs;
      events.push({ type: "scroll", direction: gesture === "scroll-up" ? "up" : "down" });
    }
    return finish(s, events, tMs);
  }

  if (s.mode === "fired" && s.lastFired === gesture && s.pose === gesture) {
    return finish(s, events, tMs);
  }
  if (s.pose !== gesture || s.mode !== "holding") {
    s.mode = "holding";
    s.pose = gesture;
    s.since = tMs;
    s.lastFired = null;
    s.lastScrollAt = null;
  } else if (tMs - s.since >= HOLD_MS) {
    s.mode = "fired";
    s.lastFired = gesture;
    s.pose = gesture;
    if (gesture === "mark-done") events.push({ type: "mark-done" });
    else if (gesture === "next") events.push({ type: "next" });
    else if (gesture === "previous") events.push({ type: "previous" });
    else if (gesture === "thumbs-up") events.push({ type: "check-ingredient" });
  }
  return finish(s, events, tMs);
}
