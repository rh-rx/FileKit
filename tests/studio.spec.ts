import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { unzipSync, strFromU8 } from 'fflate'
import { PDFDocument } from 'pdf-lib'
import { Input, BlobSource, ALL_FORMATS, EncodedPacketSink } from 'mediabunny'
import { canProbe } from './media-check'
import type { PackId } from '../src/core/packs'
const manifests = Object.fromEntries(
  ['asr', 'tts', 'ocr'].map((id) => [
    id,
    JSON.parse(readFileSync('src/core/packs/' + id + '.json', 'utf8')),
  ]),
) as Record<PackId, { chunks: { sha: string; length: number }[] }>

const start = (p: Page) => p.getByTestId('run')
const picker = (p: Page) => p.getByTestId('select-files')
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const installed = (p: Page, id: PackId) => p.locator('[data-pack="' + id + '"].installed').first()
const release = (id: PackId) =>
  manifests[id].chunks.every((part) => existsSync('dist/packs/' + part.sha + '.bin'))
const sample = 'docs/sample-video.mp4'
test.setTimeout(100000)
async function load(p: Page, id: string) {
  await p.goto('/v1.3.html#/' + id)
  await expect(p.locator('footer')).toContainText('离线可用', { timeout: 15000 })
  await expect(p.locator('.studio')).toBeVisible()
}
async function install(p: Page, id: PackId) {
  const panel = p.locator('[data-pack="' + id + '"]').first()
  await panel.locator('.primary').click()
  await expect(installed(p, id)).toBeVisible({ timeout: 45000 })
}
async function run(p: Page) {
  await expect(start(p)).toBeEnabled({ timeout: 10000 })
  await start(p).click()
  await expect(p.getByTestId('result')).toBeVisible({ timeout: 45000 })
}
async function save(p: Page, key = 'download') {
  const [d] = await Promise.all([p.waitForEvent('download'), p.getByTestId(key).click()])
  const path = await d.path()
  return { path, bytes: await readFile(path), name: d.suggestedFilename() }
}
function decode(path: string) {
  if (canProbe)
    execFileSync('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-xerror',
      '-threads',
      '1',
      '-i',
      path,
      '-map',
      '0',
      '-f',
      'null',
      '-',
    ])
}
async function read(bytes: Buffer) {
  const src = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(new Blob([new Uint8Array(bytes)])),
  })
  try {
    const a = await src.getAudioTracks(),
      v = await src.getVideoTracks()
    const first = a[0] ? await new EncodedPacketSink(a[0]).getFirstPacket() : null
    return {
      seconds: await src.computeDuration(),
      codec: v[0] ? await v[0].getCodec() : null,
      width: v[0] ? await v[0].getDisplayWidth() : null,
      rotation: v[0] ? await v[0].getRotation() : null,
      tracks: a.length,
      audio: a[0] ? await a[0].getCodec() : null,
      first: first?.data,
      rate: a[0] ? await a[0].getSampleRate() : 0,
    }
  } finally {
    src.dispose()
  }
}
function watchPrivacy(p: Page) {
  const leaks: string[] = []
  p.on('request', (r) => {
    if (!/^https?:/.test(r.url())) return
    const u = new URL(r.url())
    if (
      u.hostname !== '127.0.0.1' ||
      u.search ||
      r.postData() ||
      r.method() !== 'GET' ||
      !/^\/(assets\/|packs\/|v1.3.html|sw.js|filekit-|manifest.webmanifest|index.html)/.test(u.pathname)
    )
      leaks.push(u.pathname)
  })
  p.on('pageerror', (err) => leaks.push(err.message))
  p.on('console', (m) => {
    if (/content security policy/i.test(m.text())) leaks.push(m.text().slice(0, 120))
  })
  return leaks
}
test('video size checks actual downloads at the original-byte boundary, with and without sound', async ({
  page,
}) => {
  await load(page, 'video-compress')
  const leaks = watchPrivacy(page)
  const original = await readFile(sample)
  await picker(page).setInputFiles(sample)
  await page.getByLabel('计量单位').selectOption('B')
  await page.locator('#target-bytes').fill(String(original.length))
  await run(page)
  await expect(page.getByTestId('result')).toContainText('原件已符合要求')
  expect((await save(page)).bytes.equals(original)).toBe(true)
  await page.locator('#target-bytes').fill('1')
  await expect(start(page)).toBeDisabled()
  await expect(page.getByTestId('download')).toHaveCount(0)
  await page.locator('#target-bytes').fill('270000')
  await page.getByTestId('trial').click()
  await expect(page.getByTestId('estimate')).toContainText('估算约', { timeout: 15000 })
  await run(page)
  const out = await save(page)
  expect(out.bytes.length).toBeLessThanOrEqual(270000)
  expect(await read(out.bytes)).toMatchObject({ codec: 'avc', width: 640, audio: 'aac', tracks: 1 })
  decode(out.path)
  await page.getByLabel('移除全部音轨').check()
  await expect(page.getByTestId('download')).toHaveCount(0)
  await run(page)
  expect(await read((await save(page)).bytes)).toMatchObject({ codec: 'avc', tracks: 0 })
  expect(leaks).toEqual([])
})
test('GIF emits 30 ordered frames for [1,4), at 320px, with looping and no soundtrack', async ({
  page,
}) => {
  await load(page, 'gif')
  await page.context().setOffline(true)
  await page.locator('.v-example-copy button').click()
  await page.getByTestId('end').fill('4')
  await page.getByTestId('start').fill('1')
  await run(page)
  const out = await save(page)
  expect(out.bytes.subarray(0, 6).toString()).toBe('GIF89a')
  expect(out.bytes.readUInt16LE(6)).toBe(320)
  expect(out.bytes.readUInt16LE(8)).toBe(180)
  expect(out.bytes.includes(Buffer.from('NETSCAPE2.0'))).toBe(true)
  if (canProbe) {
    const probes = JSON.parse(
      execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', out.path], {
        encoding: 'utf8',
      }),
    )
    expect(probes.streams).toHaveLength(1)
    expect(probes.streams[0]).toMatchObject({
      nb_frames: '30',
      codec_name: 'gif',
      duration: '3.000000',
    })
    decode(out.path)
  }
  await page.getByTestId('start').fill('5')
  await expect(start(page)).toBeDisabled()
})
test('audio extraction supports the second track, real M4A, MP3 and WAV', async ({ page }) => {
  await load(page, 'extract')
  await picker(page).setInputFiles('tests/media/portrait.mov')
  await expect(start(page)).toBeDisabled()
  await page.getByTestId('track').selectOption('2')
  for (const [format, codec] of [
    ['M4A', 'aac'],
    ['MP3', 'mp3'],
    ['WAV', 'pcm-s16'],
  ]) {
    await button(page, format).click()
    await run(page)
    const out = await save(page)
    expect(out.name.toLowerCase().endsWith('.' + format.toLowerCase())).toBe(true)
    expect(await read(out.bytes)).toMatchObject({ codec: null, tracks: 1, audio: codec })
    if (format === 'M4A') await expect(page.getByTestId('result')).toContainText('原轨逐包一致')
    decode(out.path)
  }
  await button(page, '清空').click()
  await button(page, '确认清空').click()
  await picker(page).setInputFiles('tests/media/black.mp4')
  await expect(page.locator('.s-warning').first()).toContainText('没有音频轨道')
  await expect(start(page)).toBeDisabled()
})
test('format conversion preserves portrait and both tracks or encodes VP9/Opus and AVC/AAC', async ({
  page,
}) => {
  for (const [input, codec, audio, tracks] of [
    ['tests/media/portrait.mov', 'avc', 'aac', 2],
    [sample, 'vp9', 'opus', 1],
    ['tests/media/sample.webm', 'avc', 'aac', 1],
  ] as const) {
    await load(page, 'video-convert')
    await picker(page).setInputFiles(input)
    await run(page)
    const downloaded = await save(page),
      media = await read(downloaded.bytes)
    expect(media).toMatchObject({ codec, audio, tracks })
    if (input.endsWith('.mov'))
      expect(media).toMatchObject({
        width: 180,
        rotation: (await read(await readFile(input))).rotation,
      })
    decode(downloaded.path)
    await button(page, '清空').click()
    await button(page, '确认清空').click()
  }
})
test('five immediate cancellations keep the source, then GIF export succeeds', async ({ page }) => {
  await load(page, 'gif')
  await picker(page).setInputFiles(sample)
  await page.getByTestId('end').fill('6')
  for (let i = 0; i < 5; i++) {
    await start(page).click()
    await page.locator('.job-banner button').click()
    await expect(start(page)).toBeEnabled()
    await expect(page.getByTestId('download')).toHaveCount(0)
  }
  await run(page)
  await expect(page.getByTestId('result')).toContainText('60 帧')
})
test('interrupted pack downloads resume at verified chunks, reject corrupt content and can be removed', async ({
  page,
}) => {
  await load(page, 'ocr')
  const chunks = manifests.ocr.chunks
  let first = 0,
    last = 0
  await page.route('**/packs/*.bin', async (route) => {
    const url = route.request().url()
    if (url.includes(chunks[0].sha)) first++
    if (url.includes(chunks[1].sha)) {
      last++
      if (last === 1) return route.abort()
      if (last === 2)
        return route.fulfill({
          contentType: 'application/octet-stream',
          body: Buffer.alloc(chunks[1].length, 7),
        })
    }
    return route.continue()
  })
  const panel = page.locator('[data-pack=ocr]')
  await panel.locator('.primary').click()
  await expect(panel).toContainText('下载中断')
  await panel.locator('.primary').click()
  await expect(panel).toContainText('校验失败')
  await install(page, 'ocr')
  expect(first).toBe(1)
  expect(last).toBe(3)
  await button(page, '设置').click()
  const manage = page.getByRole('dialog').locator('[data-pack=ocr]')
  await manage.getByText('删除', { exact: true }).click()
  await manage.getByText('确认删除', { exact: true }).click()
  await expect(manage).toContainText('安装资源包')
  await page.keyboard.press('Escape')
  await expect(panel).toContainText('安装资源包')
})
test('mixed PDF yields editable text and a real table, keeps corrections through navigation, then speaks them', async ({
  page,
}) => {
  await load(page, 'ocr')
  const leaks = watchPrivacy(page)
  await install(page, 'ocr')
  await page.context().setOffline(true)
  await page.reload()
  await page.locator('.v-example-copy button').click()
  await start(page).click()
  await expect(page.getByTestId('page-text')).toHaveValue(/Document processing test/, {
    timeout: 25000,
  })
  await expect(page.locator('.job-banner')).toHaveCount(0, { timeout: 30000 })
  await page.getByTestId('page').selectOption('1')
  await expect(page.getByTestId('page-text')).toHaveValue(/申请编号 FK-1307[\s\S]*1,280\.50/)
  await page.getByTestId('page-text').fill('编号 | 金额\nFK-1308 | 1,280.50')
  await page.getByLabel('按表格导出').check()
  const { bytes } = await save(page)
  const xml = strFromU8(unzipSync(bytes)['word/document.xml'])
  expect(xml).toContain('Document processing test')
  expect(xml).toContain('FK-1308')
  expect(xml).toContain('<w:tbl>')
  expect(xml).toContain('w:type="page"')
  expect(xml).not.toContain('FK-1307')
  await button(page, '朗读校对稿').click()
  await expect(page.getByTestId('script')).toHaveValue(/FK-1308/)
  await button(page, '返回').click()
  await page.locator('.tool-launch').filter({ hasText: '扫描 PDF 转 Word' }).click()
  await expect(page.getByTestId('page-text')).toHaveValue(/FK-1308/)
  expect(leaks).toEqual([])
})
test('empty pages require explicit confirmation before saving a partial document', async ({ page }) => {
  await load(page, 'ocr')
  await install(page, 'ocr')
  const doc = await PDFDocument.create()
  doc.addPage().drawText('FileKit test')
  doc.addPage()
  await picker(page).setInputFiles({
    name: 'example.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  })
  await page.getByLabel('识别方式').selectOption('text')
  await start(page).click()
  await expect(page.getByTestId('page-text')).toHaveValue('FileKit test')
  await expect(page.getByTestId('download')).toBeDisabled()
  await page.getByLabel(/同意跳过后导出/).check()
  expect((await save(page)).bytes.subarray(0, 2).toString()).toBe('PK')
})
test('offline transcription skips silence and exports a single corrected timeline to TXT, SRT and WebVTT', async ({
  page,
}) => {
  test.skip(!release('asr'), 'Run npm run build:full for speech tests')
  await load(page, 'transcribe')
  const leaks = watchPrivacy(page)
  await install(page, 'asr')
  await page.context().setOffline(true)
  await page.reload()
  await picker(page).setInputFiles('tests/media/quiet.wav')
  await start(page).click()
  await expect(page.getByText(/选区内未检测到清晰人声/)).toBeVisible({ timeout: 35000 })
  await expect(page.getByTestId('save-srt')).toHaveCount(0)
  await button(page, '清空').click()
  await button(page, '确认清空').click()
  await page.locator('.v-example-copy button').click()
  await start(page).click()
  const list = page.locator('.s-cue textarea')
  await expect(list).toHaveCount(2, { timeout: 40000 })
  await expect(list.last()).toHaveValue(/1280/)
  // Cue times and the end limit must both use millisecond precision.
  await expect(page.locator('.s-cue input:invalid')).toHaveCount(0)
  expect(await list.first().evaluate((field) => field.clientHeight)).toBeLessThan(160)
  await list.last().fill('修订金额 1,280 元。')
  for (const fmt of ['txt', 'srt', 'vtt']) {
    const result = (await save(page, 'save-' + fmt)).bytes.toString()
    expect(result).toContain('修订金额 1,280 元。')
    if (fmt === 'srt') expect(result).toContain('00:00:00,000 -->')
    if (fmt === 'vtt') expect(result).toContain('WEBVTT\n\n00:00:00.000 -->')
  }
  await button(page, '合并下句').click()
  await expect(list).toHaveCount(1)
  await button(page, '拆分').click()
  await button(page, '确认拆分').click()
  await expect(list).toHaveCount(2)
  await page.locator('.s-cue').last().locator('input').first().fill('0')
  await page.locator('h2').last().click()
  await expect(page.getByTestId('save-srt')).toBeDisabled()
  expect(leaks).toEqual([])
})
test('TTS preview and final MP3 are independent offline files, stale results are invalidated', async ({
  page,
}) => {
  test.skip(!release('tts'), 'Run npm run build:full for speech tests')
  await load(page, 'tts')
  const leaks = watchPrivacy(page)
  await install(page, 'tts')
  await page.context().setOffline(true)
  await page.reload()
  await expect(start(page)).toBeDisabled()
  await page.getByTestId('script').fill('请核对编号 0012。\n金额为 1,280 元。')
  await page.getByTestId('listen').click()
  await expect(page.getByTestId('result')).toContainText('试听片段', { timeout: 40000 })
  const clip = await save(page)
  await start(page).click()
  await expect(page.getByTestId('result')).toContainText('朗读成品', { timeout: 40000 })
  const full = await save(page)
  expect(full.bytes.length).toBeGreaterThan(clip.bytes.length)
  expect(await read(full.bytes)).toMatchObject({ rate: 16000, audio: 'mp3', tracks: 1 })
  decode(full.path)
  await page.getByTestId('script').fill('请核对编号 0012。\n一千元。')
  await expect(page.getByTestId('download')).toHaveCount(0)
  await expect(page.getByText('可复用 1 段音频')).toBeVisible()
  expect(leaks).toEqual([])
})
test('standalone HTML uses embedded OCR and can import offline packs from the release directory', async ({
  page,
}) => {
  await page.goto('/FileKit-Video.html#/ocr')
  await page.context().setOffline(true)
  await expect(installed(page, 'ocr')).toContainText('内置')
  await page.locator('.v-example-copy button').click()
  await start(page).click()
  await expect(page.getByTestId('download')).toBeEnabled({ timeout: 30000 })
  expect((await save(page)).bytes.length).toBeGreaterThan(5000)
  if (release('tts')) {
    await page.goto('/FileKit-Video.html#/tts')
    await page.getByTestId('folder-tts').setInputFiles('dist/packs')
    await expect(installed(page, 'tts')).toBeVisible({ timeout: 35000 })
    await page.getByTestId('script').fill('离线朗读测试。')
    await run(page)
    expect((await read((await save(page)).bytes)).audio).toBe('mp3')
  }
})

test('home can filter the seven new tools and carry the selected original audio track into transcription', async ({
  page,
}) => {
  await page.goto('/v1.3.html')
  await page.locator('.s-new').click()
  await expect(page.locator('.tool-launch')).toHaveCount(7)
  await page.locator('.tool-launch').filter({ hasText: '提取音频' }).click()
  await picker(page).setInputFiles('tests/media/portrait.mov')
  await page.getByTestId('track').selectOption('2')
  await page.getByTestId('start').fill('1.25')
  await page.getByTestId('end').fill('4.5')
  await button(page, '直接转写原始音轨').click()
  await expect(page.locator('h1')).toHaveText('音频转文本')
  await expect(page.getByTestId('track')).toHaveValue('2')
  await expect(page.getByTestId('start')).toHaveValue('1.25')
  await expect(page.getByTestId('end')).toHaveValue('4.5')
})
test('both distributions expose actual redistributable component and model notices', async ({
  page,
}) => {
  for (const entry of ['/v1.3.html', '/FileKit-Video.html']) {
    await page.goto(entry)
    await button(page, '设置').click()
    await page.locator('.manage-packs summary').click()
    await expect(page.getByRole('dialog')).toContainText('FunASR Model License')
    const [notice] = await Promise.all([
      page.waitForEvent('download'),
      button(page, '下载完整许可声明').click(),
    ])
    const text = await readFile(await notice.path(), 'utf8')
    expect(notice.suggestedFilename()).toBe('THIRD_PARTY_NOTICES.txt')
    expect(text).toContain('FileKit modification to Matcha / Vocos')
    expect(text).toContain('2.0.4-f15-shuffle1')
    expect(text).toContain('SenseVoiceSmall')
    expect(text).toContain('GNU LESSER GENERAL PUBLIC LICENSE')
  }
})
