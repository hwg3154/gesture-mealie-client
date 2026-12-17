# Gesture Mealie Client — v1 design

Browser client for [Mealie](https://mealie.io) aimed at one cook (Harrison) standing at a laptop in the kitchen. The feature that matters is hands-free control: a webcam recognizes a small set of poses and swipes, and the page scrolls, changes step, and checks items off. All vision runs in the browser. The server is a static file host plus a same-origin reverse proxy to Mealie.

This is a decision doc. Alternatives are recorded only where the choice has a real downside.

## Goals

- Read a recipe from about a meter away: one large step, a visible ingredient list, high contrast.
- Drive every cook action with one hand, and with the keyboard or mouse when the camera is wrong.
- Talk to the existing Mealie through a same-origin `/api` on `https://cook.harrisongrant.org`, so the browser never needs CORS.
- Keep camera frames inside the tab. The container never receives them.
- Run on the homelab in Docker, on the existing Cloudflare Tunnel, with Cloudflare Access in front of that hostname.

## Non-goals (v1)

- Meal plans, shopping lists, offline caching, servings scaling.
- Username/password login against Mealie, token refresh, or an account switcher. The gate in front of this app is Cloudflare Access, not a Mealie login.
- Server-side inference, a custom-trained gesture model, or a second vision model.
- Timers and countdowns. v3.29.0 steps have no duration field.
- Any write to Mealie. Cook progress stays in the browser. See [Completion state](#completion-state).

## Future work

- Last-made. That is `GET /api/households/self/recipes/{recipe_slug}` and `PATCH /api/recipes/{slug}/last-made` ("I made this"). v1 calls neither. On v3.29.0 `RecipeLastMade.timestamp` is required, so a later write sends an ISO timestamp and cannot clear the date with null.
- The other non-goals above, if he wants them after the cook view is in daily use.

## Decisions

| Topic | Choice |
| --- | --- |
| Stack | React, TypeScript, Vite. TanStack Query for Mealie reads. Cook session in a React context. DOMPurify for step HTML. |
| Vision | `@mediapipe/tasks-vision` `GestureRecognizer` only, `VIDEO` mode. Landmarks come back on the same result, so there is no `HandLandmarker`. |
| Assets | Wasm and `gesture_recognizer.task` are files in the image. Runtime loads them from this origin. |
| Token | Long-lived Mealie API token, pasted in Settings, stored in `localStorage`. |
| Cook progress | `localStorage` on this browser, keyed by Mealie user id and recipe id. |
| Mealie writes | None. The app is read-only. Last-made is future work. |
| Public URL | `https://cook.harrisongrant.org` on the existing Cloudflare Tunnel. Access login covers the whole hostname. |
| Upstream | `MEALIE_UPSTREAM` is Mealie's LAN address, for example `http://<lan-ip>:9000`. The app container is a different machine. Not `https://yum.harrisongrant.org`. |
| Camera | Built-in lid webcam, facing him. Gestures are a hand raised toward the laptop, about a meter away, with his face in frame. |
| Arming | Hold Victory for 700ms to listen. Actions are ignored until then. |
| Camera pause | A still Closed_Fist held for 900ms stops the camera track. Resume is a button. |
| Theme | Light, high contrast, plus a dark palette when `prefers-color-scheme: dark`. |

## User flows

**First visit.** Cloudflare Access shows its login page for `cook.harrisongrant.org` before the app loads. Settings then asks for a Mealie token. The page calls `GET /api/users/self`. On 200 it stores the token and the user id and opens the recipe list. On 401 the field stays, with the error inline. API calls stay on this origin.

**Find a recipe.** Home is a search box and large cards. Typing is debounced (250ms) into `GET /api/recipes`. A card links to `/r/{slug}`.

**Cook.** The cook view loads `GET /api/recipes/{slug}`, restores any local progress for that recipe id, and shows step 1 (or the saved step). He can cook with buttons alone. The camera starts only after he presses Start camera (or `R`). Listening starts only after the arm pose.

**Leave and come back.** Progress is written locally on each change. A reload returns to the same step, checks, and token. Closing the laptop lid stops the camera because the track dies with the page.

**Done cooking.** He leaves the page. Local checks remain until he clears them. v1 does not tell Mealie the recipe was made.

**Pause.** A still fist, or Escape, or the Pause button, stops the `MediaStreamTrack`. The LED should go off. The recipe stays on screen. Resume is the same button or `R`. There is no resume gesture, because the camera is off.

## Cooking view

Laptop on the counter, roughly a meter away. The step is the page. Everything else is chrome.

```
+------------------------------------------------------------------+
|  Pasta e ceci                         Step 3 of 8               |
|  [Search]   [Start camera]   [Settings]                         |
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

The longest step on yum is 469 characters (measured on the live library). At 40px / 1.35 that is on the order of ten lines, and the step column on a laptop is shorter than that once the header, buttons, and camera strip are on screen. The step body scrolls inside its pane (`overflow-y: auto`). Text is not ellipsized. Previous / Mark done / Next stay pinned under the scrolling body, so a long step does not hide them. Neighbor steps stay one line, under those buttons.

Vertical swipe while that pane overflows scrolls only the step body, by about a quarter of the pane. At the top, a further swipe up does nothing. At the bottom, a further swipe down does nothing. Neither falls through into a step change or into the ingredient list. Ingredient scrolling on a long step is the wheel or the keys while that column is focused. Horizontal swipe is the only gesture that changes step, and its bar is tighter than the scroll bar so a vertical scroll that drifts sideways stays a scroll. Rules are in [Mapping](#mapping).

**Step heading.** Use `title` when it is non-empty after trim. When `title` is null or blank, use `summary` the same way. When both are blank, the heading is the step number only. When both are set, show `title` and do not also show `summary`. On yum, Air Fried Chicken Wings puts headings such as "Buttermilk Marinade" in `summary` with an empty `title`. A sushi recipe puts the heading in `title`. `summary` is not assumed to repeat `text`.

**Step body.** `text` is HTML. On Air Fried Chicken Wings, 3 of 48 steps embed an image:

```html
<img src="/api/media/recipes/{id}/assets/...">
```

Render through DOMPurify, then set the sanitized string as HTML. Do not assign `text` to `innerHTML` raw. The token sits in `localStorage` on this origin, so a script or an `onerror` in a step would be a full Mealie credential.

DOMPurify profile:

- Keep common recipe markup: `p`, `br`, `strong`, `em`, `b`, `i`, `ul`, `ol`, `li`, `a`, `img`, `blockquote`, `h1`–`h3`, `span`.
- Links: `href` must be `http:` or `https:`. `target="_blank"` with `rel="noopener noreferrer"`.
- Images: keep `src` only when it starts with `/api/media/`. Reject `http:`, `https:`, `data:`, `javascript:`, and protocol-relative `//`.
- Drop event handler attributes, `style`, and `srcset`.

Images inside the step pane: `max-width: 100%`, `height: auto`, `max-height: 40vh`. A photo stays in the column.

**Ingredients.** A row is a section header when `title` is non-empty after trim and `display` is empty after trim. Null `title` counts as empty. Header rows have no checkbox. Every other row shows `display` and can be checked. No recipe on yum has a section header, so this rule is untested. Ship it, and do not block the cook view on finding an example.

`ingredientReferences` highlight matching ingredient rows when the array is non-empty. On yum no step has any references, so the highlight simply does not appear. An empty array is the normal case, not an error.

Palette:

- Light: text `#161616` on `#f6f3ec`, step card `#fffdf8`, current-step bar `#c2410c` (6px).
- Completed rows keep `#3f3f46` plus a checkmark. Status is never color alone.
- Dark, when the OS asks: text `#f4f1ea` on `#14161a`, same accent.
- Keyboard focus is a 3px `#1d4ed8` outline.

The camera thumbnail sits at the bottom left, about 200px wide, mirrored, with the landmark dots drawn on the thumbnail only. Its border is gray when idle, amber while a hold is charging, green while listening. Next to it: a one-word state (`Idle`, `Listening`, `Paused`), the recognized category and score, and a progress ring for holds. A polite live region announces committed actions ("Step 3 marked done", "Checked garlic"). The ingredient toast is the visible form of that announcement, with Undo. The video element is `aria-hidden`.

## Mealie API

yum is **Mealie v3.29.0**. Checked on **2026-12-17**:

- `GET https://yum.harrisongrant.org/api/app/about` returned `"version": "v3.29.0"`. That route has no security requirement.
- `https://yum.harrisongrant.org/openapi.json` (`openapi` 3.1.0, `info.version` `v3.29.0`). Shapes below are from that file.
- A `GET /api/recipes` with no token returned **401**. A `GET /api/media/recipes/{bad-uuid}/images/tiny-original.webp` with no token returned **422** (validation), not 401. Media routes in the spec have `security` omitted. Recipe, user, and household routes use `OAuth2PasswordBearer`.

Library notes from that same instance, used in the layout above: Air Fried Chicken Wings has 48 steps, 3 of them with an `<img>` in `text`, headings in `summary`; a sushi recipe uses `title` for headings; the longest step is 469 characters; no step has `ingredientReferences`; no ingredient row is a section header.

### Auth header

Recipe and user routes declare `OAuth2PasswordBearer` (`tokenUrl: /api/auth/token`). The [API usage](https://docs.mealie.io/documentation/getting-started/api-usage/) doc says to create a long-lived token at `/user/profile/api-tokens` and send it as a bearer token. v1 does that on JSON calls:

```
Authorization: Bearer <token>
```

There is no login call. `POST /api/auth/token` is unused. The browser adds the header in the fetch wrapper. Plain `<img>` requests do not, and on v3.29.0 they do not need to.

Create the token as the household user who cooks. Mealie tokens are not scoped; they carry that user's permissions.

### Endpoints v1 calls

| Need | Request | Auth on v3.29.0 | Response we use |
| --- | --- | --- | --- |
| Validate token | `GET /api/users/self` | Bearer | `UserOut`: `id`, `username`, `fullName`, `household` |
| List and search | `GET /api/recipes` | Bearer | Envelope below. Cards use `id`, `name`, `slug`, `description`, `totalTime`, `image` |
| One recipe | `GET /api/recipes/{slug}` | Bearer | `Recipe-Output`. `{slug}` is a slug or an id |
| Card and header image | `GET /api/media/recipes/{recipe_id}/images/{file_name}` | none | Image bytes. `file_name` is `original.webp`, `min-original.webp`, or `tiny-original.webp` |
| Image inside a step | `GET /api/media/recipes/{recipe_id}/assets/{file_name}` | none | Bytes. `file_name` is a single path segment. Step HTML points here |

`Recipe-Output` has no `lastMade` field. v1 does not call the household last-made GET or the PATCH. Both are [future work](#future-work). The nginx allowlist is the GET rows in this table, and nothing else.

List query, from the spec: `search`, `page` (default 1), `perPage` (default 50), `orderBy`, `orderDirection` (`asc` or `desc`, default `desc`). v1 sends `perPage=24`. With an empty search box, `orderBy=name&orderDirection=asc`. With a search string, the same order, and `search` set to the typed text. Filtering stays on the server.

`perPage=-1` returns every recipe. v1 does not use it.

Pagination JSON is snake_case and the array is `items` (`PaginationBase_RecipeSummary_`):

```json
{ "page": 1, "per_page": 24, "total": 0, "total_pages": 0, "items": [], "next": null, "previous": null }
```

The usage guide's example still shows a `data` array. yum's schema uses `items`.

Recipe document fields are camelCase. `RecipeSummary` (the list) has no ingredients and no instructions. `Recipe-Output` adds `recipeIngredient`, `recipeInstructions`, `nutrition`, `settings`, `assets`, `notes`, `extras`, `comments`, plus `cookTime` on both the summary and the full recipe.

- `recipeIngredient[]`: `quantity`, `unit`, `food`, `note`, `display`, `title` (string or null), `originalText`, `referenceId`, `substitutions`.
- `recipeInstructions[]` (`RecipeStep`, required field is `text` only): `id` (uuid or null), `title` (string or null), `summary` (string or null), `text`, `ingredientReferences[]` (`referenceId`), `noteReferences[]` (`referenceId`). There is no `durationSeconds`.

v1 renders ingredient lines from `display`. Headings and HTML bodies follow [Cooking view](#cooking-view). `extras` stays unused. If `image` is non-null, cards request `tiny-original.webp` and the cook header requests `min-original.webp`. A null `image` means no image request. Step `<img>` tags are a separate request to the assets route, with no bearer header.

`Accept-Language` is optional. v1 sends `en-US` and does not build a language picker.

The spec has no cook-mode, step-completion, or ingredient-check route.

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
- `PATCH .../last-made` is one household timestamp. It cannot store "step 3 is done, garlic is checked", and v1 does not call it. See [Future work](#future-work).

Gesture mark-done only moves forward. Undo for a step is the button, Enter, or `C`. A Pointing_Up check also only moves forward, and it shows a toast with Undo (and `Z`) because that pose is easy to hit while pointing at the screen. A pose held a moment too long cannot wipe a check on its own.

## Token storage

**Choice: `localStorage` key `gesture-mealie.token`.**

A cook session that dies on reload is the failure that will actually happen (a bump of the trackpad, a crashed tab, an OS update prompt). `sessionStorage` throws the token away when the tab closes. An in-memory token throws it away on every reload. An httpOnly cookie would mean this container accepts the token and stores it, which is a second secret store on the homelab for a single-user app.

Consequences, accepted:

- Any script running on this origin can read the token. v1 ships no analytics and no third-party script. Content-Security-Policy is `script-src 'self' 'wasm-unsafe-eval'` (`wasm-unsafe-eval` is what MediaPipe's Wasm compile needs). `connect-src 'self'`.
- The token survives until he presses Forget in Settings. Forget removes the token and leaves progress in place.
- CSP also sets `form-action 'self'` and `base-uri 'self'`, so a sanitized-HTML slip cannot post the token off-origin. `img-src 'self'` covers `/api/media/...` step images.
- The token is a full user credential. A stolen token can read and change that user's Mealie data until it is deleted at `/user/profile/api-tokens`.
- Cloudflare terminates TLS for `cook.harrisongrant.org`, so Cloudflare sees the `Authorization` header on `/api` requests. Access is the login gate in front of that. See [Tunnel and Access](#tunnel-and-access).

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
4. Gesture zone. The camera is the laptop lid, looking at him from about a meter, so his face is in frame and a useful hand is one he raises toward the lens. Palm size is the distance from landmark 0 (wrist) to landmark 9 (middle-finger MCP), in normalized coordinates. Ignore a hand smaller than 0.10: at this distance that is a hand still down at the counter, not a hand at the laptop. Also ignore a wrist with `y < 0.22` (top of the frame, where the face sits). `numHands` is 2 so a second detection is visible. If two hands come back, keep the larger one only when its palm is at least 1.8× the other and the smaller wrist is in the top 40% of the frame (a face-sized false hand). Otherwise drop the frame. Two real hands are not a command.
5. Update the thumbnail label at most 8 times a second. Dispatch a cook action only when the pure function below says so.

Those size numbers are the starting point for his counter, not a lab measurement. Milestone 3 tunes 0.10 with him standing where he actually cooks. Thresholds are fractions of the frame, so a step closer makes the same motion a larger swipe, and a step farther than about a meter and a half falls under 0.10 and is ignored instead of misread.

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
| Scroll | Swipe up or down | Listening. If the step body overflows, this scrolls only that body, including at the ends (no step change). If the step fits, it scrolls the ingredient list. About a quarter of the pane. |
| Previous / next step | Swipe right / swipe left on the mirrored preview | Listening. Horizontal bar is stricter than scroll. Does not wrap. A vertical scroll that drifts does not change the step. |
| Mark this step done | `Thumb_Up` held 600ms | Listening. No-op if the step is already done. |
| Check next ingredient | `Pointing_Up` held 600ms, wrist still, and not during a swipe | Listening. Skips section headers. Toast names the row and offers Undo. No-op, with an announcement, when none remain. Milestone 3 must show this pose is safe before it is bound. |
| Pause camera | `Closed_Fist` held 900ms, wrist still | From idle or listening. Aborting the hold returns to the previous state. |
| Resume camera | Button or `R` | The track is stopped, so a gesture cannot do this. |

Swipe window, all of it required:

- Duration 120–500ms, at least 4 samples.
- Speed ≥ 0.8 frame-units per second.
- Scroll (vertical): |dy| ≥ 0.18, and |dx| ≤ 0.45 × |dy|. A sideways drift fails the scroll instead of becoming a step change.
- Step change (horizontal): |dx| ≥ 0.22, and |dy| ≤ 0.35 × |dx|. Stricter than scroll, so a long-step scroll does not turn the page.
- Anything in between is dropped.
- No sample in the window has `Thumb_Up`, `Thumb_Down`, `Pointing_Up`, `Victory`, `Closed_Fist`, or `ILoveYou` at score ≥ 0.6. An open hand or `None` is the expected swipe.
- Direction is in mirrored preview space (`x' = 1 - x` on the raw wrist landmark). Swipe left on the thumbnail is next step. Swipe right is previous. The sensor image passed to the model stays unmirrored. A fixture locks this, and a laptop pass confirms it before the gesture is bound. See [Testing](#testing).

Holds:

- Five straight samples at score ≥ 0.80 start the ring (~400ms at 12 fps). The ring then fills for the rest of the hold time.
- The pose must stay ≥ 0.70, with at most two missed samples, and the wrist speed must stay under 0.15 units/second. A moving fist (chopping, stirring) does not count.
- `Pointing_Up` is what a hand looks like when he points at the laptop to read. Extra gates, on top of the hold: the wrist must have moved less than 0.08 in the 400ms before the ring starts, and no swipe may have fired in the previous 700ms. A point that is also a swipe does not check an ingredient.
- When a Pointing_Up check commits, a toast stays up for about 8 seconds: the ingredient name, and an Undo button at least 64px tall. `Z` does the same undo. The live region says the same sentence. Milestone 3 logs this pose without applying it, on the kitchen laptop, while he points at the screen, stirs, and swipes. If a casual point announces a check, the gesture is dropped and ingredient checks stay on the checkbox and `X`.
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
- `['recipe', slug]` → `Recipe-Output`

`staleTime` 5 minutes. Images are `<img>` URLs under `/api/media/...`, not query data. The fetch wrapper reads the token from `localStorage` and sets `Authorization`. Query keys never include the token.

**Cook session.** One React context, updated by `useReducer`, around the cook route. State: recipe id, step index, completed step ids, checked reference ids, camera phase, listening flag, last label, hold progress 0–1. The camera class holds a ref to `dispatch` and calls it for actions and for throttled label updates. It does not call `setState` per frame.

Persist the progress slice on change, debounced 200ms. Hydrate once when the recipe and the user id are both known.

Gesture thresholds live in a plain module (`gestures/interpret.ts`) with no React imports. UI reads outputs. It does not reimplement the thresholds.

## Docker and nginx

One container, on a different LAN machine from Mealie. Multi-stage build: Node 22 compiles the Vite app, the Wasm directory and the pinned `.task` file land in `dist/mediapipe/`, then `nginx:1.27-alpine` serves `dist`. The official image's `/etc/nginx/templates/*.template` envsubst writes the upstream at start.

`MEALIE_UPSTREAM` is Mealie's LAN address: scheme, host, and port, no path. The app container cannot use a Docker network name for Mealie. Example: `http://<lan-ip>:9000`. The port is whatever that machine publishes (Mealie's container listens on 9000; the host mapping may differ). Do not set this to `https://yum.harrisongrant.org`. That name is the public Mealie site and may get its own Access policy later. This proxy would then need a Cloudflare service token, which v1 does not use.

The hop from nginx to that IP is plain HTTP on the LAN, so the config does not turn on `proxy_ssl_server_name`. TLS is the browser-to-Cloudflare hop. `Host` on the upstream request is `$proxy_host` (the LAN IP and port). It is not `cook.harrisongrant.org` and not `yum.harrisongrant.org`. Mealie routes these calls on the path. If the LAN hop is later changed to HTTPS, the certificate name has to match the upstream host; an IP will not match a certificate issued for yum, and pointing the proxy at the public yum name reintroduces Access. Keep the upstream on the LAN.

`/api/` is an allowlist of the GET routes in the table above. Anything else under `/api/`, including `PATCH .../last-made`, returns 404 and is not proxied. Another method on an allowed path is 403 (`limit_except`). The client's `Authorization` header is passed through with `$http_authorization`. The container has no Mealie token to inject. `Cookie` is cleared on the upstream hop so the Access cookie stays at Cloudflare.

```nginx
# /etc/nginx/templates/default.conf.template
server {
  listen 80;
  root /usr/share/nginx/html;

  # .js loaders and .wasm share /mediapipe/. Do not put a bare `types {}`
  # in that location: it replaces the mime map and breaks the .js loader.
  # Confirm mime.types maps .wasm to application/wasm.

  location = /api/users/self {
    limit_except GET { deny all; }
    proxy_pass ${MEALIE_UPSTREAM};
    include /etc/nginx/snippets/mealie-proxy.conf;
  }

  location = /api/recipes {
    limit_except GET { deny all; }
    proxy_pass ${MEALIE_UPSTREAM};
    include /etc/nginx/snippets/mealie-proxy.conf;
  }

  # Reserved Mealie paths under /api/recipes/ are not recipe slugs.
  location ~ ^/api/recipes/(suggestions|exports|timeline|bulk-actions|create|shared|test-scrape-url)(/|$) {
    return 404;
  }

  location ~ ^/api/recipes/[^/]+$ {
    limit_except GET { deny all; }
    proxy_pass ${MEALIE_UPSTREAM};
    include /etc/nginx/snippets/mealie-proxy.conf;
  }

  location ~ ^/api/media/recipes/[0-9a-fA-F-]{36}/images/(original|min-original|tiny-original)\.webp$ {
    limit_except GET { deny all; }
    proxy_pass ${MEALIE_UPSTREAM};
    include /etc/nginx/snippets/mealie-proxy.conf;
  }

  location ~ ^/api/media/recipes/[0-9a-fA-F-]{36}/assets/[^/]+$ {
    limit_except GET { deny all; }
    proxy_pass ${MEALIE_UPSTREAM};
    include /etc/nginx/snippets/mealie-proxy.conf;
  }

  location /api/ {
    return 404;
  }

  location /mediapipe/ {
    try_files $uri =404;
    include /etc/nginx/snippets/security-headers.conf;
    add_header Cache-Control "public, max-age=31536000, immutable" always;
  }

  location / {
    try_files $uri $uri/ /index.html;
    include /etc/nginx/snippets/security-headers.conf;
    add_header Cache-Control "no-cache" always;
  }
}
```

`mealie-proxy.conf` is:

```nginx
proxy_http_version 1.1;
proxy_set_header Host $proxy_host;
proxy_set_header Authorization $http_authorization;
proxy_set_header Cookie "";
include /etc/nginx/snippets/security-headers.conf;
```

`proxy_pass` is the origin only, so `/api/recipes` stays `/api/recipes`. A regex `location` cannot use `proxy_pass` with a URI path. The official nginx entrypoint substitutes environment variables only, so `$uri` and `$proxy_host` survive as long as those names are not exported into the container environment.

Exact `=` locations win over the regexes. The regexes are listed before `location /api/`, and nginx checks regexes before a plain prefix, so an unlisted `/api/...` path falls through to 404. `add_header` inside a location drops headers inherited from the server, which is why each location includes the security snippet.

The SPA, Wasm, and model are files on this origin. They hold no Mealie token. Access, not nginx auth, is what keeps them off the open internet. A direct hit on the container's LAN port does not pass through Access, so the allowlist still applies there. Do not port-forward that port; cloudflared on this machine is the public path.

Access log stays the default combined format, which does not include `Authorization`. Keep it that way.

```mermaid
sequenceDiagram
  participant Browser
  participant Access as Cloudflare Access
  participant Nginx
  participant Mealie as Mealie LAN
  Browser->>Access: GET cook.harrisongrant.org
  Note over Access: login page, then CF_Authorization cookie
  Access->>Nginx: document, wasm, model
  Nginx-->>Browser: static files, no secrets
  Note over Browser: getUserMedia and GestureRecognizer stay in the tab
  Browser->>Access: GET /api/recipes/slug same-origin<br/>cookie plus Authorization Bearer
  Access->>Nginx: forwarded
  Nginx->>Mealie: GET http://lan-ip:port/api/recipes/slug<br/>Authorization only, Cookie cleared
  Mealie-->>Browser: JSON, via Nginx and Access
```

Compose is a single service, `restart: unless-stopped`, `MEALIE_UPSTREAM` set in the environment. No volume. Memory limit around 128M is enough for nginx plus static files.

Security headers on every response: `Content-Security-Policy` as in the token section (`img-src 'self' blob:`, `media-src 'self' blob:`, `worker-src 'self' blob:`, `form-action 'self'`, `base-uri 'self'`), `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=(self)`.

### Tunnel and Access

cloudflared already runs for the homelab. Add hostname `cook.harrisongrant.org` pointing at this container's port.

Cloudflare Access is the primary gate. One Access application on that hostname, all paths, with his login. The browser then holds a `CF_Authorization` cookie for `cook.harrisongrant.org`. Fetches to `/api` are same-origin, so the browser attaches that cookie on its own. The SPA does not read the cookie or copy it into a header. There is no Cloudflare service token in the container, and nginx does not mint one to reach Mealie.

The allowlist is defense in depth for the proxy: a logged-in session, or a request that reaches nginx on the LAN, can only GET the routes v1 uses. It cannot create, edit, or delete recipes through this host, and it cannot reach last-made.

Do not enable "cache everything" on `/api`. Do not inject Cloudflare scripts into the HTML. They would run on the origin that holds the Mealie token and would fight the CSP. Camera frames are not uploaded. A proxy log shows JSON and image GETs, not a stream of JPEGs.

## Accessibility and fallbacks

Every gesture has a control that works with the camera stopped. Targets are real `<button>`s.

| Action | Gesture | Pointer | Keyboard |
| --- | --- | --- | --- |
| Arm / disarm listening | Victory hold | not required for cooking | `V` |
| Scroll | Swipe up / down | wheel, drag the scrollbar | `ArrowUp` / `ArrowDown` scroll the focused pane; `J` / `K` too |
| Previous / next step | Swipe right / left | Previous, Next | `ArrowLeft` / `ArrowRight`, or `P` / `N` |
| Mark step done or undo | Thumb_Up hold marks done only | Mark done toggles | `Enter` or `C` toggles |
| Check ingredient | Pointing_Up, still, not during a swipe | the row's checkbox | `X` toggles the focused row; `I` moves focus; `Z` undoes the last gesture check |
| Pause camera | Still fist | Pause | `Escape` |
| Resume camera | none | Resume | `R` |
| Search, settings | none | those buttons | `/` focuses search, `?` toggles the cheat sheet |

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
- Swipe left / right / up / down, including a diagonal that must be rejected, and a mostly vertical swipe with a small sideways drift that must scroll and must not change step.
- Mirror direction. Landmarks are raw sensor coordinates. A wrist whose raw `x` moves from 0.40 to 0.62 (rightward on the sensor, leftward on the mirrored preview) emits next-step. The reverse emits previous-step. A fixture with `y` held at 0.55 and palm size 0.16.
- A small hand wave (displacement 0.05) and a slow drift do not scroll.
- Palm size 0.08 with a Victory hold is ignored. Palm size 0.16 in the lower frame is accepted. A wrist at `y = 0.10` is ignored.
- Two hands, similar size, produce no action. Two detections where the lower hand is 1.8× the upper one keep the lower hand.
- Thumb_Up held 600ms emits mark-done once, not twice, until the pose drops.
- Pointing_Up held still emits check-ingredient. Pointing_Up with the wrist moving, or inside a swipe window, does not.
- Closed_Fist while the wrist is moving does not pause. A still fist for 900ms does.
- Two hands in one frame produce no action.
- Scores of 0.6 produce no hold.
- An action during cooldown is dropped.

Component tests (Testing Library) cover the cook view without a camera: next, previous, mark done, check ingredient, the Undo toast, restore from a fake `localStorage`, and the keyboard map.

Recipe fixture, checked in, shaped like the yum library rather than copied verbatim:

- A wings-shaped step: `title` `""`, `summary` `"Buttermilk Marinade"`, `text` containing `<p>…</p><img src="/api/media/recipes/00000000-0000-4000-8000-000000000001/assets/marinade.jpg">`, `ingredientReferences` `[]`. The heading render is the summary. The sanitizer keeps that image.
- A sushi-shaped step: `title` set, `summary` also set. The heading render is the title.
- A step whose `text` is a 469-character paragraph with no tags, used to assert the body scrolls and the Previous / Mark done / Next row stays outside the scroller.
- An ingredient with `"title": null` and a non-empty `display`. It is a checkable row, not a header.
- Every step's `ingredientReferences` is `[]`. The highlight code runs and adds no marker.

Sanitizer cases on that fixture's image string, plus hostile strings: `src="https://evil.example/x.png"`, `src="//evil.example/x.png"`, `src="javascript:alert(1)"`, an `<img onerror=...>`, and a `<script>` are stripped. The `/api/media/...` image remains.

nginx: a compose test with a stub upstream. `GET /api/recipes` and `GET /api/recipes/some-slug` and `GET /api/media/recipes/{uuid}/images/tiny-original.webp` and `GET /api/media/recipes/{uuid}/assets/marinade.jpg` are forwarded. `POST /api/recipes`, `PATCH /api/recipes/some-slug/last-made`, `GET /api/recipes/suggestions`, and `GET /api/households/self/recipes/some-slug` are 404 or 403 and do not hit the stub. The stub sees `Authorization` equal to the client's header and does not see `Cookie` or a token the test never sent. Curl the access log and confirm the line has no bearer token.

Manual pass, once, on the kitchen laptop, Chrome first: arm, each gesture, wet-hand miss (should no-op), pause actually extinguishes the indicator LED, Firefox and Safari at least load the model. If Safari cannot compile the 1.4.0 Wasm (no nosimd build in that package), record it and only then consider pinning an older tasks-vision that still ships `vision_wasm_nosimd_*`.

nginx: a compose test with a stub upstream asserting `GET /api/recipes` is forwarded and `GET /` returns the SPA. Curl the access log and confirm the line has no bearer token.

## Milestones

1. **Proxy and recipes.** Vite app, Dockerfile, `MEALIE_UPSTREAM` pointed at the LAN Mealie, GET allowlist, Settings token, recipe search, recipe read-only page. No camera. Proves same-origin calls from a browser that has passed Access on `cook.harrisongrant.org`.
2. **Cook view.** Layout and type scale above, sanitized step HTML, local progress, every button and shortcut, including the long-step scroller. Usable for a real dinner with the mouse.
3. **Vision, dark-launched.** Wasm and the `.task` file baked into the image. Camera thumbnail, ring, live region. `interpret` covered by fixtures, including the mirrored swipe. Gestures are announced and not yet bound, so a bad mapping cannot turn a page during dinner. On the kitchen laptop, at his real distance: confirm swipe-left on the preview announces next step, tune the 0.10 palm threshold with his face in frame, and confirm a casual point at the screen does not announce an ingredient check. If that point does announce a check, drop Pointing_Up before milestone 4.
4. **Bind gestures.** Wire the mapping table on Chrome. Firefox and Safari noted. Access is already the gate from milestone 1.

Each milestone is a deployable image. Milestone 2 is already a cook client.

## Risks

- **Face in frame.** The lid camera looks at him. A hand on the cutting board is out of zone by design; he raises a hand toward the laptop to gesture. If the model labels his face as a second hand and the size test does not separate them, gestures go quiet. Milestone 3 is where that shows up.
- **Pointing_Up while reading.** The still-hold, the toast, and the milestone 3 pass are the mitigation. The fallback is to drop the gesture.
- **False actions while listening.** The arm pose and the swipe bars are the rest of the mitigation. Milestone 3 announces gestures before they change steps.
- **Main-thread jank.** 12 fps cap and throttled React updates are the mitigation. A worker is the escape hatch, not the start.
- **Safari / Firefox Wasm.** Primary target is Chrome. 1.4.0 does not ship a non-SIMD Wasm binary.
- **Token at rest in `localStorage`, and in flight through Cloudflare.** Access is the login wall. The allowlist limits what this origin can ask Mealie to do. Cloudflare still sees the bearer header, because it terminates TLS.
- **LAN bypass.** Access does not cover a direct request to the container's port. The allowlist does. Do not publish that port past the LAN.
- **Section headers.** The header rule treats null `title` as empty. No yum recipe has a header row, so it is untested.
- **Step HTML.** A sanitizer bug is a token leak. The fixture and the hostile-string tests are the check. DOMPurify stays a direct dependency with a pinned version.
- **Model license and age.** The float16 file was last modified 2023-04-26 and is Google's published gesture model (Apache-2.0 package around it). Re-pin deliberately; do not float to "latest".

## Settled

Harrison's answers, folded in above:

- **Access.** Cloudflare Access on the whole hostname is the primary gate. His other tunnels are unprotected today; this app does not follow that pattern. The nginx GET allowlist stays as defense in depth. No service tokens.
- **Hostname.** `cook.harrisongrant.org` on the existing Cloudflare Tunnel.
- **Upstream.** The app and Mealie are different LAN machines. `MEALIE_UPSTREAM` is Mealie's LAN `http://<ip>:<port>`, not public yum. The host port is filled in at deploy.
- **Camera.** Built-in lid webcam, facing him, about a meter away. Gesture zone is a raised hand.
- **Last-made.** Out of v1. The app is read-only against Mealie.

yum's version is settled too: v3.29.0, from `GET /api/app/about` on 2026-12-17.
