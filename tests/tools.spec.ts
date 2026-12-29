import { expect, test, type Page, type Locator } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { PDFDocument } from 'pdf-lib'

const png = 'dist/filekit-512.png'
const small = 'dist/filekit-192.png'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const choose = (page: Page) => page.getByTestId('select-files')
const run = async (page: Page) => {
  await page.locator('.run-button').click()
  await expect(page.locator('.result-panel')).toBeVisible({ timeout: 15000 })
}
async function download(page: Page, trigger: Locator) {
  const pending = page.waitForEvent('download')
  await trigger.click()
  const file = await pending
  expect(await file.failure()).toBeNull()
  return { bytes: await readFile(await file.path()), name: file.suggestedFilename() }
}
async function result(page: Page) {
  return download(page, page.locator('.result-panel .primary'))
}
async function dimensions(page: Page, bytes: Uint8Array) {
  return page.evaluate(async (data) => {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]))
    return [img.width, img.height]
  }, Buffer.from(bytes).toString('base64'))
}
function data(name: string, value: string | Buffer, mimeType = 'text/plain') {
  return { name, buffer: Buffer.from(value), mimeType }
}
async function makePDF(name: string, widths: number[]) {
  const pdf = await PDFDocument.create()
  for (const w of widths) pdf.addPage([w, 500])
  return data(name, Buffer.from(await pdf.save()), 'application/pdf')
}
const pageWidths = async (bytes: Uint8Array) =>
  (await PDFDocument.load(bytes)).getPages().map((page) => page.getWidth())

test('home suggests tools, compresses under 8 KB, compares and downloads', async ({ page }) => {
  await page.goto('/')
  await choose(page).setInputFiles(png)
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('dialog').getByText('图片压缩').click()
  await page.getByRole('spinbutton').fill('8')
  await run(page)
  await expect(page.locator('.result-panel')).toContainText('1 / 1')
  await button(page, '对比').click()
  await expect(page.getByRole('slider')).toBeVisible()
  await page.keyboard.press('Escape')
  const file = await result(page)
  expect(file.name).toMatch(/\.jpg$/)
  expect(file.bytes.length).toBeLessThanOrEqual(8192)
  expect(file.bytes.slice(0, 2)).toEqual(Buffer.from([255, 216]))
  expect((await dimensions(page, file.bytes))[0]).toBeGreaterThan(0)
  await page.locator('nav').getByText('任务记录').click()
  expect((await download(page, button(page, '下载'))).bytes).toEqual(file.bytes)
  await button(page, '清空记录').click()
  await button(page, '确认清空').click()
  await expect(page.getByText('还没有任务记录')).toBeVisible()
})

test('offline app shell can process an image after a disconnected reload', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await expect(page.locator('footer')).toContainText('离线可用')
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await context.setOffline(true)
  await page.reload()
  await page.getByText('格式转换', { exact: true }).click()
  await choose(page).setInputFiles(png)
  await run(page)
  const out = await result(page)
  expect(out.name).toMatch(/webp$/)
  expect(out.bytes.toString('ascii', 8, 12)).toEqual('WEBP')
  expect(await dimensions(page, out.bytes)).toEqual([512, 512])
})

