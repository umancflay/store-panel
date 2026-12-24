// Yorum cevaplarını mağazaya gönderir.
// Gidenler: panelde "Onayla ve gönder" dedikleri; otomatik cevap açıksa seçilen puan ve üstündeki taslaklar.
import { db } from './db.mjs'
import { api as playApi, PUBLISHER } from './play.mjs'
import { api as appleApi } from './appstore.mjs'

const PLAY_LIMIT = 350
const LINK = /https?:\/\/|www\.|\S@\S+\.\S/i // yorum metniyle kandırılmış bir taslak link yayınlamasın

export function pickReplies(reviews, auto) {
  return reviews.filter((r) => {
    const text = r.reply_draft?.trim()
    if (!text || r.store_reply) return false
    if (r.reply_status === 'approved') return true
    if (!auto?.enabled || r.reply_status !== 'draft' || r.rating == null || r.rating < (auto.minRating ?? 1)) return false
    return !LINK.test(text) && !(r.platform === 'android' && text.length > PLAY_LIMIT)
  })
}

async function send(r, games) {
  const [, storeId] = /^(?:play|ios):(.+)$/.exec(r.store_review_id) ?? []
  const text = r.reply_draft.trim()
  if (r.platform === 'ios') {
    await appleApi('/customerReviewResponses', {
      method: 'POST',
      body: { data: { type: 'customerReviewResponses', attributes: { responseBody: text }, relationships: { review: { data: { type: 'customerReviews', id: storeId } } } } },
    })
  } else {
    const pkg = games.find((g) => g.id === r.game_id)?.android_package
    if (!pkg) throw new Error('oyunun paket adı yok')
    await playApi(`${PUBLISHER}/${pkg}/reviews/${encodeURIComponent(storeId)}:reply`, { method: 'POST', body: { replyText: text } })
  }
}

export async function sendReplies() {
  const [setting] = await db('app_settings?select=value&key=eq.auto_reply')
  const reviews = await db('reviews?store_reply=is.null&reply_status=in.(draft,approved)&select=id,store_review_id,game_id,platform,rating,reply_draft,reply_status,store_reply&order=created_at.desc&limit=50')
  const list = pickReplies(reviews, setting?.value)
  if (!list.length) return console.log('Gönderilecek yorum cevabı yok')
  const games = await db('games?select=id,android_package')
  const errors = []
  for (const r of list) {
    try {
      await send(r, games)
      await db(`reviews?id=eq.${r.id}`, 'PATCH', { reply_status: 'sent', store_reply: r.reply_draft.trim() }, 'return=minimal')
    } catch (e) {
      errors.push(`${r.platform}: ${String(e.message).slice(0, 160)}`)
    }
  }
  console.log(`Yorum cevabı: ${list.length - errors.length} gönderildi`)
  if (errors.length) throw new Error(`${errors.length} cevap gönderilemedi. ${errors[0]}`)
}
