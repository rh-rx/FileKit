// Record the production UI with its built-in examples. No personal files or profiles.
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
const dir = 'docs/screenshots/'
await mkdir(dir, { recursive: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 4187, strictPort: false } })
let browser
const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/'
const web = base + 'v1.3.html'
const options = {
  locale: 'zh-CN',
  colorScheme: 'light',
  reducedMotion: 'reduce',
  viewport: { width: 1440, height: 960 },
}
const capture = { animations: 'disabled', caret: 'hide' }
const button = (p, name) => p.getByRole('button', { name, exact: true })
async function settle(p) {
  await p.mouse.move(0, 0)
  await p.evaluate(async () => {
    document.activeElement?.blur()
    window.scrollTo(0, 0)
    await document.fonts.ready
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
}
async function snap(p, id, selector) {
  await settle(p)
  const opts = { path: dir + id + '.png', ...capture }
  if (selector) await p.locator(selector).screenshot(opts)
  else await p.screenshot({ ...opts, fullPage: true })
  console.log('Saved', id)
}
async function open(tool = 'home') {
  const p = await browser.newPage(options)
  p.setDefaultTimeout(75000)
  await p.goto(web + '#/' + tool)
  await expect(p.locator('footer')).toContainText('离线可用')
  return p
}
async function install(p, id) {
  const panel = p.locator('[data-pack="' + id + '"]').first()
  await panel.locator('.primary').click()
  await expect(panel).toHaveClass(/installed/, { timeout: 65000 })
}
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const home = await open()
  await home.setViewportSize({ width: 1440, height: 842 })
  await settle(home)
  await home.screenshot({ ...capture, path: dir + 'start.png' })
  await button(home, 'v1.3 新增 7 项').click()
  await expect(home.locator('.tool-launch')).toHaveCount(7)
  await settle(home)
  await home.screenshot({ ...capture, path: 'docs/new.png', fullPage: true })
  await home.setViewportSize({ width: 1440, height: 1200 })
  await button(home, '设置').click()
  await snap(home, 'packs-web', '.manage-packs')
  for (const id of ['ocr', 'tts', 'asr']) await install(home, id)
  await expect(home.locator('.manage-packs .installed')).toHaveCount(3)
  await snap(home, 'packs-installed', '.manage-packs')
  await home.context().setOffline(true)
  await home.keyboard.press('Escape')
  await home.goto(web + '#/transcribe')
  await home.locator('.v-example-copy button').click()
  await home.getByTestId('run').click()
  await expect(home.getByTestId('save-srt')).toBeEnabled({ timeout: 75000 })
  await expect(home.locator('.s-cue textarea')).toHaveCount(2)
  await home.setViewportSize(options.viewport)
  await snap(home, 'transcribe')
  await home.goto(web + '#/tts')
  await button(home, '填入示例').click()
  await home.locator('.s-readback summary').click()
  await home.getByTestId('run').click()
  await expect(home.getByTestId('result')).toContainText('朗读成品', { timeout: 75000 })
  await snap(home, 'tts')
  await home.close()

  const standalone = await browser.newPage({ ...options, viewport: { width: 1440, height: 1200 } })
  await standalone.goto(base + 'FileKit-Video.html')
  await standalone.context().setOffline(true)
  await button(standalone, '设置').click()
  await expect(standalone.locator('[data-pack=ocr]')).toContainText('内置')
  await snap(standalone, 'packs-local', '.manage-packs')
  await standalone.close()
  for (const id of ['video-compress', 'extract', 'video-convert']) {
    const p = await open(id)
    await p.locator('.v-example-copy button').click()
    const run = p.getByTestId('run')
    await expect(run).toBeEnabled({ timeout: 20000 })
    if (id === 'video-compress') await p.locator('#target-bytes').fill('0.3')
    await run.click()
    await expect(p.getByTestId('download')).toBeVisible({ timeout: 45000 })
    if (id === 'video-compress') await expect(p.getByTestId('result')).toContainText('已达标')
    await p.locator('[data-testid=result] video').evaluateAll((videos) => {
      for (const v of videos) v.currentTime = 2.45
    })
    await p.waitForFunction(() =>
      [...document.querySelectorAll('[data-testid=result] video')].every(
        (v) => !v.seeking && v.readyState >= 2,
      ),
    )
    // Let the native media controls finish their buffering transition after a seek.
    await p.waitForFunction(() =>
      [...document.querySelectorAll('video, audio')].every((v) => !v.seeking && v.readyState >= 3),
    )
    await p.evaluate(() => new Promise((done) => setTimeout(done, 900)))
    await snap(p, id)
    await p.close()
  }
  const workflow = await open('flows')
  await workflow.locator('input[type=file]').first().setInputFiles('docs/example-workflow.json')
  await expect(workflow.getByTestId('select-files')).toBeAttached()
  await workflow.getByTestId('select-files').setInputFiles('docs/sample-photo.png')
  await workflow.locator('.run-button').click()
  await expect(workflow.locator('.report.verified .pass')).toBeVisible({ timeout: 20000 })
  await workflow.locator('.node-title[aria-expanded=true]').click()
  await snap(workflow, 'workflow')
  await workflow.close()
  const english = await open()
  await button(english, '设置').click()
  await button(english, 'English').click()
  await english.keyboard.press('Escape')
  await expect(english.locator('h1')).toContainText('Drop files')
  await english.setViewportSize({ width: 1440, height: 842 })
  await settle(english)
  await english.screenshot({ ...capture, path: dir + 'start-en.png' })
  await english.close()
} finally {
  await browser?.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
}
