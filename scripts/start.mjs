// Zero-dependency loopback server for the prebuilt release.
import { createServer } from 'node:http'
import { createReadStream, existsSync } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, sep, extname } from 'node:path'
import { spawn } from 'node:child_process'
const root = fileURLToPath(new URL('../dist/', import.meta.url))
if (!existsSync(root + 'v1.3.html')) {
  console.error('Missing dist. Use the full ZIP or run npm ci and npm run build:full.')
  process.exit(1)
}
const base = (await realpath(root)) + sep
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
  '.bin': 'application/octet-stream',
}
const host = '127.0.0.1'
let port = 8765
const server = createServer(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method) || req.headers.host !== host + ':' + port)
    return res.writeHead(403).end()
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://' + host).pathname)
    const name = path === '/' ? 'index.html' : path.slice(1)
    if (!/^[\w.-]+(?:\/[\w.-]+)*$/.test(name)) throw Error()
    const file = await realpath(resolve(root, name))
    if (!file.startsWith(base) || !Object.hasOwn(mime, extname(file))) throw Error()
    const info = await stat(file)
    if (!info.isFile()) throw Error()
    res.writeHead(200, {
      'Content-Type': mime[extname(file)],
      'Content-Length': info.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-origin',
    })
    if (req.method === 'HEAD') return res.end()
    const stream = createReadStream(file)
    stream.on('error', () => res.destroy())
    res.on('close', () => stream.destroy())
    stream.pipe(res)
  } catch {
    res.writeHead(404).end()
  }
})
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE' && port === 8765) {
    port = 0
    server.listen(port, host)
  } else {
    console.error(error.message)
    process.exitCode = 1
  }
})
server.on('listening', () => {
  port = server.address().port
  const address = 'http://' + host + ':' + port + '/v1.3.html'
  console.log('FileKit 1.3.0  ' + address + '\nCtrl+C to stop the local server.')
  if (process.argv.includes('--open')) {
    const [cmd, ...args] =
      process.platform === 'win32'
        ? ['rundll32.exe', 'url.dll,FileProtocolHandler']
        : process.platform === 'darwin'
          ? ['open']
          : ['xdg-open']
    const child = spawn(cmd, [...args, address], { detached: true, stdio: 'ignore' })
    child.on('error', () => console.log('Open the URL above in your browser.'))
    child.unref()
  }
})

server.listen(port, host)
