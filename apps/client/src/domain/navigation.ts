// #ifdef H5
import type { Router } from 'vue-router'
let navigationInstalled = false
export function prepareNavigation(router: Router) {
  if (navigationInstalled) return
  navigationInstalled = true
  router.beforeResolve(async to => {
    try {
      await new Promise<void>((resolve, reject) => uni.preloadPage({
        url: to.matched[0]?.aliasOf?.path || to.path,
        success: () => resolve(), fail: reject,
      }))
    } catch {
      notify('页面暂时无法打开，请重试')
      return false
    }
  })
}
// #endif
export const menu = [
  { id: 'overview', label: '总览', icon: 'overview' }, { id: 'ledger', label: '账本', icon: 'ledger' },
  { id: 'statistics', label: '统计', icon: 'chart' }, { id: 'assets', label: '资产', icon: 'assets' },
  { id: 'earnings', label: '收益', icon: 'hand-coins' }, { id: 'debts', label: '还款', icon: 'wallet' },
  { id: 'wishes', label: '心愿', icon: 'wishes' }
]
function navigationFailed(error: { errMsg?: string }) {
  if (/Navigation (cancelled|aborted)|redundant navigation/i.test(error.errMsg || '')) return
  notify('页面暂时无法打开，请重试')
}
export function go(page: string, args: Record<string, string> = {}, replace = false) {
  const query = Object.entries(args).map(([key, value]) => encodeURIComponent(key) + '=' + encodeURIComponent(value)).join('&')
  const url = `/pages/${page}/index${query ? '?' + query : ''}`
  // #ifdef H5
  const path=window.location.hash.slice(1).split('?')[0]||'/'
  // Browser history can change the visible route before uni-app's cached page stack.
  if(!query&&(path==='/'?'/pages/overview/index':path)===url)return
  if(replace)uni.redirectTo({url, fail: navigationFailed})
  else uni.navigateTo({ url, fail: navigationFailed })
  return
  // #endif
  // #ifndef H5
  const pages=getCurrentPages()
  if (!query && pages[pages.length-1]?.route === url.slice(1)) return
  if (replace||pages.length >= 9) uni.redirectTo({ url, fail: navigationFailed })
  else uni.navigateTo({ url, fail: navigationFailed })
  // #endif
}
export function back(fallback = 'overview') {
  if (getCurrentPages().length > 1) uni.navigateBack({ fail: navigationFailed })
  else go(fallback, {}, true)
}
export function notify(message: string) { uni.showToast({ title: message, icon: 'none' }) }
