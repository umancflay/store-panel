import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allowedOrigin, readProgress, youtubeUrl, ytdlpArgs } from './lib.mjs'

test('link: sadece YouTube adresleri kabul edilir', () => {
  assert.equal(youtubeUrl('https://youtu.be/abc123'), 'https://youtu.be/abc123')
  assert.equal(youtubeUrl(' https://www.youtube.com/watch?v=abc123 '), 'https://www.youtube.com/watch?v=abc123')
  for (const bad of ['http://youtube.com/watch?v=a', 'https://youtube.com.evil.com/x', 'https://evil.com/?u=youtube.com', '--exec calc', 'file:///c:/x', '', null]) {
    assert.equal(youtubeUrl(bad), null)
  }
})

test('kaynak: sadece panel ve yerel önizleme istek atabilir', () => {
  assert.equal(allowedOrigin('https://umancflay.github.io'), true)
  assert.equal(allowedOrigin('http://localhost:5173'), true)
  assert.equal(allowedOrigin('https://baska-site.com'), false)
  assert.equal(allowedOrigin(undefined), false)
})

test('komut: link her zaman -- işaretinden sonra, tek parça gider', () => {
  const a = ytdlpArgs('https://youtu.be/x', 'ses', 'C:/bin', 'C:/out')
  assert.deepEqual(a.slice(-2), ['--', 'https://youtu.be/x'])
  assert.ok(a.includes('mp3'))
  assert.ok(ytdlpArgs('https://youtu.be/x', 'video', 'C:/bin', 'C:/out').includes('--merge-output-format'))
})

test('ilerleme: yüzde ve biten dosya adı okunur', () => {
  assert.deepEqual(readProgress('[download]  45.3% of 10.00MiB at 1MiB/s'), { percent: 45 })
  assert.deepEqual(readProgress('DOSYA:C:\\Users\\a\\Downloads\\Şarkı [x].mp3'), { file: 'Şarkı [x].mp3' })
  assert.equal(readProgress('[youtube] Extracting URL'), null)
})
