/** Whether the browser runs on iOS or iPadOS, where every browser is Safari underneath. */
export default function isIos(): boolean {
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  // iPhones, iPods, and iPads before iPadOS 13
  if (/iPad|iPhone|iPod/i.test(ua) || /iPad|iPhone|iPod/i.test(platform)) return true;
  // iPadOS 13+ reports MacIntel but has touch points > 1
  return platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}
