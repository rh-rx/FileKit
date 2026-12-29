import { expect, test, type Page, type Locator } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import { unzipSync } from 'fflate'
import { taggedJpeg, legacySteps } from './fixtures'
import { newStep } from '../src/core/flow'

const png = 'dist/filekit-512.png',
  small = 'dist/filekit-192.png'
const input = (page: Page) => page.getByTestId('select-files')
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const item = (name: string, buffer: Buffer, mimeType = 'image/jpeg') => ({ name, buffer, mimeType })
async function start(page: Page, mode: 'web' | 'portable' = 'web') {
  if (mode === 'web') {
    await page.goto('/v1.1.html')
    await expect(page.locator('footer')).toContainText('离线可用')
  } else {
    await page.context().setOffline(true)
    await page.setContent(await readFile('dist/FileKit.html', 'utf8'))
  }
  await expect(page.locator('footer')).toContainText('v1.3.0')
}
async function loadFlow(page: Page, flow: unknown) {
  await page.locator('nav').getByText('工作流').click()
  await page
    .locator('input[accept=".json"]')
    .setInputFiles(item('sample.json', Buffer.from(JSON.stringify(flow)), 'application/json'))
  await expect(page.locator('.flow-editor')).toBeVisible()
}
async function run(page: Page, trigger = page.locator('.run-button')) {
  await trigger.click()
  await expect(page.locator('.result-panel')).toContainText('处理完成', { timeout: 15000 })
}
async function get(page: Page, trigger = page.locator('.result-panel .primary')) {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger.click()])
  expect(await download.failure()).toBeNull()
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) }
}
async function actualSize(page: Page, file: Buffer) {
  return page.evaluate(async (encoded) => {
    const image = await createImageBitmap(
      new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))]),
    )
    const res = [image.width, image.height]
    image.close()
    return res
  }, file.toString('base64'))
}
async function canvasPhoto(page: Page, format = 'jpeg') {
  return Buffer.from(
    await page.evaluate((fmt) => {
      const canvas = document.createElement('canvas')
      canvas.width = 413
      canvas.height = 579
      const render = canvas.getContext('2d')!
      render.fillStyle = '#79bde4'
      render.fillRect(0, 0, 413, 579)
      return canvas.toDataURL('image/' + fmt).split(',')[1]
    }, format),
    'base64',
  )
}
function atBytes(jpeg: Buffer, n: number) {
  return Buffer.concat([jpeg, Buffer.alloc(n - jpeg.length)])
}
async function setRange(range: Locator, value: number) {
  await range.evaluate((el, n) => {
    const input = el as HTMLInputElement
    input.value = String(n)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
}
async function switchTo(page: Page, name: string) {
  await page.keyboard.press('Control+k')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').fill(name)
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
}
for (const mode of ['web', 'portable'] as const) {
  test(
    mode +
      ' validates the exported file at the exact byte boundary and excludes oversize items from history',
    async ({ page }) => {
      await start(page, mode)
      const jpeg = await canvasPhoto(page)
      const step = newStep('rename')
      await loadFlow(page, {
        name: 'Byte boundary',
        steps: [step],
        requirements: { format: 'jpeg', width: 413, height: 579, maxBytes: 204800 },
      })
      const exact = atBytes(jpeg, 204800),
        tooBig = atBytes(jpeg, 204801)
      await input(page).setInputFiles([item('a.jpg', exact), item('b.JPG', tooBig)])
      await run(page)
      await expect(page.locator('.result-panel')).toContainText('2 / 2')
      await expect(page.locator('.review-counts .pass')).toHaveText('达标 1')
      await expect(page.locator('.review-counts .warn')).toHaveText('未达标 1')
      await expect(page.locator('.file-row.unmet')).toContainText('超出上限 1 B')
      const passed = await get(page)
      expect(passed.name).toBe('File_001.jpg')
      expect(passed.bytes.equals(exact)).toBe(true)
      expect(await actualSize(page, passed.bytes)).toEqual([413, 579])
      const failed = await get(page, page.locator('.outside-download'))
      expect(failed.name).toBe('File_002.JPG')
      expect(failed.bytes.equals(tooBig)).toBe(true)
      await page.locator('nav').getByText('任务记录').click()
      await expect(page.locator('.record-body')).toContainText('1 个未达标')
      expect((await get(page, btn(page, '下载'))).bytes.equals(exact)).toBe(true)
    },
  )
  test(
    mode + ' detects late PNG growth and offers the verified JPG only when allowed',
    async ({ page }) => {
      await start(page, mode)
      await loadFlow(page, { name: 'Legacy', steps: legacySteps })
      await expect(page.locator('.final-goals')).toContainText('体积可能再次增大')
      await input(page).setInputFiles(png)
      await run(page)
      await expect(page.locator('.result-panel .primary')).toHaveCount(0)
      await expect(page.locator('.report')).toContainText('未达标')
      const failed = await get(page, page.locator('.outside-download'))
      expect(failed.bytes.length).toBeGreaterThan(8192)
      expect(failed.bytes.toString('ascii', 1, 4)).toBe('PNG')
      await expect(page.locator('.alt-action')).toContainText('JPG')
      await page.getByLabel('指定最终要求').check()
      await btn(page, 'PNG').click()
      await expect(page.locator('.alt-action')).toHaveCount(0)
      await run(page)
      await expect(page.locator('.alt-action')).toHaveCount(0)
      await expect(page.locator('.result-panel .primary')).toHaveCount(0)
      await btn(page, '不限').click()
      await run(page)
      await page.locator('.alt-action').click()
      const { name, bytes } = await get(page)
      expect(name).toMatch(/\.jpg$/)
      expect(bytes.length).toBeLessThanOrEqual(8192)
      expect(bytes.subarray(0, 3)).toEqual(Buffer.from([255, 216, 255]))
      expect((await actualSize(page, bytes))[0]).toBeGreaterThan(0)
      await expect(page.locator('.report')).toContainText('JPG')
      await expect(page.locator('.review-counts .warn')).toHaveCount(0)
    },
  )
  test(
    mode + ' identifies GPS metadata, preserves a compliant original and re-encodes on request',
    async ({ page }) => {
      await start(page, mode)
      await btn(page, '报名照助手').click()
      const jpg = taggedJpeg(await canvasPhoto(page))
      await input(page).setInputFiles(item('photo.jpg', jpg))
      await expect(page.locator('.report')).toContainText('含 EXIF 和 GPS 标记')
      await expect(page.locator('.report')).toContainText('符合当前要求')
      await run(page)
      expect((await get(page)).bytes.equals(jpg)).toBe(true)
      await page.getByLabel('清除位置与拍摄信息').check()
      await expect(page.getByLabel('达标时保留原始内容')).not.toBeChecked()
      await expect(page.getByLabel('达标时保留原始内容')).toBeDisabled()
      await expect(page.locator('.result-panel .primary')).toHaveCount(0)
      await run(page, page.locator('.retry-unmet'))
      const file = await get(page)
      expect(file.bytes.equals(jpg)).toBe(false)
      expect(file.bytes.includes(Buffer.from('Exif\0\0'))).toBe(false)
      expect(file.bytes.includes(Buffer.from('xap/1.0'))).toBe(false)
      expect(file.bytes.length).toBeLessThanOrEqual(204800)
      expect(file.bytes[0]).toBe(255)
      expect(await actualSize(page, file.bytes)).toEqual([413, 579])
      await expect(page.locator('.report tbody')).toContainText('未发现常见标记')
      await expect(page.locator('.manual')).toContainText('人工确认')
      await expect(page.locator('.review-counts .pass')).toHaveText('达标 1')
    },
  )
  test(
    mode + ' preserves fixed photo dimensions, separates ZIPs and retries only unmet files',
    async ({ page }) => {
      await start(page, mode)
      const images = await Promise.all([canvasPhoto(page, 'png'), readFile(png)])
      await btn(page, '报名照助手').click()
      await input(page).setInputFiles([
        item('simple.png', images[0], 'image/png'),
        item('busy.png', images[1], 'image/png'),
        item('simple.png', images[0], 'image/png'),
        item('busy.png', images[1], 'image/png'),
      ])
      await btn(page, 'PNG').click()
      await btn(page, '字节').click()
      await page.getByLabel('目标大小上限 (B)').fill('15000')
      await run(page)
      await expect(page.locator('.review-counts .pass')).toHaveText('达标 2')
      await expect(page.locator('.review-counts .warn')).toHaveText('未达标 2')
      const good = unzipSync((await get(page)).bytes)
      expect(Object.keys(good)).toEqual(['simple.png', 'simple (2).png'])
      for (const file of Object.values(good)) expect(Buffer.from(file).equals(images[0])).toBe(true)
      const outside = unzipSync((await get(page, page.locator('.outside-download'))).bytes)
      expect(Object.keys(outside)).toEqual(['busy.png', 'busy (2).png'])
      for (const file of Object.values(outside)) {
        expect(file.length).toBeGreaterThan(15000)
        expect(await actualSize(page, Buffer.from(file))).toEqual([413, 579])
      }
      // Disable original retention. Already accepted files must still be byte-identical on retry.
      await page.getByLabel('达标时保留原始内容').uncheck()
      await run(page, page.locator('.retry-unmet'))
      await expect(page.locator('.file-row').filter({ hasText: '保留原件' })).toHaveCount(2)
      expect(Buffer.from(unzipSync((await get(page)).bytes)['simple.png']).equals(images[0])).toBe(true)
      await btn(page, 'JPG').click()
      await run(page, page.locator('.retry-unmet'))
      await expect(page.locator('.review-counts .pass')).toHaveText('达标 4')
      const fixed = unzipSync((await get(page)).bytes)
      expect(Object.keys(fixed)).toHaveLength(4)
      for (const file of Object.values(fixed)) {
        expect(file.length).toBeLessThanOrEqual(15000)
        expect(file[0]).toBe(255)
        expect(await actualSize(page, Buffer.from(file))).toEqual([413, 579])
      }
    },
  )
}
test('preserves active files through Esc, search, switching, undo and redo, and revokes preview URLs', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const released: string[] = []
    const release = URL.revokeObjectURL.bind(URL)
    URL.revokeObjectURL = (url) => {
      released.push(url)
      release(url)
    }
    Object.assign(window, { released })
  })
  await start(page)
  await page.getByText('图片压缩', { exact: true }).click()
  await input(page).setInputFiles([png, small])
  await page.getByRole('spinbutton').fill('145')
  await btn(page, '上移').last().click()
  const first = page.locator('.file-row').first()
  await expect(first).toContainText('192.png')
  await btn(page, '撤销').click()
  await expect(first).toContainText('512.png')
  await btn(page, '重做').click()
  await expect(first).toContainText('192.png')
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog').getByRole('textbox')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('spinbutton')).toHaveValue('145')
  await switchTo(page, '格式转换')
  await expect(page.getByRole('heading', { name: '格式转换' })).toBeVisible()
  await switchTo(page, '图片压缩')
  await expect(page.locator('.file-row')).toHaveCount(2)
  await expect(first).toContainText('192.png')
  await expect(page.getByRole('spinbutton')).toHaveValue('145')
  const urls = await page
    .locator('.thumb img')
    .evaluateAll((nodes) => nodes.map((n) => (n as HTMLImageElement).src))
  await btn(page, '清空').click()
  await expect(page.locator('.file-row')).toHaveCount(0)
  const released = await page.evaluate(() => Reflect.get(window, 'released') as string[])
  expect(released).toEqual(expect.arrayContaining(urls))
  await btn(page, '返回').click()
  await expect(page.locator('.session-strip')).toHaveCount(0)
})
test('keeps separate per-photo crops and exported files across navigation', async ({ page }) => {
  await start(page)
  await btn(page, '报名照助手').click()
  await input(page).setInputFiles([png, small])
  await setRange(page.getByRole('slider', { name: '缩放' }), 150)
  await setRange(page.getByRole('slider', { name: '水平' }), 17)
  await btn(page, '下一张').click()
  await expect(page.getByRole('slider', { name: '缩放' })).toHaveValue('100')
  await setRange(page.getByRole('slider', { name: '缩放' }), 221)
  await switchTo(page, '图片压缩')
  await switchTo(page, '证件照制作')
  await expect(page.getByRole('slider', { name: '缩放' })).toHaveValue('221')
  await btn(page, '上一张').click()
  await expect(page.getByRole('slider', { name: '缩放' })).toHaveValue('150')
  await expect(page.getByRole('slider', { name: '水平' })).toHaveValue('17')
  await run(page)
  const before = unzipSync((await get(page)).bytes)
  await btn(page, '返回').click()
  await page.locator('.draft-actions .link').click()
  await expect(page.locator('.result-panel')).toContainText('2 / 2')
  await setRange(page.getByRole('slider', { name: '缩放' }), 190)
  await expect(page.locator('.file-row.unmet')).toHaveCount(1)
  await run(page, page.locator('.retry-unmet'))
  const after = unzipSync((await get(page)).bytes)
  expect(Buffer.from(before['filekit-512.jpg']).equals(after['filekit-512.jpg'])).toBe(false)
  expect(Buffer.from(before['filekit-192.jpg']).equals(after['filekit-192.jpg'])).toBe(true)
})
test('keeps parameter-only drafts, unfinished text and multiple imports without overwriting any task', async ({
  page,
}) => {
  await start(page)
  await page.getByText('图片压缩', { exact: true }).click()
  await page.getByRole('spinbutton').fill('291')
  await switchTo(page, '文本整理')
  await page.locator('textarea').first().fill('draft-only-string')
  await switchTo(page, '图片压缩')
  await expect(page.getByRole('spinbutton')).toHaveValue('291')
  await input(page).setInputFiles(png)
  await btn(page, '返回').click()
  await input(page).setInputFiles(small)
  await page.getByRole('dialog').getByText('图片压缩').click()
  await expect(page.locator('.file-row')).toHaveCount(1)
  await expect(page.locator('.file-row')).toContainText('192.png')
  await btn(page, '返回').click()
  await page.locator('.draft-actions .text-button').click()
  await expect(page.locator('.draft-list>.row')).toHaveCount(3)
  await page.locator('.draft-list>.row').filter({ hasText: '512.png' }).getByText('继续').click()
  await expect(page.locator('.file-row')).toContainText('512.png')
  await expect(page.getByRole('spinbutton')).toHaveValue('291')
  await switchTo(page, '文本整理')
  await expect(page.locator('textarea').first()).toHaveValue('draft-only-string')
  await page.reload()
  await expect(page.locator('textarea').first()).toHaveValue('')
  await btn(page, '返回').click()
  await expect(page.locator('.session-strip')).toHaveCount(0)
})
for (const mode of ['web', 'portable'] as const) {
  test(
    mode +
      ' ranks usable actions, retains mixed files after closing, and sends no network requests during processing',
    async ({ page }) => {
      await start(page, mode)
      const requests: string[] = []
      page.on('request', (req) => {
        if (/^https?:/.test(req.url())) requests.push(req.method() + ' ' + req.url())
      })
      await input(page).setInputFiles(png)
      const actions = page.locator('.suggest-actions button')
      await expect(actions).toHaveCount(3)
      await expect(page.locator('.suggest-actions b')).toHaveText([
        '按要求处理',
        '图片压缩',
        '调整尺寸',
      ])
      await expect(page.locator('.suggest-actions button:disabled')).toHaveCount(0)
      await btn(page, '更多工具').click()
      await expect(actions.filter({ hasText: '重复文件检测' })).toBeDisabled()
      await expect(actions.filter({ hasText: '重复文件检测' })).toContainText('还需添加 1 份')
      await btn(page, '移除本批文件').click()
      const pdf = await PDFDocument.create()
      pdf.addPage([300, 400])
      const sample = [
        item('private-image.pdf', await readFile(png), 'application/pdf'),
        item('private-doc.png', Buffer.from(await pdf.save()), 'image/png'),
      ]
      await input(page).setInputFiles(sample)
      await expect(btn(page, '图片 (1)')).toHaveAttribute('aria-pressed', 'true')
      await btn(page, '全部 (2)').click()
      await expect(actions).toHaveCount(2)
      await btn(page, 'PDF (1)').click()
      await expect(actions.first()).toContainText('PDF 拆分')
      await btn(page, '图片 (1)').click()
      await actions.first().click()
      await expect(page.locator('.file-row')).toContainText('private-image.pdf')
      await expect(page.locator('.report')).toContainText('原图后缀与实际格式不一致')
      await run(page)
      expect((await get(page)).name).toBe('private-image.jpg')
      await page.locator('.session-strip .link').click()
      await page.keyboard.press('Escape')
      await expect(page.locator('.session-strip')).toContainText('1 份文件待处理')
      await page.locator('.session-strip .link').click()
      await actions.first().click()
      await expect(page.locator('.file-row')).toContainText('private-doc.png')
      await run(page)
      const exported = await get(page)
      expect((await PDFDocument.load(exported.bytes)).getPageCount()).toBe(1)
      await expect(page.locator('.session-strip')).toHaveCount(0)
      expect(requests).toEqual([])
    },
  )
}
test('persists editable presets and final checks without writing file names or paths', async ({
  page,
}) => {
  await start(page)
  await btn(page, '报名照助手').click()
  await input(page).setInputFiles(item('private-personal-input.png', await readFile(png), 'image/png'))
  await btn(page, 'WebP').click()
  await btn(page, '字节').click()
  await page.getByLabel('目标大小上限 (B)').fill('32001')
  await btn(page, 'KB').click()
  await btn(page, '字节').click()
  await expect(page.getByLabel('目标大小上限 (B)')).toHaveValue('32001')
  await page.getByLabel('清除位置与拍摄信息').check()
  await setRange(page.getByRole('slider', { name: '缩放' }), 169)
  await btn(page, '保存为模板').click()
  await page.getByLabel('模板名称').fill('小尺寸模板')
  await btn(page, '保存模板').click()
  await expect(page.locator('.apply-template')).toContainText('32,001 B')
  const storage = await page.evaluate(() => JSON.stringify(localStorage))
  expect(storage).not.toContain('private-personal-input')
  expect(storage).not.toContain('blob:')
  expect(storage).not.toContain('169')
  await page.reload()
  await expect(page.locator('.file-row')).toHaveCount(0)
  await page.locator('.apply-template').click()
  await expect(page.getByLabel('目标大小上限 (B)')).toHaveValue('32001')
  await expect(btn(page, 'WebP')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('清除位置与拍摄信息')).toBeChecked()
  await input(page).setInputFiles(png)
  await run(page)
  const result = await get(page)
  expect(result.bytes.length).toBeLessThanOrEqual(32001)
  expect(result.bytes.toString('ascii', 8, 12)).toBe('WEBP')
  expect(await actualSize(page, result.bytes)).toEqual([413, 579])
  await btn(page, '删除模板 小尺寸模板').click()
  await btn(page, '确认删除').click()
  await expect(page.locator('.apply-template')).toHaveCount(0)
  await loadFlow(page, { name: 'Final JSON', steps: legacySteps })
  await page.getByLabel('指定最终要求').check()
  await expect(page.locator('.final-goals .field input[type=checkbox]').first()).toHaveCSS(
    'width',
    '16px',
  )
  await btn(page, 'PNG').click()
  await page.getByLabel('最终字节上限').fill('50001')
  await btn(page, '保存工作流').click()
  await btn(page, '返回').click()
  const recipe = page.locator('.flow-card').filter({ hasText: 'Final JSON' })
  const json = await get(page, recipe.getByRole('button', { name: '导出 JSON' }))
  expect(JSON.parse(json.bytes.toString())).toEqual({
    name: 'Final JSON',
    steps: legacySteps,
    requirements: { format: 'png', maxBytes: 50001 },
  })
})
test('protects hard dimensions, keeps a single affix after a conversion conflict and handles invalid limits', async ({
  page,
}) => {
  await start(page)
  const naming = newStep('rename')
  if (naming.kind !== 'rename') throw Error()
  Object.assign(naming.value, { mode: 'affix', prefix: 'x-' })
  await loadFlow(page, {
    name: 'Fixed',
    steps: [legacySteps[0], naming, legacySteps[1]],
    requirements: { width: 512, height: 512, maxBytes: 1 },
  })
  await input(page).setInputFiles(png)
  await run(page)
  const oversized = await get(page, page.locator('.outside-download'))
  expect(await actualSize(page, oversized.bytes)).toEqual([512, 512])
  await page.getByLabel('最终字节上限').fill('0')
  await expect(page.locator('.run-button')).toBeDisabled()
  await expect(page.locator('.result-panel .primary')).toHaveCount(0)
  await page.getByLabel('最终字节上限').fill('12000')
  await run(page)
  await page.locator('.alt-action').click()
  const jpg = await get(page)
  expect(jpg.name).toBe('x-filekit-512.jpg')
  expect(jpg.bytes.length).toBeLessThanOrEqual(12000)
  expect(await actualSize(page, jpg.bytes)).toEqual([512, 512])
})
for (const width of [320, 390, 768, 1440]) {
  test('fits image review, search and downloads at ' + width + ' px', async ({ page }) => {
    await page.setViewportSize({ width, height: 820 })
    async function fit() {
      const overflow = await page.evaluate(() => {
        const x = document.documentElement
        const modal = document.querySelector<HTMLElement>('dialog[open]')
        return Math.max(
          x.scrollWidth - x.clientWidth,
          modal ? modal.scrollWidth - modal.clientWidth : 0,
        )
      })
      expect(overflow).toBeLessThanOrEqual(1)
    }
    await start(page)
    await fit()
    await input(page).setInputFiles([png, small])
    await expect(page.locator('.suggest-actions button')).toHaveCount(3)
    await fit()
    await page.locator('.suggest-actions button').first().click()
    await expect(page.locator('.crop canvas')).toBeVisible()
    await fit()
    await btn(page, 'PNG').click()
    await btn(page, '字节').click()
    await page.getByLabel('目标大小上限 (B)').fill('1024')
    await run(page)
    await expect(page.locator('.review-counts .warn')).toHaveText('未达标 2')
    await fit()
    await page.keyboard.press('Control+k')
    await expect(page.getByRole('dialog')).toBeVisible()
    await fit()
    await page.keyboard.press('Escape')
    await page.getByTitle('切换深色').click()
    await page.getByTitle('设置').click()
    await btn(page, 'English').click()
    await page.keyboard.press('Escape')
    await expect(page.locator('.manual')).toContainText('background')
    await fit()
    await btn(page, 'Back').click()
    await expect(page.locator('.draft-actions')).toBeVisible()
    await fit()
  })
}
test('checks identical photos on demand, undoes removal and filters the results by status', async ({
  page,
}) => {
  await start(page)
  const original = await readFile(png)
  const simple = await canvasPhoto(page, 'png')
  await btn(page, '报名照助手').click()
  await input(page).setInputFiles([
    item('a.png', original, 'image/png'),
    item('b.png', original, 'image/png'),
    item('c.png', simple, 'image/png'),
  ])
  await btn(page, '检查重复照片').click()
  await expect(page.locator('.file-row').nth(1)).toContainText('与第 1 份内容相同')
  await btn(page, '从队列移除重复项').click()
  await expect(page.locator('.file-row')).toHaveCount(2)
  await btn(page, '撤销').click()
  await expect(page.locator('.file-row')).toHaveCount(3)
  await btn(page, 'PNG').click()
  await page.getByLabel('目标大小上限 (KB)').fill('15')
  await run(page)
  await btn(page, '未达标 (2)').click()
  await expect(page.locator('.file-row')).toHaveCount(2)
  await btn(page, '达标 (1)').click()
  await expect(page.locator('.file-row')).toHaveCount(1)
  await expect(page.locator('.report-name')).toHaveText('c.png')
  await btn(page, '全部 (3)').click()
  await expect(page.locator('.file-row')).toHaveCount(3)
})
for (const mode of ['web', 'portable'] as const) {
  test(
    mode + ' runs the built-in example and imports both generations of the documented workflow',
    async ({ page }) => {
      await start(page, mode)
      await btn(page, '报名照助手').click()
      await btn(page, '使用示例照片试一试').click()
      await expect(page.locator('.report')).toContainText('720 × 800')
      await run(page)
      const image = await get(page)
      expect(image.name).toBe('示例照片.jpg')
      expect(image.bytes.length).toBeLessThanOrEqual(204800)
      expect(await actualSize(page, image.bytes)).toEqual([413, 579])
      for (const name of ['example-workflow', 'example-workflow-v1.0']) {
        await loadFlow(page, JSON.parse(await readFile('docs/' + name + '.json', 'utf8')))
        await input(page).setInputFiles('docs/sample-photo.png')
        await run(page)
        const exported = await get(page)
        expect(exported.name).toBe('报名照-001.jpg')
        expect(exported.bytes.length).toBeLessThanOrEqual(204800)
        expect(await actualSize(page, exported.bytes)).toEqual([413, 579])
      }
    },
  )
}
