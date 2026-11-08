import { useState } from 'react'
import { Check, Copy, ExternalLink, KeyRound, Link2, Link2Off, RefreshCw } from 'lucide-react'
import { supabase, isDemo } from '../lib/supabase'
import { useData } from '../lib/data'
import { useStore } from '../lib/store'
import { trDateTime, useSetting } from '../lib/rows'

// Reklam verilen platformları bağlama: her biri için durum ve adım adım kurulum.
// Google Ads: geliştirici izni beklemeden, hesabın içindeki betik (Araçlar › Komut Dosyaları) her saat kampanya sonuçlarını
// panele gönderir (supabase/phase12-ads-ingest.sql › ingest_ads). Sadece okuma: kampanya açmaz, bütçe değiştirmez.

const SUPA = import.meta.env.VITE_SUPABASE_URL as string | undefined
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

function adsScript(key: string) {
  return `// Voo Game Studio paneli, betik sürüm 3: kampanyaları (yeni açılanlar dahil), durumlarını, bütçelerini,
// reklam onaylarını, günlük sonuçları (bugün dahil) ve ülke kırılımını panele gönderir. Sadece okur, hiçbir şeyi değiştirmez.
var PANEL = '${SUPA}/rest/v1/rpc/ingest_ads';
var APIKEY = '${ANON}';
var KEY = '${key}';

function each(q, fn) { var it = AdsApp.search(q); while (it.hasNext()) fn(it.next()); }

function main() {
  var acc = AdsApp.currentAccount();
  var tz = acc.getTimeZone();
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var from = Utilities.formatDate(new Date(Date.now() - 30 * 864e5), tz, 'yyyy-MM-dd');
  var range = "segments.date BETWEEN '" + from + "' AND '" + today + "'";

  // 1) Günlük sonuçlar (bugün dahil)
  var rows = [];
  each('SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, ' +
    'campaign.app_campaign_setting.app_id, segments.date, metrics.cost_micros, metrics.impressions, ' +
    'metrics.clicks, metrics.conversions FROM campaign WHERE ' + range, function (r) {
    var app = r.campaign.appCampaignSetting || {};
    rows.push({
      id: String(r.campaign.id), name: r.campaign.name, status: r.campaign.status,
      channel: r.campaign.advertisingChannelType, appId: app.appId || null, date: r.segments.date,
      cost: Number(r.metrics.costMicros || 0) / 1e6, impressions: Number(r.metrics.impressions || 0),
      clicks: Number(r.metrics.clicks || 0), conversions: Number(r.metrics.conversions || 0),
      installs: r.campaign.advertisingChannelType === 'MULTI_CHANNEL' ? Number(r.metrics.conversions || 0) : 0
    });
  });
  var payload = { v: 3, platform: 'google_ads', account: acc.getCustomerId(), currency: acc.getCurrencyCode(), rows: rows };

  // 2) Kampanya listesi ve durumu (hiç gösterim almamış yeni kampanyalar dahil)
  try {
    var camps = {};
    each('SELECT campaign.id, campaign.name, campaign.status, campaign.serving_status, campaign.primary_status, ' +
      'campaign.primary_status_reasons, campaign.advertising_channel_type, campaign.advertising_channel_sub_type, ' +
      'campaign.app_campaign_setting.app_id, campaign.app_campaign_setting.bidding_strategy_goal_type, ' +
      "campaign.bidding_strategy_type, campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED'", function (r) {
      var c = r.campaign, app = c.appCampaignSetting || {};
      camps[c.id] = {
        id: String(c.id), name: c.name, status: c.status, serving: c.servingStatus || null,
        primary: c.primaryStatus || null, reasons: c.primaryStatusReasons || [],
        channel: c.advertisingChannelType, subChannel: c.advertisingChannelSubType || null,
        appId: app.appId || null, goal: app.biddingStrategyGoalType || null, bidding: c.biddingStrategyType || null,
        budget: r.campaignBudget ? Number(r.campaignBudget.amountMicros || 0) / 1e6 : null, targetCpa: null
      };
    });
    try {
      each("SELECT campaign.id, campaign.target_cpa.target_cpa_micros, campaign.maximize_conversions.target_cpa_micros FROM campaign WHERE campaign.status != 'REMOVED'", function (r) {
        var c = camps[r.campaign.id]; if (!c) return;
        var t = (r.campaign.targetCpa && r.campaign.targetCpa.targetCpaMicros) || (r.campaign.maximizeConversions && r.campaign.maximizeConversions.targetCpaMicros);
        if (t) c.targetCpa = Number(t) / 1e6;
      });
    } catch (e) { Logger.log('Teklif hedefi alınamadı: ' + e); }
    payload.campaigns = Object.keys(camps).map(function (k) { return camps[k]; });
  } catch (e) { Logger.log('Kampanya listesi alınamadı: ' + e); }

  // 3) Reklamların onay durumu (kampanya başına onaylı / incelemede / reddedilen)
  try {
    var ads = {};
    each("SELECT campaign.id, ad_group_ad.status, ad_group_ad.policy_summary.approval_status, ad_group_ad.policy_summary.review_status FROM ad_group_ad WHERE ad_group_ad.status != 'REMOVED'", function (r) {
      var a = ads[r.campaign.id] || (ads[r.campaign.id] = { campaignId: String(r.campaign.id), total: 0, approved: 0, review: 0, limited: 0, disapproved: 0, paused: 0 });
      var p = r.adGroupAd.policySummary || {};
      a.total++;
      if (r.adGroupAd.status === 'PAUSED') a.paused++;
      if (p.approvalStatus === 'DISAPPROVED') a.disapproved++;
      else if (p.approvalStatus === 'APPROVED_LIMITED' || p.approvalStatus === 'AREA_OF_INTEREST_ONLY') a.limited++;
      else if (p.reviewStatus === 'REVIEW_IN_PROGRESS' || p.reviewStatus === 'UNDER_APPEAL' || p.approvalStatus === 'UNKNOWN') a.review++;
      else if (p.approvalStatus === 'APPROVED') a.approved++;
    });
    payload.ads = Object.keys(ads).map(function (k) { return ads[k]; });
  } catch (e) { Logger.log('Reklam onayları alınamadı: ' + e); }

  // 4) Ülke kırılımı (son 30 gün toplamı)
  try {
    var sum = {}, ids = {};
    each('SELECT campaign.id, geographic_view.country_criterion_id, metrics.cost_micros, ' +
      'metrics.impressions, metrics.clicks, metrics.conversions FROM geographic_view WHERE ' + range, function (g) {
      var cid = String(g.geographicView.countryCriterionId || '');
      if (!cid) return;
      var k = g.campaign.id + '|' + cid;
      var s = sum[k] || (sum[k] = { campaignId: String(g.campaign.id), geo: cid, cost: 0, impressions: 0, clicks: 0, conversions: 0 });
      s.cost += Number(g.metrics.costMicros || 0) / 1e6; s.impressions += Number(g.metrics.impressions || 0);
      s.clicks += Number(g.metrics.clicks || 0); s.conversions += Number(g.metrics.conversions || 0);
      ids[cid] = true;
    });
    var codes = {}, list = Object.keys(ids);
    if (list.length) {
      each('SELECT geo_target_constant.id, geo_target_constant.country_code FROM geo_target_constant ' +
        'WHERE geo_target_constant.id IN (' + list.join(',') + ')', function (r) { codes[String(r.geoTargetConstant.id)] = r.geoTargetConstant.countryCode; });
    }
    payload.breakdowns = Object.keys(sum).map(function (k) { var s = sum[k]; s.key = codes[s.geo] || ''; delete s.geo; return s; })
      .filter(function (s) { return s.key && (s.cost > 0 || s.impressions > 0); });
  } catch (e) { Logger.log('Ülke kırılımı alınamadı: ' + e); }

  var res = UrlFetchApp.fetch(PANEL, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: APIKEY },
    payload: JSON.stringify({ p_key: KEY, p_payload: payload })
  });
  Logger.log('Panel: ' + res.getResponseCode() + ' ' + res.getContentText());
  Logger.log('Kampanya: ' + (payload.campaigns ? payload.campaigns.length : '?') + ', günlük satır: ' + rows.length);
}
`
}

