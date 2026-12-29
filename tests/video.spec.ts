import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { mediaInput } from '../src/core/video/inspect'
import { canProbe, checkRemux, pulseOffsets } from './media-check'

const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const media = (file: string) => 'tests/media/' + file
const picker = (page: Page) => page.getByTestId('select-files')
const run = (page: Page) => page.locator('.v-run')
const from = (page: Page) => page.getByLabel('起点（秒）')
const to = (page: Page) => page.getByLabel('终点（秒）')
const confirmRange = (page: Page) => page.getByLabel('确认按实际区间导出')
const download = (page: Page) => page.locator('.v-download')
async function load(page: Page, tool = 'trim') {
  await page.goto('/v1.3.html#/' + tool)
  await expect(page.locator('footer')).toContainText('离线可用')
  await expect(page.locator('footer')).toContainText('v1.3.0')
}
async function offline(page: Page, edition = 'Video') {
  await page.context().setOffline(true)
  await page.setContent(
    await readFile('dist/FileKit' + (edition ? '-' + edition : '') + '.html', 'utf8'),
  )
  await expect(page.locator('footer')).toContainText('v1.3.0')
}
async function sample(page: Page) {
  await btn(page, '试用示例视频').click()
  await expect(run(page)).toBeEnabled()
}
async function open(page: Page, file = 'sync.mp4') {
  await picker(page).setInputFiles(media(file))
  await expect(run(page)).toBeVisible()
}
async function range(page: Page, a: number, b: number) {
  await from(page).fill(String(a))
  await to(page).fill(String(b))
}
async function save(page: Page) {
  await run(page).click()
  await expect(page.locator('.v-result')).toContainText('成品检查通过')
  const [out] = await Promise.all([page.waitForEvent('download'), download(page).click()])
  expect(await out.failure()).toBeNull()
  const path = await out.path()
  return { name: out.suggestedFilename(), path, bytes: await readFile(path) }
}
async function movie(bytes: Buffer) {
  const input = mediaInput(new Blob([new Uint8Array(bytes)]))
  try {
    const video = await input.getVideoTracks(),
      audio = await input.getAudioTracks()
    expect(video.length).toBe(1)
    return {
      duration: await video[0].computeDuration(),
      audio: audio.length,
      rotation: await video[0].getRotation(),
      width: await video[0].getDisplayWidth(),
      height: await video[0].getDisplayHeight(),
      frames: (await video[0].computePacketStats()).packetCount,
    }
  } finally {
    input.dispose()
  }
}
async function pixels(page: Page, bytes: Buffer) {
  return page.evaluate(async (source) => {
    const bitmap = await createImageBitmap(
      new Blob([Uint8Array.from(atob(source), (c) => c.charCodeAt(0))]),
    )
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const point = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data]
    return {
      width: canvas.width,
      height: canvas.height,
      top: point(70, 35),
      bottom: point(70, canvas.height - 35),
    }
  }, bytes.toString('base64'))
}
for (const mode of ['web', 'standalone'] as const) {
  test(
    mode + ' · validates a B-frame clip, requires confirmation and never returns an audio-only sliver',
    async ({ page }) => {
      const violations: string[] = []
      page.on('pageerror', (e) => violations.push(e.message))
      page.on('console', (m) => {
        if (/content security policy/i.test(m.text())) violations.push(m.text().slice(0, 100))
      })
      if (mode === 'web') {
        await load(page)
        await page.context().setOffline(true)
        await page.reload()
        await expect(page.locator('footer')).toContainText('离线可用')
      } else {
        await offline(page)
        await btn(page, '视频').click()
        await expect(page.locator('.tool-launch')).toHaveCount(7)
        await page.getByText('快速截取视频', { exact: true }).click()
      }
      await open(page)
      await expect(page.locator('.v-facts')).toContainText('H.264')
      await expect(page.locator('.v-facts')).toContainText('AAC × 1')
      await expect(page.locator('.v-stage video')).toHaveJSProperty('paused', true)
      await range(page, 1.1, 1.6)
      await expect(run(page)).toBeDisabled()
      await expect(page.locator('.v-warning')).toContainText('没有完整')
      await expect(download(page)).toHaveCount(0)
      await range(page, 1.3, 5.2)
      await expect(page.locator('.v-range')).toContainText('00:02.000 – 00:04.000')
      await expect(page.locator('.v-range')).toContainText('短 1.9 秒')
      await expect(run(page)).toBeDisabled()
      await confirmRange(page).check()
      const result = await save(page)
      expect(result.name).toBe('sync-clip-2-4.mp4')
      expect(await movie(result.bytes)).toMatchObject({ duration: 2, frames: 50, audio: 1 })
      await page.getByLabel('同时去声音').check()
      await expect(download(page)).toHaveCount(0)
      await expect(confirmRange(page)).toBeChecked()
      const muted = await save(page)
      expect(await movie(muted.bytes)).toMatchObject({ duration: 2, frames: 50, audio: 0 })
      await to(page).fill('6')
      await expect(confirmRange(page)).not.toBeChecked()
      await expect(download(page)).toHaveCount(0)
      expect(violations).toEqual([])
    },
  )
  test(
    mode + ' · removes both tracks, preserves portrait orientation and exports real PNG pixels',
    async ({ page }) => {
      if (mode === 'web') await load(page, 'mute')
      else {
        await offline(page)
        await page.getByText('视频去声音', { exact: true }).click()
      }
      await open(page, 'portrait.mov')
      await expect(page.locator('.v-facts')).toContainText('AAC × 2')
      await expect(page.locator('.v-stage video')).toHaveJSProperty('muted', true)
      const muted = await save(page)
      expect(await movie(muted.bytes)).toEqual({
        frames: 150,
        width: 180,
        height: 320,
        rotation: 270,
        duration: 6,
        audio: 0,
      })
      if (canProbe) checkRemux(media('portrait.mov'), muted.path, 0, 6, true)
      await btn(page, '截封面').click()
      await btn(page, 'PNG').click()
      await btn(page, '前进 0.1 秒').click()
      const photo = await save(page)
      expect(photo.name).toBe('portrait-frame-100ms.png')
      expect(photo.bytes.toString('ascii', 1, 4)).toBe('PNG')
      const facts = await pixels(page, photo.bytes)
      expect([facts.width, facts.height]).toEqual([180, 320])
      expect(facts.top[2]).toBeGreaterThan(facts.top[0] + 100)
      expect(facts.bottom[0]).toBeGreaterThan(facts.bottom[2] + 100)
      await btn(page, '快速截取').click()
      await range(page, 2, 4)
      const kept = await save(page)
      expect(await movie(kept.bytes)).toMatchObject({
        audio: 2,
        duration: 2,
        height: 320,
        rotation: 270,
      })
      if (canProbe) checkRemux(media('portrait.mov'), kept.path, 2, 4, false)
    },
  )
  test(
    mode + ' · ships the animated example, downloads a JPEG and passes it into image tools',
    async ({ page }) => {
      if (mode === 'web') {
        await load(page, 'cover')
        await page.context().setOffline(true)
        await page.reload()
      } else {
        await offline(page)
        await page.getByText('视频截封面', { exact: true }).click()
      }
      await sample(page)
      const time = page.getByLabel('当前时间（秒）')
      await time.fill('2.4')
      await time.press('Tab')
      await btn(page, '后退 0.1 秒').click()
      const cover = await save(page)
      expect(cover.name).toBe('Alpine-lake-frame-2300ms.jpg')
      expect(cover.bytes.subarray(0, 3)).toEqual(Buffer.from([255, 216, 255]))
      expect(await pixels(page, cover.bytes)).toMatchObject({ width: 640, height: 360 })
      await btn(page, '图片压缩').click()
      await expect(page.locator('.file-row')).toContainText(cover.name)
      await page.locator('.run-button').click()
      await expect(page.locator('.result-panel')).toContainText('处理完成')
      await btn(page, '返回').click()
      await page.getByText('视频截封面', { exact: true }).click()
      await expect(page.locator('.v-file')).toContainText('Alpine-lake.mp4')
      await expect(time).toHaveValue('2.3')
      await expect(download(page)).toHaveCount(0)
      await save(page)
      await btn(page, '调整尺寸').click()
      await expect(page.locator('.file-row')).toContainText(cover.name)
    },
  )
}
test('independent FFmpeg checks physical packet identity, bounds and sound-pulse sync after download', async ({
  page,
}) => {
  test.skip(!canProbe, 'Optional independent FFmpeg / ffprobe checks require both executables')
  await load(page)
  await open(page)
  await range(page, 1.3, 5.2)
  await confirmRange(page).check()
  const sound = await save(page)
  checkRemux(media('sync.mp4'), sound.path, 2, 4, false)
  expect(Math.max(...pulseOffsets(sound.path))).toBeLessThan(1 / 25)
  await page.getByLabel('同时去声音').check()
  const silent = await save(page)
  checkRemux(media('sync.mp4'), silent.path, 2, 4, true)
  await btn(page, '去声音').click()
  const muted = await save(page)
  checkRemux(media('sync.mp4'), muted.path, 0, 6, true)
})

