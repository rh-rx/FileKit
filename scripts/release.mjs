// Assemble and round-trip each archive. The full release works without Git or npm.
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { zipSync, unzipSync } from 'fflate'
import { exportPack } from './export-packs.mjs'
import { manual } from './manual.mjs'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const prefix = 'FileKit-v' + version
const fixedTime = new Date(2026, 0, 1)
const files = [
  '.gitignore',
  '.gitattributes',
  '.prettierrc.json',
  'README.md',
  'README.en.md',
  'package.json',
  'package-lock.json',
  'index.html',
  'playwright.config.ts',
  'tsconfig.json',
  'vite.config.ts',
  'Start-FileKit.cmd',
  'Start-FileKit.command',
]
async function walk(folder) {
  for (const dirent of await readdir(folder, { withFileTypes: true })) {
    const name = folder + '/' + dirent.name
    if (dirent.name.startsWith('.') || dirent.isSymbolicLink()) continue
    if (dirent.isDirectory()) await walk(name)
    else if (
      /\.(vue|ts|m?js|css|html|png|svg|webmanifest|txt|md|json|mp4|webm|mov|wav|pdf|bin|mp3|gif)$/.test(
        name,
      )
    )
      files.push(name)
  }
}
for (const dir of ['src', 'scripts', 'docs', 'licenses', 'tests', 'dist']) await walk(dir)
const full = Object.create(null),
  source = Object.create(null),
  web = Object.create(null)
for (const file of files.sort()) {
  const bytes = await readFile(file)
  full['FileKit/' + file] = bytes
  if (!file.startsWith('dist/')) source['FileKit/' + file] = bytes
  else if (!/^dist\/FileKit(-Video)?\.html$/.test(file)) web[file.slice(5)] = bytes
}
for (const name of [
  'index.html',
  'v1.3.html',
  'sw.js',
  'manifest.webmanifest',
  'THIRD_PARTY_NOTICES.txt',
  'FileKit.html',
  'FileKit-Video.html',
]) {
  if (!full['FileKit/dist/' + name]?.length)
    throw Error('Incomplete build, run npm run build:full before packaging: ' + name)
}
const guide = await manual({ version })
for (const [, target] of guide.matchAll(/(?:href|src)="([^"#]+)"/g)) {
  if (!full['FileKit/' + target]?.length) throw Error('Missing guide target: ' + target)
}
full['FileKit/FileKit-Guide.html'] = Buffer.from(guide)
if (!web['index.html'].equals(web['v1.3.html'])) throw Error('Mismatched release entry points')
function bundle(data) {
  const entries = Object.create(null)
  for (const [name, bytes] of Object.entries(data)) {
    const options = { level: /\.(bin|png|pdf|mp4|mov|webm|mp3|gif)$/.test(name) ? 0 : 6 }
    if (name.endsWith('.command')) Object.assign(options, { os: 3, attrs: 0o100755 << 16 })
    entries[name] = [bytes, options]
  }
  const zipped = zipSync(entries, { mtime: fixedTime })
  const restored = unzipSync(zipped)
  for (const [name, original] of Object.entries(data)) {
    if (!original.equals(restored[name])) throw new Error('ZIP verification failed: ' + name)
  }
  return zipped
}
await mkdir('release', { recursive: true })
const sums = []
async function save(name, data) {
  await writeFile('release/' + name, data)
  sums.push(createHash('sha256').update(data).digest('hex') + '  ' + name)
  console.log('release/' + name, data.length + ' bytes')
}
for (const id of ['asr', 'tts', 'ocr']) sums.push(await exportPack(id))
await save(prefix + '.zip', bundle(full))
await save(prefix + '-source.zip', bundle(source))
await save(prefix + '-web.zip', bundle(web))
for (const name of ['FileKit.html', 'FileKit-Video.html', 'THIRD_PARTY_NOTICES.txt'])
  await save(name, full['FileKit/dist/' + name])
await writeFile('release/SHA256SUMS.txt', sums.join('\n') + '\n')
