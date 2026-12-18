// Server statis untuk uji PWA: menyajikan build produksi web (e2e/.dist/v1, dibuat `make e2e`) dan mem-proxy /api ke api.
// Versi "v2" diturunkan dari v1 saat start (sw.js berbeda + penanda di index.html) sehingga SW lama dapat dipicu update.
// Kontrol (hanya uji): POST /__e2e/version?v=1|2 mengganti versi yang disajikan; POST /__e2e/offline?on=1|0 mematikan server.
import { createServer, request as httpRequest } from 'node:http'
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../.dist', import.meta.url))
const port = Number(process.env.PWA_PORT ?? 4180)
const api = new URL(process.env.API_ORIGIN ?? 'http://api:8080')

if (!existsSync(join(root, 'v1', 'index.html'))) {
  console.error('e2e/.dist/v1 belum ada: jalankan `make e2e` (membangun web lebih dulu)')
  process.exit(1)
}
const marker = (v) => `<meta name="e2e-build" content="${v}">`
const idx1 = join(root, 'v1', 'index.html')
const html1 = readFileSync(idx1, 'utf8')
if (!html1.includes('e2e-build')) writeFileSync(idx1, html1.replace('</head>', `${marker('v1')}</head>`))
rmSync(join(root, 'v2'), { recursive: true, force: true })
cpSync(join(root, 'v1'), join(root, 'v2'), { recursive: true })
const idx2 = join(root, 'v2', 'index.html')
writeFileSync(idx2, readFileSync(idx2, 'utf8').replace(marker('v1'), marker('v2')))
const sw2 = join(root, 'v2', 'sw.js')
// index.html bersalin revisi baru di precache (seperti build nyata yang isinya berubah), plus byte sw.js berbeda
writeFileSync(sw2, readFileSync(sw2, 'utf8').replace(/\{"revision":"[^"]+","url":"index\.html"\}/, '{"revision":"e2e-v2","url":"index.html"}') + '\n// e2e-build-v2\n')

let version = '1'
let offline = false // simulasi server mati: service worker tidak dapat dikendalikan context.setOffline
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
}

createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/__e2e/version' && req.method === 'POST') {
    version = url.searchParams.get('v') === '2' ? '2' : '1'
    res.writeHead(204).end()
    return
  }
  if (url.pathname === '/__e2e/offline' && req.method === 'POST') {
    offline = url.searchParams.get('on') === '1'
    res.writeHead(204).end()
    return
  }
  if (offline) {
    req.socket.destroy()
    return
  }
  if (url.pathname.startsWith('/api/')) {
    const up = httpRequest(
      { host: api.hostname, port: api.port, path: req.url, method: req.method, headers: { ...req.headers, host: api.host } },
      (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res) },
    )
    up.on('error', () => res.writeHead(502).end())
    req.pipe(up)
    return
  }
  const dir = join(root, `v${version}`)
  let file = join(dir, normalize(url.pathname))
  if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) file = join(dir, 'index.html')
  const body = readFileSync(file)
  const base = file.slice(dir.length + 1)
  const cache = base.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': cache })
  res.end(body)
}).listen(port, '0.0.0.0', () => console.log(`pwa-server :${port}`))
