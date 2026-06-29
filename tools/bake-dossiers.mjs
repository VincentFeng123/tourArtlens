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
  // Use the ESM entry (dist/node/index.js) directly — require.resolve returns the
  // CJS entry (index.cjs) whose named exports are wrapped under .default when
  // dynamically imported as ESM.
  const viteDir = path.dirname(require.resolve('vite/package.json', { paths: [ARTLENS] }))
  const vitePkg = JSON.parse(fs.readFileSync(path.join(viteDir, 'package.json'), 'utf8'))
  const viteImport = vitePkg.exports?.['.']?.import
  const viteEsmSubpath = (typeof viteImport === 'string' ? viteImport : viteImport?.default) ?? 'dist/node/index.js'
  const viteEsmPath = path.join(viteDir, viteEsmSubpath)
  const { createServer } = await import(pathToFileURL(viteEsmPath).href)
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
      console.error('FAILED:', e)
    }
  }

  await server.close()
  fs.writeFileSync(path.join(ROOT, 'artwork-dossiers.json'), JSON.stringify(out, null, 2) + '\n')
  console.log(`\nWrote artwork-dossiers.json with ${Object.keys(out).length}/9 dossiers.`)
  if (Object.keys(out).length < 9) {
    console.error(`Only ${Object.keys(out).length}/9 succeeded — re-run to retry failures.`)
    process.exit(1)
  }
}

main().catch((e) => { console.error(e); process.exit(1) })
