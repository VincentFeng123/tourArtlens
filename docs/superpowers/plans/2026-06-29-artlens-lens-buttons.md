# ArtLens Lens Buttons + Edge-to-Edge Paintings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the black border around each gallery painting and add an in-scene "lens" button per painting that opens a glass card of ArtLens-recognized AI info (pre-baked, no live backend).

**Architecture:** A dev-only Node script reuses ArtLens's real recognition (`runScan`) via a Vite SSR loader to bake 9 dossiers into a static `artwork-dossiers.json`. The static `index.html` page loads that JSON, drops the black backing plane, adds a glowing 3D lens disc beside each painting (raycast on click/tap), and renders the selected dossier in a frosted-glass overlay that pauses the scroll-driven tour while open.

**Tech Stack:** Static HTML + Three.js (ES modules via CDN importmap, no bundler); Node 26 + Vite SSR + `sharp` (both already installed under `artlens/`) for the one-time bake; Gemini recognition via ArtLens's existing pipeline.

## Global Constraints

- No new runtime dependencies for the landing page; it stays a zero-backend static site servable on GitHub Pages. (Verbatim from spec: "The site stays a zero-backend static page that works on GitHub Pages and offline.")
- Do **not** modify anything under `artlens/`; it is read-only at bake time and must not be committed to the landing repo (untracked nested repo).
- No skybox/panorama world; no live per-click recognition calls. English / `medium` reading level only.
- Bake uses ArtLens's exact `RECOGNITION_PROMPT` + `RECOGNITION_JSON_SCHEMA` via `runScan(...)` with `PANORAMA_PROVIDER: 'demo'` and `BLOCKADE_LABS_API_KEY: ''` so recognition runs but no panorama is generated.
- Dossier JSON keyed exactly `artwork-1` … `artwork-9` (must match `ARTWORKS` keys in `index.html`).
- Graceful degradation: if `artwork-dossiers.json` is missing/unloadable, no discs are created and the page behaves exactly as today.
- All work happens on branch `artlens-lens-buttons`. Do not push to `main`.

**Testing note:** The landing page has no test framework and the deliverables are Three.js/DOM glue + an external-API bake — automated unit tests are not practical. Each task therefore ends with **concrete manual verification** (exact commands + what to observe), matching the spec's Verification section. Serve locally with a static server; the 83 MB GLB makes first load take a few seconds.

Local serve command used throughout:
```bash
cd /Users/vincentfeng/Documents/artlen-landing && python3 -m http.server 8000
# then open http://localhost:8000/  (Ctrl-C to stop)
```

---

### Task 1: Bake ArtLens dossiers → `artwork-dossiers.json`

**Files:**
- Create: `tools/bake-dossiers.mjs`
- Create (generated output, committed): `artwork-dossiers.json`

**Interfaces:**
- Consumes: `artlens/dev-api/providers.ts` → `runScan(imageBase64: string, mime: string, env: Record<string,string|undefined>, lang?: string, level?: string): Promise<ScanResponse>` where `ScanResponse.meta` is the `ArtworkMeta` dossier; ArtLens's `vite` and `sharp` from `artlens/node_modules`; recognition keys from `artlens/.env`.
- Produces: `artwork-dossiers.json` — an object keyed `artwork-1`…`artwork-9`, each value an `ArtworkMeta` dossier (fields per `artlens/shared/types.ts`: `title, artist, year, hook, story, palette, palette_hex, palette_notes, symbolism[], hidden_details[], glossary[], why_made, legacy, process, debates, brushwork, materiality, scale_note, medium, dimensions, location, artist_life, similar_works[]`, …). Consumed by Tasks 3 & 4.

- [ ] **Step 1: Write the bake script**

Create `tools/bake-dossiers.mjs`:

