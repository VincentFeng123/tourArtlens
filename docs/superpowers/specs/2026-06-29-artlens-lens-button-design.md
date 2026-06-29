# Edge-to-edge paintings + ArtLens "lens" buttons — Design

Date: 2026-06-29
Status: Approved (pending spec review)

## Summary

Two user-facing changes to the VR gallery landing page (`index.html`):

1. **Remove the black edge/border** around each painting so artworks render edge-to-edge.
2. **Add an in-scene "lens" button** beside each painting that opens a frosted-glass
   card showing **AI information about that artwork**, recognized by the existing
   **ArtLens** project (`/artlens`).

The AI information is **pre-baked once** (not fetched live): a dev-only script runs
ArtLens's real recognition pipeline over the 9 paintings and writes the dossiers to a
static `artwork-dossiers.json` that the page loads. No skybox/panorama world, no live
backend calls, and no changes to the `artlens/` app itself.

## Goals

- Paintings appear without the surrounding black backing plane.
- Each painting has a clearly-interactive 3D "lens disc" next to it.
- Clicking/tapping a disc opens a scrollable glass card with the full ArtLens
  dossier (hook, story, palette, symbolism, hidden details, glossary, …).
- The site stays a zero-backend static page that works on GitHub Pages and offline.

## Non-goals (explicitly out of scope)

- The ArtLens skybox/panorama "world" generation.
- Any live, per-click call to a recognition backend (Supabase/Vercel).
- Any modification to the `artlens/` project (it is only *read* at bake time).
- Localization / reading-level variants of the dossier (English / medium only).

## Context (current code)

- Paintings are mounted in `mountArtwork(artPos, camPos, meta)` (`index.html`).
  - A near-black backing plane `frame` (`MeshBasicMaterial color 0x0d0d0e`) is scaled
    `FRAME_PAD = 0.06 m` larger than the image on every side → this is the visible
    black border.
  - The image plane `img` already has `img.position.z = 0.01`, i.e. it sits ~1 cm
    proud of the wall, so removing `frame` will **not** introduce z-fighting.
- The camera is **scroll-driven**: `frame()` reads `window.scrollY`, maps it to a
  position along a precomputed timeline (`segs`), and sets `camera.position/quaternion`
  every frame. There is no free-look camera.
- A `THREE.Raycaster` (`_ray`) already exists (used to place the wall title).
- `ARTWORKS` is keyed `artwork-1`…`artwork-9`; the same keys drive `waypoints.json`.

## ArtLens recognition (what we reuse)

- `artlens/dev-api/providers.ts` exports `runScan(imageBase64, mime, env, lang, level)`,
  which recognizes an image via the configured provider and returns a `ScanResponse`
  whose `.meta` is the full `ArtworkMeta` dossier (defined in `artlens/shared/types.ts`).
- Configured provider is **Gemini** (`RECOGNITION_PROVIDER=gemini`, `GEMINI_API_KEY`
  present in `artlens/.env`). Uses ArtLens's exact `RECOGNITION_PROMPT` +
  `RECOGNITION_JSON_SCHEMA`.
- `runScan` also computes `palette_hex` and, when no panorama provider is configured,
  returns the dossier with a demo panorama and **no** network generation — so forcing
  `PANORAMA_PROVIDER=demo` gives us a recognition-only run.

## Work item 1 — Remove the black border

In `mountArtwork`:

- Delete the `frame` mesh, its material, the `group.add(frame, …)`, the
  `frame.visible` toggles, and the `frame.scale.set(...)` line. Keep only `img`
  (and the placard).
- `img.position.z = 0.01` is retained, keeping the painting flush-but-proud of the
  wall. `FRAME_PAD` may remain as a constant (still referenced for placard offset math
  via the literal `0.06` on line 254 — leave that literal as-is; it is not the border).

Result: each painting renders as just its image, edge-to-edge, no dark border.

## Work item 2 — Pre-bake dossiers → `artwork-dossiers.json`

New dev-only script **`tools/bake-dossiers.mjs`** (committed for reproducibility; run
once locally, not in CI/Pages):

1. Boot a Vite SSR loader against the `artlens/` root
   (`createServer({ root: artlensDir, server: { middlewareMode: true } })`), then
   `ssrLoadModule('./dev-api/providers.ts')` to get `runScan`. (Vite is already an
   ArtLens dependency → resolves its TS + extensionless imports with **no new deps**.)
2. Read the 9 image URLs from `index.html`'s `ARTWORKS` (or a small inline copy of the
   id→url map kept in the script).
3. For each painting: `fetch` the Wikimedia image → downscale to ≤1024 px JPEG with
   `sharp` (already installed) → base64 → `runScan(b64, 'image/jpeg', env, 'en',
   'medium')` with `env = { ...process.env(from artlens/.env), PANORAMA_PROVIDER:
   'demo', BLOCKADE_LABS_API_KEY: '' }`.
4. Collect `result.meta` and write `artwork-dossiers.json` keyed `artwork-1`…
   `artwork-9`. Pretty-printed JSON.

Notes:
- Load `artlens/.env` explicitly (e.g. minimal dotenv parse) since the script runs from
  the landing repo, not via `npm run dev`.
- Run paintings sequentially (or small concurrency) to stay within Gemini rate limits;
  log per-painting success/failure. A failed painting leaves its key absent (the page
  degrades to "no disc" for it — see graceful degradation).