test('detects a disguised video, groups a mixed selection and keeps the remaining files', async ({
  page,
}) => {
  await load(page, 'home')
  const secret = 'local-only-sample-name'
  const requests: string[] = []
  page.on('request', (r) => {
    if (!r.url().startsWith('http')) return
    const url = new URL(r.url())
    if (
      url.origin !== 'http://127.0.0.1:4173' ||
      r.method() !== 'GET' ||
      url.href.includes(secret) ||
      r.postData() ||
      url.search ||
      !/\/assets\/video-.*\.js$/.test(url.pathname)
    )
      requests.push(r.method() + ' ' + url.pathname)
  })
  await picker(page).setInputFiles([
    { name: secret + '.txt', buffer: await readFile(media('sync.mp4')), mimeType: 'text/plain' },
    { name: 'second.mov', buffer: await readFile(media('portrait.mov')), mimeType: 'video/quicktime' },
    { name: 'notes.txt', buffer: Buffer.from('demo'), mimeType: 'text/plain' },
    { name: 'pic.jpg', buffer: await readFile('dist/filekit-192.png'), mimeType: 'image/jpeg' },
    { name: 'only-sound.mp4', buffer: await readFile(media('audio.mp4')), mimeType: 'video/mp4' },
  ])
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('视频 (2)')
  await expect(dialog).toContainText('音频 (1)')
  await btn(page, '音频 (1)').click()
  await expect(dialog.getByText('音频转文本', { exact: true })).toBeVisible()
  await expect(dialog.getByText('视频去声音', { exact: true })).toHaveCount(0)
  await btn(page, '视频 (2)').click()
  await dialog.getByText('视频去声音', { exact: true }).click()
  await expect(page.locator('.v-file')).toContainText(secret)
  await expect(page.locator('.session-strip')).toContainText('还有 4 份文件待处理')
  await save(page)
  await page.getByText('还有 4 份文件待处理').click()
  await btn(page, '视频 (1)').click()
  await dialog.getByText('视频截封面', { exact: true }).click()
  await expect(page.locator('.v-file')).toContainText('second.mov')
  await expect(run(page)).toBeEnabled()
  await expect(page.locator('.session-strip')).toContainText('还有 3 份文件待处理')
  await btn(page, '返回').click()
  await expect(page.locator('.session-strip')).toContainText('草稿 (2)')
  await page.locator('nav').getByText('任务记录').click()
  await expect(page.locator('.record')).toContainText('不缓存成品')
  await expect(page.locator('.record')).not.toContainText(secret)
  await expect(page.locator('.record .primary')).toHaveCount(0)
  const stored = await page.evaluate(async () => {
    const keys = await caches.keys()
    const entries = await Promise.all(
      keys.map(async (key) => (await (await caches.open(key)).keys()).map((req) => req.url)),
    )
    return JSON.stringify([localStorage, sessionStorage, entries])
  })
  expect(stored).not.toContain(secret)
  expect(requests).toEqual([])
  await page.reload()
  await expect(page.locator('.session-strip')).toHaveCount(0)
  await expect(page.locator('.record')).toHaveCount(0)
})
test('handles WebM picture-only mode, unsupported layouts, silent input, long GOP, valid black frames and VFR', async ({
  page,
}) => {
  await load(page, 'cover')
  await open(page, 'sample.webm')
  await expect(page.locator('.v-facts')).toContainText('VP9')
  const image = await save(page)
  expect(await pixels(page, image.bytes)).toMatchObject({ width: 320, height: 180 })
  await btn(page, '去声音').click()
  await expect(run(page)).toBeDisabled()
  await expect(page.locator('.v-warning')).toContainText('H.264')
  await btn(page, '清空').click()
  await open(page, 'black.mp4')
  await expect(run(page)).toBeDisabled()
  await expect(page.locator('.v-warning')).toContainText('已无声音')
  await btn(page, '截封面').click()
  const black = await save(page)
  const rgba = (await pixels(page, black.bytes)).top
  expect(Math.max(...rgba.slice(0, 3))).toBeLessThan(6)
  expect(rgba[3]).toBe(255)
  await btn(page, '快速截取').click()
  await range(page, 0.1, 5.9)
  await expect(run(page)).toBeDisabled()
  await expect(page.locator('.v-warning')).toContainText('没有完整')
  await btn(page, '清空').click()
  await open(page, 'vfr.mp4')
  await expect(page.locator('.v-facts')).toContainText('可变帧率')
  await range(page, 2, 4)
  const clip = await save(page)
  expect(await movie(clip.bytes)).toMatchObject({ duration: 2, audio: 0, frames: 37 })
  if (canProbe) checkRemux(media('vfr.mp4'), clip.path, 2, 4, false)
  for (const file of ['two-videos.mp4', 'late-audio.mp4']) {
    await btn(page, '清空').click()
    await open(page, file)
    await expect(run(page)).toBeDisabled()
    await expect(download(page)).toHaveCount(0)
  }
})