```js
// Dev-only, run once locally. Reuses ArtLens's real recognition (runScan via a
// Vite SSR loader) to bake dossiers for the 9 gallery paintings into
// artwork-dossiers.json. Recognition only — panorama generation is forced off.
//
//   node tools/bake-dossiers.mjs
//
// Requires the sibling ./artlens project (its node_modules + .env). Not used by
// the deployed site; committed for provenance/reproducibility.

import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const ARTLENS = path.join(ROOT, 'artlens')

if (!fs.existsSync(ARTLENS)) {
  console.error(`Expected ArtLens project at ${ARTLENS} — cannot bake.`)
  process.exit(1)
}

// The 9 paintings: id -> Wikimedia image URL (mirror of ARTWORKS in index.html).
const ARTWORKS = {
  'artwork-1': 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/aa/Claude_Monet_-_Water_Lilies_-_1906%2C_Ryerson.jpg/1280px-Claude_Monet_-_Water_Lilies_-_1906%2C_Ryerson.jpg',
  'artwork-2': 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/ea/Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg/1280px-Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg',
  'artwork-3': 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a5/Tsunami_by_hokusai_19th_century.jpg/1280px-Tsunami_by_hokusai_19th_century.jpg',
  'artwork-4': 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/15/Vincent_van_Gogh_-_Wheat_Field_with_Cypresses_%28National_Gallery_version%29.jpg/1280px-Vincent_van_Gogh_-_Wheat_Field_with_Cypresses_%28National_Gallery_version%29.jpg',
  'artwork-5': 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4a/Hovhannes_Aivazovsky_-_The_Ninth_Wave_-_Google_Art_Project.jpg/1280px-Hovhannes_Aivazovsky_-_The_Ninth_Wave_-_Google_Art_Project.jpg',
  'artwork-6': 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/59/Monet_-_Impression%2C_Sunrise.jpg/1280px-Monet_-_Impression%2C_Sunrise.jpg',
  'artwork-7': 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/5c/Albert_Bierstadt_-_Among_the_Sierra_Nevada%2C_California_-_Google_Art_Project.jpg/1280px-Albert_Bierstadt_-_Among_the_Sierra_Nevada%2C_California_-_Google_Art_Project.jpg',
  'artwork-8': 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d9/John_Constable_The_Hay_Wain.jpg/1280px-John_Constable_The_Hay_Wain.jpg',
  'artwork-9': 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/30/The_Fighting_Temeraire%2C_JMW_Turner%2C_National_Gallery.jpg/1280px-The_Fighting_Temeraire%2C_JMW_Turner%2C_National_Gallery.jpg',
}

// Minimal .env parser (KEY=VALUE lines; ignores comments/blanks; no interpolation).
function parseEnv(file) {
  const out = {}
  if (!fs.existsSync(file)) return out
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    let v = line.slice(eq + 1).trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    out[line.slice(0, eq).trim()] = v
  }
  return out
}

async function main() {
  // Resolve ArtLens's own vite + sharp (the landing repo has none).
  const vitePath = require.resolve('vite', { paths: [ARTLENS] })
  const { createServer } = await import(pathToFileURL(vitePath).href)
  const sharp = require(require.resolve('sharp', { paths: [ARTLENS] }))

  const env = {
    ...parseEnv(path.join(ARTLENS, '.env')),
    PANORAMA_PROVIDER: 'demo', // recognition only — no world generation
    BLOCKADE_LABS_API_KEY: '',
  }
  if (!env.GEMINI_API_KEY && !env.ANTHROPIC_API_KEY && !env.OPENAI_API_KEY) {
    console.error('No recognition key found in artlens/.env — cannot bake.')
    process.exit(1)
  }

  // Vite SSR loader: resolves ArtLens TS + extensionless imports with no extra deps.
  const server = await createServer({
    root: ARTLENS,
    configFile: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true },
    logLevel: 'warn',
  })
  const { runScan } = await server.ssrLoadModule('./dev-api/providers.ts')

  const out = {}
  for (const [id, url] of Object.entries(ARTWORKS)) {
    process.stdout.write(`Recognizing ${id} … `)
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`image HTTP ${res.status}`)
      const jpeg = await sharp(Buffer.from(await res.arrayBuffer()))
        .resize({ width: 1024, withoutEnlargement: true })
        .jpeg({ quality: 88 })
        .toBuffer()
      const scan = await runScan(jpeg.toString('base64'), 'image/jpeg', env, 'en', 'medium')
      if (!scan || !scan.meta) throw new Error('no meta in scan response')
      out[id] = scan.meta
      console.log(`ok — "${scan.meta.title}" / ${scan.meta.artist}`)
    } catch (e) {
      console.log(`FAILED: ${e?.message || e}`)
    }
  }

  await server.close()
  fs.writeFileSync(path.join(ROOT, 'artwork-dossiers.json'), JSON.stringify(out, null, 2) + '\n')
  console.log(`\nWrote artwork-dossiers.json with ${Object.keys(out).length}/9 dossiers.`)
}

main().catch((e) => { console.error(e); process.exit(1) })
```