type Guide = { id: string; name: string; why: string; steps: string[]; link: string; linkLabel: string }
const GUIDES: Guide[] = [
  {
    id: 'tiktok', name: 'TikTok Ads',
    why: 'Kişisel TikTok hesabın reklam için yetmez; ücretsiz bir TikTok for Business reklam hesabı gerekir (kişisel hesabınla açılır).',
    steps: [
      'ads.tiktok.com\'a gir, "Create an ad / Hemen başla"ya bas, TikTok hesabınla giriş yap.',
      'Ülke: Türkiye, saat dilimi: İstanbul, para birimi: TRY seç; şirket adı: Voo Game Studio.',
      'Ödeme yöntemi eklemen gerekmez; sadece hesap açılsın (reklam vermeden durur).',
      'Bitince bana "TikTok hesabı açıldı" yaz: veri bağlantısını (TikTok geliştirici izni, 1–3 gün) birlikte başlatalım.',
    ],
    link: 'https://ads.tiktok.com/', linkLabel: 'TikTok for Business',
  },
  {
    id: 'apple_ads', name: 'Apple Search Ads',
    why: 'App Store aramasında en üstte çıkmak için. Apple geliştirici hesabınla ücretsiz açılır; reklam vermedikçe para çekmez.',
    steps: [
      'ads.apple.com\'a gir, Apple geliştirici hesabındaki Apple ID ile giriş yap.',
      '"Apple Search Ads Advanced" seç (Basic değil), ülke Türkiye, para birimi TRY.',
      'Hesap açılınca: Hesap Ayarları › Kullanıcı Yönetimi › kendine "API Account Read Only" rolünü ver.',
      'Bana "Apple Ads açıldı" yaz: API anahtarını (sertifika) birlikte oluşturup panele bağlayalım.',
    ],
    link: 'https://ads.apple.com/', linkLabel: 'Apple Search Ads',
  },
  {
    id: 'unity_ads', name: 'Unity Ads (kullanıcı kazanımı)',
    why: 'Unity oyunlarında reklam vererek oyuncu kazanmak için. Unity hesabınla açılır.',
    steps: [
      'cloud.unity.com › Grow › Unity Ads User Acquisition\'a gir (Unity hesabınla).',
      'Organizasyonun Voo Game Studio olduğundan emin ol; kampanya açmadan durabilirsin.',
      'Kampanya açtığında bana yaz: istatistik API anahtarını panele bağlarız.',
    ],
    link: 'https://cloud.unity.com/', linkLabel: 'Unity Cloud',
  },
]

