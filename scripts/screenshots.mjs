// Recreate the documentation screenshots with the production build and a synthetic local fixture.
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
const server = await preview({ preview: { host: '127.0.0.1', port: 4185, strictPort: false } })
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/v1.3.html'
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    locale: 'zh-CN',
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(12000)
  await page.goto(url)
  await expect(page.locator('footer')).toContainText('离线可用')
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'docs/home.png', fullPage: true, animations: 'disabled' })
  await page.getByRole('button', { name: '报名照助手' }).click()
  await page.getByRole('button', { name: '使用示例照片试一试' }).click()
  await expect(page.locator('.crop canvas')).toBeVisible()
  await page.getByLabel('清除位置与拍摄信息').check()
  await page.locator('.run-button').click()
  await expect(page.locator('.report.verified .pass')).toBeVisible()
  await page.mouse.move(0, 0)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: 'docs/check.png', fullPage: true, animations: 'disabled' })
  await page.goto(url + '#/trim')
  await page.getByRole('button', { name: '试用示例视频' }).click()
  await expect(page.locator('.v-film canvas')).toHaveAttribute('data-ready', 'true')
  await page.getByLabel('起点（秒）').fill('1.3')
  await page.getByLabel('终点（秒）').fill('5.2')
  await page.getByLabel('确认按实际区间导出').check()
  await page.locator('.v-scrub').evaluate((el) => {
    el.value = '2.5'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await page.waitForFunction(() => {
    const video = document.querySelector('video')
    return video && !video.seeking && video.currentTime === 2.5
  })
  await page.mouse.move(0, 0)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: 'docs/video.png', fullPage: true, animations: 'disabled' })
  const snap = async (name) => {
    await page.mouse.move(0, 0)
    await page.evaluate(() => {
      document.activeElement?.blur()
      window.scrollTo(0, 0)
    })
    await page.screenshot({ path: 'docs/' + name + '.png', fullPage: true, animations: 'disabled' })
  }
  await page.goto(url + '#/gif')
  await page.locator('.v-example-copy button').click()
  await page.getByTestId('end').fill('4')
  await page.getByTestId('start').fill('1')
  await page.getByTestId('run').click()
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 20000 })
  await snap('gif')
  await page.goto(url + '#/ocr')
  await page.locator('.pack-panel .primary').click()
  await expect(page.locator('.pack-panel.installed')).toBeVisible({ timeout: 30000 })
  await page.locator('.v-example-copy button').click()
  await page.getByTestId('run').click()
  await expect(page.getByTestId('download')).toBeEnabled({ timeout: 30000 })
  await page.getByTestId('page').selectOption('1')
  await expect(page.getByTestId('page-text')).toHaveValue(/FK-1307/)
  await snap('ocr')
  console.log('Updated FileKit documentation screenshots')
} finally {
  await browser?.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
}
