# Gesture Mealie client

Hands-free cooking view for one Mealie household. The browser runs MediaPipe's hand landmarker and a small geometric classifier. The container serves the static app and proxies a GET allowlist to Mealie. Cook progress stays in `localStorage`.

The gate in front of `https://cook.harrisongrant.org` is Cloudflare Access on that whole hostname. This app does not do its own login. The container does not hold a Mealie token; the browser sends `Authorization` and the proxy forwards it. Do not cache `/api`, and do not inject Cloudflare scripts into the HTML.

## Mock UI

No Mealie and no token:

```bash
npm ci
npm run dev:mock
```

Open http://127.0.0.1:5173. Search, open a recipe, and use the buttons or keys. `R` starts the camera. An open palm held about 700ms arms the session; until then the action poses do nothing. A second open palm, or 12 seconds with no hand, disarms. `Escape` pauses the camera. `R` resumes it, disarmed.

The list fixture has seven recipes. Four have full captures under `fixtures/mealie/`. Creamy steak pasta, sesame cucumber salad, and skin-on grilled chicken drums are in the list only: `GET https://yum.harrisongrant.org/api/recipes/{slug}` returned 401 without a token, so those cook pages say the recipe is not available. Dropping `r-{slug}.json` next to the other captures is enough; the mock indexes every `r-*.json` by slug and id.

## Tests

```bash
npm test
npm run test:e2e
```

`npm test` covers the classifier, the hold rules, sanitized step HTML, and the cook view. The landmark fixture is `fixtures/test/gesture-frames.json`.

`npm run test:e2e` plays `fixtures/test/gestures_sample_00a4.mp4` through headless Chrome's fake camera (`--use-fake-device-for-media-stream` and `--use-file-for-fake-video-capture`). The first run converts the mp4 to `/tmp/gestures_sample_00a4.y4m` with ffmpeg. The five poses are labeled and the recipe does not change, because the clip has no arming palm.

Regenerate the landmark JSON after a classifier change:

```bash
ffmpeg -y -i fixtures/test/gestures_sample_00a4.mp4 -q:v 3 /tmp/gesture-frames/f%04d.jpg
UPDATE_FRAMES=1 npm run test:e2e -- e2e/extract.spec.ts
```

## Docker

One nginx container, memory limit 32MB. nginx is the runtime because it serves the files and the GET allowlist in less idle memory than a Node server on this host. No Redis, Postgres, or other service.

```bash
MEALIE_UPSTREAM=http://<lan-ip>:9000 docker compose up --build
```

`MEALIE_UPSTREAM` is Mealie's LAN address, not `https://yum.harrisongrant.org`. Point the existing Cloudflare Tunnel hostname `cook.harrisongrant.org` at the published port. Do not port-forward that port past the LAN.

Gesture rules and the API allowlist are in [docs/design.md](docs/design.md).
