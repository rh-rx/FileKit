import { createHash } from 'node:crypto'
import { mkdir, open, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
export async function exportPack(id) {
  const manifest = JSON.parse(await readFile('src/core/packs/' + id + '.json'))
  await mkdir('release', { recursive: true })
  const name = 'FileKit-' + id.toUpperCase() + '.fkpack'
  const handle = await open('release/' + name, 'w')
  const digest = createHash('sha256')
  try {
    for (const { sha, length } of manifest.chunks) {
      const rel = 'packs/' + sha + '.bin'
      const bytes = await readFile((existsSync('dist/' + rel) ? 'dist/' : 'public/') + rel)
      if (bytes.length !== length || createHash('sha256').update(bytes).digest('hex') !== sha)
        throw Error('Corrupt pack: ' + rel)
      digest.update(bytes)
      await handle.writeFile(bytes)
    }
    if ((await handle.stat()).size !== manifest.size) throw Error('Failed to assemble ' + id)
  } finally {
    await handle.close()
  }
  return digest.digest('hex') + '  ' + name
}
if (process.argv.includes('--all'))
  for (const name of ['asr', 'tts', 'ocr']) console.log(await exportPack(name))
