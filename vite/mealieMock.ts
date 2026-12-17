import fs from "node:fs";
import path from "node:path";
import type { Connect, Plugin } from "vite";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const MOCK_USER = {
  id: "00000000-0000-4000-8000-00000000c00c",
  username: "harrison",
  fullName: "Harrison",
  household: "home",
};

const RESERVED = new Set(["suggestions", "exports", "timeline", "bulk-actions", "create", "shared", "test-scrape-url"]);

function sendJson(res: Connect.ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

export function mealieMockPlugin(root: string): Plugin {
  const mealieDir = path.join(root, "fixtures/mealie");
  const list = JSON.parse(fs.readFileSync(path.join(mealieDir, "list.json"), "utf8")) as {
    items: { id: string; name: string; slug: string; description?: string | null }[];
  };
  const recipes = new Map<string, unknown>();
  for (const file of fs.readdirSync(mealieDir)) {
    if (!file.startsWith("r-") || !file.endsWith(".json")) continue;
    const recipe = JSON.parse(fs.readFileSync(path.join(mealieDir, file), "utf8")) as { id: string; slug: string };
    recipes.set(recipe.slug, recipe);
    recipes.set(recipe.id, recipe);
  }

  return {
    name: "mealie-mock",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url || "/", "http://127.0.0.1");
        if (url.pathname.startsWith("/frame-dump/")) {
          const name = path.basename(url.pathname);
          if (!/^f\d+\.jpg$/.test(name)) {
            res.statusCode = 404;
            res.end();
            return;
          }
          const file = path.join("/tmp/gesture-frames", name);
          if (!fs.existsSync(file)) {
            res.statusCode = 404;
            res.end();
            return;
          }
          res.statusCode = 200;
          res.setHeader("Content-Type", "image/jpeg");
          fs.createReadStream(file).pipe(res);
          return;
        }
        if (url.pathname === "/fixtures/test/gestures_sample_00a4.mp4") {
          const file = path.join(root, "fixtures/test/gestures_sample_00a4.mp4");
          res.statusCode = 200;
          res.setHeader("Content-Type", "video/mp4");
          fs.createReadStream(file).pipe(res);
          return;
        }
        if (!url.pathname.startsWith("/api/")) {
          next();
          return;
        }
        if (req.method !== "GET") {
          sendJson(res, 403, { detail: "method not allowed" });
          return;
        }
        if (url.pathname === "/api/users/self") {
          sendJson(res, 200, MOCK_USER);
          return;
        }
        if (url.pathname === "/api/recipes") {
          const search = (url.searchParams.get("search") || "").trim().toLowerCase();
          const filtered = list.items.filter((item) => {
            if (!search) return true;
            return [item.name, item.description, item.slug].some((value) => (value || "").toLowerCase().includes(search));
          });
          const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
          const perPage = Math.max(1, Number(url.searchParams.get("perPage") || 24) || 24);
          const start = (page - 1) * perPage;
          const slice = filtered.slice(start, start + perPage);
          const total = filtered.length;
          const totalPages = Math.max(1, Math.ceil(total / perPage));
          sendJson(res, 200, {
            page,
            per_page: perPage,
            total,
            total_pages: totalPages,
            items: slice,
            next: page < totalPages ? `/api/recipes?page=${page + 1}` : null,
            previous: page > 1 ? `/api/recipes?page=${page - 1}` : null,
          });
          return;
        }
        const recipeMatch = url.pathname.match(/^\/api\/recipes\/([^/]+)$/);
        if (recipeMatch) {
          const key = decodeURIComponent(recipeMatch[1]);
          if (RESERVED.has(key)) {
            sendJson(res, 404, { detail: "not found" });
            return;
          }
          const recipe = recipes.get(key);
          if (!recipe) {
            sendJson(res, 404, { detail: "not found" });
            return;
          }
          sendJson(res, 200, recipe);
          return;
        }
        if (
          /^\/api\/media\/recipes\/[0-9a-fA-F-]{36}\/images\/(original|min-original|tiny-original)\.webp$/.test(url.pathname) ||
          /^\/api\/media\/recipes\/[0-9a-fA-F-]{36}\/assets\/[^/]+$/.test(url.pathname)
        ) {
          res.statusCode = 200;
          res.setHeader("Content-Type", "image/png");
          res.end(PNG);
          return;
        }
        sendJson(res, 404, { detail: "not found" });
      });
    },
  };
}
