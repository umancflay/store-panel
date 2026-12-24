import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pickReplies } from './replies.mjs'

const r = (o) => ({ id: 1, platform: 'ios', rating: 5, reply_draft: 'Teşekkürler!', reply_status: 'draft', store_reply: null, ...o })
const ids = (list) => list.map((x) => x.id)

test('cevap: otomatik kapalıyken sadece onaylananlar gider', () => {
  assert.deepEqual(ids(pickReplies([r({ id: 1 }), r({ id: 2, reply_status: 'approved' })], { enabled: false })), [2])
  assert.deepEqual(ids(pickReplies([r({ id: 1 })], undefined)), [])
})

test('cevap: otomatik açıkken seçilen puanın altı onay bekler', () => {
  const list = [r({ id: 1, rating: 5 }), r({ id: 2, rating: 2 }), r({ id: 3, rating: null })]
  assert.deepEqual(ids(pickReplies(list, { enabled: true, minRating: 4 })), [1])
  assert.deepEqual(ids(pickReplies(list, { enabled: true, minRating: 1 })), [1, 2])
})

test('cevap: zaten cevaplanan, boş, reddedilen ve gönderilen atlanır', () => {
  const list = [r({ id: 1, store_reply: 'var' }), r({ id: 2, reply_draft: '  ' }), r({ id: 3, reply_status: 'rejected' }), r({ id: 4, reply_status: 'sent' })]
  assert.deepEqual(pickReplies(list, { enabled: true, minRating: 1 }), [])
})

test('cevap: otomatik gönderimde link, e-posta ve Play için uzun metin tutulur', () => {
  const list = [
    r({ id: 1, reply_draft: 'Bak: https://ornek.com' }),
    r({ id: 2, reply_draft: 'Yaz: a@b.com' }),
    r({ id: 3, platform: 'android', reply_draft: 'a'.repeat(351) }),
    r({ id: 4, reply_draft: 'a'.repeat(351) }),
  ]
  assert.deepEqual(ids(pickReplies(list, { enabled: true, minRating: 1 })), [4])
  assert.deepEqual(ids(pickReplies([r({ id: 5, reply_status: 'approved', reply_draft: 'Yaz: a@b.com' })], { enabled: false })), [5])
})