- [ ] **Step 2: Run the bake**

Run:
```bash
cd /Users/vincentfeng/Documents/artlen-landing && node tools/bake-dossiers.mjs
```
Expected: 9 lines like `Recognizing artwork-1 … ok — "Water Lilies" / Claude Monet`, then `Wrote artwork-dossiers.json with 9/9 dossiers.`

If the Vite SSR load fails (rare resolver issue), retry once with `configFile: path.join(ARTLENS, 'vite.config.ts')` in `createServer(...)`; that pulls ArtLens's full config so its TS resolves identically to `npm run dev`.

- [ ] **Step 3: Verify the output**

Run:
```bash
cd /Users/vincentfeng/Documents/artlen-landing
node -e "const d=require('./artwork-dossiers.json'); const k=Object.keys(d); console.log('keys',k.length); for(const id of k){const m=d[id]; console.log(id, '|', m.title, '|', m.artist, '| hook?', Boolean(m.hook), '| story?', Boolean(m.story), '| symbols', (m.symbolism||[]).length, '| glossary', (m.glossary||[]).length)}"
```
Expected: `keys 9`, and each line shows a plausible title/artist matching the painting (e.g. `artwork-1 | Water Lilies | Claude Monet | hook? true | story? true | …`). Eyeball that titles aren't obviously wrong; if one painting failed or mis-recognized, re-run Step 2 (recognition is non-deterministic) and re-verify.

- [ ] **Step 4: Commit**

```bash
cd /Users/vincentfeng/Documents/artlen-landing
git add tools/bake-dossiers.mjs artwork-dossiers.json
git commit -m "Bake ArtLens dossiers for the 9 paintings into artwork-dossiers.json

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

### Task 2: Remove the black border around paintings

**Files:**
- Modify: `index.html` — `mountArtwork()` (lines ~233–275)

**Interfaces:**
- Consumes: nothing new.
- Produces: paintings render as the image plane only (no `frame` mesh). No exported symbols.

- [ ] **Step 1: Delete the frame mesh creation**

In `index.html`, inside `mountArtwork`, replace the block (currently lines ~238–244):

```js
  // frame + image (hidden until the texture arrives so no grey placeholder shows)
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x0d0d0e, side: THREE.DoubleSide }));
  const imgMat = new THREE.MeshBasicMaterial({ color: 0x202020, toneMapped: false, side: THREE.DoubleSide });
  const img = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), imgMat);
  img.position.z = 0.01;
  frame.visible = false; img.visible = false;
  group.add(frame, img);
```

with (no black backing plane; image already sits 1 cm proud of the wall):

```js
  // image only — no frame/border (image sits 1 cm proud of the wall, no z-fighting)
  const imgMat = new THREE.MeshBasicMaterial({ color: 0x202020, toneMapped: false, side: THREE.DoubleSide });
  const img = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), imgMat);
  img.position.z = 0.01;
  img.visible = false;
  group.add(img);
```

- [ ] **Step 2: Remove frame references in the texture-load callback**

In the same function, in the `texLoader.load` success callback (currently lines ~265–270), replace:

```js
      const aspect = (tex.image && tex.image.width / tex.image.height) || 0.8;
      const h = IMG_HEIGHT, w = h * aspect;
      img.scale.set(w, h, 1);
      frame.scale.set(w + FRAME_PAD * 2, h + FRAME_PAD * 2, 1);
      placard.position.x = w / 2 - PLACARD_W / 2;   // right-align under the painting (bottom-right)
      frame.visible = true; img.visible = true;
