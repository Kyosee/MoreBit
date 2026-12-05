import { t } from './i18n.ts'
import { ref, watch } from 'vue'
import { activeProfileId, edit, ledger, storageReady, today } from './store.ts'
import { applyMarketQuote, collectMarketQuotes, sameQuoteTarget } from './market.ts'
import { requestMarket } from './market-transport.ts'
import type { Holding } from './finance.ts'

export const marketRefreshing = ref(false)
export const marketMessage = ref('')
export const marketErrors = ref<Record<string, string>>({})
let inFlight: Promise<void> | undefined
let timer: ReturnType<typeof setInterval> | undefined
let generation = 0
const attempts = new Map<string, number>()
watch(activeProfileId, () => {
  generation++; attempts.clear(); marketErrors.value = {}; marketMessage.value = ''
}, { flush: 'sync' })

export function refreshMarketQuotes(force = false, holdingId?: string): Promise<void> {
  if (inFlight) return inFlight
  const task = async () => {
    await storageReady
    const profile = activeProfileId.value, version = generation
    const key = (holding: Holding) => `${profile}:${holding.id}:${holding.quote?.code}`
    const targets = ledger.value.holdings.filter(holding => holding.quote && holding.status !== 'matured'
      && (holdingId ? holding.id === holdingId : force || holding.quote.auto)
      && (force || Date.now() - (attempts.get(key(holding)) ?? 0) >= 300000))
      .map(holding => JSON.parse(JSON.stringify(holding)) as Holding)
    if (!targets.length) { if (force) marketMessage.value = t('请在资产编辑页关联行情产品'); return }
    marketRefreshing.value = true
    marketMessage.value = t('正在更新行情…')
    targets.forEach(holding => attempts.set(key(holding), Date.now()))
    try {
      const results = await collectMarketQuotes(targets, today.value, requestMarket)
      if (profile !== activeProfileId.value || version !== generation) return
      const errors: Record<string, string> = {}, updates: Holding[] = []
      for (const result of results) {
        const current = ledger.value.holdings.find(item => item.id === result.holding.id)
        if (!current || !sameQuoteTarget(current, result.holding)) continue
        if (result.error) { errors[current.id] = result.error; continue }
        const updated = JSON.parse(JSON.stringify(current)) as Holding
        try {
          if (applyMarketQuote(updated, result.quote!)) {
            if (JSON.stringify(updated) !== JSON.stringify(current)) updates.push(updated)
          } else errors[current.id] = t('行情类型或日期与持仓不符，已保留原记录')
        } catch (error) { errors[current.id] = (error as Error).message }
      }
      if (updates.length) edit(data => {
        for (const update of updates) {
          const index = data.holdings.findIndex(item => item.id === update.id)
          if (index >= 0) data.holdings[index] = update
        }
      })
      marketErrors.value = { ...marketErrors.value, ...Object.fromEntries(targets.map(item => [item.id, ''])), ...errors }
      const failed = Object.keys(errors).length
      marketMessage.value = failed ? t('{failed} 项暂未更新，已保留原记录；其他行情已检查', { failed: failed }) : t('已检查 {length} 项行情，数据日期见各资产', { length: targets.length })
    } catch { marketMessage.value = t('行情暂未保存，请稍后重试'); }
    finally { marketRefreshing.value = false }
  }
  inFlight = task().finally(() => { inFlight = undefined })
  return inFlight
}

export function resumeMarketQuotes() {
  clearInterval(timer)
  void refreshMarketQuotes()
  timer = setInterval(() => { void refreshMarketQuotes() }, 300000)
}

export function suspendMarketQuotes() {
  generation++
  clearInterval(timer)
  timer = undefined
  marketMessage.value = ''
}