test('does not confuse HEVC loadeddata with a decoded picture and recovers from malformed inputs', async ({
  page,
}) => {
  await load(page, 'cover')
  for (const file of [
    media('audio.mp4'),
    { name: 'fake.mp4', mimeType: 'video/mp4', buffer: Buffer.from('broken') },
    {
      name: 'missing.mp4',
      mimeType: 'video/mp4',
      buffer: (await readFile(media('sync.mp4'))).subarray(0, 200),
    },
  ]) {
    await picker(page).setInputFiles(file)
    await expect(page.locator('.v-unavailable')).toHaveAttribute('role', 'alert')
    await expect(run(page)).toHaveCount(0)
    await expect(download(page)).toHaveCount(0)
    await btn(page, '清空').click()
  }
  await picker(page).setInputFiles(media('hevc.mov'))
  await expect(page.locator('.v-facts')).toContainText('HEVC')
  await expect(page.locator('.v-progress')).toHaveCount(0, { timeout: 18000 })
  if (await page.locator('.v-unavailable').isVisible()) {
    await expect(run(page)).toHaveCount(0)
    await expect(page.locator('.v-unavailable')).toContainText('解码画面')
  } else {
    // HEVC support varies by browser and operating system.
    expect(
      await page.locator('.v-stage video').evaluate((v) => (v as HTMLVideoElement).videoWidth),
    ).toBeGreaterThan(0)
    await save(page)
    await btn(page, '去声音').click()
    await expect(run(page)).toBeDisabled()
  }
  await btn(page, '清空').click()
  await sample(page)
})
test('cancels reads and exports, releases object URLs and resumes with original settings', async ({
  page,
}) => {
  await load(page)
  await page.evaluate(() => {
    const create = URL.createObjectURL,
      drop = URL.revokeObjectURL
    const active = new Set<string>()
    const audit = { active, workers: 0 }
    Object.assign(window, { audit })
    URL.createObjectURL = (blob) => {
      const url = create(blob)
      active.add(url)
      return url
    }
    URL.revokeObjectURL = (url) => {
      active.delete(url)
      drop(url)
    }
    window.Worker = class extends Worker {
      constructor(url: URL | string, options?: WorkerOptions) {
        super(url, options)
        audit.workers++
      }
      terminate() {
        audit.workers--
        super.terminate()
      }
    }
  })
  const resources = () =>
    page.evaluate(() => {
      const audit = (window as Window & { audit?: { active: Set<string>; workers: number } }).audit!
      return [audit.active.size, audit.workers]
    })
  await open(page)
  await range(page, 1.3, 5.2)
  await confirmRange(page).check()
  await page.getByLabel('同时去声音').check()
  await page.evaluate(async () => {
    // Observe the progress control and cancel in the first rendering turn,
    // independent of the speed of this browser's worker.
    const pending = new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        const cancel = document.querySelector<HTMLButtonElement>('.v-progress .danger')
        if (cancel) {
          observer.disconnect()
          cancel.click()
          resolve()
        }
      })
      observer.observe(document.body, { subtree: true, childList: true })
    })
    document.querySelector<HTMLButtonElement>('.v-run')!.click()
    await pending
  })
  await expect(page.locator('.toast')).toContainText('已取消')
  await expect(download(page)).toHaveCount(0)
  await expect(from(page)).toHaveValue('1.3')
  await expect(confirmRange(page)).toBeChecked()
  await expect.poll(resources).toEqual([1, 0])
  await save(page)
  await expect.poll(resources).toEqual([2, 0])
  await btn(page, '返回').click()
  await expect.poll(resources).toEqual([0, 0])
  await page.getByText('继续上次任务', { exact: false }).click()
  await expect(from(page)).toHaveValue('1.3')
  await expect(to(page)).toHaveValue('5.2')
  await expect(page.getByLabel('同时去声音')).toBeChecked()
  await expect(confirmRange(page)).not.toBeChecked()
  await expect(download(page)).toHaveCount(0)
  await btn(page, '清空').click()
  await expect.poll(resources).toEqual([0, 0])
  await btn(page, '返回').click()
  await expect(page.locator('.session-strip')).toHaveCount(0)
})
test('previews only the effective range and accepts numeric, pointer and keyboard positioning', async ({
  page,
}) => {
  await load(page)
  await open(page)
  await range(page, 2, 4)
  await btn(page, '预览实际区间').click()
  const player = page.locator('.v-stage video')
  await expect(player).toHaveJSProperty('paused', false)
  await expect
    .poll(() => player.evaluate((el) => (el as HTMLVideoElement).currentTime))
    .toBeGreaterThanOrEqual(2)
  await expect(player).toHaveJSProperty('paused', true)
  expect(await player.evaluate((el) => (el as HTMLVideoElement).currentTime)).toBeCloseTo(4, 1)
  await btn(page, '重置选区').click()
  await expect(from(page)).toHaveValue('0')
  await page.getByRole('slider', { name: '拖动起点' }).press('Shift+ArrowRight')
  await expect(from(page)).toHaveValue('1')
  const rail = page.locator('.v-rail'),
    box = (await rail.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2)
  await btn(page, '设为终点').click()
  expect(+(await to(page).inputValue())).toBeCloseTo(3, 1)
  await to(page).fill('')
  await expect(run(page)).toBeDisabled()
  await expect(page.locator('.v-warning')).toContainText('起点')
  await range(page, 5, 4)
  await expect(run(page)).toBeDisabled()
  await range(page, 2, 4)
  await expect(run(page)).toBeEnabled()
  await btn(page, '截封面').click()
  await page.goBack()
  await expect(page.locator('h1')).toContainText('快速截取视频')
  await expect(from(page)).toHaveValue('2')
  await expect(to(page)).toHaveValue('4')
})

