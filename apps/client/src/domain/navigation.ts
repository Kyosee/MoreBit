import { t } from './i18n.ts'
import { ref } from 'vue'
// #ifdef H5
import type { Router } from 'vue-router'
let navigationInstalled = false
export function prepareNavigation(router: Router) {
  if (navigationInstalled) return
  navigationInstalled = true
  router.beforeResolve(async to => {
    if (!to.matched.length) return { path: '/pages/overview/index', replace: true }
    try {
      await new Promise<void>((resolve, reject) => uni.preloadPage({
        url: to.matched[0]?.aliasOf?.path || to.path,
        success: () => resolve(), fail: reject,
      }))
    } catch {
      notify(t('页面暂时无法打开，请重试'))
      return false
    }
  })
  // uni-app can finish the initial URL before App.onLaunch installs the navigation guard.
  void router.isReady().then(() => {
    if (!router.currentRoute.value.matched.length) return router.replace('/pages/overview/index')
  })
}
// #endif
export const commandPaletteOpen = ref(false)
/** The entry 记一笔 just saved, so the ledger can scroll to it and offer undo when it is new. */
export const savedEntry = ref<{ id: string; created: boolean } | null>(null)
export function financeHomeModules(saved?: string[]): string[] {
  const available = ['actions', 'pending', 'bottom']
  if (!saved) return available
  return saved.filter(id => available.includes(id))
}
export function toggleCommandPalette(next?: boolean) {
  commandPaletteOpen.value = next ?? !commandPaletteOpen.value
}
export const menu = [
  { id: 'overview', label: t('总览'), icon: 'overview', group: '记账' }, { id: 'ledger', label: t('账本'), icon: 'ledger', group: '记账' },
  { id: 'statistics', label: t('统计'), icon: 'chart-pie', group: '记账' }, { id: 'accounts', label: t('账户'), icon: 'wallet', group: '资产' },
  { id: 'assets', label: t('资产'), icon: 'trending-up', group: '资产' }, { id: 'earnings', label: t('收益'), icon: 'hand-coins', group: '资产' },
  { id: 'debts', label: t('还款'), icon: 'credit-card', group: '计划' }, { id: 'wishes', label: t('心愿'), icon: 'wishes', group: '计划' },
  { id: 'plan', label: t('计划'), icon: 'target', group: '计划' },
]
function navigationFailed(error: { errMsg?: string }) {
  if (/Navigation (cancelled|aborted)|redundant navigation/i.test(error.errMsg || '')) return
  notify(t('页面暂时无法打开，请重试'))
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