```

with:

```js
      const aspect = (tex.image && tex.image.width / tex.image.height) || 0.8;
      const h = IMG_HEIGHT, w = h * aspect;
      img.scale.set(w, h, 1);
      placard.position.x = w / 2 - PLACARD_W / 2;   // right-align under the painting (bottom-right)
      img.visible = true;
```

(Leave the `FRAME_PAD` constant declaration and the `0.06` literal in the placard `position.set` on line ~254 untouched — that literal is the placard gap, not the border.)

- [ ] **Step 3: Verify visually**

Serve and open the page:
```bash
cd /Users/vincentfeng/Documents/artlen-landing && python3 -m http.server 8000
```
Open `http://localhost:8000/`, let the gallery load, scroll through the stops. Expected: each painting shows **no dark border** around it; the image edges sit flush; no flickering/shimmer (z-fighting) on the wall behind. Stop the server (Ctrl-C).

- [ ] **Step 4: Commit**

```bash
cd /Users/vincentfeng/Documents/artlen-landing
git add index.html
git commit -m "Remove black backing border around gallery paintings

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

### Task 3: Load dossiers + glass info card + tour pause

**Files:**
- Modify: `index.html` — add CSS in `<style>`, card markup before `</body>`, and JS (data load, `openDossier`/`closeDossier`, pause hook in `frame()`).

**Interfaces:**
- Consumes: `artwork-dossiers.json` (Task 1); the global `clock`, `frame()` render loop, and `ready`/`segs` from existing code.
- Produces (used by Task 4):
  - `DOSSIERS` — module-scope object `{ [artworkId]: ArtworkMeta }` (empty if JSON missing).
  - `openDossier(id: string): void` — opens the card for `id` and pauses the tour. No-op if `DOSSIERS[id]` is absent.
  - `closeDossier(): void` — hides the card and resumes the tour.
  - `paused` — module-scope boolean read by `frame()`.

- [ ] **Step 1: Add the card CSS**

In `index.html`, inside the existing `<style>` block (before its closing `</style>`), add:

```css
  /* ---- ArtLens dossier card ---- */
  #dossier { position: fixed; inset: 0; z-index: 40; display: none; }
  #dossier.open { display: block; }
  #dossier .dossier-backdrop { position: absolute; inset: 0; background: rgba(6,6,8,0.55);
    backdrop-filter: blur(2px); }
  #dossier .dossier-card {
    position: absolute; top: 50%; left: 50%; transform: translate(-50%,-50%);
    width: min(560px, 92vw); max-height: 86vh; overflow-y: auto;
    background: rgba(16,16,18,0.82); backdrop-filter: blur(18px);
    border: 1px solid rgba(243,239,231,0.14); border-radius: 16px;
    color: var(--ink); padding: 26px 26px 30px; box-shadow: 0 30px 80px rgba(0,0,0,0.5);
    font-family: -apple-system, Segoe UI, Roboto, sans-serif; line-height: 1.5; }
  #dossier .dossier-close { position: sticky; top: -4px; float: right; margin: -8px -8px 0 0;
    width: 34px; height: 34px; border-radius: 50%; border: 1px solid rgba(243,239,231,0.18);
    background: rgba(0,0,0,0.35); color: var(--ink); font-size: 16px; cursor: pointer; }
  #dossier .dossier-close:hover { background: rgba(0,0,0,0.6); }
  #dossier h2 { font-family: Georgia, serif; font-size: 26px; margin: 0 0 4px; }
  #dossier .d-by { color: rgba(243,239,231,0.72); font-size: 14px; margin: 0 0 2px; }
  #dossier .d-meta { color: rgba(243,239,231,0.5); font-size: 12px; margin: 0 0 16px; }
  #dossier .d-hook { font-family: Georgia, serif; font-style: italic; font-size: 19px;
    color: var(--accent); margin: 14px 0; }
  #dossier .d-sec { margin: 16px 0 0; }
  #dossier .d-sec h3 { font-size: 12px; letter-spacing: .08em; text-transform: uppercase;
    color: rgba(243,239,231,0.55); margin: 0 0 6px; }
  #dossier .d-sec p { margin: 0 0 8px; }
  #dossier .d-swatches { display: flex; flex-wrap: wrap; gap: 8px; }
  #dossier .d-swatch { width: 30px; height: 30px; border-radius: 6px;
    border: 1px solid rgba(255,255,255,0.15); }
  #dossier ul.d-list { margin: 0; padding-left: 18px; }
  #dossier ul.d-list li { margin: 0 0 5px; }
  #dossier .d-chip { display: inline-block; margin: 0 6px 6px 0; padding: 4px 9px;
    border-radius: 999px; background: rgba(243,239,231,0.08);
    border: 1px solid rgba(243,239,231,0.14); font-size: 12.5px; }
  #dossier details { margin-top: 14px; }
  #dossier summary { cursor: pointer; font-size: 13px; color: rgba(243,239,231,0.7); }
