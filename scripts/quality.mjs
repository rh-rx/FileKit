// Optional reproducible offline OCR and voice checks. Synthetic, no external requests.
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'

const folder = 'test-results/quality/'
const corpus = JSON.parse(await readFile('tests/media/quality.json', 'utf8'))
const normalize = (s) => Array.from(s.normalize('NFKC').replace(/\s+/gu, ''))
function distance(a, b) {
  let costs = Array.from({ length: b.length + 1 }, (_, n) => n)
  a.forEach((c, i) => {
    const row = [i + 1]
    b.forEach((d, j) => row.push(Math.min(row[j] + 1, costs[j + 1] + 1, costs[j] + Number(c !== d))))
    costs = row
  })
  return costs.at(-1)
}
await mkdir(folder, { recursive: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 4188, strictPort: false } })
const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/v1.3.html'
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const tab = await browser.newPage({ locale: 'zh-CN', reducedMotion: 'reduce' })
  const field = (id) => tab.getByTestId(id)
  tab.setDefaultTimeout(60000)
  const errors = []
  tab.on('pageerror', (e) => errors.push(e.message))
  tab.on('request', (request) => {
    if (
      /^https?:/.test(request.url()) &&
      (new URL(request.url()).origin !== new URL(url).origin || request.method() !== 'GET')
    )
      errors.push('Unexpected network request')
  })
  async function install(route) {
    await tab.goto(url + '#/' + route)
    await expect(tab.locator('footer')).toContainText('离线可用')
    await tab.locator('.pack-panel .primary').click()
    await expect(tab.locator('.pack-panel.installed')).toBeVisible()
  }
  async function save(path) {
    const [item] = await Promise.all([tab.waitForEvent('download'), field('download').click()])
    await item.saveAs(folder + path)
  }
  await install('tts')
  await install('ocr')
  await tab.context().setOffline(true)
  await tab.reload()
  await field('select-files').setInputFiles('tests/media/scan-quality.pdf')
  await field('run').click()
  await tab.locator('.job-banner').waitFor({ state: 'hidden', timeout: 600000 })
  await expect(field('page').locator('option')).toHaveCount(corpus.pages.length)
  const groups = {},
    pages = []
  for (const { index, kind, reference } of corpus.pages) {
    await field('page').selectOption(String(index - 1))
    const text = await field('page-text').inputValue()
    const input = normalize(reference)
    const edits = distance(input, normalize(text))
    const g = (groups[kind] ??= { pages: 0, characters: 0, edits: 0 })
    g.pages++
    g.characters += input.length
    g.edits += edits
    pages.push({ index, kind, text, reference, edits })
  }
  console.table(groups)
  await writeFile(folder + 'ocr.json', JSON.stringify({ groups, pages }, null, 2) + '\n')
  assert(
    pages.every((p) => p.text.trim()),
    'Empty page in the OCR sample. Inspect ocr.json.',
  )
  await save('scans.docx')
  const xml = strFromU8(unzipSync(await readFile(folder + 'scans.docx'))['word/document.xml'])
  assert.equal(xml.match(/w:type="page"/g)?.length, corpus.pages.length - 1)
  assert.equal(xml.match(/<w:tbl>/g)?.length, 2)
  assert(
    groups.clean.edits / groups.clean.characters <= 0.03,
    'Clean synthetic page error rate exceeds 3%',
  )
  await tab.goto(url + '#/tts')
  await field('script').fill(corpus.phrases.join('\n'))
  await field('run').click()
  await expect(field('result')).toBeVisible({ timeout: 600000 })
  await save('narration.mp3')
  const probe = spawnSync(
    'ffmpeg',
    [
      '-nostdin',
      '-hide_banner',
      '-xerror',
      '-i',
      folder + 'narration.mp3',
      '-af',
      'silencedetect=noise=-42dB:d=0.19',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  )
  if (probe.error?.code === 'ENOENT')
    console.warn('Install FFmpeg to independently check the saved voice.')
  else {
    assert.equal(probe.status, 0, probe.stderr)
    const count = (probe.stderr.match(/silence_end:/g)?.length ?? 0) + 1
    console.log(
      'Estimated speech regions',
      count,
      'for',
      corpus.phrases.length,
      'phrases. Review the MP3 for actual words.',
    )
    assert.match(probe.stderr, /Audio: mp3.*16000 Hz, mono/i)
    await writeFile(folder + 'audio-check.txt', probe.stderr)
  }
  assert.deepEqual(errors, [])
  console.log('Verified offline results in ' + folder)
} finally {
  await browser?.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
}
