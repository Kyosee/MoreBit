<script setup lang="ts">
import { currentLocale, monthDay, t, weekday } from '../domain/i18n'
import { moveDays } from '../domain/finance'
import { computed, ref, watch } from 'vue'
import { formatMoney, ledger, today } from '../domain/store'
import { categoryIcon } from '../domain/categories'
import { cashflow, flowLabels, isExpense, isIncome, isNeutralFlow, selectTransactions, type Transaction } from '../domain/bookkeeping'
import { go } from '../domain/navigation'

const props = defineProps<{
  month: string
  limit?: number
  filter?: string
  query?: string
  category?: string
  accountId?: string
  grouped?: boolean
  paginated?: boolean
  sort?: 'date' | 'amount'
  selectable?: boolean
  hideEmpty?: boolean
  selectedIds?: string[]
  minCents?: number | null
  maxCents?: number | null
  /** With `month` '' the list covers every month; `since` limits it to recent days. */
  since?: string
  /** A row to scroll to and mark briefly, such as the entry just saved. */
  highlightKey?: string
}>()
const emit = defineEmits<{
  toggleSelect: [id: string]
  longpressSelect: [id: string]
  duplicate: [row: Transaction]
  removeRow: [id: string]
}>()

const shownCount = ref(40)
const swipedKey = ref('')
let touchStartX = 0
const dMoney = (cents: number) => formatMoney(cents)

const baseSelected = computed(() => {
  const list = selectTransactions(ledger.value, props.month, {
    flow: props.filter,
    query: props.query,
    category: props.category,
    accountId: props.accountId,
    through: today.value,
    since: props.since,
  })
  return list.filter(row =>
    (props.minCents === undefined || props.minCents === null || row.cents >= props.minCents)
    && (props.maxCents === undefined || props.maxCents === null || row.cents <= props.maxCents),
  )
})
const selected = computed(() => props.sort === 'amount' ? [...baseSelected.value].sort((a, b) => b.cents - a.cents || b.date.localeCompare(a.date)) : baseSelected.value)
watch(() => [props.month, props.filter, props.query, props.category, props.accountId, props.sort, props.minCents, props.maxCents, props.since], () => {
  shownCount.value = 40
  swipedKey.value = ''
})
const rows = computed(() => props.limit ? selected.value.slice(0, props.limit) : selected.value.slice(0, shownCount.value))
const accountNames = computed(() => new Map((ledger.value.accounts ?? []).map(item => [item.id, item.name])))
const selectedSet = computed(() => new Set(props.selectedIds ?? []))

