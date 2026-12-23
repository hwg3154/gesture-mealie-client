import { useEffect } from "react";
import { Dialog } from "./Dialog";

const ROWS: [string, string, string][] = [
  ["Arm or disarm", "Open palm, hold", "Buttons work while disarmed"],
  ["Scroll up / down", "Two fingers up / two fingers sideways", "Wheel, or ↑ ↓ and K J"],
  ["Previous / next step", "Thumb to your left (camera right) = previous. Thumb to your right (camera left) = next", "P N, or ← →"],
  ["Mark step done", "L shape", "Enter or C toggles"],
  ["Check ingredient", "Thumbs up", "The row checkbox. X toggles, I moves, Z undoes"],
  ["Pause camera", "Closed fist", "Escape or Pause"],
  ["Resume camera", "No gesture", "R or Resume"],
  ["Search", "—", "/ focuses search"],
];

export function CheatSheet({ onClose, clearCookActions = false }: { onClose: () => void; clearCookActions?: boolean }) {
  useEffect(() => {
    const dialog = document.querySelector<HTMLElement>("[role=dialog]");
    if (dialog) dialog.scrollTop = 0;
  }, []);

  return (
    <Dialog title="Gestures" onClose={onClose} className={clearCookActions ? "above-actions" : undefined}>
      <p>Hold an open palm to arm. Nothing else acts until then. A second open palm, or 12 seconds with no hand, disarms.</p>
      <table className="cheat">
        <thead>
          <tr>
            <th>Action</th>
            <th>Gesture</th>
            <th>Without the camera</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row[0]}>
              <td>{row[0]}</td>
              <td>{row[1]}</td>
              <td>{row[2]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" onClick={onClose}>
        Close
      </button>
    </Dialog>
  );
}
