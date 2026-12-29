import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { readFile, readdir } from 'node:fs/promises'
import { extname } from 'node:path'

// A separate subdirectory host makes the test independent of Vite's SPA fallback.
test('upgrades from a cache-first shell under a project path and reopens offline', async ({
  page,
  context,
}) => {
  const files = new Map<string, Buffer>()
  const types: Record<string, string> = {
    '.js': 'application/javascript',
    '.mp4': 'video/mp4',
    '.html': 'text/html',
    '.css': 'text/css',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.webmanifest': 'application/manifest+json',
    '.txt': 'text/plain',
  }
  for (const folder of ['', 'assets/']) {
    for (const name of await readdir('dist/' + folder, { withFileTypes: true })) {
      if (!name.isFile() || name.name.startsWith('FileKit')) continue
      files.set('/FileKit/' + folder + name.name, await readFile('dist/' + folder + name.name))
    }
  }
  expect(files.get('/FileKit/index.html')!.equals(files.get('/FileKit/v1.3.html')!)).toBe(true)
  const oldWorker = `
  const key=self.registration.scope+'index.html'
  const name='filekit-'+self.registration.scope+'-legacy'
  self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.add(key))))
  self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
  self.addEventListener('fetch',e=>{
    if(e.request.url===self.registration.scope||e.request.url===key){
      e.respondWith(caches.open(name).then(c=>c.match(key)))
    }
  })
  `
  const oldPage = '<h1>v1.0</h1><script>navigator.serviceWorker.register("./sw.js")</script>'
  let legacy = true
  const server = createServer((req, res) => {
    const path = new URL(req.url!, 'http://localhost').pathname
    const key = path === '/FileKit/' ? '/FileKit/index.html' : path
    const data =
      legacy && key === '/FileKit/index.html'
        ? oldPage
        : legacy && key === '/FileKit/sw.js'
          ? oldWorker
          : files.get(key)
    if (!data) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type', types[extname(key)] ?? 'application/octet-stream')
    res.setHeader('Cache-Control', 'no-store')
    res.end(data)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  try {
    const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/FileKit/'
    await page.goto(url)
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    expect(
      await page.evaluate(async () => (await caches.keys()).some((name) => name.endsWith('-legacy'))),
    ).toBe(true)
    legacy = false
    await page.goto(url + 'v1.3.html#/photo')
    await expect(page.locator('footer')).toContainText('v1.3.0')
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const keys = await caches.keys()
            return keys.length === 1 && !keys[0].endsWith('-legacy')
          }),
        { timeout: 10000 },
      )
      .toBe(true)
    const cached = await page.evaluate(async () => {
      const [name] = await caches.keys()
      return (await (await caches.open(name)).keys()).map((req) => new URL(req.url).pathname)
    })
    await expect(page.locator('footer')).toContainText('离线可用')
    expect(cached).toContain('/FileKit/index.html')
    expect(cached).toContain('/FileKit/v1.3.html')
    expect(cached.some((key) => /\/assets\/video-[a-f0-9]+\.js$/.test(key))).toBe(true)
    expect(cached.some((key) => /\/assets\/sample-[a-f0-9]+\.mp4$/.test(key))).toBe(true)
    expect(cached.every((p) => p.startsWith('/FileKit/'))).toBe(true)
    await context.setOffline(true)
    await page.reload()
    await page.getByRole('button', { name: '使用示例照片试一试' }).click()
    await page.locator('.run-button').click()
    await expect(page.locator('.report.verified .pass')).toBeVisible()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.result-panel .primary').click(),
    ])
    expect((await readFile(await download.path())).length).toBeLessThanOrEqual(204800)
    expect(
      await page.evaluate(async () => {
        const [name] = await caches.keys()
        return (await (await caches.open(name)).keys()).map((req) => new URL(req.url).pathname)
      }),
    ).toEqual(cached)
    await page.goto(url)
    await expect(page.locator('.tool-launch')).toHaveCount(22)
    await expect(page.locator('footer')).toContainText('v1.3.0')
    await page.goto(url + 'v1.3.html#/mute')
    await page.getByRole('button', { name: '试用示例视频' }).click()
    await page.locator('.v-run').click()
    await expect(page.locator('.v-result')).toContainText('0 条音轨')
  } finally {
    server.closeAllConnections()
    await new Promise<void>((done) => server.close(() => done()))
  }
})