test('lite offline file retains the twelve classic tools, excludes video assets and labels its edition', async ({
  page,
}) => {
  await offline(page, '')
  await expect(page.locator('.tool-launch')).toHaveCount(12)
  await expect(page.locator('footer')).toContainText('FileKit-Video.html')
  await expect(page.locator('#filekit-video,#filekit-sample')).toHaveCount(0)
  await expect(btn(page, '视频')).toHaveCount(0)
  await picker(page).setInputFiles(media('sync.mp4'))
  await expect(page.getByRole('dialog')).toContainText('批量重命名')
  await expect(page.getByRole('dialog')).not.toContainText('视频截封面')
})

for (const width of [320, 390, 768, 900, 1440]) {
  test(
    'fits Chinese and English video controls, dark mode and results at ' + width + 'px',
    async ({ page }) => {
      await page.setViewportSize({ width, height: 860 })
      const fits = async () => {
        const outside = await page.evaluate(() => {
          const visible = [
            ...document.querySelectorAll<HTMLElement>(
              '.video-studio button, .video-studio a, .video-studio input:not([hidden]), .categories button',
            ),
          ]
          return visible
            .filter((el) => {
              const r = el.getBoundingClientRect()
              return r.width > 0 && (r.x < -0.5 || r.right > innerWidth + 0.5)
            })
            .map((el) => el.textContent?.trim() || el.className)
        })
        expect(outside).toEqual([])
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      }
      await load(page, 'home')
      await fits()
      await page.getByText('快速截取视频', { exact: true }).click()
      await fits()
      await sample(page)
      await range(page, 1.3, 5.2)
      await fits()
      await confirmRange(page).check()
      await save(page)
      await fits()
      await btn(page, '切换深色').click()
      await btn(page, '设置').click()
      await btn(page, 'English').click()
      await page.keyboard.press('Escape')
      await expect(page.locator('html')).toHaveClass('dark')
      await expect(page.locator('.v-result')).toContainText('Checks passed')
      await fits()
      await btn(page, 'Capture').click()
      await fits()
      await btn(page, 'Clear').click()
      await fits()
      await btn(page, 'Back').click()
      await fits()
    },
  )
}
test('cancels input analysis without losing the source and refuses protected sample entries', async ({
  page,
}) => {
  await load(page, 'mute')
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const cancel = document.querySelector<HTMLButtonElement>('.v-progress .danger')
      if (cancel) {
        observer.disconnect()
        cancel.click()
      }
    })
    observer.observe(document.body, { subtree: true, childList: true })
  })
  await picker(page).setInputFiles(media('sync.mp4'))
  await expect(page.locator('.v-unavailable')).toContainText('已取消读取')
  await expect(page.locator('.v-file')).toContainText('sync.mp4')
  await expect(download(page)).toHaveCount(0)
  await btn(page, '重新读取').click()
  await expect(run(page)).toBeEnabled()
  await save(page)
  await btn(page, '清空').click()
  const buffer = await readFile(media('sync.mp4'))
  const at = buffer.indexOf('stsd') + 16
  buffer.write('encv', at)
  await picker(page).setInputFiles({ name: 'protected.mp4', mimeType: 'video/mp4', buffer })
  await expect(page.locator('.v-unavailable')).toContainText('受保护')
  await expect(page.locator('video')).toHaveCount(0)
  await expect(download(page)).toHaveCount(0)
})

