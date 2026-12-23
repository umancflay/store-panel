// Toplam indirme = Google Play + App Store.
// Play için mağaza sayfasındaki toplam sayaç, App Store için satış raporlarının toplamı kullanılır.
// Biri okunamazsa o mağazanın seçili dönemdeki indirmesi sayılır.
export function totalDownloads(
  playInstalls: number | null | undefined,
  iosDownloads: number | null | undefined,
  recent: { android: number; ios: number },
  platform: 'all' | 'android' | 'ios' = 'all',
): number | null {
  const android = platform === 'ios' ? 0 : playInstalls ?? recent.android
  const ios = platform === 'android' ? 0 : iosDownloads ?? recent.ios
  const sum = android + ios
  if (sum > 0) return sum
  return platform !== 'ios' && playInstalls === 0 ? 0 : null
}
