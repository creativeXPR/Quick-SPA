// Runs tests/index.html in headless Chrome and exits with the result (no dependencies).
//   npm test        (or: node scripts/test.mjs)
// Chrome is found at its usual place; set CHROME=/path/to/chrome to use another.
// Outside servers (fonts, Firebase) are blocked during tests; NET=1 allows them.
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' }
const server = createServer((req, res) => {
  const p = join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (!p.startsWith(ROOT) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); return res.end('not found') }
  res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
  createReadStream(p).pipe(res)
}).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
const url = `http://127.0.0.1:${server.address().port}/tests/index.html`

const CHROME = process.env.CHROME || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((p) => existsSync(p))
if (!CHROME) { console.error('Chrome not found: set CHROME=/path/to/chrome'); process.exit(2) }
const profile = mkdtempSync(join(tmpdir(), 'spa-test-'))
const PORT = 9300 + Math.floor(Math.random() * 500)
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const done = (code) => { try { chrome.kill() } catch { /* gone */ } server.close(); setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }) } catch { /* locked */ } process.exit(code) }, 300) }

let target
for (let i = 0; i < 50 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page') } catch { /* starting */ } }
if (!target) { console.error('Chrome did not start'); done(2) }
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let seq = 0
const waiting = new Map()
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data)
  if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id) }
  if (d.method === 'Runtime.exceptionThrown') console.error('  page error:', d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text)
})
const cdp = (method, params = {}) => new Promise((res) => { const id = ++seq; waiting.set(id, (d) => res(d.result)); ws.send(JSON.stringify({ id, method, params })) })
await cdp('Runtime.enable')
// Tests never wait on outside servers (fonts, Firebase): a hanging stylesheet would stop every
// script after it. NET=1 lets them through (for tests that need the network on purpose).
if (!process.env.NET) { await cdp('Network.enable'); await cdp('Network.setBlockedURLs', { urls: ['*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*', '*://www.gstatic.com/*', '*://*.googleapis.com/*', '*://*.firebaseapp.com/*', '*://www.google.com/recaptcha/*'] }) }
await cdp('Page.navigate', { url })
let r = null
for (let i = 0; i < 300 && !r; i++) { await sleep(100); r = (await cdp('Runtime.evaluate', { expression: 'window.__results', returnByValue: true })).result?.value }
if (!r) { console.error('The tests did not finish in 30 s'); done(1) }
for (const t of r.results) console.log(`${t.ok ? '✓' : '✗'} ${t.name}${t.ok ? '' : `\n    ${t.error}`}`)
console.log(`\n${r.passed} passed, ${r.failed} failed`)
done(r.failed ? 1 : 0)