```

- [ ] **Step 2: Add the card markup**

In `index.html`, immediately before `</body>`, add:

```html
<div id="dossier" aria-hidden="true">
  <div class="dossier-backdrop"></div>
  <article class="dossier-card" role="dialog" aria-modal="true" aria-labelledby="dossier-title">
    <button class="dossier-close" type="button" aria-label="Close">✕</button>
    <div class="dossier-body"></div>
  </article>
</div>
```

- [ ] **Step 3: Add data load + render + open/close JS**

In `index.html`, inside the main module `<script type="module">`, near the other module-scope declarations (e.g. just after the `ARTWORKS` constant, or anywhere at top level before `init`), add:

```js
// ---------- ArtLens dossiers (pre-baked AI info) ----------
const DOSSIERS_URL = 'artwork-dossiers.json';
let DOSSIERS = {};
let paused = false;
const elDossier = document.getElementById('dossier');
const elDossierBody = elDossier.querySelector('.dossier-body');

async function loadDossiers() {
  try {
    const res = await fetch(DOSSIERS_URL);
    if (res.ok) DOSSIERS = await res.json();
  } catch (e) {
    console.warn('No dossiers loaded (info buttons disabled):', e);
    DOSSIERS = {};
  }
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function renderDossier(m) {
  const parts = [];
  const by = [m.artist, m.year].filter(Boolean).join(' · ');
  const life = m.artist_life ? ` (${esc(m.artist_life)})` : '';
  const metaLine = [m.medium, m.dimensions, m.location].filter(Boolean).map(esc).join('  ·  ');
  parts.push(`<h2 id="dossier-title">${esc(m.title || 'Untitled')}</h2>`);
  if (by) parts.push(`<p class="d-by">${esc(by)}${life}</p>`);
  if (metaLine) parts.push(`<p class="d-meta">${metaLine}</p>`);
  if (m.hook) parts.push(`<p class="d-hook">${esc(m.hook)}</p>`);
  if (m.story) parts.push(`<div class="d-sec"><p>${esc(m.story)}</p></div>`);

  const made = [['Brushwork', m.brushwork], ['Materials', m.materiality], ['Scale', m.scale_note]]
    .filter(([, v]) => v);
  if (made.length) {
    parts.push(`<div class="d-sec"><h3>How it was made</h3>${
      made.map(([k, v]) => `<p><strong>${k}:</strong> ${esc(v)}</p>`).join('')}</div>`);
  }

  if (Array.isArray(m.palette) && m.palette.length) {
    const hex = Array.isArray(m.palette_hex) ? m.palette_hex : [];
    const notes = Array.isArray(m.palette_notes) ? m.palette_notes : [];
    const sw = m.palette.map((name, i) =>
      `<div class="d-swatch" style="background:${esc(hex[i] || '#444')}" title="${
        esc([name, notes[i]].filter(Boolean).join(' — '))}"></div>`).join('');
    parts.push(`<div class="d-sec"><h3>Palette</h3><div class="d-swatches">${sw}</div></div>`);
  }

  if (Array.isArray(m.symbolism) && m.symbolism.length) {
    const li = m.symbolism.map((s) =>
      `<li><strong>${esc(s.detail)}</strong> — ${esc(s.meaning)}</li>`).join('');
    parts.push(`<div class="d-sec"><h3>Symbolism</h3><ul class="d-list">${li}</ul></div>`);
  }

  if (Array.isArray(m.hidden_details) && m.hidden_details.length) {
    const li = m.hidden_details.map((h) => `<li>${esc(h)}</li>`).join('');
    parts.push(`<div class="d-sec"><h3>Hidden details</h3><ul class="d-list">${li}</ul></div>`);
  }

  if (Array.isArray(m.glossary) && m.glossary.length) {
    const chips = m.glossary.map((g) =>
      `<span class="d-chip" title="${esc(g.definition)}">${esc(g.term)}</span>`).join('');
    parts.push(`<div class="d-sec"><h3>Glossary</h3>${chips}</div>`);
  }

  const more = [['Why it was made', m.why_made], ['Legacy', m.legacy],
    ['Process', m.process], ['Debates', m.debates]].filter(([, v]) => v);
  if (more.length) {
    parts.push(`<details><summary>More</summary>${
      more.map(([k, v]) => `<div class="d-sec"><h3>${k}</h3><p>${esc(v)}</p></div>`).join('')}</details>`);
  }

  if (Array.isArray(m.similar_works) && m.similar_works.length) {
    const li = m.similar_works.map((s) =>
      `<li>${esc(s.title)}${s.artist ? ' — ' + esc(s.artist) : ''}</li>`).join('');
    parts.push(`<div class="d-sec"><h3>See also</h3><ul class="d-list">${li}</ul></div>`);
  }
  return parts.join('');
}

function openDossier(id) {
  const m = DOSSIERS[id];
  if (!m) return;
  elDossierBody.innerHTML = renderDossier(m);
  elDossier.classList.add('open');
  elDossier.setAttribute('aria-hidden', 'false');
  elDossier.querySelector('.dossier-card').scrollTop = 0;
  paused = true;
  document.body.style.overflow = 'hidden';   // lock the scroll-driven tour
}

function closeDossier() {
  elDossier.classList.remove('open');
  elDossier.setAttribute('aria-hidden', 'true');
  paused = false;
  document.body.style.overflow = '';
}

elDossier.querySelector('.dossier-close').addEventListener('click', closeDossier);
elDossier.querySelector('.dossier-backdrop').addEventListener('click', closeDossier);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDossier(); });
```

- [ ] **Step 4: Load dossiers during init**

In `index.html`, in the `init()` IIFE try block, change:

```js
    const waypoints = await loadWaypoints();
    if (!waypoints.length) throw new Error('no waypoints found');
    setupTour(waypoints);
