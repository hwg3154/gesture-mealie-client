import { execFileSync } from "node:child_process";
import fs from "node:fs";

const out = "/tmp/gestures_sample_00a4.y4m";

export default function globalSetup() {
  if (fs.existsSync(out) && fs.statSync(out).size > 1_000_000) return;
  execFileSync(
    "ffmpeg",
    ["-y", "-i", "fixtures/test/gestures_sample_00a4.mp4", "-an", "-pix_fmt", "yuv420p", "-f", "yuv4mpegpipe", out],
    { stdio: "inherit" },
  );
}