- Output size is expected ≈ 30–60 KB for 9 dossiers — fine to commit and serve.

## Work item 3 — In-scene lens disc button

In `mountArtwork` (guarded by "a dossier exists for this artwork id"):

- Create a **lens disc**: a `THREE.CircleGeometry` (radius ≈ 0.12 m) with a
  `MeshBasicMaterial` whose `map` is a canvas-drawn glowing lens icon (concentric
  aperture rings on transparent bg), `transparent: true`, `toneMapped: false`,
  `depthTest: true`. Parent it to the painting `group` so it inherits orientation
  (already facing the camera's dwell position).
- Position (set in the texture-load callback, where painting width `w` is known):
  `disc.position.set(w/2 + 0.20, 0, 0.02)` — just past the right edge, mid-height,
  slightly proud. Store `disc.userData.artworkId = <id>` and push to a module-level
  `clickable[]`.
- **Pulse:** in `frame()`, oscillate disc material `opacity` (and/or a tiny scale) with
  a sine of elapsed time so it reads as interactive. Cheap; applied to all discs.

Interaction:

- Add a `click` listener on the renderer canvas. Compute pointer NDC, `_ray.setFromCamera(ndc, camera)`,
  `intersectObjects(clickable, false)`. On the nearest hit (and `ready`), call
  `openDossier(hit.object.userData.artworkId)`.
- `click` fires for both mouse and touch tap; no separate touch handling needed.
- Optional: on desktop `pointermove`, raycast to toggle `canvas.style.cursor =
  'pointer'` when hovering a disc.

## Work item 4 — Dossier glass card + tour pause

A frosted-glass overlay, inline in `index.html` (HTML + CSS + JS), hidden by default,
styled to echo ArtLens's GlassPanel (blurred dark glass, light serif/sans mix already
used by the page).

`openDossier(id)`:

- Look up `DOSSIERS[id]` (loaded from `artwork-dossiers.json` at init). If missing,
  no-op.
- Populate and reveal the card. **Pause the tour:** set `paused = true` and lock page
  scroll (`document.body.style.overflow = 'hidden'`). In `frame()`, when `paused`,
  skip the camera/scroll update (still render).

`closeDossier()` (✕ button, `Esc`, click on backdrop):

- Hide card, `paused = false`, restore `body.overflow`. Camera resumes from the current
  scroll position (no jump — `gCur` is untouched).

Card layout (fields from `ArtworkMeta`; omit any empty field):

- **Header:** `title` (large) · `artist` `year` · `artist_life` (subtle); fine-print
  meta row of the non-empty `medium` · `dimensions` · `location`.
- **Hook:** `hook` as a large pull-quote.
- **Story:** `story` paragraph.
- **Made:** short labeled lines for `brushwork`, `materiality`, `scale_note`.
- **Palette:** swatches from `palette_hex` (fallback: derive from names), each labeled
  with `palette[i]`; show `palette_notes[i]` on hover/expand.
- **Symbolism:** list of `detail → meaning` from `symbolism[]`.
- **Hidden details:** bulleted `hidden_details[]`.
- **Glossary:** `term — definition` chips/list from `glossary[]`.
- **More** (expander): `why_made`, `legacy`, `process`, `debates`.
- **See also:** `similar_works[]` (title — artist), text only.

Scrollable body; header + close button sticky.

## Graceful degradation

- `artwork-dossiers.json` missing or fails to load → `DOSSIERS` empty → no discs
  created, no card, page behaves exactly as today.
- A specific painting absent from the JSON → that painting simply has no disc.
- These keep the deployed page robust even if the bake hasn't been run.

## Files

| File | Change |
| --- | --- |
| `index.html` | remove `frame` mesh; add lens disc + raycast + pulse; add glass-card HTML/CSS/JS; fetch `artwork-dossiers.json` at init |
| `artwork-dossiers.json` | **new** — 9 baked ArtLens dossiers (committed + deployed) |
| `tools/bake-dossiers.mjs` | **new** — dev-only bake script (committed for provenance) |
| `docs/superpowers/specs/2026-06-29-artlens-lens-button-design.md` | this spec |

**Committed & deployed to Pages:** `index.html`, `artwork-dossiers.json`, the script,
the spec. **Not committed:** the `artlens/` app (untracked nested repo; only read at
bake time).

## Verification

- **Bake:** run `node tools/bake-dossiers.mjs`; confirm `artwork-dossiers.json` has 9
  keys, each with a plausible `title`/`artist` matching the painting and non-empty
  `hook`/`story`.
- **Border:** load the page; paintings show no black edge; no z-fighting shimmer on the
  wall.
- **Button + card:** click each disc → correct card opens, tour pauses, content renders
  (palette swatches, symbolism, glossary present); ✕ / `Esc` / backdrop close and the
  tour resumes from the same scroll spot.
- **Degradation:** temporarily rename the JSON → page loads, no discs, no errors.
- Manual check on desktop (click) and a mobile viewport (tap).

## Risks / open questions

- **Gemini recognition quality** on famous paintings — expected accurate; the bake logs
  let us eyeball each dossier and re-run if any look off.
- **Scroll lock on iOS Safari** — `overflow: hidden` plus the existing scroll model
  should suffice; if momentum scrolling leaks, also `preventDefault` touchmove while the
  card is open.
- **index.html growth** — the card UI adds ~200–300 lines; kept inline to match the
  page's existing single-file pattern. Could later split to `dossier.js` if it gets
  unwieldy.