```

to (load dossiers before `setupTour`, since disc creation in Task 4 reads `DOSSIERS`):

```js
    const [waypoints] = await Promise.all([loadWaypoints(), loadDossiers()]);
    if (!waypoints.length) throw new Error('no waypoints found');
    setupTour(waypoints);
```

- [ ] **Step 5: Pause the camera while the card is open**

In `index.html`, in `frame()`, change the guard:

```js
  if (ready && segs.length > 0) {
```

to:

```js
  if (ready && segs.length > 0 && !paused) {
```

(`renderer.render(...)` still runs every frame, so the scene stays visible and the card overlays it; the camera simply holds its pose while `paused`.)

- [ ] **Step 6: Verify open/close + pause**

Serve the page (`python3 -m http.server 8000`), open `http://localhost:8000/`, let it load, then in the browser devtools console run:
```js
openDossier('artwork-1')
```
Expected: the glass card appears centered with Water Lilies' title/artist, a hook line, story, palette swatches, and (if present) symbolism/hidden-details/glossary/More sections; the page no longer scrolls. Click ✕ (or press Esc, or click the dark backdrop) → card closes and scrolling/tour works again. Try `openDossier('artwork-9')` to confirm a second dossier renders. Stop the server.

- [ ] **Step 7: Commit**

```bash
cd /Users/vincentfeng/Documents/artlen-landing
git add index.html
git commit -m "Add ArtLens dossier glass card, data load, and tour pause

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

### Task 4: In-scene lens disc button + raycast

**Files:**
- Modify: `index.html` — `mountArtwork()` (add disc), `frame()` (pulse), and add a click raycast handler.

**Interfaces:**
- Consumes: `openDossier(id)` and `DOSSIERS` (Task 3); `mountArtwork(artPos, camPos, meta)`, `group`, `img`, the texture-load callback, the `_ray` raycaster, `clock`, `camera`, `renderer`, `ready` (existing).
- Produces: a glowing lens disc per painting (only when a dossier exists for it); clicking/tapping a disc opens that painting's dossier.

- [ ] **Step 1: Add a module-scope clickable list + lens texture helper**

In `index.html`, near the other top-level declarations (e.g. just after `const texLoader = new THREE.TextureLoader();`), add:

```js
// ---------- Lens disc buttons (open the ArtLens dossier) ----------
const clickable = [];          // disc meshes, raycast on click
let pulseT = 0;                // drives the subtle "interactive" pulse

function makeLensTexture() {
  const s = 256, cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const x = cv.getContext('2d'), c = s / 2;
  x.clearRect(0, 0, s, s);
  const g = x.createRadialGradient(c, c, 4, c, c, c);
  g.addColorStop(0, 'rgba(243,239,231,0.95)');
  g.addColorStop(0.55, 'rgba(243,239,231,0.20)');
  g.addColorStop(1, 'rgba(243,239,231,0)');
  x.fillStyle = g; x.beginPath(); x.arc(c, c, c, 0, Math.PI * 2); x.fill();
  // aperture rings
  x.strokeStyle = 'rgba(243,239,231,0.9)'; x.lineWidth = 8;
  x.beginPath(); x.arc(c, c, c * 0.62, 0, Math.PI * 2); x.stroke();
  x.lineWidth = 6; x.strokeStyle = 'rgba(243,239,231,0.7)';
  x.beginPath(); x.arc(c, c, c * 0.30, 0, Math.PI * 2); x.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const LENS_TEX = makeLensTexture();
```

- [ ] **Step 2: Create the disc in `mountArtwork` (only when a dossier exists)**

In `index.html`, in `mountArtwork`, just after `scene.add(group);` (line ~257), add:

```js
  // Lens "info" disc beside the painting — only if we have a baked dossier for it.
  let disc = null;
  if (meta.id && DOSSIERS[meta.id]) {
    disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.12, 48),
      new THREE.MeshBasicMaterial({ map: LENS_TEX, transparent: true, toneMapped: false,
        depthWrite: false, side: THREE.DoubleSide })
    );
    disc.position.set(IMG_HEIGHT * 0.5, 0, 0.03);   // tentative; x refined once width is known
    disc.userData.artworkId = meta.id;
    disc.visible = false;
    group.add(disc);
    clickable.push(disc);
  }
```

This requires each artwork to know its own id. In `setupTour`, where artworks are mounted (line ~365):

```js
  tour.forEach((w, i) => { if (ARTWORKS[w.id]) mountArtwork(P[i], camPos[i], ARTWORKS[w.id]); });
```

change to pass the id through:

```js
  tour.forEach((w, i) => { if (ARTWORKS[w.id]) mountArtwork(P[i], camPos[i], { ...ARTWORKS[w.id], id: w.id }); });
```

- [ ] **Step 3: Position + reveal the disc once the painting width is known**

In `index.html`, in `mountArtwork`'s `texLoader.load` success callback, after `img.visible = true;`, add:

```js
      if (disc) { disc.position.x = w / 2 + 0.20; disc.visible = true; }   // just past the right edge, mid-height
```

- [ ] **Step 4: Pulse the discs in `frame()`**

In `index.html`, in `frame()`, just after `const dt = Math.min(clock.getDelta(), 0.1);`, add:

```js
  pulseT += dt;
  if (clickable.length) {
    const a = 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(pulseT * 3));
    for (const d of clickable) d.material.opacity = a;
  }
