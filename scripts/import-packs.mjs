// Import a release .fkpack for local development without fetching an upstream model.
// This script needs only Node.js. It writes content-addressed chunks, never source manifests.
import { createHash } from 'node:crypto'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = resolve(root, 'public/packs')
const files = process.argv.slice(2)
const manifests = await Promise.all(
  ['asr', 'tts', 'ocr'].map(async (name) =>
    JSON.parse(await readFile(resolve(root, 'src/core/packs', name + '.json'), 'utf8')),
  ),
)
if (files.length === 0) {
  console.error(
    'Usage: npm run packs:import -- /path/FileKit-ASR.fkpack [/path/FileKit-TTS.fkpack ...]',
  )
  process.exitCode = 1
}
for (const file of files) {
  try {
    const info = await stat(file)
    const manifest = manifests.find((entry) => info.isFile() && entry.size === info.size)
    if (!manifest || !file.toLowerCase().endsWith('.fkpack'))
      throw new Error('Expected a complete .fkpack for this FileKit version.')
    const bytes = await readFile(file)
    const parts = []
    let offset = 0
    for (const { length, sha } of manifest.chunks) {
      const part = bytes.subarray(offset, offset + length)
      if (part.length !== length || createHash('sha256').update(part).digest('hex') !== sha)
        throw new Error('SHA-256 mismatch. Download the matching pack again.')
      parts.push([sha, part])
      offset += length
    }
    if (offset !== bytes.length) throw new Error('Unexpected pack size.')
    // Check the entire package before writing any part of it.
    await mkdir(output, { recursive: true })
    for (const [sha, part] of parts) await writeFile(resolve(output, sha + '.bin'), part)
    console.log(manifest.name.toUpperCase() + ' verified: ' + parts.length + ' parts in public/packs/')
  } catch (error) {
    console.error(basename(file) + ': ' + error.message)
    process.exitCode = 1
  }
}
