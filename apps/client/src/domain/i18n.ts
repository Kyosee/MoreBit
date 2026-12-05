import en from '../locale/en/index.ts'

/**
 * Interface text is written in Simplified Chinese and used as the message key, so the Chinese
 * screens stay exactly as written and `t()` only looks up the English text. Stored values
 * (categories, certificates, profile names) stay Chinese; translate them where they are shown.
 *
 * The language is read once at startup and changing it reloads the app, so labels built when a
 * module loads stay in the same language. This keeps the domain free of Vue and uni-app: outside
 * the app (unit tests) everything is Chinese.
 */
export type Locale = 'zh-CN' | 'en'
export type LocaleSetting = 'system' | Locale

const storageKey = 'morebit-locale'
const dictionaries: Record<Locale, Record<string, string>> = { 'zh-CN': {}, en }

// Unit tests run in Node, which also has a navigator and may stub `uni`; they always use the source language.
const inNode = Boolean((globalThis as { process?: { versions?: { node?: string } } }).process?.versions?.node)

function systemLocale(): Locale {
  if (typeof uni === 'undefined' || inNode) return 'zh-CN'
  let language = ''
  // #ifdef H5
  language = navigator.languages?.[0] || navigator.language || ''
  // #endif
  // #ifndef H5
  try { language = uni.getSystemInfoSync().language || '' } catch { /* Fall back to Chinese. */ }
  // #endif
  return !language || /^zh\b/i.test(language) ? 'zh-CN' : 'en'
}

function readSetting(): LocaleSetting {
  if (typeof uni === 'undefined' || inNode) return 'system'
  try {
    const saved = uni.getStorageSync(storageKey)
    return saved === 'zh-CN' || saved === 'en' ? saved : 'system'
  } catch { return 'system' }
}

/** A per-device choice: two people sharing one synced ledger can read it in different languages. */
export const localeSetting: LocaleSetting = readSetting()
let active: Locale = localeSetting === 'system' ? systemLocale() : localeSetting

export function currentLocale(): Locale {
  return active
}

/** Saves the choice for the next start; the caller reloads the app. Returns false when it cannot be saved. */
export function saveLocale(next: LocaleSetting): boolean {
  try {
    uni.setStorageSync(storageKey, next)
    return true
  } catch { return false }
}

/** Switches the language in place. Only tests use this; the app saves the choice and reloads. */
export function switchLocale(next: Locale) {
  active = next
}

export function applyDocumentLocale() {
  // #ifdef H5
  if (typeof document !== 'undefined') document.documentElement.lang = active
  // #endif
}

/**
 * `t('已记入 {count} 笔', { count })`: placeholders are kept in both languages. An English entry
 * written as "singular||plural" picks the singular form when the first number parameter is 1.
 * A stored value such as `t(row.category)` shows its English name when it is a preset, and
 * otherwise as typed; a missing value shows as nothing.
 */
export function t(source: string | null | undefined, params?: Record<string, unknown>): string {
  if (source == null) return ''
  const dictionary = dictionaries[active]
  // Own keys only: a stored value such as "constructor" is not a translation.
  let text = Object.prototype.hasOwnProperty.call(dictionary, source) ? dictionary[source] : source
  if (text.includes('||')) {
    const [one, other] = text.split('||')
    text = params && Object.values(params).find(value => typeof value === 'number') === 1 ? one : other
  }
  // Like a template interpolation, a missing value shows as nothing.
  return params ? text.replace(/\{(\w+)\}/g, (match, key: string) => key in params ? String(params[key] ?? '') : match) : text
}

const weekdays = { 'zh-CN': ['周日', '周一', '周二', '周三', '周四', '周五', '周六'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] }
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "12 月 4 日" / "Dec 4" for a YYYY-MM-DD day. */
export function monthDay(value: string): string {
  const month = Number(value.slice(5, 7)), date = Number(value.slice(8, 10))
  return active === 'en' ? `${months[month - 1]} ${date}` : `${month} 月 ${date} 日`
}

/** "2026 年 12 月" / "Dec 2026" for a YYYY-MM month. */
export function yearMonth(value: string): string {
  const year = value.slice(0, 4), month = Number(value.slice(5, 7))
  return active === 'en' ? `${months[month - 1]} ${year}` : `${year} 年 ${month} 月`
}

/** "周五" / "Fri" for a YYYY-MM-DD day. */
export function weekday(value: string): string {
  return weekdays[active][new Date(value + 'T00:00:00Z').getUTCDay()]
}
