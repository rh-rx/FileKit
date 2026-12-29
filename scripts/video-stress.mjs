// Optional Linux-only memory / cancellation audit. Uses ~650 MB of temporary
// disk space and a fresh offline browser for each scenario. No external media.
// RSS includes shared pages, the browser, the renderer and worker processes.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile, writeFile, stat, mkdtemp, mkdir, rm } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
const data = await readFile('dist/FileKit-Video.html', 'utf8')
function memory() {
  const rows = execFileSync('ps', ['-eo', 'pid=,ppid=,rss='], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((r) => r.trim().split(/\s+/).map(Number))
  const linked = new Set([process.pid])
  for (let i = 0; i < 7; i++) for (const [pid, p] of rows) if (linked.has(p)) linked.add(pid)
  return Math.round(
    rows.reduce((n, [pid, p, rss]) => n + (linked.has(pid) && pid !== process.pid ? rss : 0), 0) / 1024,
  )
}
if (process.platform !== 'linux') throw Error('This optional RSS sampler requires Linux ps.')
await mkdir('test-results', { recursive: true })
const scratch = await mkdtemp('test-results/local-video-')
const results = []
try {
  const source = resolve(scratch, '300.mp4')
  const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-n', ...args])
  ff(
    '-filter_threads',
    '1',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=640x360:r=25',
    '-f',
    'lavfi',
    '-i',
    'anullsrc=r=48000:cl=mono',
    '-t',
    '301',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-threads',
    '2',
    '-bf',
    '0',
    '-g',
    '25',
    '-keyint_min',
    '25',
    '-sc_threshold',
    '0',
    '-pix_fmt',
    'yuv420p',
    '-b:v',
    '8M',
    '-minrate',
    '8M',
    '-maxrate',
    '8M',
    '-bufsize',
    '8M',
    '-x264-params',
    'nal-hrd=cbr:force-cfr=1',
    '-c:a',
    'aac',
    '-b:a',
    '64k',
    '-movflags',
    '+faststart',
    source,
  )
  for (const size of [10, 30, 49, 100, 160]) {
    ff(
      '-i',
      source,
      '-c',
      'copy',
      '-t',
      String(size),
      '-movflags',
      '+faststart',
      resolve(scratch, size + '.mp4'),
    )
  }
  for (const [mobile, num, mode] of [
    [false, 30, 'mute'],
    [false, 100, 'mute'],
    [false, 160, 'mute'],
    [false, 300, 'blocked'],
    [true, 10, 'mute'],
    [true, 30, 'mute'],
    [true, 49, 'mute'],
    [true, 100, 'blocked'],
    [false, 100, 'cancel'],
    [false, 30, 'repeat'],
  ]) {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
    let peak = 0,
      base,
      interval,
      stage = 'loading'
    try {
      const p = await browser.newPage(
        mobile
          ? {
              viewport: { width: 390, height: 844 },
              isMobile: true,
              hasTouch: true,
              userAgent:
                'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36',
            }
          : { viewport: { width: 1440, height: 960 } },
      )
      p.setDefaultTimeout(75000)
      await p.context().setOffline(true)
      await p.setContent(data)
      await p.evaluate(() => {
        let create = URL.createObjectURL,
          drop = URL.revokeObjectURL
        window.links = new Set()
        URL.createObjectURL = (b) => {
          const u = create(b)
          links.add(u)
          return u
        }
        URL.revokeObjectURL = (u) => {
          links.delete(u)
          drop(u)
        }
        window.nWorkers = 0
        window.Worker = class extends Worker {
          constructor(...args) {
            super(...args)
            window.nWorkers++
          }
          terminate() {
            window.nWorkers--
            super.terminate()
          }
        }
      })
      await p.locator('.tool-launch').filter({ hasText: '视频去声音' }).click()
      base = peak = memory()
      interval = setInterval(() => {
        peak = Math.max(peak, memory())
      }, 150)
      const path = resolve(scratch, num + '.mp4')
      const bytes = (await stat(path)).size
      const record = {
        browser: browser.version(),
        mobile,
        num,
        mode,
        bytes,
        base,
        times: [],
        memory: [],
        released: [],
      }
      for (let round = 0; round < (mode === 'repeat' ? 5 : 1); round++) {
        stage = 'input'
        const t0 = performance.now()
        await p.getByTestId('select-files').setInputFiles(path)
        await p.locator('.v-run,.v-unavailable[role=alert]').waitFor()
        if (!(await p.locator('.v-run').count()))
          throw Error((await p.locator('.v-unavailable').textContent()).slice(0, 150))
        const t1 = performance.now()
        stage = 'export'
        if (mode === 'blocked') {
          if ((await p.locator('.v-run').isEnabled()) || !(await p.locator('.v-warning').count()))
            throw Error('Expected memory guard')
          record.reason = await p.locator('.v-warning').innerText()
        } else {
          await p.locator('.v-run').click()
          if (mode === 'cancel') {
            await p.locator('.v-progress').filter({ hasText: '正在处理' }).waitFor()
            const a = performance.now()
            await p.getByRole('button', { name: '取消任务', exact: true }).click()
            await p.locator('.v-run').waitFor()
            record.abortMs = Math.round(performance.now() - a)
            if (await p.locator('.v-download').count()) throw Error('Output after cancel')
            await p.locator('.v-run').click()
          }
          await p.locator('.v-result,.v-warning').waitFor()
          if (await p.locator('.v-warning').count())
            throw Error(await p.locator('.v-warning').innerText())
          assert.match(await p.locator('.v-summary').innerText(), /0 条音轨/)
          record.verified = (await p.locator('.v-summary').innerText()).split('\n').slice(1)
        }
        const t2 = performance.now()
        stage = 'release'
        await p.getByRole('button', { name: '清空', exact: true }).click()
        await p.waitForFunction(() => window.nWorkers === 0 && window.links.size === 0)
        record.times.push([Math.round(t1 - t0), Math.round(t2 - t1)])
        record.released.push(await p.evaluate(() => [nWorkers, links.size]))
        record.memory.push(memory())
      }
      record.peak = peak
      record.delta = peak - base
      results.push(record)
      console.log(JSON.stringify(record))
    } catch (e) {
      console.log(mobile, num, mode, stage, e.message.slice(0, 200))
      results.push({ mobile, num, mode, stage, error: String(e).slice(0, 200) })
    } finally {
      clearInterval(interval)
      await browser.close()
    }
    await writeFile('test-results/video-stress.json', JSON.stringify(results, null, 2))
  }

  assert.ok(!results.some((s) => s.error), 'See test-results/video-stress.json for failures')
} finally {
  await rm(scratch, { recursive: true, force: true })
}
