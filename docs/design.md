# Gesture Mealie Client — v1 design

Browser client for [Mealie](https://mealie.io) aimed at one cook (Harrison) standing at a laptop in the kitchen. The feature that matters is hands-free control: a webcam recognizes a small set of poses and swipes, and the page scrolls, changes step, and checks items off. All vision runs in the browser. The server is a static file host plus a same-origin reverse proxy to Mealie.

This is a decision doc. Alternatives are recorded only where the choice has a real downside.

## Goals

- Read a recipe from about a meter away: one large step, a visible ingredient list, high contrast.
- Drive every cook action with one hand, and with the keyboard or mouse when the camera is wrong.
- Talk to the existing Mealie at `https://yum.harrisongrant.org` through a same-origin `/api` proxy, so the browser never needs CORS.
- Keep camera frames inside the tab. The container never receives them.
- Run on the homelab in Docker, published with the existing Cloudflare Tunnel.

## Non-goals (v1)

- Meal plans, shopping lists, offline caching, servings scaling.
- Username/password login, token refresh, or a Mealie account switcher.
- Server-side inference, a custom-trained gesture model, or a second vision model.
- Timers. `durationSeconds` is shown as text when Mealie has it. A countdown is later.
- Writing cook progress back onto the recipe. See [Completion state](#completion-state).

## Decisions

| Topic | Choice |
| --- | --- |
| Stack | React, TypeScript, Vite. TanStack Query for Mealie reads. Cook session in a React context. |
| Vision | `@mediapipe/tasks-vision` `GestureRecognizer` only, `VIDEO` mode. Landmarks come back on the same result, so there is no `HandLandmarker`. |
| Assets | Wasm and `gesture_recognizer.task` are files in the image. Runtime loads them from this origin. |
| Token | Long-lived Mealie API token, pasted in Settings, stored in `localStorage`. |
| Cook progress | `localStorage` on this browser, keyed by Mealie user id and recipe id. |
| "I made this" | A button. It calls Mealie's last-made endpoint. Finishing the last step does not. |
| Arming | Hold Victory for 700ms to listen. Actions are ignored until then. |
| Camera pause | A still Closed_Fist held for 900ms stops the camera track. Resume is a button. |
| Theme | Light, high contrast, plus a dark palette when `prefers-color-scheme: dark`. |

## User flows

**First visit.** Settings asks for a token. The page calls `GET /api/users/self`. On 200 it stores the token and the user id and opens the recipe list. On 401 the field stays, with the error inline. Nothing is sent anywhere except `/api` on this origin.

**Find a recipe.** Home is a search box and large cards. Typing is debounced (250ms) into `GET /api/recipes`. A card links to `/r/{slug}`.

**Cook.** The cook view loads `GET /api/recipes/{slug}`, restores any local progress for that recipe id, and shows step 1 (or the saved step). He can cook with buttons alone. The camera starts only after he presses Start camera (or `R`). Listening starts only after the arm pose.

**Leave and come back.** Progress is written locally on each change. A reload returns to the same step, checks, and token. Closing the laptop lid stops the camera because the track dies with the page.

**Done cooking.** He can press "I made this", which stamps the household last-made time. He can also just leave. Local checks remain until he clears them.

**Pause.** A still fist, or Escape, or the Pause button, stops the `MediaStreamTrack`. The LED should go off. The recipe stays on screen. Resume is the same button or `R`. There is no resume gesture, because the camera is off.

## Cooking view

Laptop on the counter, roughly a meter away. The step is the page. Everything else is chrome.

```
+------------------------------------------------------------------+
|  Pasta e ceci          Step 3 of 8            Last made 12 Dec   |
|  [Search]   [Start camera]   [I made this]   [Settings]          |
+---------------------------+--------------------------------------+
|  Ingredients              |  3   Simmer                         |
|                           |                                      |
|  Aromatics                |  Add the garlic and simmer until     |
|  [x]  1 onion             |  the tomatoes split, about           |
|  [ ]  3 cloves garlic  <- |  10 minutes.                         |
|                           |                                      |
|  [ ]  400 g tomatoes      |  [Previous]   [Mark done]   [Next]   |
|                           |                                      |
|  Notes (collapsed)        |  2  Soak the beans                   |
|                           |  4  Finish with oil                  |
+---------------------------+--------------------------------------+
|  (thumb)   Listening   Victory 0.91   (progress ring)            |
+------------------------------------------------------------------+
```

Type scale, with the root at 20px:

- Recipe name 32px, step body 40px / 1.35, step title 28px, ingredients 22px.
- Buttons at least 64px tall, checkboxes a 44px hit target.
- Step text wraps inside a max width of about 42rem so a line stays readable. The ingredient column is 340px.
- The current step occupies the pane. Neighbors are one line each, dimmer, and clickable.

Palette:

- Light: text `#161616` on `#f6f3ec`, step card `#fffdf8`, current-step bar `#c2410c` (6px).
- Completed rows keep `#3f3f46` plus a checkmark. Status is never color alone.
- Dark, when the OS asks: text `#f4f1ea` on `#14161a`, same accent.
- Keyboard focus is a 3px `#1d4ed8` outline.

The camera thumbnail sits at the bottom left, about 200px wide, mirrored, with the landmark dots drawn on the thumbnail only. Its border is gray when idle, amber while a hold is charging, green while listening. Next to it: a one-word state (`Idle`, `Listening`, `Paused`), the recognized category and score, and a progress ring for holds. A polite live region announces committed actions ("Step 3 marked done", "Garlic checked"). The video element is `aria-hidden`.

Linked ingredients: the focused step's `ingredientReferences[].referenceId` values highlight matching rows. That is a visual cue only.

Section rows: an ingredient whose `title` is non-empty and whose `display` is empty renders as a header with no checkbox. Every other row shows `display` and can be checked. Confirm this against one real recipe on yum during implementation; the schema allows both fields on the same row, and the OpenAPI text does not describe headers.

## Mealie API

Verified on **2026-12-17** against:

- [API usage](https://docs.mealie.io/documentation/getting-started/api-usage/) (fetched that day).
- `https://demo.mealie.io/openapi.json` (`openapi` 3.1.0, `info.version` `nightly`).
- The v3.33.0 tag, which is the latest stable release (published 2026-12-12). The docs install guide pins `ghcr.io/mealie-recipes/mealie:v3.33.0`. `recipe_crud_routes.py` on that tag still exposes `GET /api/recipes`, `GET /api/recipes/{slug}`, and `PATCH /api/recipes/{slug}/last-made`.
- `HouseholdRecipeSummary.lastMade` is a date-time or null in that spec. Mealie's tests for `GET /api/households/self/recipes/{recipe_slug}` expect 200 and a null `lastMade` when the household has no date (`test_create_timeline_events.py`). v1 treats null as "no date" and hides the line.

yum's version was not queried. If it is behind v3.33.0, re-check the pagination envelope and whether `lastMade` still appears on the recipe body. See [Open questions](#open-questions).

### Auth header

The OpenAPI security scheme is `OAuth2PasswordBearer` (`tokenUrl: /api/auth/token`) on the recipe and user routes. The usage doc says to create a long-lived token at `/user/profile/api-tokens` and send it as a bearer token. v1 does that:

```
Authorization: Bearer <token>
```

There is no login call. `POST /api/auth/token` is unused.

Create the token as the household user who cooks. Mealie tokens are not scoped; they carry that user's permissions.

### Endpoints v1 calls

| Need | Request | Response we use |
| --- | --- | --- |
| Validate token | `GET /api/users/self` | `id`, `username`, `fullName`, `household` |
| List and search | `GET /api/recipes` | Envelope below. Cards use `id`, `name`, `slug`, `description`, `totalTime`, `image` |
| One recipe | `GET /api/recipes/{slug}` | `RecipeOut`. `{slug}` is a slug or an id |
| Image | `GET /api/media/recipes/{recipe_id}/images/{file_name}` | Image bytes. `file_name` is `original.webp`, `min-original.webp`, or `tiny-original.webp` |
| Last made, read | `GET /api/households/self/recipes/{recipe_slug}` | `lastMade`, `recipeId` |
| Last made, write | `PATCH /api/recipes/{slug}/last-made` | Body `{"timestamp": "<ISO-8601>"}`. Response is the recipe. v1 ignores the body and refreshes the household GET |

List query, from the spec: `search`, `page` (default 1), `perPage` (default 50), `orderBy`, `orderDirection` (`asc` or `desc`, default `desc`). v1 sends `perPage=24`. With an empty search box, `orderBy=name&orderDirection=asc`. With a search string, the same order, and `search` set to the typed text. Filtering stays on the server.

`perPage=-1` returns every recipe. v1 does not use it.

Pagination JSON is snake_case and the array is `items`:

```json
{ "page": 1, "per_page": 24, "total": 0, "total_pages": 0, "items": [], "next": null, "previous": null }
```

The usage guide's example still shows a `data` array. The demo schema `PaginationBase_RecipeSummary_` and `PaginationBase` in v3.33.0 both use `items`. Trust `items`.

Recipe document fields are camelCase. `RecipeSummary` (the list) has no ingredients and no instructions. `RecipeOut` adds:

- `recipeIngredient[]`: `quantity`, `unit` (`name`, `abbreviation`, `useAbbreviation`, …), `food` (`name`, …), `note`, `display`, `title`, `originalText`, `referenceId`, `substitutions`.
- `recipeInstructions[]`: `id` (uuid or null), `title`, `summary`, `text`, `ingredientReferences[]` (`referenceId`), `noteReferences[]`, `durationSeconds` (integer ≥ 1, or null).
- `notes[]`, `tools[]`, `recipeServings`, `recipeYield`, `extras`, `settings`.

v1 renders ingredient lines from `display` and step bodies from `text`, with `title` when set and `durationSeconds` as a label. `summary` stays unused (it often repeats `text`). `extras` stays unused. Images: if `image` is non-null, cards request `tiny-original.webp` and the cook header requests `min-original.webp`. A null `image` means no request.

`Accept-Language` is optional. v1 sends `en-US` and does not build a language picker.

No other routes. In particular the spec has no cook-mode, step-completion, or ingredient-check endpoint. Searched the demo paths for those words on 2026-12-17; the only "cook" paths are cookbooks.

## Completion state

Cook progress lives in `localStorage` under `gesture-mealie.progress.v1`:

```json
{
  "<userId>": {
    "<recipeId>": {
      "stepIndex": 2,
      "completedStepIds": ["<instruction uuid>"],
      "checkedIngredientRefs": ["<referenceId>"],
      "updatedAt": "2026-12-17T18:00:00.000Z"
    }
  }
}
```

`userId` comes from `GET /api/users/self`, so two tokens on one browser do not share checks. Steps are stored by `recipeInstructions[].id`. A step with a null id uses `index:<n>` and can drift if the recipe is edited; that is acceptable for v1. On load, ids that are no longer on the recipe are dropped. A Clear progress button deletes that recipe's entry.

Why local, and why not the fields Mealie does have:

- There is no per-step or per-ingredient completion API.
- `extras` is a free-form object on the shared recipe. Writing checks there would publish them to the household and could overwrite keys other integrations stored. It also needs recipe write access.
- `PATCH .../last-made` is a single household timestamp, which Mealie's UI treats as "I made this". It is the wrong shape for "step 3 is done, garlic is checked".

The "I made this" button sends the current time to that PATCH, then re-reads the household recipe. It does not clear local checks. Clearing last-made (the API accepts a null timestamp; v3.33.0 added manual edit/clear) is not in v1.

Gesture mark-done and gesture ingredient-check only move forward. Undo is the button, Enter (steps), or `x` (ingredients), so a pose held a moment too long cannot wipe a check.

## Token storage

**Choice: `localStorage` key `gesture-mealie.token`.**

A cook session that dies on reload is the failure that will actually happen (a bump of the trackpad, a crashed tab, an OS update prompt). `sessionStorage` throws the token away when the tab closes. An in-memory token throws it away on every reload. An httpOnly cookie would mean this container accepts the token and stores it, which is a second secret store on the homelab for a single-user app.

Consequences, accepted:

- Any script running on this origin can read the token. v1 ships no analytics and no third-party script. Content-Security-Policy is `script-src 'self' 'wasm-unsafe-eval'` (`wasm-unsafe-eval` is what MediaPipe's Wasm compile needs). `connect-src 'self'`.
- The token survives until he presses Forget in Settings. Forget removes the token and leaves progress in place.
- The token is a full user credential. A stolen token can read and change that user's Mealie data until it is deleted at `/user/profile/api-tokens`.
- Cloudflare Tunnel terminates TLS at Cloudflare, so Cloudflare sees the `Authorization` header on `/api` requests. See [Tunnel](#cloudflare-tunnel).

The token is never placed in a URL, a query string, or an nginx log. Settings uses a password input with an explicit show toggle. Test calls `/api/users/self` before Save overwrites a working token.

A 401 from any later call clears the in-memory "we are logged in" flag and routes to Settings. It does not delete progress.

## Gesture architecture

### What the model already does

`GestureRecognizer` in `@mediapipe/tasks-vision@1.4.0` (npm, types checked 2026-12-17) returns, per hand:

- `gestures`: category plus score. Canned categories, from `GestureRecognizerOptions` in `vision.d.ts`: `None`, `Closed_Fist`, `Open_Palm`, `Pointing_Up`, `Thumb_Down`, `Thumb_Up`, `Victory`, `ILoveYou`.
- `landmarks`: 21 normalized keypoints. Wrist is index 0.
- `worldLandmarks` and `handedness`. v1 does not branch on handedness. The type docs note that a mirrored image flips Left/Right. We pass the **unmirrored** frame to the model and mirror only the thumbnail and the swipe coordinates, so "to the left on screen" matches the preview he is looking at.

`HandLandmarker` would be a second model and a second Wasm inference for landmarks this task already returns. Custom gestures would need a trained `.task` we do not have. Swipes are arithmetic on the wrist point.

### Pipeline

1. `getUserMedia` with `audio: false`, ideal 640×480, `facingMode: "user"`.
2. On `requestVideoFrameCallback`, run `recognizeForVideo(video, timestampMs)` when at least 80ms have passed (~12 fps).
3. If inference took over 50ms, back off to 125ms (~8 fps) until a few fast frames return.
4. If `landmarks.length >= 2`, drop the frame. Two hands in a kitchen frame are ambiguous, and `numHands: 2` exists so we can see that case. One hand is the contract.
5. Update the thumbnail label at most 8 times a second. Dispatch a cook action only when the pure function below says so.

The recognizer is created on the main thread:

```ts
const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
const recognizer = await GestureRecognizer.createFromOptions(vision, {
  baseOptions: {
    modelAssetPath: "/mediapipe/models/gesture_recognizer.task",
    delegate: "GPU",
  },
  runningMode: "VIDEO",
  numHands: 2,
  minHandDetectionConfidence: 0.7,
  minHandPresenceConfidence: 0.7,
  minTrackingConfidence: 0.6,
  cannedGesturesClassifierOptions: { scoreThreshold: 0.7 },
});
```

`delegate` is `"GPU" | "CPU"`. GPU on the web is WebGL. If `createFromOptions` throws, retry once with `CPU` and keep that for the page load.

A worker is not in v1. `recognizeForVideo` wants the video frame, and a worker means `OffscreenCanvas` or `ImageBitmap` plus a second copy of the Wasm. Safari has been the fragile one. 12 fps of one float16 model on a laptop, with React updates throttled, is the budget. If the main thread drops frames while typing in search, that is the milestone where a worker is worth trying. The decision function must stay a pure module either way.

### Assets in the image

Checked 2026-12-17:

- Package `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/package.json` exports `wasm/vision_wasm_internal.js`, `wasm/vision_wasm_internal.wasm`, `wasm/vision_wasm_module_internal.js`, and `wasm/vision_wasm_module_internal.wasm`. The jsDelivr listing shows the internal Wasm at about 14.1 MB. There is no `vision_wasm_nosimd_*` file in this version, and there is no `.task` model in the package (15 files, none named `.task`).
- The model is a separate download: `https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task`. HEAD on 2026-12-17 returned 200, `content-length: 8373440`, `last-modified: Wed, 26 Apr 2023`, etag `4dbf485c473207651100a1895343f35a`.

The image build copies `node_modules/@mediapipe/tasks-vision/wasm` to `/mediapipe/wasm` and downloads that `.task` to `/mediapipe/models/gesture_recognizer.task`. The build fails if the bytes' MD5 is not `4dbf485c473207651100a1895343f35a`. Pin the npm version exactly (no caret) so the Wasm and the JS bundle stay a pair. Those URLs are build-time only. The running container does not fetch them.

`FilesetResolver.forVisionTasks` loads whatever Wasm files the package asks for from the directory you pass. Copy the whole `wasm` directory unchanged; do not rename files.

### Mapping

Poses are holds. Swipes are motion of the wrist (landmark 0) in mirrored normalized coordinates (`x' = 1 - x`). `Open_Palm` and `None` are rest poses. `Thumb_Down` and `ILoveYou` are recognized on the chip and mapped to nothing: both are easy to hit by accident (`Thumb_Down` looks like a reach, `ILoveYou` is a splayed hand).

| Action | Input | Gate |
| --- | --- | --- |
| Arm or disarm | `Victory` held 700ms | Score ≥ 0.80 to start the ring, then ≥ 0.70. Wrist almost still. |
| Scroll | Swipe up or down | Listening. See swipe rules. Scrolls the step pane if it overflows, otherwise the ingredient list, by about a quarter of the pane. |
| Previous / next step | Swipe right / swipe left on the preview | Listening. Does not wrap. |
| Mark this step done | `Thumb_Up` held 600ms | Listening. No-op if the step is already done. |
| Check next ingredient | `Pointing_Up` held 600ms | Listening. Skips section headers. No-op, with an announcement, when none remain. |
| Pause camera | `Closed_Fist` held 900ms, wrist still | From idle or listening. Aborting the hold returns to the previous state. |
| Resume camera | Button or `R` | The track is stopped, so a gesture cannot do this. |

Swipe window, all of it required:

- Duration 120–500ms, at least 4 samples.
- One axis moves ≥ 0.18 of the frame; the other axis moves ≤ 0.6× that.
- Speed ≥ 0.8 frame-units per second.
- No sample in the window has `Thumb_Up`, `Thumb_Down`, `Pointing_Up`, `Victory`, `Closed_Fist`, or `ILoveYou` at score ≥ 0.6. An open hand or `None` is the expected swipe.

Holds:

- Five straight samples at score ≥ 0.80 start the ring (~400ms at 12 fps). The ring then fills for the rest of the hold time.
- The pose must stay ≥ 0.70, with at most two missed samples, and the wrist speed must stay under 0.15 units/second. A moving fist (chopping, stirring) does not count.
- After a hold fires, that category cannot fire again until the score has fallen below 0.5 for 200ms.
- Any committed action, swipe or hold, starts a 450ms cooldown.

Listening turns itself off when no hand has been present for 12 seconds. A hand that stays in frame keeps listening, so reading the step does not require re-arming. A second Victory hold disarms immediately.

Kitchen noise this is built around: hands move the whole time, so motion without an arm pose does nothing, and swipes need a minimum travel. Wet or floured hands drop landmark confidence; the 0.7 detection floor prefers a miss over a wrong step. Window light behind him will also drop detection; the chip says "No hand" and no action runs. `Open_Palm` is what a relaxed hand looks like, so it is never a command.

### State machine

```mermaid
stateDiagram-v2
  [*] --> Off
  Off --> Loading: Resume button or R
  Loading --> Idle: stream and model ready
  Loading --> Off: denied, or model failed
  Idle --> Arming: Victory rising
  Arming --> Idle: pose lost
  Arming --> Listening: held 700ms
  Listening --> Idle: Victory held 700ms
  Listening --> Idle: no hand for 12s
  Listening --> Cooling: swipe or hold action
  Cooling --> Listening: 450ms elapsed
  Idle --> Stopping: still fist
  Listening --> Stopping: still fist
  Stopping --> Off: held 900ms
  Stopping --> Idle: fist lost early
```

If the fist hold is cancelled while he was listening, return to Listening rather than Idle. The diagram collapses that edge; the implementation keeps a previous-state field.

## State management

Two layers.

**Server cache.** TanStack Query.

- `['me']` → `GET /api/users/self`
- `['recipes', { search, page }]` → the list
- `['recipe', slug]` → `RecipeOut`
- `['lastMade', slug]` → household recipe

`staleTime` 5 minutes. Images are `<img>` URLs under `/api/media/...`, not query data. The fetch wrapper reads the token from `localStorage` and sets `Authorization`. Query keys never include the token.

**Cook session.** One React context, updated by `useReducer`, around the cook route. State: recipe id, step index, completed step ids, checked reference ids, camera phase, listening flag, last label, hold progress 0–1. The camera class holds a ref to `dispatch` and calls it for actions and for throttled label updates. It does not call `setState` per frame.

Persist the progress slice on change, debounced 200ms. Hydrate once when the recipe and the user id are both known.

Gesture thresholds live in a plain module (`gestures/interpret.ts`) with no React imports. UI reads outputs. It does not reimplement the thresholds.

## Docker and nginx

One container. Multi-stage build: Node 22 compiles the Vite app, the Wasm directory and the pinned `.task` file land in `dist/mediapipe/`, then `nginx:1.27-alpine` serves `dist`. The official image's `/etc/nginx/templates/*.template` envsubst writes the upstream at start. `MEALIE_UPSTREAM` is required, scheme plus host plus port, no path. Examples: `http://mealie:9000` on a shared Docker network, or `https://yum.harrisongrant.org` if that is all the container can reach. Prefer the internal URL so recipe JSON does not hairpin out through Cloudflare and back.

```nginx
# /etc/nginx/templates/default.conf.template
server {
  listen 80;
  root /usr/share/nginx/html;
  include /etc/nginx/snippets/security-headers.conf;

  # .js loaders and .wasm sit in the same directory. Add the wasm type in
  # http {} next to mime.types if this image's mime.types lacks it.
  # Do not put a bare `types { }` in this location: that replaces the
  # mime map and serves the .js loader as octet-stream.

  location /mediapipe/ {
    try_files $uri =404;
    include /etc/nginx/snippets/security-headers.conf;
    add_header Cache-Control "public, max-age=31536000, immutable" always;
  }

  location /api/ {
    proxy_pass ${MEALIE_UPSTREAM};
    proxy_http_version 1.1;
    proxy_ssl_server_name on;
    proxy_set_header Host $proxy_host;
    proxy_set_header Authorization $http_authorization;
    include /etc/nginx/snippets/security-headers.conf;
  }

  location / {
    try_files $uri $uri/ /index.html;
    include /etc/nginx/snippets/security-headers.conf;
    add_header Cache-Control "no-cache" always;
  }
}
```

`proxy_pass` with a bare origin keeps the incoming URI, so `/api/recipes` stays `/api/recipes`. The official nginx image entrypoint substitutes only environment variables, so `$uri` and `$proxy_host` stay nginx variables unless someone exports env vars with those names.

An `add_header` in a location drops `add_header`s inherited from the server. The security headers live in a snippet that every location includes. Confirm the image's `mime.types` maps `.wasm` to `application/wasm` (current nginx docker images do).

Access log stays the default combined format, which does not include `Authorization`. Keep it that way. A custom `log_format` that prints `$http_authorization` would write the Mealie token to disk.

```mermaid
sequenceDiagram
  participant Browser
  participant Nginx
  participant Mealie
  Browser->>Nginx: GET / and /mediapipe/wasm, /mediapipe/models
  Nginx-->>Browser: SPA, Wasm, gesture_recognizer.task
  Note over Browser: getUserMedia and GestureRecognizer stay in the tab
  Browser->>Nginx: GET /api/recipes/{slug}<br/>Authorization: Bearer …
  Nginx->>Mealie: same path and Authorization header
  Mealie-->>Browser: JSON, via Nginx
```

Compose is a single service, port 80 published on the homelab, `restart: unless-stopped`, `MEALIE_UPSTREAM` set in the environment. No volume is required; progress and the token are in the browser. Memory limit around 128M is enough for nginx plus static files.

Security headers on every response: `Content-Security-Policy` as in the token section (`img-src 'self' blob:`, `media-src 'self' blob:`, `worker-src 'self' blob:`), `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=(self)`.

### Cloudflare Tunnel

cloudflared already publishes homelab ports. This app is another published hostname pointing at the container's port.

- Put Cloudflare Access (or an equivalent gate he already uses) on that hostname, covering `/` and `/api`. Without it, anyone who can open the hostname can hit the Mealie proxy. They still need a bearer token to get data, and they do not get his token out of his browser, but the proxy is an extra front door onto yum.
- The tunnel terminates TLS, so Cloudflare can see the bearer token. That is inherent to proxying `/api` through the tunnel. An internal `MEALIE_UPSTREAM` avoids a second trip, and it does not hide the header from Cloudflare on the browser-facing hop.
- Do not enable "cache everything" on `/api`. Do not inject Cloudflare scripts into the HTML; they would run on the origin that holds the token and would fight the CSP.
- Camera frames are not uploaded. A proxy log should show JSON and image GETs, never a stream of JPEGs.

## Accessibility and fallbacks

Every gesture has a control that works with the camera stopped. Targets are real `<button>`s.

| Action | Gesture | Pointer | Keyboard |
| --- | --- | --- | --- |
| Arm / disarm listening | Victory hold | not required for cooking | `V` |
| Scroll | Swipe up / down | wheel, drag the scrollbar | `ArrowUp` / `ArrowDown` scroll the focused pane; `J` / `K` too |
| Previous / next step | Swipe right / left | Previous, Next | `ArrowLeft` / `ArrowRight`, or `P` / `N` |
| Mark step done or undo | Thumb_Up hold marks done only | Mark done toggles | `Enter` or `C` toggles |
| Check / uncheck ingredient | Pointing_Up checks the next open row | the row's checkbox | `X` toggles the focused row; `I` moves the ingredient focus |
| Pause camera | Still fist | Pause | `Escape` |
| Resume camera | none | Resume | `R` |
| Search, settings, made-this | none | those buttons | `/` focuses search, `?` toggles the cheat sheet |

The cheat sheet is a dialog, open the first time on this browser, then hidden until `?`. Focus is trapped inside it. `Escape` closes it when it is open, and pauses the camera when it is not.

`prefers-reduced-motion` disables the ring's animation and shows the hold as a percentage instead. The page works at 200% zoom: the step stacks above the ingredients below 900px wide. Gesture use on a phone is out of scope; the layout still has to be readable if the window is narrow.

## Privacy

- `getUserMedia` frames are drawn to a thumbnail and passed to Wasm in the same tab. No code path encodes a frame into `fetch`, `sendBeacon`, or a WebSocket.
- CSP `connect-src 'self'` makes a later mistake fail closed.
- Pause stops the track (`track.stop()`), it does not only skip inference. Resume calls `getUserMedia` again.
- The model file is Google's gesture recognizer, loaded from our disk. Its weights do not phone home.
- Recipe JSON, images, and the bearer token do cross the tunnel. That is the Mealie API, and it is the data he is already storing in Mealie.

## Testing

Gesture logic is a pure function. CI never opens a camera.

`interpret(frames) -> actions`, where each frame is `{ tMs, landmarks: [21][3] | null, gestures: { category, score }[] }`. Fixtures, checked in as JSON:

- Victory held 700ms arms; Victory dropped at 400ms does not.
- A second Victory hold disarms.
- Swipe left / right / up / down, including a diagonal that must be rejected.
- A small hand wave (displacement 0.05) and a slow drift do not scroll.
- Thumb_Up held 600ms emits mark-done once, not twice, until the pose drops.
- Pointing_Up emits check-ingredient.
- Closed_Fist while the wrist is moving does not pause. A still fist for 900ms does.
- Two hands in one frame produce no action.
- Scores of 0.6 produce no hold.
- An action during cooldown is dropped.

Component tests (Testing Library) cover the cook view without a camera: next, previous, mark done, check ingredient, restore from a fake `localStorage`, and the keyboard map. A contract test feeds a recorded `RecipeOut` fixture through the render helpers so `display`, section titles, and `ingredientReferences` stay wired.

Manual pass, once, on the kitchen laptop, Chrome first: arm, each gesture, wet-hand miss (should no-op), pause actually extinguishes the indicator LED, Firefox and Safari at least load the model. If Safari cannot compile the 1.4.0 Wasm (no nosimd build in that package), record it and only then consider pinning an older tasks-vision that still ships `vision_wasm_nosimd_*`.

nginx: a compose test with a stub upstream asserting `GET /api/recipes` is forwarded and `GET /` returns the SPA. Curl the access log and confirm the line has no bearer token.

## Milestones

1. **Proxy and recipes.** Vite app, Dockerfile, `MEALIE_UPSTREAM`, Settings token, recipe search, recipe read-only page. No camera. Proves same-origin calls against yum.
2. **Cook view.** Layout and type scale above, local progress, every button and shortcut. Usable for a real dinner with the mouse.
3. **Vision, dark-launched.** Wasm and the `.task` file baked into the image. Camera thumbnail, ring, live region. `interpret` covered by fixtures. Gestures logged and announced, not yet bound to cook actions, so a bad mapping cannot turn a page during dinner.
4. **Bind gestures and ship the tunnel hostname.** Wire the mapping table. Chrome pass on the kitchen laptop. Access policy confirmed on the hostname. Firefox/Safari noted.

Each milestone is a deployable image. Milestone 2 is already a cook client.

## Risks

- **The lid camera looks at his face, not his hands.** The recognizer cannot see a hand that is below the frame. Placement is an open question.
- **False actions while listening.** Thresholds and the arm pose are the mitigation. Milestone 3 exists so he can watch the chip before gestures change steps.
- **Main-thread jank.** 12 fps cap and throttled React updates are the mitigation. A worker is the escape hatch, not the start.
- **Safari / Firefox Wasm.** Primary target is Chrome. 1.4.0 does not ship a non-SIMD Wasm binary.
- **Token at rest in `localStorage`, and in flight through Cloudflare.** Accepted for a one-person homelab; Access in front of the hostname is the part that is easy to forget.
- **yum is not the demo.** Shapes were read from nightly demo OpenAPI plus the v3.33.0 source. A much older yum could still use a `data` pagination field or a `lastMade` property on the recipe itself.
- **Section headers.** The header rule is inferred from the schema (`title` vs `display`), not from a yum recipe payload.
- **Model license and age.** The float16 file was last modified 2023-04-26 and is Google's published gesture model (Apache-2.0 package around it). Re-pin deliberately; do not float to "latest".

## Open questions

1. **Hostname and Access.** What hostname should the tunnel serve, and is Cloudflare Access (or another gate) already applied to homelab apps? The design assumes Access on this hostname, including `/api`.
2. **Upstream URL.** From the app container, can Mealie be reached at an internal address (`http://mealie:9000` or similar), or only at `https://yum.harrisongrant.org`?
3. **yum's version.** This doc matches demo nightly as of 2026-12-17 and the v3.33.0 tag (2026-12-12). If yum is older, the first implementation task is to diff `GET /api/recipes` and `GET /api/recipes/{slug}` against the tables above.
4. **Camera placement.** Will this be the laptop lid pointed at a tilted screen, or a USB camera aimed at a spot beside the board where one hand can enter the frame? The gesture set assumes one hand is visible and the other can keep working.