export default function AdConnect() {
  const { connections, demo } = useData()
  const { toast } = useStore()
  const [ingest, saveIngest] = useSetting<{ key: string; at: string | null }>('ads_ingest_key', { key: '', at: null })
  const [showScript, setShowScript] = useState(false)
  const conn = (id: string) => connections.find((c) => c.source === id)
  const google = conn('google_ads')
  const googleOn = google?.status === 'connected' && !demo

  async function prepare(renew = false) {
    if (isDemo || !supabase) return toast('Demo modda çalışmaz', 'info')
    if (!ingest.key || renew) {
      const bytes = crypto.getRandomValues(new Uint8Array(24))
      const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
      await saveIngest({ key, at: new Date().toISOString() }).catch((e) => toast('Anahtar kaydedilemedi: ' + e.message, 'warn'))
      if (renew) toast('Yeni anahtar üretildi: Google Ads\'teki betiği yenisiyle değiştir', 'info')
    }
    setShowScript(true)
  }
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast('Betik panoya kopyalandı'))

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <div className="card-title">Reklam hesapları</div>
          <div className="card-sub">Sadece okuma: panel kampanya açmaz, bütçe değiştirmez. Her platformun yanında ne yapman gerektiği yazıyor.</div>
        </div>
      </div>

      <div className="adc-list">
        <div className={`adc ${googleOn ? 'on' : ''}`}>
          <div className="adc-head">
            <span className="adc-ico">{googleOn ? <Link2 size={16} /> : <Link2Off size={16} />}</span>
            <div className="grow">
              <b>Google Ads</b>
              <div className="muted small">{googleOn ? `${google?.message ?? ''} · son veri ${google?.last_sync_at ? trDateTime(google.last_sync_at) : '—'}` : 'Hesabın var (voogamestudio@gmail.com). Bir betik yapıştırınca her saat veri gelir; Google onayı beklemek gerekmez.'}</div>
            </div>
            <span className={`badge ${googleOn ? 'b-ok' : 'b-warning'}`}>{googleOn ? 'Bağlı' : 'Kurulum bekliyor'}</span>
          </div>
          {googleOn && !/betik v[3-9]/.test(google?.message ?? '') && (
            <div className="adc-update small">Yeni betik hazır (sürüm 3): yeni açılan kampanyaları, <b>bugünün harcamasını</b>, kampanya durumunu, bütçeyi, reklam onaylarını ve ülkeleri de gönderiyor. "Betiği göster" › kopyala › Google Ads'teki "Voo Panel" betiğinin içini silip yapıştır › Kaydet.</div>
          )}
          {!showScript ? (
            <button type="button" className="btn btn-primary sm" onClick={() => prepare()}><KeyRound size={13} /> {googleOn ? 'Betiği göster' : 'Kurulumu başlat'}</button>
          ) : (
            <div className="adc-setup">
              <ol>
                <li>Google Ads'te üstteki <b>Araçlar</b> (anahtar simgesi) › <b>Toplu işlemler</b> › <b>Komut Dosyaları</b>'na gir.</li>
                <li>Mavi <b>+</b> › <b>Yeni komut dosyası</b>. İçindeki her şeyi sil, aşağıdaki betiği yapıştır; adını "Voo Panel" yap.</li>
                <li>Sarı şeritteki <b>Yetkilendir</b>'e bas, voogamestudio@gmail.com'u seç, izin ver.</li>
                <li><b>Çalıştır</b>'a bas; altta "Panel: 200" yazarsa tamam. Sonra <b>Sıklık: Saatlik</b> seçip kaydet.</li>
              </ol>
              <div className="flex" style={{ gap: 8 }}>
                <button type="button" className="btn btn-green sm" onClick={() => copy(adsScript(ingest.key))} disabled={!ingest.key}><Copy size={12} /> Betiği kopyala</button>
                <a className="btn sm" href="https://ads.google.com/aw/bulk/scripts/management" target="_blank" rel="noreferrer"><ExternalLink size={12} /> Komut Dosyaları sayfasını aç</a>
                <button type="button" className="btn btn-ghost sm" onClick={() => prepare(true)} title="Eski betik çalışmaz olur"><RefreshCw size={12} /> Anahtarı yenile</button>
              </div>
              <div className="muted" style={{ fontSize: 10 }}>Betikteki anahtar sadece senin Google Ads hesabında durur; panel dışında kimse kullanamaz. Paylaşma.</div>
            </div>
          )}
        </div>

        <div className={`adc ${conn('meta')?.status === 'connected' && !demo ? 'on' : ''}`}>
          <div className="adc-head">
            <span className="adc-ico"><Link2 size={16} /></span>
            <div className="grow"><b>Meta (Facebook/Instagram)</b><div className="muted small">{conn('meta')?.message ?? 'Bağlı; her gün güncellenir.'}</div></div>
            <span className={`badge ${conn('meta')?.status === 'connected' ? 'b-ok' : 'b-muted'}`}>{conn('meta')?.status === 'connected' ? 'Bağlı' : 'Bağlı değil'}</span>
          </div>
        </div>

        {GUIDES.map((g) => {
          const on = conn(g.id)?.status === 'connected' && !demo
          return (
            <details key={g.id} className={`adc ${on ? 'on' : ''}`}>
              <summary className="adc-head">
                <span className="adc-ico">{on ? <Link2 size={16} /> : <Link2Off size={16} />}</span>
                <div className="grow"><b>{g.name}</b><div className="muted small">{on ? conn(g.id)?.message : g.why}</div></div>
                <span className={`badge ${on ? 'b-ok' : 'b-muted'}`}>{on ? 'Bağlı' : 'Hesap gerekli'}</span>
              </summary>
              <ol className="adc-steps">{g.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
              <a className="btn sm" href={g.link} target="_blank" rel="noreferrer"><ExternalLink size={12} /> {g.linkLabel}</a>
            </details>
          )
        })}
      </div>
      <div className="muted small flex" style={{ gap: 6, marginTop: 10 }}><Check size={12} /> Hesap açmak ve giriş yapmak senin işin; sonrasını ben bağlarım.</div>
    </section>
  )
}
