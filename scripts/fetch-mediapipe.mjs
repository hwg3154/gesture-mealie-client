import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const root = path.resolve(import.meta.dirname, "..");
const wasmSrc = path.join(root, "node_modules/@mediapipe/tasks-vision/wasm");
const wasmDest = path.join(root, "public/mediapipe/wasm");
const modelDest = path.join(root, "public/mediapipe/models/hand_landmarker.task");
const modelUrl =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const expectedMd5 = "15318430ea3851670fe9914116a9cfad";

function md5(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash("md5");
    createReadStream(file)
      .on("error", reject)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")));
  });
}

await mkdir(wasmDest, { recursive: true });
await mkdir(path.dirname(modelDest), { recursive: true });
for (const name of await readdir(wasmSrc)) {
  const from = path.join(wasmSrc, name);
  if ((await stat(from)).isFile()) await copyFile(from, path.join(wasmDest, name));
}

let current = "";
try {
  current = await md5(modelDest);
} catch {
  current = "";
}
if (current !== expectedMd5) {
  const response = await fetch(modelUrl);
  if (!response.ok || !response.body) throw new Error(`model download failed: ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(modelDest));
  current = await md5(modelDest);
}
if (current !== expectedMd5) throw new Error(`hand_landmarker.task md5 ${current} != ${expectedMd5}`);
console.log("mediapipe wasm and hand_landmarker.task ready");