```

- [ ] **Step 5: Raycast on click/tap → open the dossier**

In `index.html`, after `renderer.setAnimationLoop(frame);` (line ~493), add:

```js
// ---------- Click a lens disc to open its dossier ----------
const _clickNDC = new THREE.Vector2();
renderer.domElement.addEventListener('click', (e) => {
  if (!ready || !clickable.length) return;
  const r = renderer.domElement.getBoundingClientRect();
  _clickNDC.x = ((e.clientX - r.left) / r.width) * 2 - 1;
  _clickNDC.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  _ray.setFromCamera(_clickNDC, camera);
  _ray.far = Infinity;
  const hit = _ray.intersectObjects(clickable, false)[0];
  if (hit) openDossier(hit.object.userData.artworkId);
});
```

(Note: `_ray.far` is set to a small value by `placeTitleOnWall`; resetting it to `Infinity` here ensures disc hits register regardless of distance. `click` fires for mouse and touch tap, so no separate touch handling is needed.)

- [ ] **Step 6: Verify the button end-to-end**

Serve (`python3 -m http.server 8000`), open `http://localhost:8000/`, let it load. Expected: a softly pulsing lens disc sits just to the right of each painting. Scroll to a painting and **click its disc** → the correct dossier card opens and the tour pauses. Close it → tour resumes. Click a different painting's disc → its dossier opens. In a mobile-emulation viewport (devtools device toolbar), **tap** a disc → card opens. Temporarily rename `artwork-dossiers.json` (e.g. `mv artwork-dossiers.json _hidden.json`), reload → no discs appear and the page works as before; then restore it (`mv _hidden.json artwork-dossiers.json`). Stop the server.

