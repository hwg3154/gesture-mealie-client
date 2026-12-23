export type ScrollBox = { scrollTop: number; scrollHeight: number; clientHeight: number };

export function paneOverflows(box: ScrollBox): boolean {
  return box.scrollHeight > box.clientHeight + 1;
}

/** Step body wins when it overflows. Otherwise the ingredient list. */
export function pickScrollTarget(step: ScrollBox | null, ingredients: ScrollBox | null): "step" | "ingredients" | null {
  if (step && paneOverflows(step)) return "step";
  if (ingredients) return "ingredients";
  return null;
}

/** Moves about a quarter of the pane. Returns false at the end, which never changes the step. */
export function applyScroll(box: ScrollBox, direction: "up" | "down"): boolean {
  const max = Math.max(0, box.scrollHeight - box.clientHeight);
  const delta = box.clientHeight * 0.25 * (direction === "down" ? 1 : -1);
  const next = Math.min(max, Math.max(0, box.scrollTop + delta));
  if (next === box.scrollTop) return false;
  box.scrollTop = next;
  return true;
}
