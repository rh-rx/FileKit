// Post-process Vite's single JS entry into a standalone browser app and an offline PWA.
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { build } from 'esbuild'
import { Resvg } from '@resvg/resvg-js'

const load = (path) => readFile(path, 'utf8')
const read = (file) => load('dist/' + file)
const put = (name, content) => writeFile('dist/' + name, content)
const packages = [
  '@fontsource-variable/inter',
  '@lucide/vue',
  'vue',
  '@vue/shared',
  '@vue/runtime-dom',
  '@vue/runtime-core',
  '@vue/reactivity',
  'diff',
  'fflate',
  'pdf-lib',
  '@pdf-lib/upng',
  '@pdf-lib/standard-fonts',
  'pako',
  'tslib',
  'mediabunny',
  '@mediabunny/mp3-encoder',
  '@mediabunny/aac-encoder',
  'gifenc',
  'pdfjs-dist',
  'tesseract.js',
  'tesseract.js-core',
  'docx',
  'nanoid',
  'bmp-js',
  'wasm-feature-detect',
  'zlibjs',
  'regenerator-runtime',
]
const notes = await Promise.all(
  packages.map(async (pkg) => {
    const path = 'node_modules/' + pkg + '/'
    const meta = JSON.parse(await load(path + 'package.json'))
    const licenses = (await readdir(path)).filter((f) =>
      /^(license|copyrightnotice)(\.(txt|md))?$/i.test(f),
    )
    if (!licenses.length) throw new Error('No license for ' + pkg)
    return (
      (pkg === 'mediabunny'
        ? 'MPL-2.0 · Unmodified source available at https://registry.npmjs.org/mediabunny/-/mediabunny-' +
          meta.version +
          '.tgz (src/ included)\n'
        : '') +
      pkg +
      ' ' +
      meta.version +
      '\n' +
      (await Promise.all(licenses.map((file) => load(path + file)))).join('\n')
    )
  }),
)
for (const folder of [
  'licenses',
  'node_modules/@mediabunny/mp3-encoder/licenses/lame',
  'node_modules/@mediabunny/aac-encoder/licenses/ffmpeg',
  'node_modules/pdfjs-dist/standard_fonts',
  'node_modules/pdfjs-dist/cmaps',
  'node_modules/pdfjs-dist/wasm',
]) {
  for (const name of (await readdir(folder)).sort()) {
    if (folder !== 'licenses' && !/^(license|copying)/i.test(name)) continue
    notes.push(folder + '/' + name + '\n' + (await load(folder + '/' + name)))
  }
}
for (const p of ['@mediabunny/mp3-encoder', '@mediabunny/aac-encoder'])
  notes.push(await load('node_modules/' + p + '/README.md'))
notes.push(await load('node_modules/is-url/LICENSE-MIT'))
notes.push('idb-keyval\n' + (await load('node_modules/idb-keyval/LICENCE')))
const notices = notes.join('\n\n==============================\n\n')
await put('THIRD_PARTY_NOTICES.txt', notices)
// Keep the demuxer off the main thread and out of the lightweight HTML file.
// Both editions use the same self-contained worker and no third-party CDN.
const workerBuild = await build({
  entryPoints: ['src/core/video/video.worker.ts'],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  legalComments: 'inline',
  banner: { js: '/* Mediabunny · MPL-2.0. Source and license: ../THIRD_PARTY_NOTICES.txt */' },
})
const studioBuild = await build({
  entryPoints: ['src/core/studio/studio.worker.ts'],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
  define: { 'import.meta.env': '{"DEV":false}' },
  banner: { js: '/* Mediabunny · MPL-2.0 | FFmpeg & LAME · LGPL. See THIRD_PARTY_NOTICES.txt */' },
})
const studio = Buffer.from(studioBuild.outputFiles[0].contents)
const speech = await readFile('docs/sample-speech.wav'),
  scan = await readFile('docs/sample-scan.pdf')
