<script setup lang="ts">
import { currentLocale, monthDay, t } from '../domain/i18n'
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
  })
  return list.filter(row =>
    (props.minCents === undefined || props.minCents === null || row.cents >= props.minCents)
    && (props.maxCents === undefined || props.maxCents === null || row.cents <= props.maxCents),
  )
})
const selected = computed(() => props.sort === 'amount' ? [...baseSelected.value].sort((a, b) => b.cents - a.cents || b.date.localeCompare(a.date)) : baseSelected.value)
watch(() => [props.month, props.filter, props.query, props.category, props.accountId, props.sort, props.minCents, props.maxCents], () => {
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
// Chinese keeps the zero-padded day ("12 月 04 日"); English reads "Dec 4".
function dayHeading(date: string) {
  return currentLocale() === 'en' ? monthDay(date) : t('{0} 日', { '0': date.slice(5).replace('-', ' 月 ') })
}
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
    <view v-if="group.date" class="day-heading"><text>{{group.date===today?t('今天'):dayHeading(group.date)}}</text><text class="meta">{{t('{0}净支出 {1}', { '0': (group.totals.income?t('收 {0}　', { '0': dMoney(group.totals.income) }):''), '1': (dMoney(group.totals.expense)) })}}</text></view>
    <view v-for="row in group.items" :key="row.key" class="transaction-wrap" @touchstart="onTouchStart($event, row.key)" @touchend="onTouchEnd($event, row.key)">
      <button class="row transaction-row" :class="{'long-value':dMoney(row.cents).length>12,'is-selected':selectable&&selectedSet.has(row.id)}" @click="open(row)" @longpress="onLongPress(row)">
        <view v-if="selectable && !row.assetId" class="select-box" :class="{checked:selectedSet.has(row.id)}">{{selectedSet.has(row.id)?'✓':''}}</view>
        <view class="transaction-icon" :class="{incoming:isIncome(row),refund:row.flow==='refund',neutral:isNeutralFlow(row)}"><AppIcon :src="categoryIcon(row.category,row.flow)"/></view>
        <view class="stack grow"><text class="name" :title="t(row.name)">{{t(row.name)}}</text><text class="meta">{{grouped&&sort!=='amount'?'':row.date.slice(5)+' · '}}{{t(row.category)}}{{row.category===flowLabels[row.flow]?'':' · '+t(flowLabels[row.flow])}}{{accountLabel(row)?' · '+accountLabel(row):''}}{{row.tags?.length?' · '+row.tags.map(t=>'#'+t).join(' '):''}}{{row.reimburse==='pending'?t(' · 待报销'):''}}</text></view>
        <view class="stack transaction-amount"><text :class="['strong','num',amountTone(row)]">{{amountSign(row)}}{{dMoney(row.cents)}}</text><text v-if="row.flow==='refund'" class="meta">{{t('冲减支出')}}</text><text v-else-if="row.reimburse==='pending'" class="meta">{{t('不计消费')}}</text></view>
      </button>
      <view v-if="swipedKey === row.key && !row.assetId" class="swipe-actions">
        <button class="text-btn dup-btn" @click.stop="emit('duplicate', row); swipedKey = ''">{{t('再记')}}</button>
        <button class="text-btn dup-btn danger-txt" @click.stop="emit('removeRow', row.id); swipedKey = ''">{{t('删除')}}</button>
      </view>
      <button v-else-if="paginated && !selectable && !row.assetId" class="text-btn dup-btn" :title="t('复制到今天再记一笔')" @click.stop="emit('duplicate', row)">{{t('再记')}}</button>
    </view>
  </view>
  <view v-if="!rows.length&&!hideEmpty" class="empty">{{query||category||accountId?t('没有匹配的流水，试试调整筛选或关键词'):t('这个月还没有{0}流水', { '0': (filter&&filter!=='全部'?t(filter):'') })}}</view>
  <view v-if="!limit && selected.length > shownCount" class="toolbar more-tx-bar">
    <button class="secondary" @click="shownCount += 40">{{t('继续加载（还有 {0} 笔）', { '0': (selected.length - shownCount) })}}</button>
  </view>
</view></template>
<style>.day-heading{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:10px 0 6px;margin:14px 0 2px;font-size:13px;font-weight:600;position:sticky;top:0;z-index:2;background:var(--surface)}.day-heading .meta{font-weight:400;font-size:12px}.transaction-wrap{display:flex;align-items:center;gap:4px}.transaction-wrap>.transaction-row{flex:1;min-width:0}.dup-btn{flex:none;font-size:11px!important;min-height:32px;padding:4px 6px}.swipe-actions{display:flex;gap:4px;flex:none}.danger-txt{color:var(--negative)!important}.more-tx-bar{justify-content:center;margin-top:12px}.select-box{width:20px;height:20px;border-radius:6px;border:1px solid var(--border);display:grid;place-items:center;font-size:12px;flex:none;color:var(--on-accent)}.select-box.checked{background:var(--accent-fill);border-color:transparent}.transaction-row.is-selected{background:var(--accent-soft)!important}.transaction-icon{display:flex;align-items:center;justify-content:center;flex:none;width:36px;height:36px;background:var(--accent-soft);border-radius:10px}.transaction-icon.incoming{background:var(--accent-soft)}.transaction-icon.refund{background:var(--warm-soft)}.transaction-icon.neutral{background:var(--blue-soft)}.transaction-icon image,.transaction-icon .app-icon{width:19px;height:19px}.transaction-amount{text-align:right;flex:none;max-width:50%;overflow-wrap:anywhere}.transaction-amount .neutral{color:var(--text-muted)}.transaction-row{gap:12px;border-radius:10px;padding-inline:6px;margin-inline:-6px}.transaction-amount .num{font-size:16px}@media(max-width:375px){.transaction-icon{display:none}}.transaction-row .name,.transaction-row .meta{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.transaction-row.long-value{display:grid;grid-template-columns:36px minmax(0,1fr);gap:4px 12px}.transaction-row.long-value .transaction-icon{grid-row:1/3}.transaction-row.long-value .transaction-amount{grid-column:2;max-width:none;text-align:left}.transaction-row.long-value .transaction-amount .num{white-space:nowrap;font-size:15px}@media(max-width:375px){.transaction-row.long-value{grid-template-columns:minmax(0,1fr)}.transaction-row.long-value .transaction-amount{grid-column:1}}</style>
