// Voo İndirici: bu bilgisayarda çalışır, paneldeki İndirici sayfasından gelen linki indirir.
// Sadece 127.0.0.1 dinler ve sadece panelden gelen isteği kabul eder. Dosyalar İndirilenler\Voo İndirici klasörüne gider.
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readdirSync, copyFileSync, rmSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import { allowedOrigin, readProgress, youtubeUrl, ytdlpArgs } from './lib.mjs'

const PORT = 8765
const bin = join(dirname(fileURLToPath(import.meta.url)), 'bin')
const out = join(homedir(), 'Downloads', 'Voo İndirici')
const ytdlp = join(bin, 'yt-dlp.exe')
const jobs = new Map()
let ffmpegDir = null // bilgisayarda ffmpeg zaten kuruluysa indirilmez

function hasFfmpeg() {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true } catch { return false }
}

async function download(url, path) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url} indirilemedi (${r.status})`)
  await writeFile(path, Buffer.from(await r.arrayBuffer()))
}

// İlk açılışta gereken iki ücretsiz araç resmi yayın sayfalarından indirilir
async function setup() {
  mkdirSync(bin, { recursive: true })
  mkdirSync(out, { recursive: true })
  if (!existsSync(ytdlp)) {
    console.log('yt-dlp indiriliyor (yaklaşık 18 MB)…')
    await download('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe', ytdlp)
  } else {
    // YouTube sık değiştiği için her açılışta güncelle
    try { execFileSync(ytdlp, ['-U'], { stdio: 'ignore', timeout: 60_000 }) } catch { /* güncellenemezse eskisiyle devam */ }
  }
  if (hasFfmpeg()) return
  ffmpegDir = bin
  if (!existsSync(join(bin, 'ffmpeg.exe'))) {
    console.log('ffmpeg indiriliyor (yaklaşık 150 MB, bir kereye mahsus)…')
    const zip = join(bin, 'ffmpeg.zip')
    const tmp = join(bin, 'ffmpeg-tmp')
    await download('https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-win64-gpl.zip', zip)
    mkdirSync(tmp, { recursive: true })
    execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', tmp])
    const inner = join(tmp, readdirSync(tmp)[0], 'bin')
    for (const f of ['ffmpeg.exe', 'ffprobe.exe']) copyFileSync(join(inner, f), join(bin, f))
    rmSync(tmp, { recursive: true, force: true })
    rmSync(zip, { force: true })
  }
}

function start(url, type) {
  const id = String(Date.now())
  const job = { percent: 0, file: null, error: null, done: false }
  jobs.set(id, job)
  const p = spawn(ytdlp, ytdlpArgs(url, type, ffmpegDir, out), { windowsHide: true })
  const errors = []
  createInterface({ input: p.stdout }).on('line', (l) => Object.assign(job, readProgress(l)))
  createInterface({ input: p.stderr }).on('line', (l) => l.startsWith('ERROR') && errors.push(l))
  p.on('error', (e) => Object.assign(job, { done: true, error: e.message }))
  p.on('close', (code) => {
    Object.assign(job, { done: true, error: code === 0 ? null : errors.at(-1) ?? `yt-dlp hata verdi (${code})` })
    console.log(job.error ?? `İndi: ${job.file}`)
  })
  return id
}

function body(req) {
  return new Promise((resolve) => {
    let s = ''
    req.on('data', (c) => { s += c; if (s.length > 4000) req.destroy() })
    req.on('end', () => { try { resolve(JSON.parse(s)) } catch { resolve({}) } })
  })
}

const server = createServer(async (req, res) => {
  const origin = req.headers.origin
  const reply = (status, data) => res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(data))
  if (req.headers.host !== `127.0.0.1:${PORT}` || !allowedOrigin(origin)) return reply(403, { error: 'izin yok' })
  res.setHeader('access-control-allow-origin', origin)
  res.setHeader('vary', 'origin')
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-allow-private-network': 'true' })
    return res.end()
  }
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`)
  if (req.method === 'GET' && u.pathname === '/durum') return reply(200, { ok: true, folder: out })
  if (req.method === 'GET' && u.pathname === '/is') return jobs.has(u.searchParams.get('id')) ? reply(200, jobs.get(u.searchParams.get('id'))) : reply(404, { error: 'iş yok' })
  if (req.method === 'POST' && u.pathname === '/indir' && req.headers['content-type'] === 'application/json') {
    const { url, type } = await body(req)
    const link = youtubeUrl(url)
    if (!link) return reply(400, { error: 'Geçerli bir YouTube linki değil.' })
    return reply(200, { id: start(link, type === 'ses' ? 'ses' : 'video') })
  }
  return reply(404, { error: 'yok' })
})

await setup()
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? 'Voo İndirici zaten açık.' : e.message)
  process.exit(1)
})
server.listen(PORT, '127.0.0.1', () => console.log(`Voo İndirici hazır. Bu pencere açık kaldığı sürece paneldeki İndirici çalışır.\nDosyalar: ${out}`))