const documentPack = JSON.parse(await load('src/core/packs/ocr.json'))
const ocr = Buffer.concat(
  await Promise.all(documentPack.chunks.map((c) => readFile('dist/packs/' + c.sha + '.bin'))),
)
const video = Buffer.from(workerBuild.outputFiles[0].contents)
const sample = await readFile('docs/sample-video.mp4')
async function asset(name, data, extension) {
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 14)
  const path = 'assets/' + name + '-' + hash + '.' + extension
  await put(path, data)
  return path
}
const workerName = await asset('video', video, 'js')
const sampleName = await asset('sample', sample, 'mp4')
const studioName = await asset('studio', studio, 'js')
const speechName = await asset('speech', speech, 'wav')
const scanName = await asset('scan', scan, 'pdf')
const html = await read('index.html')
const entry = html.match(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/)
const style = html.match(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/)
const icon = html.match(/<link rel="icon" href="\.\/([^"]+)"[^>]*>/)
if (!entry || !style || !icon) throw new Error('Unexpected Vite output: check HTML assets')
const js = await read(entry[1])
const css = await read(style[1])
const logo = await read(icon[1])
if (/import\.meta\.url/.test(js) || /url\(["']?\.\//.test(css))
  throw new Error('Found an external resource in the portable build')
const csp =
  "default-src 'none'; media-src blob:; img-src 'self' data: blob:; font-src data:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob: data:; manifest-src 'self'; base-uri 'none'; form-action 'none';"
const policy = (value) => '<meta http-equiv="Content-Security-Policy" content="' + value + '">'
const base = html.replace(
  icon[0],
  () =>
    '<link rel="icon" href="data:image/svg+xml;base64,' + Buffer.from(logo).toString('base64') + '">',
)
const offline = base
  .replace('<title>', '<meta name="filekit-portable" content="1"><title>')
  .replace(
    '<head>',
    '<head>\n    ' +
      policy(csp + " script-src 'unsafe-inline' blob: 'wasm-unsafe-eval'; connect-src 'none'"),
  )
  .replace(
    entry[0],
    () => '<script type="module">' + js.replaceAll(/<\/script/gi, '<\\/script') + '</script>',
  )
  .replace(style[0], () => '<style>' + css + '</style>')
  .replace(
    '</body>',
    () =>
      '<template id="third-party-notices">' +
      notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
      '</template>\n</body>',
  )
const light = offline.replace('<title>', '<meta name="filekit-lite" content="1"><title>')
await put('FileKit.html', light)
const embed = (key, bytes) =>
  '<script type="application/octet-stream" id="filekit-' +
  key +
  '">' +
  bytes.toString('base64') +
  '</script>'
const full = offline.replace(
  '</body>',
  () =>
    embed('video', video) +
    embed('sample', sample) +
    embed('studio', studio) +
    embed('scan', scan) +
    embed('speech', speech) +
    embed('ocr', ocr) +
    '</body>',
)
await put('FileKit-Video.html', full)
const site = base.replace(
  '<head>',
  '<head>\n    ' +
    policy(csp + " script-src 'self' blob: 'wasm-unsafe-eval'; connect-src 'self'") +
    '<meta name="filekit-studio" content="./' +
    studioName +
    '"><meta name="filekit-scan" content="./' +
    scanName +
    '"><meta name="filekit-speech" content="./' +
    speechName +
    '">' +
    '<meta name="filekit-video" content="./' +
    workerName +
    '">' +
    '<meta name="filekit-sample" content="./' +
    sampleName +
    '">' +
    '\n    <link rel="manifest" href="./manifest.webmanifest">',
)
await put('index.html', site)
// Version-specific route bypasses a previous cache-first index on the first opening.
await put('v1.1.html', site)
await put('v1.2.html', site)
await put('v1.3.html', site)
const icons = [192, 512].map((width) => ({
  src: 'filekit-' + width + '.png',
  sizes: width + 'x' + width,
  type: 'image/png',
}))
for (const icon of icons) {
  const image = new Resvg(logo, { fitTo: { mode: 'width', value: parseInt(icon.sizes) } })
  await put(icon.src, image.render().asPng())
}
const manifest = JSON.stringify(
  {
    name: 'FileKit · 本地文件工具箱',
    short_name: 'FileKit',
    lang: 'zh-CN',
    display: 'standalone',
    theme_color: '#009873',
    background_color: '#f7f9fb',
    start_url: './',
    scope: './',
    icons,
  },
  null,
  2,
)
await put('manifest.webmanifest', manifest)
const assets = [
  'index.html',
  entry[1],
  style[1],
  'v1.1.html',
  'v1.2.html',
  'v1.3.html',
  studioName,
  scanName,
  speechName,
  workerName,
  sampleName,
  'manifest.webmanifest',
  ...icons.map((i) => i.src),
]
const template = await load('scripts/sw.js')
const revision = createHash('sha256')
  .update(site + manifest + template)
  .digest('hex')
  .slice(0, 16)
await put(
  'sw.js',
  template.replace('__VERSION__', revision).replace("'__ASSETS__'", JSON.stringify(assets)),
)
console.log(
  'FileKit-Video.html: ' +
    Math.ceil(Buffer.byteLength(full) / 1024) +
    ' KiB, FileKit.html: ' +
    Math.ceil(Buffer.byteLength(light) / 1024) +
    ' KiB, offline cache: ' +
    revision,
)