test('handles multiple videos from the tool, retains draft positions, filters and favorites', async ({
  page,
}) => {
  await load(page, 'home')
  await page.getByRole('textbox').fill('静音')
  await expect(page.locator('.tool-launch')).toHaveCount(1)
  await btn(page, '收藏视频去声音').click()
  await btn(page, '我的收藏').click()
  await page.getByText('视频去声音', { exact: true }).click()
  await picker(page).setInputFiles([media('sync.mp4'), media('portrait.mov')])
  await expect(run(page)).toBeEnabled()
  await expect(page.locator('.v-file')).toContainText('sync.mp4')
  await expect(page.locator('.session-strip')).toContainText('还有 1 份文件待处理')
  await btn(page, '快速截取').click()
  await range(page, 2, 4)
  await page.keyboard.press('Control+k')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').fill('截封面')
  await page.keyboard.press('Enter')
  await expect(page.locator('h1')).toContainText('视频截封面')
  await expect(page.locator('.v-file')).toContainText('sync.mp4')
  await btn(page, '快速截取').click()
  await expect(from(page)).toHaveValue('2')
  await btn(page, '返回').click()
  await page.getByText('草稿 (1)').click()
  await expect(dialog).toContainText('sync.mp4')
  await btn(page, '移除草稿').click()
  await btn(page, '确认移除').click()
  await expect(dialog).toHaveCount(0)
  await page.getByText('还有 1 份文件待处理').click()
  await dialog.getByText('视频截封面', { exact: true }).click()
  await expect(page.locator('.v-file')).toContainText('portrait.mov')
  await expect(run(page)).toBeEnabled()
  await expect(page.locator('.session-strip')).toHaveCount(0)
})
test('does not advertise offline readiness when the video engine is missing from the app cache', async ({
  page,
}) => {
  await load(page)
  const removed = await page.evaluate(async () => {
    const keys = await caches.keys()
    const url = new URL(
      document.querySelector<HTMLMetaElement>('meta[name=filekit-video]')!.content,
      document.baseURI,
    )
    return (await caches.open(keys[0])).delete(url)
  })
  expect(removed).toBe(true)
  await page.context().setOffline(true)
  await page.reload()
  await expect(page.locator('footer')).toContainText('文件仅在本地处理')
  await btn(page, '试用示例视频').click()
  await expect(page.locator('.v-unavailable')).toContainText('视频模块未能启动')
  await expect(download(page)).toHaveCount(0)
})
