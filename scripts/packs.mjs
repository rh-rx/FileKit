// Build deterministic, content-addressed resources. No model is ever fetched by vite itself.
import { readFile, writeFile, mkdir, mkdtemp, readdir, copyFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { zipSync } from 'fflate'
import { build } from 'esbuild'
import { compactVoice, voiceVersion } from './compact-voice.mjs'

const upstream = {
  asr: [
    'sherpa-onnx-wasm-2.0.4-vad-asr-sense-voice-int8-silero-vad',
    '839728551f3f3abbe05fba8e8e47e17756648298c9ac5fb59cf0f1e740ebd37b',
  ],
  tts: [
    'sherpa-onnx-wasm-simd-2.0.4-matcha-icefall-zh-en',
    '115a58fe6038a97f8d0c6200ce345c9577a574514bd8b6f173acf5f40d595c5b',
  ],
}
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const base = 'src/core/packs/'
const path = 'public/packs/'
const chunkSize = 8 * 1024 * 1024
await mkdir(path, { recursive: true })
async function put(name, entries) {
  let size = 0
  const parts = [],
    data = []
  for (const [key, contents] of Object.entries(entries)) {
    const bytes = await contents
    const gzip = !['eng', 'chi_sim', 'resources'].includes(key)
    const compressed = gzip ? gzipSync(bytes, { level: 6 }) : bytes
    parts.push({ key, offset: size, length: compressed.length, size: bytes.length, gzip })
    size += compressed.length
    data.push(compressed)
  }
  const joined = Buffer.concat(data)
  const chunks = []
  for (let i = 0; i < size; i += chunkSize) {
    const block = joined.subarray(i, i + chunkSize)
    const sha = hash(block)
    await writeFile(path + sha + '.bin', block)
    chunks.push({ sha, length: block.length })
  }
  const manifest = {
    name,
    size,
    version: name === 'ocr' ? '7.0.0' : name === 'tts' ? voiceVersion : '2.0.4',
    parts,
    chunks,
  }
  const source = JSON.stringify(manifest, null, 2) + '\n'
  const file = base + name + '.json'
  if (!existsSync(file) || (await readFile(file, 'utf8')) !== source) await writeFile(file, source)
  console.log(name + ':', size, 'bytes in', chunks.length, 'verified parts')
}
// Restore bundled models from a full release ZIP before Vite empties dist.
async function restore(name) {
  if (!existsSync(base + name + '.json')) return false
  const meta = JSON.parse(await readFile(base + name + '.json'))
  if (name === 'tts' && meta.version !== voiceVersion) return false
  for (const { sha, length } of meta.chunks) {
    const file = sha + '.bin'
    let valid = false
    for (const source of [path, 'dist/packs/']) {
      if (!existsSync(source + file)) continue
      const data = await readFile(source + file)
      if (data.length !== length || hash(data) !== sha) continue
      if (source !== path) await copyFile(source + file, path + file)
      valid = true
      break
    }
    if (!valid) return false
  }
  console.log(name + ': verified cached pack')
  return true
}
async function speech(name) {
  const [dir, digest] = upstream[name]
  const filename = dir + '.tar.bz2'
  const archive = '.models/' + filename
  await mkdir('.models', { recursive: true })
  if (!existsSync(archive)) {
    const url = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/' + filename
    console.log('Downloading ' + url)
    execFileSync(
      'curl',
      ['--proto', '=https', '--proto-redir', '=https', '-fL', '--retry', '3', '-o', archive, url],
      { stdio: 'inherit' },
    )
  }
  if (hash(await readFile(archive)) !== digest) throw Error('SHA-256 mismatch: ' + archive)
  const tmp = await mkdtemp('.models/verified-')
  try {
    execFileSync('tar', ['-xjf', archive, '-C', tmp])
    const part = (suffix) => readFile(tmp + '/' + dir + '/sherpa-onnx-' + suffix)
    const engine = 'wasm-main-' + (name === 'asr' ? 'vad-asr' : 'tts')
    const scripts = name === 'asr' ? ['online-stream', 'asr', 'vad'] : ['tts']
    const data = await part(engine + '.data')
    const entries = { data: name === 'tts' ? compactVoice(data) : data, wasm: part(engine + '.wasm') }
    for (const script of scripts) entries[script] = part(script + '.js')
    entries.main = part(engine + '.js')
    await put(name, entries)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}
async function documentPack() {
  const pkg = (file) => readFile('node_modules/' + file)
  const fonts = {}
  for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
    for (const file of (await readdir('node_modules/pdfjs-dist/' + dir)).sort()) {
      if (/\.(bcmap|ttf|pfb|wasm|js)$/i.test(file))
        fonts[file] = await pkg('pdfjs-dist/' + dir + '/' + file)
    }
  }
  const docx = await build({
    entryPoints: ['node_modules/docx/dist/index.mjs'],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    write: false,
    legalComments: 'inline',
  })
  const language = (lang) =>
    pkg('@tesseract.js-data/' + lang + '/4.0.0_best_int/' + lang + '.traineddata.gz')
  await put('ocr', {
    pdf: pkg('pdfjs-dist/build/pdf.min.mjs'),
    pdfWorker: pkg('pdfjs-dist/build/pdf.worker.min.mjs'),
    resources: zipSync(fonts, { level: 4, mtime: new Date(2026, 0, 1) }),
    docx: docx.outputFiles[0].contents,
    core: pkg('tesseract.js-core/tesseract-core-lstm.wasm.js'),
    worker: pkg('tesseract.js/dist/worker.min.js'),
    chi_sim: language('chi_sim'),
    eng: language('eng'),
  })
}
for (const id of ['asr', 'tts']) {
  if (await restore(id)) continue
  if (process.argv.includes('--speech')) await speech(id)
  else console.warn(id + ' requires npm run packs or a local .fkpack import')
}
if (!(await restore('ocr')) || process.argv.includes('--refresh-ocr')) await documentPack()
const keep = new Set()
for (const id of ['asr', 'tts', 'ocr']) {
  const meta = JSON.parse(await readFile(base + id + '.json', 'utf8'))
  for (const part of meta.chunks) keep.add(part.sha + '.bin')
}
for (const file of await readdir(path)) {
  if (/^[a-f0-9]{64}\.bin$/.test(file) && !keep.has(file)) await rm(path + file)
}
