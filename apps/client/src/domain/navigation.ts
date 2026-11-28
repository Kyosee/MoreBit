export const menu = [
  { id: 'overview', label: '总览', icon: 'overview' }, { id: 'ledger', label: '账本', icon: 'ledger' },
  { id: 'assets', label: '资产', icon: 'assets' }, { id: 'wishes', label: '心愿', icon: 'wishes' }, { id: 'room', label: '小屋', icon: 'room' }
]
export function go(page: string, args: Record<string, string> = {}, replace = false) {
  const query = Object.entries(args).map(([key, value]) => encodeURIComponent(key) + '=' + encodeURIComponent(value)).join('&')
  const url = `/pages/${page}/index${query ? '?' + query : ''}`
  const pages=getCurrentPages()
  if (!query && pages[pages.length-1]?.route === url.slice(1)) return
  if (replace) { uni.redirectTo({ url }); return }
  // #ifdef H5
  uni.navigateTo({ url })
  return
  // #endif
  // #ifndef H5
  if (getCurrentPages().length >= 9) uni.redirectTo({ url })
  else uni.navigateTo({ url })
  // #endif
}
export function back(fallback = 'overview') {
  if (getCurrentPages().length > 1) uni.navigateBack()
  else go(fallback, {}, true)
}
export function notify(message: string) { uni.showToast({ title: message, icon: 'none' }) }
