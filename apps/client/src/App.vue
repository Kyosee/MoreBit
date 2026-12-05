<script setup lang="ts">
import { applyDocumentLocale, t } from './domain/i18n'
import { onHide, onLaunch, onShow } from '@dcloudio/uni-app'
import { edit, today, ledger, scheduleSync, resumeSync, suspendSync, uuid, flushLocalMirror, storageReady } from './domain/store'
import { localDay, type Flow } from './domain/finance'
import { go, back, notify, toggleCommandPalette } from './domain/navigation'
import { initializeAppearance } from './domain/appearance'
import { sendLocalReminders } from './domain/notifications'
import { autoBookDueRecurring } from './domain/recurring'
import { enqueueInboxDraft } from './domain/convenience'
import { lockApp } from './domain/applock'
import { resumeMarketQuotes, suspendMarketQuotes } from './domain/market-refresh'
// #ifdef H5
import { prepareNavigation } from './domain/navigation'
import { installPageGestures } from './domain/page-gestures'
// #endif

function handleQuickLink(query: Record<string, any> | undefined) {
  if (!query) return
  if (query.quickAdd || query.amount) {
    const amountStr = String(query.amount || '')
    const flow = String(query.flow || 'expense') as Flow
    const category = String(query.category || '午餐')
    const note = String(query.note || '')
    const accountId = String(query.accountId || '')
    if (query.autoInbox === '1' && /^\d+(\.\d{1,2})?$/.test(amountStr)) {
      const [w, f = ''] = amountStr.split('.')
      const cents = Number(w) * 100 + Number(f.padEnd(2, '0'))
      if (cents > 0) {
        edit(data => {
          enqueueInboxDraft(data, {
            id: uuid(),
            date: today.value,
            cents,
            flow,
            category,
            note,
            accountId: accountId || undefined,
            source: 'shortcut',
            createdAt: today.value,
          })
        })
        notify(t('已加入待确认收件箱'))
        return
      }
    }
    go('entry', {
      ...(flow ? { flow } : {}),
      ...(amountStr ? { amount: amountStr } : {}),
      ...(category ? { category } : {}),
      ...(note ? { note } : {}),
      ...(accountId ? { accountId } : {}),
    })
  }
}

onLaunch(async options => {
  initializeAppearance()
  applyDocumentLocale()
  // #ifdef H5
  prepareNavigation(getApp().$router)
  installPageGestures()
  // Chromium's connection API may report no effective-type change when a link comes back.
  window.addEventListener('online', () => scheduleSync(1000))
  window.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      toggleCommandPalette()
      return
    }
    const element = event.target as HTMLElement | null
    if (event.repeat || event.isComposing || event.altKey || event.metaKey || event.ctrlKey || element?.closest('input,textarea,select,[contenteditable=true]')) return
    if ((event.key === 'Enter' || event.key === ' ') && element?.matches('uni-button[role=button]:not([disabled])')) {
      event.preventDefault(); element.click(); return
    }
    if (event.key.toLowerCase() === 'n') { event.preventDefault(); go('entry') }
    if (event.key === '/') {
      const search = document.querySelector<HTMLInputElement>('.search-ledger input,.category-search input')
      if (search) { event.preventDefault(); search.focus() }
    }
    if (event.key === 'Escape' && getCurrentPages().length > 1) { event.preventDefault(); back() }
  })
  // #endif
  await storageReady
  let query = options?.query
  // #ifdef H5
  const searchParams = new URLSearchParams(window.location.search)
  if (searchParams.has('quickAdd') || searchParams.has('amount')) {
    query = { ...query, ...Object.fromEntries(searchParams.entries()) }
  }
  if (
    'serviceWorker' in navigator
    && /^https?:$/.test(window.location.protocol)
    && !(window as any).__TAURI__
    && !(window as any).__TAURI_INTERNALS__
  ) {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  }
  // #endif
  handleQuickLink(query)
  if (!query?.amount && !query?.quickAdd && ledger.value.preferences.startPage === 'entry') {
    setTimeout(() => go('entry'), 50)
  }
  uni.onNetworkStatusChange(result => { if (result.isConnected) scheduleSync(1000) })
})
let foreground = false
onShow(async () => {
  foreground = true
  await storageReady
  if (!foreground) return
  today.value = localDay()
  if ((ledger.value.holdings.length || ledger.value.accounts?.length || ledger.value.debts?.length)
    && !ledger.value.snapshots?.some(point => point.id === today.value)) edit(() => {})
  if ((ledger.value.recurring ?? []).some(item => item.autoBook && item.enabled)) {
    let bookedCount = 0
    edit(data => {
      bookedCount = autoBookDueRecurring(data, today.value, uuid).length
    })
    if (bookedCount > 0) notify(t('已自动入账 {bookedCount} 笔到期周期账单', { bookedCount: bookedCount }))
  }
  resumeSync()
  resumeMarketQuotes()
  sendLocalReminders(ledger.value, today.value)
})
onHide(() => {
  foreground = false
  flushLocalMirror()
  lockApp()
  suspendSync()
  suspendMarketQuotes()
})
</script>
<style>
@import './appearance.css';
@import './theme.css';
</style>