- [ ] **Step 7: Commit**

```bash
cd /Users/vincentfeng/Documents/artlen-landing
git add index.html
git commit -m "Add in-scene lens disc buttons that open ArtLens dossiers

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Self-Review

**1. Spec coverage:**
- Remove black border → Task 2. ✓
- Pre-bake dossiers via ArtLens `runScan`, panorama off, Gemini, keyed artwork-1..9 → Task 1. ✓
- Lens disc button, parented to group, positioned past right edge in load callback, pulse, raycast click/tap → Task 4. ✓
- Glass card with full layered dossier (header/hook/story/made/palette/symbolism/hidden/glossary/more/see-also) → Task 3 `renderDossier`. ✓
- Opening pauses tour + scroll lock; close via ✕/Esc/backdrop; resume without jump → Task 3 (`paused`, `body.overflow`, `frame()` guard). ✓
- Graceful degradation when JSON missing → Task 3 `loadDossiers` catch + Task 4 disc guard (`DOSSIERS[meta.id]`); verified in Task 4 Step 6. ✓
- No new landing-page deps; no artlens changes; not committing artlens → respected (bake reuses artlens' own vite/sharp; only `tools/` + JSON committed). ✓

**2. Placeholder scan:** No TBD/TODO/"handle errors"/"similar to Task N"; every code step shows complete code. ✓

**3. Type consistency:** `openDossier(id)`/`closeDossier()`/`DOSSIERS`/`paused` defined in Task 3 and consumed in Task 4 with matching names. Disc carries `userData.artworkId`; the click handler reads `hit.object.userData.artworkId`. `mountArtwork` receives `meta.id` (added in Task 4 Step 2's `setupTour` change) and the disc guard uses `meta.id`. Dossier field names in `renderDossier` match `artlens/shared/types.ts` (`palette_hex`, `palette_notes`, `symbolism[].detail/meaning`, `glossary[].term/definition`, `similar_works[].title/artist`, `hidden_details`, `why_made`, `scale_note`, `artist_life`). ✓

Note: Task 4 Step 2 edits the same `setupTour` mount line and the same `mountArtwork` region as Task 2; apply tasks in order (2 → 3 → 4) so edits compose cleanly.
