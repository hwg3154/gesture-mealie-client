# Gesture Mealie Client — v1 design

Browser client for [Mealie](https://mealie.io) aimed at one cook (Harrison) at a laptop in the kitchen. The feature that matters is hands-free control: a webcam recognizes a small set of static poses, and the page scrolls, changes step, and checks items off. All vision runs in the browser. The server is a static file host plus a same-origin reverse proxy to Mealie.

This is a decision doc. Alternatives are recorded only where the choice has a real downside.

## Goals

- Read a recipe from about 1.5–2 ft: one large step, a visible ingredient list, high contrast. The camera may be the laptop lid or a webcam on the monitor.
- Drive every cook action with one hand, and with the keyboard or mouse when the camera is wrong.
- Talk to the existing Mealie through a same-origin `/api` on `https://cook.harrisongrant.org`, so the browser never needs CORS.
- Keep camera frames inside the tab. The container never receives them.
- Run on the homelab in Docker, on the existing Cloudflare Tunnel, with Cloudflare Access in front of that hostname.

## Non-goals (v1)

- Meal plans, shopping lists, offline caching, servings scaling.
- Username/password login against Mealie, token refresh, or an account switcher. The gate in front of this app is Cloudflare Access, not a Mealie login.
- Server-side inference, a custom-trained gesture model, or a second vision model.
- Timers and countdowns. v3.29.0 steps have no duration field.
- Any write to Mealie. Cook progress stays in the browser, and losing it is acceptable. See [Completion state](#completion-state).
- A database, Redis, Postgres, or a second container. One process serves the app.

## Future work

- Last-made. That is `GET /api/households/self/recipes/{recipe_slug}` and `PATCH /api/recipes/{slug}/last-made` ("I made this"). v1 calls neither. On v3.29.0 `RecipeLastMade.timestamp` is required, so a later write sends an ISO timestamp and cannot clear the date with null.
- The other non-goals above, if he wants them after the cook view is in daily use.

## Decisions

| Topic | Choice |
| --- | --- |
| Stack | React, TypeScript, Vite. TanStack Query for Mealie reads. Cook session in a React context. DOMPurify for step HTML. |
| Vision | `@mediapipe/tasks-vision` `HandLandmarker` only, `VIDEO` mode, plus geometric rules on the landmarks. Not the canned gesture classes, and not a custom-trained model. |
| Assets | Wasm and `hand_landmarker.task` are files in the image. Runtime loads them from this origin. |
| Token | Long-lived Mealie API token, pasted in Settings, stored in `localStorage`. |
| Cook progress | `localStorage` only. Losing it is fine. Nothing important is written to Mealie in v1. |
| Mealie writes | None. The app is read-only. Last-made is future work. |
| Public URL | `https://cook.harrisongrant.org` on the existing Cloudflare Tunnel. Access login covers the whole hostname. |
| Upstream | `MEALIE_UPSTREAM` is Mealie's LAN address, for example `http://<lan-ip>:9000`. The app container is a different machine. Not `https://yum.harrisongrant.org`. |
| Camera | Lid webcam or a webcam on the monitor, about 1.5–2 ft, face in frame. Right hand, about an eighth of the frame. The mount changes where the hand enters, not the model or the size thresholds. |
| Arming | Open palm held 700ms. Stays on until another open palm or 12s with no hand. Other poses do nothing until then. |
| Camera pause | Closed fist, thumb tucked, held 1s, and only while armed. Resume is a button or `R`. |
| Runtime | One container. nginx, because it is the small process that can serve the files and the GET allowlist. Limit 32M. No other services. |
| Theme | Light, high contrast, plus a dark palette when `prefers-color-scheme: dark`. |

## User flows

**First visit.** Cloudflare Access shows its login page for `cook.harrisongrant.org` before the app loads. Settings then asks for a Mealie token. The page calls `GET /api/users/self`. On 200 it stores the token and the user id and opens the recipe list. On 401 the field stays, with the error inline. API calls stay on this origin.

**Find a recipe.** Home is a search box and large cards. Typing is debounced (250ms) into `GET /api/recipes`. A card links to `/r/{slug}`.

**Cook.** The cook view loads `GET /api/recipes/{slug}`, restores any local progress still in this browser, and shows step 1 (or the saved step). He can cook with buttons alone. The camera starts only after he presses Start camera (or `R`). He holds an open palm to arm. Until then the action poses do nothing.

**Leave and come back.** Progress is written locally on each change. A reload on the same browser returns to the same step and checks. Clearing site data, or another browser, drops them. That loss is accepted. v1 does not sync checks to Mealie.

**Done cooking.** He leaves the page. v1 does not tell Mealie the recipe was made.

**Pause.** While armed, a closed fist held about 1s, or Escape, or the Pause button, stops the `MediaStreamTrack`. The LED should go off. The recipe stays on screen. Resume is the same button or `R`, and he is not armed again until the next open palm. There is no resume gesture, because the camera is off.

## Cooking view

He sits about 1.5–2 ft from the camera, which is either the laptop lid or a webcam on the monitor. The step is the page. Everything else is chrome.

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
|  (thumb)   two fingers up   hold 70%   (progress ring)        |
+------------------------------------------------------------------+
```

Type scale, with the root at 20px:

- Recipe name 32px, step body 40px / 1.35, step title 28px, ingredients 22px.
- Buttons at least 64px tall, checkboxes a 44px hit target.
- Step text wraps inside a max width of about 42rem so a line stays readable. The ingredient column is 340px.
- The current step occupies the pane. Neighbors are one line each, dimmer, and clickable.

The longest step on yum is 469 characters (measured on the live library). At 40px / 1.35 that is on the order of ten lines, and the step column on a laptop is shorter than that once the header, buttons, and camera strip are on screen. The step body scrolls inside its pane (`overflow-y: auto`). Text is not ellipsized. Previous / Mark done / Next stay pinned under the scrolling body, so a long step does not hide them. Neighbor steps stay one line, under those buttons.

Scrolling is a held pose, not a swipe. Scroll up and scroll down are different hand shapes, and next and previous step are two more. A long step cannot be mistaken for a page turn, because nothing about moving the hand changes the step. While a scroll pose is held past the confirm time, the step body moves one increment (about a quarter of the pane) and then again every 400ms until the pose breaks or the pane hits the end. At the end, further holds do nothing. They do not change the step. Ingredient scrolling, when the step fits on screen, uses the same hold against the ingredient list. The wheel and the arrow keys still scroll whichever pane is focused. Rules are in [Mapping](#mapping).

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

The camera thumbnail sits along the bottom, mirrored, with the landmark dots drawn on the thumbnail only. On the cook view it is about 114px wide so the step text keeps eight lines on a 768px-tall window. Its border is gray when idle, amber while a hold is charging, green while listening. Next to it: a one-word state (`Idle`, `Listening`, `Paused`), the recognized category and score, and a progress ring for holds. A polite live region announces committed actions ("Step 3 marked done", "Checked garlic"). The ingredient toast is the visible form of that announcement, with Undo. The video element is `aria-hidden`.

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

This is not a database. There is no server copy. If the browser drops `localStorage`, the checks are gone, and that is an accepted loss. Anything that has to survive belongs in Mealie, and v1 does not write there.

Why local, and why not the fields Mealie does have:

- There is no per-step or per-ingredient completion API.
- `extras` is a free-form object on the shared recipe. Writing checks there would publish them to the household and could overwrite keys other integrations stored. It also needs recipe write access.
- `PATCH .../last-made` is one household timestamp. It cannot store "step 3 is done, garlic is checked", and v1 does not call it. See [Future work](#future-work).

Gesture mark-done only moves forward. Undo for a step is the button, Enter, or `C`. A thumbs-up check also only moves forward, and it shows a toast with Undo (and `Z`). A pose held a moment too long cannot wipe a check on its own.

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

### The clip

Primary fixture: `fixtures/test/gestures_sample_00a4.mp4`. 1280×720 H.264, 12.37s, 30 fps, about 2.8 MB. Provenance is the 1080p ProRes at <https://nextcloud.harrisongrant.org/s/zqrNZC59Zpino3c>. The repo keeps this mp4, not the ProRes.

He recorded it on the lid webcam, right hand, face in frame the whole time, about 1.5–2 ft away. Lighting is dim and cool, with purple ambient light, fairy lights, and vines behind him. The hand is about an eighth of the frame, over his chest and shoulder, on camera-left (his right, in the unmirrored image). The hand drops out of the bottom of the frame between poses. Each pose is a static hold of well under a second of stable shape, around the one-second marks below, which are about a second earlier than his first estimate.

Frame check of that file, 2026-12-17:

| Approx. time | His name | What the frames show |
| --- | --- | --- |
| 1.0–1.7s | Mark step done | Index straight up, other fingers curled, thumb out to the side, palm toward the camera. An L. In this file the thumb points camera-left (his right). He described it as his left, which would be camera-right. The shape is an L either way. The landmark test uses this file, so the measured thumb vector is camera-left. |
| 3.2–4.0s | Scroll up | Index and middle up and slightly apart, other fingers curled. Back of the hand toward the camera. He described the palm toward the camera. The classifier accepts both facings. |
| 5.5–6.5s | Scroll down | Index and middle extended together, pointing camera-right (his left). Back of the hand toward the camera. |
| 7.2–8.2s | Next step | Fist, thumb out, pointing camera-left (his right). Back of the hand toward the camera. |
| 9.0–10.2s | Previous step | Fist, thumb out, pointing camera-right (his left). Palm toward the camera. |

On this clip, mark-done and next-step both put the thumb toward camera-left. They are not separated by thumb direction. Mark-done has the index up and the palm showing. Next-step is a fist with the back of the hand showing.

### Classifier

Recommend **HandLandmarker plus geometric rules**. Do not train a MediaPipe Model Maker model for v1, and do not use `GestureRecognizer`'s canned classes as the decision.

The canned classes are `None`, `Closed_Fist`, `Open_Palm`, `Pointing_Up`, `Thumb_Down`, `Thumb_Up`, `Victory`, `ILoveYou`. They do not include an L, two fingers held sideways, or thumb-left versus thumb-right. `Victory` would fire on scroll-up, and `Pointing_Up` can fire on the L. That is the collision the rules exist to avoid. One 12-second clip is also the wrong training set for a custom model: five examples, one hand, one room. If the rules fail this file after a real tuning pass, a custom model is future work, and it needs many more clips.

`HandLandmarker` in `@mediapipe/tasks-vision@1.4.0` returns 21 landmarks, world landmarks, and handedness. One model. The frame passed in is the unmirrored camera image. Handedness is the subject's hand. A mirrored image flips Left and Right, so the thumbnail may be mirrored for him and the classifier must not see that mirrored image. Image +x is camera-right, which on this unmirrored lid camera is his left. Image +y is down.

Rules, all in that image space:

- A finger is extended when the tip is farther from the wrist than the PIP joint and the tip-to-MCP distance is clearly larger than the PIP-to-MCP distance. Otherwise it is curled.
- Index direction is the image vector from landmark 5 to landmark 8. Thumb direction is landmark 2 to landmark 4. Up means the vector's y component dominates and points up. Horizontal camera-left or camera-right means x dominates.
- Palm versus back of hand is the sign of the z component of (index MCP − wrist) × (pinky MCP − wrist). Calibrate the sign on this clip: scroll-up, scroll-down, and next-step are back-of-hand; mark-done and previous-step are palm. A class does not require one facing unless two classes would otherwise be the same shape.
- v1 accepts `handedness` Right only. Left is ignored. Either hand is a stretch goal: the same rules, with subject-left and subject-right computed from handedness and the palm normal, not from image x alone. The clip is the regression test that next (back of hand, thumb camera-left) and previous (palm, thumb camera-right) both hit, and that the L does not become next-step or a bare point.

Classes for the right hand:

| Class | Fingers | Direction in the raw image |
| --- | --- | --- |
| Mark done | Index extended, middle/ring/pinky curled, thumb extended | Index up. Thumb horizontal. On the fixture, camera-left. |
| Scroll up | Index and middle extended and apart, thumb/ring/pinky curled | Both fingers up. Palm or back. |
| Scroll down | Index and middle extended, thumb/ring/pinky curled | Both fingers horizontal camera-right. Palm or back. |
| Next step | Thumb extended, other four curled | Thumb horizontal camera-left. |
| Previous step | Thumb extended, other four curled | Thumb horizontal camera-right. |
| Arm / disarm | Index, middle, ring, and pinky all extended | Open palm. Not two fingers. |
| Pause | All five curled, thumb tucked | No extended digit. |
| Check ingredient | Thumb extended, other four curled | Thumb within 25° of straight up. |

L versus a bare point: a point has the index up and the thumb curled. Mark-done requires the thumb extended and horizontal. If the thumb is only partly out, the frame is no class.

Thumb angle, measured from the raw image's +x axis (camera-right), with up at 90°:

- Horizontal, next or previous: within `THUMB_HORIZONTAL_DEG` (52) of 0° (camera-right) or of 180° (camera-left). That constant is the only change from the original 25° band. Harrison decides whether 52° stays.
- Thumbs up: within 25° of straight up, so 65° to 115°.
- The bands between, 52° to 65° and 115° to 128°, are empty. A diagonal thumb is no command. Thumbs-up and next/previous never match the same frame.
- A thumb pointing down is no command.

Measured on `fixtures/test/gestures_sample_00a4.mp4` (landmark 2 → 4): next is about 136–144° and previous about 44–49°. `THUMB_HORIZONTAL_DEG` is 52 so those holds match, and that band does not overlap thumbs-up (within 25° of vertical). Harrison can accept or reject 52°. The same clip's L thumb is about 103–109°, so it is not inside that horizontal band. Mark-done still requires the thumb out to either side of the upright index (at least 32° between them) or inside the 52° horizontal band, and not pointing down. A thumb that simply points up with the index is not an L. A finger is extended from the tip-to-MCP ratio alone. The wrist-distance test marks straight sideways fingers as curled on this file. Two-finger poses in the clip keep the thumb out, so scroll does not also require a curled thumb. Ring and pinky still have to be curled. An open palm also has to point those fingers up, so the flat hand under the chin does not arm.

Scroll up versus open palm: scroll up needs the ring and pinky curled and the index and middle up. An open palm needs the ring and pinky extended as well. Three fingers, or a wide hand that is not clearly one or the other, is no class.

### Arming

He holds an **open palm** for 700ms to arm. The hand entering the frame is not the cue. The five action poses, thumbs up, and the closed fist do nothing until the session is armed.

Armed lasts until he holds the open palm for another 700ms, or until no hand has been in view for 12 seconds. An action pose does not disarm. Losing the hand in the middle of a hold cancels that hold. The 12-second clock starts only when the hand is gone.

The 700ms is wall-clock from the pose onset, not the gap between the first and last matching sample. At 7–12 fps a sample can land one interval after the pose started, and the pose can continue for one interval after the last hit. The clock credits that one interval at the start. If the pose breaks before a sample has crossed 700ms, it still completes when the last hit plus one interval reaches 700ms. A single missed sample, plus about 100ms of flicker, does not reset the hold. A fast open palm or thumbs-up (wrist or fingertip still moving) does not count toward a hold, so a transition flash does not arm or check an ingredient. Scroll repeats stay on the sample clock: the first repeat is 400ms after the sample that completed the 700ms, so a hold of about a second still moves the pane once.

On screen:

- Not armed: gray thumbnail border, and the chip says "Hold an open palm". Other poses may show a dim name. They do not start a ring and they do not act.
- Palm charging: amber progress ring, whether that hold will arm or disarm.
- Armed: green border and the word "Listening". An action pose then fills the ring and, at 700ms (1s for the fist), runs.

After a pause, resume turns the camera on into the not-armed state. He holds the open palm again.

Mark-done, next, and previous fire once per entry, and only while armed. He has to drop the pose before that class can fire again. Scroll up and scroll down, after 700ms, move the pane one increment (about a quarter of it) and then again every 400ms while the pose holds and the session stays armed. Breaking the pose stops the repeat on the next frame. There is no fling.

### Ingredient check and pause

These two were not in the sample clip. He has approved the shapes.

- **Check the next ingredient:** thumbs up, thumb within 25° of vertical, the other four curled, held 700ms, only while armed. Toast for about 8 seconds with the ingredient name, an Undo button, and `Z`. Skips section headers. No-op when none remain.
- **Pause:** closed fist, thumb tucked, held 1 second, only while armed, then `track.stop()`. The thumb is not extended, so this is not next or previous. Resume is the button or `R`.

### Pipeline

1. `getUserMedia` with `audio: false`, ideal 640×480, `facingMode: "user"`. The end-to-end test uses the fixture video as the frame source instead. See [Testing](#testing).
2. On `requestVideoFrameCallback`, run `detectForVideo` on each delivered frame so the tracker follows the hand. The hold decision still steps only when media time has advanced by the analysis interval.
3. The analysis interval starts at 80ms (~12 fps). If inference took over 50ms, back the decision interval off to 125ms until a few fast frames return.
4. Gesture zone. Distance and size stay as measured on the clip, whether the camera is the lid or a webcam on the monitor: about 1.5–2 ft, face in frame, right hand about an eighth of the frame. The mount only changes where that hand enters. The sample was the lid, with the hand on camera-left over his chest. A monitor camera may see it enter from another edge. The classifier does not key off that edge. Palm size is wrist (landmark 0) to middle-finger MCP (landmark 9), normalized. On this recording that length should land around 0.08–0.14. Ignore a hand under 0.06. Do not reject a wrist for being high in the frame. `numHands` is 2. If two hands come back, keep the larger one when its palm is at least 1.8× the other. Otherwise drop the frame. Two real hands are not a command. v1 then requires the kept hand's handedness to be Right.
5. Run the geometric classifier. Update the thumbnail label at most 8 times a second. Dispatch a cook action only when the hold rules above say so.

Those size numbers are the starting point from this one clip. Milestone 3 checks them against the extracted landmarks and against him at the laptop.

```ts
const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
const landmarker = await HandLandmarker.createFromOptions(vision, {
  baseOptions: {
    modelAssetPath: "/mediapipe/models/hand_landmarker.task",
    delegate: "GPU",
  },
  runningMode: "VIDEO",
  numHands: 2,
  minHandDetectionConfidence: 0.7,
  minHandPresenceConfidence: 0.7,
  minTrackingConfidence: 0.6,
});
```

`delegate` is `"GPU" | "CPU"`. GPU on the web is WebGL. If `createFromOptions` throws, retry once with `CPU` and keep that for the page load.

A worker is not in v1. `detectForVideo` wants the video frame. 12 fps of one float16 model on a laptop, with React updates throttled, is the budget. The classifier is a pure function either way.

### Assets in the image

Checked 2026-12-17:

- Package `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/package.json` exports `wasm/vision_wasm_internal.js`, `wasm/vision_wasm_internal.wasm`, `wasm/vision_wasm_module_internal.js`, and `wasm/vision_wasm_module_internal.wasm`. The jsDelivr listing shows the internal Wasm at about 14.1 MB. There is no `.task` model in the package.
- The model is a separate download: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`. HEAD on 2026-12-17 returned 200, `content-length: 7819105`, `last-modified: Wed, 26 Apr 2023`, etag `15318430ea3851670fe9914116a9cfad`.

The image build copies `node_modules/@mediapipe/tasks-vision/wasm` to `/mediapipe/wasm` and downloads that `.task` to `/mediapipe/models/hand_landmarker.task`. The build fails if the bytes' MD5 is not `15318430ea3851670fe9914116a9cfad`. Pin the npm version exactly. Those URLs are build-time only.

`FilesetResolver.forVisionTasks` loads the Wasm files from the directory you pass. Copy the whole `wasm` directory unchanged.

### Mapping

| Action | Pose | Gate |
| --- | --- | --- |
| Arm or disarm | Open palm: index, middle, ring, and pinky extended | Held 700ms. Arms from idle. Disarms if already listening. Not scroll up. |
| Scroll up | Index and middle up, ring and pinky curled | Armed. Held 700ms, then one increment every 400ms. Scrolls the step body if it overflows, otherwise the ingredient list. Stops at the end. |
| Scroll down | Index and middle horizontal, camera-right | Armed. Same hold and repeat as scroll up. |
| Next step | Fist, thumb within 52° of camera-left | Armed. Held 700ms, once. Does not wrap. `THUMB_HORIZONTAL_DEG` is 52 pending Harrison's decision. |
| Previous step | Fist, thumb within 52° of camera-right | Armed. Held 700ms, once. Does not wrap. Same 52° constant. |
| Mark this step done | L: index up, thumb horizontal, other fingers curled | Armed. Held 700ms, once. No-op if already done. On the fixture the thumb is camera-left. |
| Check next ingredient | Thumbs up: thumb within 25° of straight up, other fingers curled | Armed. Held 700ms, once. Toast with Undo. |
| Pause camera | Closed fist, thumb tucked | Armed. Held 1s. Stops the track. |
| Resume camera | Button or `R` | The track is stopped. Comes back not armed. |

There is no swipe path. Scroll up versus scroll down is which way the two fingers point. Next versus previous is which way the thumb points. A sloppy motion does not change the command.

Kitchen conditions from the clip: dim purple light, fairy lights in the background, face always visible. A miss is the right failure. The chip says "No hand" and no action runs. Wet or floured hands that break the landmark score do the same.

### State machine

```mermaid
stateDiagram-v2
  [*] --> Off
  Off --> Loading: Resume button or R
  Loading --> Idle: stream and model ready
  Loading --> Off: denied, or model failed
  Idle --> Arming: open palm
  Arming --> Idle: palm lost
  Arming --> Listening: held 700ms
  Listening --> Idle: open palm held 700ms
  Listening --> Idle: no hand for 12s
  Listening --> Holding: an action pose
  Holding --> Listening: pose lost before the hold completes
  Holding --> Fired: held 700ms, not a scroll or a fist
  Fired --> Listening: pose must change before it can fire again
  Holding --> Repeating: scroll pose held 700ms
  Repeating --> Repeating: same scroll pose, every 400ms
  Repeating --> Listening: pose lost
  Listening --> Stopping: closed fist
  Stopping --> Off: fist held 1s
  Stopping --> Listening: fist lost early
```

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

One container, on a different LAN machine from Mealie, on a host that is already short of RAM. Compose has this service and nothing else. No Redis, no Postgres, no volume. Cook progress is browser storage and may disappear.

nginx stays. Cloudflare Tunnel is how `cook.harrisongrant.org` is reached, and it does not replace the origin. A tunnel route that sent `/api` straight to the LAN Mealie would forward every method and every Mealie path. The GET allowlist has to live on the origin. A small Node server in the image could do that allowlist, and its idle footprint is larger than nginx on a machine that is already tight. `nginx:1.27-alpine` is the process that serves the static files and the allowlisted proxy. The limit is **32M**.

Multi-stage build: Node 22 compiles the Vite app, the Wasm directory and the pinned `.task` file land in `dist/mediapipe/`, then the nginx image serves `dist`. The official image's `/etc/nginx/templates/*.template` envsubst writes the upstream at start. Node is not in the runtime image.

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

  location ~ "^/api/media/recipes/[0-9a-fA-F-]{36}/images/(original|min-original|tiny-original)\\.webp$" {
    limit_except GET { deny all; }
    proxy_pass ${MEALIE_UPSTREAM};
    include /etc/nginx/snippets/mealie-proxy.conf;
  }

  location ~ "^/api/media/recipes/[0-9a-fA-F-]{36}/assets/[^/]+$" {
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
proxy_connect_timeout 5s;
proxy_read_timeout 5s;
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
  Note over Browser: getUserMedia and HandLandmarker stay in the tab
  Browser->>Access: GET /api/recipes/slug same-origin<br/>cookie plus Authorization Bearer
  Access->>Nginx: forwarded
  Nginx->>Mealie: GET http://lan-ip:port/api/recipes/slug<br/>Authorization only, Cookie cleared
  Mealie-->>Browser: JSON, via Nginx and Access
```

Compose is that one service, `restart: unless-stopped`, `MEALIE_UPSTREAM` set in the environment, `mem_limit: 32m`. cloudflared is already running on the homelab. It is not a second service in this compose file.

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
| Arm / disarm | Open palm, 700ms | not required for cooking | the buttons work while disarmed |
| Scroll up / down | Two fingers up / two fingers sideways, while armed | wheel, drag the scrollbar | `ArrowUp` / `ArrowDown` scroll the focused pane; `J` / `K` too |
| Previous / next step | Thumb to camera-right / camera-left, fist, while armed | Previous, Next | `ArrowLeft` / `ArrowRight`, or `P` / `N` |
| Mark step done or undo | L hold marks done only, while armed | Mark done toggles | `Enter` or `C` toggles |
| Check ingredient | Thumbs up, while armed | the row's checkbox | `X` toggles the focused row; `I` moves focus; `Z` undoes the last gesture check |
| Pause camera | Closed fist about 1s, while armed | Pause | `Escape` |
| Resume camera | none | Resume | `R` |
| Search, settings | none | those buttons | `/` focuses search, `?` toggles the cheat sheet |

The cheat sheet is a dialog, open the first time on this browser, then hidden until `?`. Focus is trapped inside it. `Escape` closes it when it is open, and pauses the camera when it is not.

`prefers-reduced-motion` disables the ring's animation and shows the hold as a percentage instead. The page works at 200% zoom: the step stacks above the ingredients below 900px wide. Gesture use on a phone is out of scope; the layout still has to be readable if the window is narrow.

## Privacy

- `getUserMedia` frames are drawn to a thumbnail and passed to Wasm in the same tab. No code path encodes a frame into `fetch`, `sendBeacon`, or a WebSocket.
- CSP `connect-src 'self'` makes a later mistake fail closed.
- Pause stops the track (`track.stop()`), it does not only skip inference. Resume calls `getUserMedia` again.
- The model file is Google's hand landmarker, loaded from our disk. Its weights do not phone home.
- Recipe JSON, images, and the bearer token do cross the tunnel. That is the Mealie API, and it is the data he is already storing in Mealie.

## Testing

Gesture logic is a pure function. CI does not open a camera. It does play `fixtures/test/gestures_sample_00a4.mp4`.

Two layers on that file:

1. **Offline landmarks.** A test runs `HandLandmarker` in `VIDEO` mode over every frame (or every third frame at 30 fps) and writes `{ tMs, landmarks, handedness, worldLandmarks }` JSON. `interpret` on that series must become stable inside each window in the table above (mark-done, scroll-up, scroll-down, next, previous) and must emit no command in the gaps where the hand is out of frame. Mark-done must not classify as next-step. Scroll-up must not classify as mark-done. The thumb vector on the mark-done window points camera-left. The thumb vector on previous-step points camera-right.
2. **End to end.** The cook view is mounted with the camera source set to that video element (`src` pointed at the mp4, then `detectForVideo` on its frames) instead of `getUserMedia`. The five poses in the file are recognized. They do not act until an open-palm arm is injected or the test arms the session. This is the MVP test. Synthetic landmarks cover what the clip does not: an open palm arms and a second one disarms; two fingers up does not arm; a palm with the ring and pinky extended does not scroll; a thumb at 40° from horizontal is no command; a thumb at 80° checks an ingredient; a tucked-thumb fist held 1s pauses and a thumb stuck out does not; palm size under 0.06 is ignored; two similar hands are dropped; a left hand is ignored; a scroll pose repeats every 400ms and stops when the pose breaks; 12s with no hand disarms.

Component tests (Testing Library) cover the cook view without a camera: next, previous, mark done, check ingredient, the Undo toast, restore from a fake `localStorage`, and the keyboard map.

Recipe fixture, checked in, shaped like the yum library rather than copied verbatim:

- A wings-shaped step: `title` `""`, `summary` `"Buttermilk Marinade"`, `text` containing `<p>…</p><img src="/api/media/recipes/00000000-0000-4000-8000-000000000001/assets/marinade.jpg">`, `ingredientReferences` `[]`. The heading render is the summary. The sanitizer keeps that image.
- A sushi-shaped step: `title` set, `summary` also set. The heading render is the title.
- A step whose `text` is a 469-character paragraph with no tags, used to assert the body scrolls and the Previous / Mark done / Next row stays outside the scroller.
- An ingredient with `"title": null` and a non-empty `display`. It is a checkable row, not a header.
- Every step's `ingredientReferences` is `[]`. The highlight code runs and adds no marker.

Sanitizer cases on that fixture's image string, plus hostile strings: `src="https://evil.example/x.png"`, `src="//evil.example/x.png"`, `src="javascript:alert(1)"`, an `<img onerror=...>`, and a `<script>` are stripped. The `/api/media/...` image remains.

nginx: a compose test with a stub upstream. `GET /api/recipes` and `GET /api/recipes/some-slug` and `GET /api/media/recipes/{uuid}/images/tiny-original.webp` and `GET /api/media/recipes/{uuid}/assets/marinade.jpg` are forwarded. `POST /api/recipes`, `PATCH /api/recipes/some-slug/last-made`, `GET /api/recipes/suggestions`, and `GET /api/households/self/recipes/some-slug` are 404 or 403 and do not hit the stub. The stub sees `Authorization` equal to the client's header and does not see `Cookie` or a token the test never sent. Curl the access log and confirm the line has no bearer token.

Manual pass, once, on the kitchen laptop, Chrome first: open palm arms, each of the five poses acts only after that, thumbs up checks an ingredient, and the closed fist extinguishes the indicator LED. A wet-hand miss does nothing. Firefox and Safari at least load the model. If Safari cannot compile the 1.4.0 Wasm (no nosimd build in that package), record it and only then consider pinning an older tasks-vision that still ships `vision_wasm_nosimd_*`.

## Milestones

1. **Proxy and recipes.** Vite app, Dockerfile, `MEALIE_UPSTREAM` pointed at the LAN Mealie, GET allowlist, Settings token, recipe search, recipe read-only page. No camera. Proves same-origin calls from a browser that has passed Access on `cook.harrisongrant.org`.
2. **Cook view.** Layout and type scale above, sanitized step HTML, local progress, every button and shortcut, including the long-step scroller. Usable for a real dinner with the mouse.
3. **Vision, dark-launched.** Wasm and `hand_landmarker.task` baked into the image. Camera thumbnail, ring, live region. Offline landmarks and playback of `fixtures/test/gestures_sample_00a4.mp4` are green. Gestures are announced and not yet bound. On the laptop, at the same distance as the clip, confirm open palm arms, the five poses name the five actions only while armed, thumbs up and the closed fist read correctly, and a two-finger pose does not arm. Tune the 0.06 palm floor if his hand is smaller or larger than the file. The mount (lid or monitor) is noted. It does not change the thresholds.
4. **Bind gestures.** Wire the mapping table on Chrome. Firefox and Safari noted. Access is already the gate from milestone 1.

Each milestone is a deployable image. Milestone 2 is already a cook client.

## Risks

- **Face in frame.** At 1.5–2 ft his face stays visible, lid or monitor mount. If the model labels the face as a second hand and the size test does not separate them, gestures go quiet. Milestone 3 is where that shows up.
- **L versus a point, and L versus next-step.** On the clip those pairs share a finger or a thumb direction. The rules split them. If the extracted landmarks do not, the mapping changes before anything is bound.
- **Dim purple light.** The fixture is the lighting the first test has to survive. A miss is acceptable. A wrong class is not.
- **Open palm versus two fingers.** Scroll up is the narrow V. Arming is the full palm. The finger-count rule is the split. A sloppy shape in between is no class.
- **Main-thread jank.** 12 fps cap and throttled React updates are the mitigation. A worker is the escape hatch, not the start.
- **Safari / Firefox Wasm.** Primary target is Chrome. 1.4.0 does not ship a non-SIMD Wasm binary.
- **Token at rest in `localStorage`, and in flight through Cloudflare.** Access is the login wall. The allowlist limits what this origin can ask Mealie to do. Cloudflare still sees the bearer header, because it terminates TLS.
- **LAN bypass.** Access does not cover a direct request to the container's port. The allowlist does. Do not publish that port past the LAN.
- **Section headers.** The header rule treats null `title` as empty. No yum recipe has a header row, so it is untested.
- **Step HTML.** A sanitizer bug is a token leak. The fixture and the hostile-string tests are the check. DOMPurify stays a direct dependency with a pinned version.
- **Model license and age.** The float16 hand landmarker was last modified 2023-04-26 (Apache-2.0 package around it). Re-pin deliberately; do not float to "latest".

## Settled

Harrison's answers, folded in above:

- **Access.** Cloudflare Access on the whole hostname is the primary gate. His other tunnels are unprotected today; this app does not follow that pattern. The nginx GET allowlist stays as defense in depth. No service tokens.
- **Hostname.** `cook.harrisongrant.org` on the existing Cloudflare Tunnel.
- **Upstream.** The app and Mealie are different LAN machines. `MEALIE_UPSTREAM` is Mealie's LAN `http://<ip>:<port>`, not public yum. The host port is filled in at deploy.
- **Camera.** Lid or a webcam on the monitor. The clip's distance stands: about 1.5–2 ft, face in frame, right hand about an eighth of the frame. The mount only changes where the hand enters.
- **Gestures.** Open palm arms and disarms. The five sample poses plus thumbs up and a closed fist act only while armed. Last-made stays out. The app is read-only.
- **Runtime.** One nginx container, 32M, no database. Losing local cook progress is acceptable.

The L thumb on the sample points camera-left. He had described camera-right. The fixture follows the frames.

yum's version is settled too: v3.29.0, from `GET /api/app/about` on 2026-12-17.
