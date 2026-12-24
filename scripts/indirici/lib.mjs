// İndirici yardımcısının saf kuralları (testli): hangi link, hangi site, hangi komut.
const HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']
const PANEL = 'https://umancflay.github.io'

export function youtubeUrl(text) {
  try {
    const u = new URL(String(text ?? '').trim())
    return u.protocol === 'https:' && HOSTS.includes(u.hostname) ? u.href : null
  } catch {
    return null
  }
}

// Başka bir site bu bilgisayara indirme yaptıramasın
export const allowedOrigin = (origin) => origin === PANEL || /^http:\/\/localhost:\d+$/.test(origin ?? '')

export function ytdlpArgs(url, type, binDir, outDir) {
  const format = type === 'ses'
    ? ['-x', '--audio-format', 'mp3', '--audio-quality', '0']
    // H.264 her oynatıcıda ve video programında açılır (AV1/VP9 açılmayabiliyor)
    : ['-f', 'bv*+ba/b', '-S', 'vcodec:h264,res,acodec:m4a', '--merge-output-format', 'mp4']
  return [
    '--ignore-config', '--no-playlist', '--windows-filenames', '--newline', '--progress', '--encoding', 'utf-8',
    '--js-runtimes', 'node', ...(binDir ? ['--ffmpeg-location', binDir] : []),
    '-P', outDir, '-o', '%(title).150B [%(id)s].%(ext)s',
    '--print', 'after_move:DOSYA:%(filepath)s',
    ...format, '--', url,
  ]
}

export function readProgress(line) {
  if (line.startsWith('DOSYA:')) return { file: line.slice(6).split(/[\\/]/).pop().trim() }
  const m = /^\[download\]\s+([\d.]+)%/.exec(line)
  return m ? { percent: Math.floor(Number(m[1])) } : null
}