const groups = computed(() => {
  const useDayGroup = props.grouped && props.sort !== 'amount'
  const byDay = new Map<string, Transaction[]>()
  for (const row of rows.value) {
    const key = useDayGroup ? row.date : ''
    const list = byDay.get(key) || []
    list.push(row)
    byDay.set(key, list)
  }
  return [...byDay].map(([date, items]) => ({ date, items, totals: cashflow(date ? selected.value.filter(row => row.date === date) : items) }))
})
function accountLabel(row: Transaction) {
  const from = row.accountId ? t(accountNames.value.get(row.accountId)) : ''
  const to = row.toAccountId ? t(accountNames.value.get(row.toAccountId)) : ''
  if (row.flow === 'transfer' && (from || to)) return t('{0} → {1}', { '0': from || t('外部'), '1': to || t('外部') })
  return from || to || ''
}
// "昨天 · 周五" / "12/3 · 周四"; another year adds the year.
function dayHeading(date: string) {
  const name = date === today.value ? t('今天') : date === moveDays(today.value, -1) ? t('昨天')
    : currentLocale() === 'en' ? monthDay(date) : `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`
  return (date.slice(0, 4) === today.value.slice(0, 4) ? '' : date.slice(0, 4) + ' ') + name + ' · ' + weekday(date)
}
function dayTotals(totals: ReturnType<typeof cashflow>) {
  const parts = totals.income ? [t('收 {0}', { '0': dMoney(totals.income) })] : []
  // Refunds larger than spending make the day a net inflow.
  if (totals.expense < 0) parts.push(t('净流入 {0}', { '0': dMoney(-totals.expense) }))
  else if (totals.expense > 0 || !parts.length) parts.push(t('净支出 {0}', { '0': dMoney(totals.expense) }))
  return parts.join(' · ')
}
/** Category only when the title is a note, and the type only when it is not plain spending. */
function rowMeta(row: Transaction) {
  const parts: string[] = []
  if (!props.grouped || props.sort === 'amount') parts.push(row.date.slice(5))
  if (row.category !== row.name) parts.push(t(row.category))
  if (row.flow !== 'expense' && row.category !== flowLabels[row.flow]) parts.push(t(flowLabels[row.flow]))
  const account = accountLabel(row)
  if (account) parts.push(account)
  if (row.tags?.length) parts.push(row.tags.map(tag => '#' + tag).join(' '))
  if (row.reimburse === 'pending') parts.push(t('待报销'))
  return parts.join(' · ')
}
watch(() => props.highlightKey, key => {
  if (!key) return
  // #ifdef H5
  setTimeout(() => document.querySelector(`[data-row="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80)
  // #endif
}, { immediate: true })
function amountSign(row: Transaction) {
  if (row.flow === 'transfer') return '⇄ '
  if (isExpense(row) || row.flow === 'lend' || (row.flow === 'adjust' && row.adjustDirection === 'out')) return '−'
  return '+'
}
function amountTone(row: Transaction) {
  if (isIncome(row) || row.flow === 'refund') return 'positive'
  if (isNeutralFlow(row)) return 'neutral'
  return ''
}
function open(row: Transaction) {
  if (swipedKey.value === row.key) {
    swipedKey.value = ''
    return
  }
  if (props.selectable && !row.assetId) {
    emit('toggleSelect', row.id)
    return
  }
  go(row.assetId ? 'receipt' : 'entry', row.assetId ? { id: row.assetId, receipt: row.id } : { id: row.id })
}
function onLongPress(row: Transaction) {
  if (row.assetId) return
  try { uni.vibrateShort?.({} as any) } catch { /* ignore */ }
  emit('longpressSelect', row.id)
}
function onTouchStart(e: any, key: string) {
  touchStartX = e?.changedTouches?.[0]?.clientX ?? e?.touches?.[0]?.clientX ?? 0
  void key
}
function onTouchEnd(e: any, key: string) {
  const endX = e?.changedTouches?.[0]?.clientX ?? 0
  if (touchStartX && touchStartX - endX > 42) swipedKey.value = key
  else if (touchStartX && endX - touchStartX > 32 && swipedKey.value === key) swipedKey.value = ''
  touchStartX = 0
}
</script>
<template><view class="transactions">
  <view v-for="group in groups" :key="group.date" class="transaction-day">
    <view v-if="group.date" class="day-heading"><text>{{dayHeading(group.date)}}</text><text class="meta">{{dayTotals(group.totals)}}</text></view>
    <view v-for="row in group.items" :key="row.key" class="transaction-wrap" :class="{'just-added':row.key===highlightKey}" :data-row="row.key" @touchstart="onTouchStart($event, row.key)" @touchend="onTouchEnd($event, row.key)">
      <button class="row transaction-row" :class="{'long-value':dMoney(row.cents).length>12,'is-selected':selectable&&selectedSet.has(row.id)}" @click="open(row)" @longpress="onLongPress(row)">
        <view v-if="selectable && !row.assetId" class="select-box" :class="{checked:selectedSet.has(row.id)}">{{selectedSet.has(row.id)?'✓':''}}</view>
        <view class="transaction-icon" :class="{incoming:isIncome(row),refund:row.flow==='refund',neutral:isNeutralFlow(row)}"><AppIcon :src="categoryIcon(row.category,row.flow)"/></view>
        <view class="stack grow"><text class="name" :title="t(row.name)">{{t(row.name)}}</text><text v-if="rowMeta(row)" class="meta">{{rowMeta(row)}}</text></view>
        <view class="stack transaction-amount"><text :class="['strong','num',amountTone(row)]">{{amountSign(row)}}{{dMoney(row.cents)}}</text><text v-if="row.flow==='refund'" class="meta">{{t('冲减支出')}}</text><text v-else-if="row.reimburse==='pending'" class="meta">{{t('不计消费')}}</text></view>
      </button>
      <view v-if="swipedKey === row.key && !row.assetId" class="swipe-actions">
        <button class="text-btn dup-btn" @click.stop="emit('duplicate', row); swipedKey = ''">{{t('再记')}}</button>
        <button class="text-btn dup-btn danger-txt" @click.stop="emit('removeRow', row.id); swipedKey = ''">{{t('删除')}}</button>
      </view>
      <!-- Phones use the swipe actions; wide screens keep a button. -->
      <button v-else-if="paginated && !selectable && !row.assetId" class="text-btn dup-btn desktop-only" :title="t('复制到今天再记一笔')" @click.stop="emit('duplicate', row)">{{t('再记')}}</button>
    </view>
  </view>
  <view v-if="!rows.length&&!hideEmpty" class="empty">{{query||category||accountId?t('没有匹配的流水，试试调整筛选或关键词'):t('这个月还没有{0}流水', { '0': (filter&&filter!=='全部'?t(filter):'') })}}</view>
  <view v-if="!limit && selected.length > shownCount" class="toolbar more-tx-bar">
    <button class="secondary" @click="shownCount += 40">{{t('继续加载（还有 {0} 笔）', { '0': (selected.length - shownCount) })}}</button>
  </view>
</view></template>
<style>.day-heading{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;min-height:32px;padding:4px 0;margin:6px 0 0;font-size:13px;font-weight:650;position:sticky;top:0;z-index:2;background:var(--surface)}.day-heading .meta{font-weight:500;font-size:12px}.transaction-wrap.just-added>.transaction-row{animation:just-added 1.8s ease}@keyframes just-added{0%,40%{background:var(--accent-soft)}100%{background:transparent}}.transaction-wrap{display:flex;align-items:center;gap:4px}.transaction-wrap>.transaction-row{flex:1;min-width:0}.dup-btn{flex:none;font-size:12px!important;min-height:32px;padding:4px 6px}.swipe-actions{display:flex;gap:4px;flex:none}.danger-txt{color:var(--negative)!important}.more-tx-bar{justify-content:center;margin-top:12px}.select-box{width:20px;height:20px;border-radius:6px;border:1px solid var(--border);display:grid;place-items:center;font-size:12px;flex:none;color:var(--on-accent)}.select-box.checked{background:var(--accent-fill);border-color:transparent}.transaction-row.is-selected{background:var(--accent-soft)!important}.transaction-icon{display:flex;align-items:center;justify-content:center;flex:none;width:36px;height:36px;background:var(--accent-soft);border-radius:10px}.transaction-icon.incoming{background:var(--accent-soft)}.transaction-icon.refund{background:var(--warm-soft)}.transaction-icon.neutral{background:var(--blue-soft)}.transaction-icon image,.transaction-icon .app-icon{width:19px;height:19px}.transaction-amount{text-align:right;flex:none;max-width:50%;overflow-wrap:anywhere}.transaction-amount .neutral{color:var(--text-muted)}.transaction-row{gap:12px;border-radius:10px;padding-inline:6px;margin-inline:-6px;border-bottom:0}.transaction-wrap{border-bottom:1px solid var(--border)}.transaction-day>.transaction-wrap:last-child{border-bottom:0}.transaction-amount .num{font-size:16px}@media(max-width:375px){.transaction-icon{display:none}}.transaction-row .name,.transaction-row .meta{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.transaction-row.long-value{display:grid;grid-template-columns:36px minmax(0,1fr);gap:4px 12px}.transaction-row.long-value .transaction-icon{grid-row:1/3}.transaction-row.long-value .transaction-amount{grid-column:2;max-width:none;text-align:left}.transaction-row.long-value .transaction-amount .num{white-space:nowrap;font-size:15px}@media(max-width:375px){.transaction-row.long-value{grid-template-columns:minmax(0,1fr)}.transaction-row.long-value .transaction-amount{grid-column:1}}</style>
