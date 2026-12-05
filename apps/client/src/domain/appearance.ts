import { t } from './i18n.ts'
import { computed, ref, watch } from 'vue'
export type ThemeMode = 'system' | 'light' | 'dark'
const key = 'morebit.appearance.v1'
const stored = uni.getStorageSync(key)
export const themeMode = ref<ThemeMode>(['system', 'light', 'dark'].includes(stored) ? stored : 'system')
const systemDark = ref(false)
export const appearance = computed(() => themeMode.value === 'system' ? systemDark.value ? 'dark' : 'light' : themeMode.value)
export function applyPageAppearance() {
  // #ifndef H5
  const dark = appearance.value === 'dark', backgroundColor = dark ? '#111827' : '#f4f6fb'
  uni.setBackgroundColor({ backgroundColor })
  uni.setNavigationBarColor({ frontColor: dark ? '#ffffff' : '#000000', backgroundColor })
  // #endif
}
export function setTheme(mode: ThemeMode) {
  if (!['system', 'light', 'dark'].includes(mode)) return
  try { uni.setStorageSync(key, mode) }
  catch { uni.showToast({ title: t('主题设置无法保存，请检查设备空间'), icon: 'none' }); return }
  themeMode.value = mode
}
let initialized = false
export function initializeAppearance() {
  if (initialized) return
  initialized = true
  // #ifdef H5
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  systemDark.value = media.matches
  media.addEventListener('change', event => { systemDark.value = event.matches })
  // #endif
  // #ifndef H5
  systemDark.value = uni.getSystemInfoSync().theme === 'dark'
  uni.onThemeChange?.(event => { systemDark.value = event.theme === 'dark' })
  // #endif
  watch(appearance, scheme => {
    // #ifdef H5
    document.documentElement.dataset.theme = scheme
    document.documentElement.style.colorScheme = scheme
    // #endif
    // #ifndef H5
    applyPageAppearance()
    // #endif
  }, { immediate: true })
  // #ifdef H5
  watch(themeMode, mode => {
    const native = (window as Window & { __TAURI__?: { core: { invoke(command: string, args: object): Promise<unknown> } } }).__TAURI__
    if (native) void native.core.invoke('set_window_theme', { theme: mode }).catch(() => {})
  }, { immediate: true })
  // #endif
}
