import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const nginx = readFileSync(path.join(root, "nginx/default.conf.template"), "utf8");
const proxy = readFileSync(path.join(root, "nginx/mealie-proxy.conf"), "utf8");
const camera = readFileSync(path.join(root, "src/camera/useCamera.ts"), "utf8");

describe("origin allowlist", () => {
  it("proxies only the read routes and passes the client Authorization through", () => {
    expect(nginx).toContain("location = /api/users/self");
    expect(nginx).toContain("location = /api/recipes");
    expect(nginx).toContain("location ~ ^/api/recipes/[^/]+$");
    expect(nginx).toContain('location ~ "^/api/media/recipes/[0-9a-fA-F-]{36}/images/(original|min-original|tiny-original)\\\\.webp$"');
    expect(nginx).toContain('location ~ "^/api/media/recipes/[0-9a-fA-F-]{36}/assets/[^/]+$"');
    expect(nginx).not.toMatch(/location ~ \^\/api\/media\/recipes\/\[0-9a-fA-F-\]\{36\}/);
    expect(nginx).toContain("suggestions|exports|timeline|bulk-actions|create|shared|test-scrape-url");
    expect(nginx).toContain("location /api/");
    expect(nginx).toContain("return 404");
    expect(nginx).not.toContain("households");
    expect(nginx).not.toContain("last-made");
    expect(proxy).toContain("proxy_set_header Authorization $http_authorization;");
    expect(proxy).toContain('proxy_set_header Cookie "";');
    expect(proxy).toContain("proxy_connect_timeout 5s;");
    expect(proxy).toContain("proxy_read_timeout 5s;");
    expect(proxy).not.toMatch(/Bearer /);
    expect(proxy).not.toMatch(/access_log|log_format/);
  });

  it("does not upload camera frames", () => {
    expect(camera).not.toContain("sendBeacon");
    expect(camera).not.toContain("WebSocket");
    expect(camera).not.toContain("fetch(");
  });
});
