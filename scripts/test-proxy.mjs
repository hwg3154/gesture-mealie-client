import { spawn } from "node:child_process";
import http from "node:http";

const port = 19000;
const seen = [];
const stub = http.createServer((req, res) => {
  seen.push({ url: req.url, method: req.method, authorization: req.headers.authorization ?? null, cookie: req.headers.cookie ?? null });
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, url: req.url }));
});

await new Promise((resolve) => stub.listen(port, "127.0.0.1", resolve));

function compose(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", ["compose", ...args], {
      stdio: "inherit",
      env: { ...process.env, MEALIE_UPSTREAM: `http://host.docker.internal:${port}` },
    });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`docker compose ${args.join(" ")} exited ${code}`))));
  });
}

async function curl(path, { method = "GET", headers = [] } = {}) {
  const args = ["-sS", "-D", "-", "-o", "/dev/null", "-X", method, `http://127.0.0.1:8080${path}`, ...headers.flatMap((header) => ["-H", header])];
  const child = spawn("curl", args, { stdio: ["ignore", "pipe", "inherit"] });
  let body = "";
  child.stdout.on("data", (chunk) => {
    body += chunk;
  });
  const code = await new Promise((resolve) => child.on("exit", resolve));
  const status = Number(body.match(/^HTTP\/\d(?:\.\d)? (\d+)/)?.[1] ?? 0);
  return { status, body, code };
}

try {
  await compose(["up", "--build", "-d"]);
  const ok = await curl("/api/recipes", { headers: ["Authorization: Bearer client-token", "Cookie: CF_Authorization=secret"] });
  const post = await curl("/api/recipes", { method: "POST" });
  const lastMade = await curl("/api/recipes/some-slug/last-made");
  const household = await curl("/api/households/self/recipes/some-slug");
  const suggestions = await curl("/api/recipes/suggestions");
  if (ok.status !== 200) throw new Error(`GET /api/recipes ${ok.status}`);
  if (![403, 405].includes(post.status)) throw new Error(`POST /api/recipes ${post.status}`);
  for (const [name, result] of [["last-made", lastMade], ["household", household], ["suggestions", suggestions]]) {
    if (result.status !== 404) throw new Error(`${name} ${result.status}`);
  }
  const hit = seen.find((row) => row.url === "/api/recipes" && row.method === "GET");
  if (!hit) throw new Error("stub did not see GET /api/recipes");
  if (hit.authorization !== "Bearer client-token") throw new Error(`authorization ${hit.authorization}`);
  if (hit.cookie) throw new Error(`cookie leaked: ${hit.cookie}`);
  if (seen.some((row) => String(row.url).includes("last-made") || String(row.url).includes("households"))) {
    throw new Error("blocked route reached the stub");
  }
  console.log("proxy allowlist ok");
} finally {
  await compose(["down", "--remove-orphans"]).catch((error) => console.error(error.message));
  stub.close();
}