test('single HTML runs in a blank offline document without dependencies', async ({ page, context }) => {
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.url().startsWith('http')) requests.push(r.url())
  })
  await context.setOffline(true)
  await page.setContent(await readFile('dist/FileKit.html', 'utf8'))
  await page.getByText('调整尺寸', { exact: true }).click()
  await choose(page).setInputFiles(png)
  await page.getByRole('spinbutton').fill('117')
  await run(page)
  expect(await dimensions(page, (await result(page)).bytes)).toEqual([117, 117])
  expect(requests).toEqual([])
})
test('photo preset produces correct JPEG dimensions and strips EXIF on re-export', async ({ page }) => {
  await page.goto('/#/photo')
  await choose(page).setInputFiles(png)
  await page.getByRole('combobox').selectOption('1')
  await expect(page.locator('.crop')).toContainText('413 × 579')
  await run(page)
  const photo = await result(page)
  expect(await dimensions(page, photo.bytes)).toEqual([413, 579])
  expect(photo.bytes.byteLength).toBeLessThanOrEqual(200 * 1024)
  // Minimal APP1 data containing an EXIF TIFF header and a synthetic marker.
  const exif = Buffer.from('45786966000049492a0008000000000000000000', 'hex')
  const app = Buffer.concat([exif, Buffer.from('FILEKIT-TEST-CAMERA')])
  const tagged = Buffer.concat([
    photo.bytes.subarray(0, 2),
    Buffer.from([255, 225, 0, app.length + 2]),
    app,
    photo.bytes.subarray(2),
  ])
  await page.goto('/#/strip')
  await choose(page).setInputFiles(data('with-camera.jpg', tagged, 'image/jpeg'))
  await run(page)
  const stripped = await result(page)
  expect(stripped.bytes.includes('FILEKIT-TEST-CAMERA')).toBe(false)
  expect(stripped.bytes.includes('Exif')).toBe(false)
  expect(await dimensions(page, stripped.bytes)).toEqual([413, 579])
})
test('batch converts files and retries only invalid images', async ({ page }) => {
  await page.goto('/#/convert')
  const sample = data('same.png', await readFile(png), 'image/png')
  await choose(page).setInputFiles([sample, sample, data('invalid.png', 'bad', 'image/png')])
  await run(page)
  await expect(page.locator('.result-panel')).toContainText('2 / 3')
  await expect(page.getByText(/无法读取这张图片/)).toBeVisible()
  await button(page, '重试失败项').click()
  await expect(page.locator('.result-panel')).toContainText('2 / 3')
  const zip = unzipSync((await result(page)).bytes)
  expect(Object.keys(zip)).toEqual(['same.webp', 'same (2).webp'])
  expect(await dimensions(page, zip['same (2).webp'])).toEqual([512, 512])
})
test('renders two photos to a PDF with ordered pages and standard A4 size', async ({ page }) => {
  await page.goto('/#/imgpdf')
  await choose(page).setInputFiles([small, png])
  await page.getByRole('textbox').fill('测试打印')
  await run(page)
  const file = await result(page)
  expect(file.name).toBe('测试打印.pdf')
  expect(await pageWidths(file.bytes)).toEqual([144, 384])
  await page.getByRole('combobox').selectOption('a4')
  await page.getByRole('spinbutton').fill('10')
  await run(page)
  expect(await pageWidths((await result(page)).bytes)).toEqual([595.28, 595.28])
})
test('merges, reorders and splits PDF; detects out-of-range requests', async ({ page }) => {
  await page.goto('/#/merge')
  await choose(page).setInputFiles([
    await makePDF('first.pdf', [100, 240]),
    await makePDF('second.pdf', [300]),
  ])
  await button(page, '上移').last().click()
  await run(page)
  const merged = await result(page)
  expect(await pageWidths(merged.bytes)).toEqual([300, 100, 240])
  await page.goto('/#/split')
  await choose(page).setInputFiles(data('all.pdf', merged.bytes, 'application/pdf'))
  await run(page)
  const zipped = unzipSync((await result(page)).bytes)
  expect(Object.keys(zipped)).toEqual(['all_001.pdf', 'all_002.pdf', 'all_003.pdf'])
  expect(await pageWidths(zipped['all_002.pdf'])).toEqual([100])
  await page.getByRole('combobox').selectOption('range')
  await page.getByRole('textbox').fill('4')
  await run(page)
  await expect(page.locator('.result-panel')).toContainText('页码无效')
  await page.getByRole('textbox').fill('2,1-2')
  await run(page)
  expect(await pageWidths((await result(page)).bytes)).toEqual([100, 300, 100])
})
test('renames, verifies downloaded bytes and keeps only unique files', async ({ page }) => {
  await page.goto('/#/rename')
  const files = [data('中文.txt', 'hello'), data('copy.txt', 'hello'), data('other.txt', 'HELLO')]
  await choose(page).setInputFiles(files)
  await page.getByLabel('前缀', { exact: true }).fill('资料-')
  await expect(page.getByText('→ 资料-002.txt', { exact: true })).toBeVisible()
  await run(page)
  const archive = unzipSync((await result(page)).bytes)
  expect(Object.keys(archive)).toEqual(['资料-001.txt', '资料-002.txt', '资料-003.txt'])
  expect(strFromU8(archive['资料-003.txt'])).toBe('HELLO')
  await page.goto('/#/duplicates')
  await choose(page).setInputFiles(files)
  await run(page)
  await expect(page.getByText('找到 1 组重复文件')).toBeVisible()
  const unique = unzipSync((await result(page)).bytes)
  expect(Object.keys(unique)).toEqual(['中文.txt', 'other.txt'])
  expect(strFromU8(unique['中文.txt'])).toBe('hello')
})
test('clean, diff and download UTF-8 with angle brackets as inert text', async ({ page }) => {
  await page.goto('/#/clean')
  await page.locator('textarea').first().fill('  你好   \n你好\n\n 123  \n<script>demo</script>')
  await page.getByLabel('删除重复行').check()
  await expect(page.locator('textarea').last()).toHaveValue('你好\n123\n<script>demo</script>')
  const cleaned = await download(page, button(page, '下载结果'))
  expect(cleaned.bytes.toString()).toEqual('你好\n123\n<script>demo</script>')
  await page.goto('/#/diff')
  await choose(page).setInputFiles([data('1.txt', 'a\nb'), data('2.txt', 'a\nc')])
  await expect(page.locator('.removed')).toContainText('- b')
  await expect(page.locator('.added')).toContainText('+ c')
  await button(page, '交换').click()
  await expect(page.locator('.removed')).toContainText('- c')
})
test('custom workflow save, export, import and execution', async ({ page }) => {
  await page.goto('/#/flows')
  await button(page, '新建工作流').click()
  await page.getByLabel('工作流名称').fill('Small web images')
  await page.getByRole('spinbutton').fill('150')
  await button(page, '添加步骤').click()
  await page.getByLabel('选择新步骤').selectOption('rename')
  await button(page, '添加步骤').click()
  await button(page, '保存工作流').click()
  await page.reload()
  await page.locator('nav').getByText('工作流').click()
  const recipe = page.locator('.flow-card').filter({ hasText: 'Small web images' })
  const exported = await download(page, recipe.getByRole('button', { name: '导出 JSON' }))
  expect(JSON.parse(exported.bytes.toString()).steps.map((s: { kind: string }) => s.kind)).toEqual([
    'resize',
    'convert',
    'rename',
  ])
  await page
    .locator('input[type=file]')
    .setInputFiles(data('recipe.json', exported.bytes, 'application/json'))
  await choose(page).setInputFiles(png)
  await run(page)
  const output = await result(page)
  expect(output.name).toBe('File_001.webp')
  expect(await dimensions(page, output.bytes)).toEqual([150, 150])
})
test('favorite, filter, search, keyboard, theme and language persist', async ({ page }) => {
  await page.goto('/')
  await button(page, 'PDF').click()
  await expect(page.locator('.tool-launch')).toHaveCount(4)
  await expect(page.getByText('扫描 PDF 转 Word', { exact: true })).toBeVisible()
  await button(page, '收藏PDF 合并').click()
  await button(page, '我的收藏').click()
  await expect(page.locator('.tool-launch')).toHaveCount(1)
  await button(page, '工具箱').click()
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('textbox')).toBeFocused()
  await page.keyboard.type('webp')
  await expect(page.locator('.tool-launch')).toHaveCount(3)
  await button(page, '切换深色').click()
  await button(page, '设置').click()
  await button(page, 'English').click()
  await page.reload()
  await expect(page.locator('html')).toHaveClass('dark')
  await button(page, 'Favorites').click()
  await expect(page.getByText('Merge PDFs', { exact: true })).toBeVisible()
})
test('drag and paste route to compatible tools without sending user data', async ({ page }) => {
  const requests: string[] = []
  await page.goto('/')
  await expect(page.locator('footer')).toContainText('离线可用')
  page.on('request', (req) => {
    if (req.url().startsWith('http')) requests.push(req.method() + ' ' + req.url())
  })
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer()
    data.items.add(new File(['本地测试'], '本地.txt', { type: 'text/plain' }))
    return data
  })
  await page.dispatchEvent('main', 'dragover', { dataTransfer: transfer })
  await expect(page.locator('.drop-overlay')).toBeVisible()
  await page.dispatchEvent('main', 'drop', { dataTransfer: transfer })
  await expect(page.getByRole('dialog')).toContainText('本地.txt')
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    const files = new DataTransfer()
    files.items.add(new File(['hello'], 'clipboard.txt', { type: 'text/plain' }))
    document.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, clipboardData: files }))
  })
  await page.getByRole('dialog').getByText('文本整理').click()
  await expect(page.locator('textarea').first()).toHaveValue('hello')
  expect(requests).toEqual([])
})
test('pause, resume, cancel and re-run a batch without losing the queue', async ({ page }) => {
  await page.goto('/#/convert')
  const blob = await readFile(png)
  const files = Array.from({ length: 32 }, (_, n) => data('test-' + n + '.png', blob, 'image/png'))
  await choose(page).setInputFiles(files)
  await page.locator('.run-button').click()
  await button(page, '暂停').click()
  await expect(button(page, '继续')).toBeVisible()
  await expect(page.locator('.file-actions .spin')).toHaveCount(0)
  await page.locator('nav').getByText('我的收藏').click()
  await expect(page).toHaveURL(/#\/convert$/)
  await button(page, '继续').click()
  await button(page, '取消任务').click()
  await expect(page.locator('.result-panel')).toContainText('任务已取消')
  await expect(page.locator('.file-row')).toHaveCount(32)
  await run(page)
  await expect(page.locator('.result-panel')).toContainText('32 / 32')
  const output = unzipSync((await result(page)).bytes)
  expect(Object.keys(output)).toHaveLength(32)
})
test('folder selection preserves relative input paths and disambiguates the flat ZIP', async ({
  page,
}, testInfo) => {
  const { mkdir, writeFile } = await import('node:fs/promises')
  const root = testInfo.outputPath('folder')
  for (const dir of ['one', 'two']) {
    await mkdir(root + '/' + dir, { recursive: true })
    await writeFile(root + '/' + dir + '/name.txt', dir)
  }
  await page.goto('/#/rename')
  await page.locator('input[webkitdirectory]').setInputFiles(root)
  await expect(page.locator('.file-list')).toContainText('one/name.txt')
  await expect(page.locator('.file-list')).toContainText('two/name.txt')
  await page.getByRole('combobox').selectOption('affix')
  await run(page)
  const zip = unzipSync((await result(page)).bytes)
  expect(Object.keys(zip)).toEqual(['File_name.txt', 'File_name (2).txt'])
})
test('unsupported inputs and malformed workspaces provide a recoverable error', async ({ page }) => {
  await page.goto('/#/rename')
  await choose(page).setInputFiles(data('photo.txt', 'hello'))
  await page.getByRole('spinbutton').first().fill('-1')
  await expect(page.locator('.run-button')).toBeDisabled()
  await page.getByRole('spinbutton').first().fill('0')
  await expect(page.locator('.run-button')).toBeEnabled()
  await page.goto('/#/flows')
  await page.locator('input[type=file]').setInputFiles(data('bad.json', '{"steps":[{"kind":"bad"}]}'))
  await expect(page.getByRole('status')).toContainText('配置无效')
  await page.goto('/#/imgpdf')
  await choose(page).setInputFiles(data('not-supported.txt', 'wrong type'))
  await expect(page.getByRole('status')).toContainText('格式不匹配')
  await expect(page.locator('.run-button')).toBeDisabled()
})
test('small desktop and mobile routes fit without horizontal scrolling', async ({ page }) => {
  await page.goto('/')
  for (const size of [320, 390, 820, 1024, 1440]) {
    await page.setViewportSize({ width: size, height: 860 })
    for (const route of [
      'home',
      'flows',
      'flow',
      'photo',
      'split',
      'clean',
      'diff',
      'rename',
      'favorites',
      'records',
    ]) {
      await page.goto('/#/' + route)
      await expect(page.locator('h1')).toBeVisible()
      const excess = await page.evaluate(() => document.body.scrollWidth - innerWidth)
      expect.soft(excess, route + ' at ' + size + 'px').toBeLessThanOrEqual(0)
    }
  }
})
test('small JPG stays byte-identical and text paste is offered as input', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.setData('text/plain', '粘贴到 FileKit')
    document.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, clipboardData: data }))
  })
  await page.getByRole('dialog').getByText('文本整理').click()
  await expect(page.locator('textarea').first()).toHaveValue('粘贴到 FileKit')
  await page.goto('/#/convert')
  await choose(page).setInputFiles(small)
  await page.getByRole('combobox').selectOption('jpeg')
  await run(page)
  const jpg = await result(page)
  await page.goto('/#/compress')
  await choose(page).setInputFiles(data('under-limit.jpg', jpg.bytes, 'image/jpeg'))
  await run(page)
  expect((await result(page)).bytes.equals(jpg.bytes)).toBe(true)
})
