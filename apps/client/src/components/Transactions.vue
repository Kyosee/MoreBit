<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ListPager from './ListPager.vue'
import { ledger, today } from '../domain/store'
import { money } from '../domain/finance'
import { categoryIcon } from '../domain/categories'
import { cashflow, flowLabels, isExpense, selectTransactions, type Transaction } from '../domain/bookkeeping'
import { go } from '../domain/navigation'

const props = defineProps<{
  month: string
  limit?: number
  filter?: string
  query?: string
  category?: string
  grouped?: boolean
  paginated?: boolean
  sort?: 'date' | 'amount'
}>()
const page = ref(1), size = 6
const baseSelected = computed(() => selectTransactions(ledger.value, props.month, { flow: props.filter, query: props.query, category: props.category, through: today.value }))
const selected = computed(() => props.sort === 'amount' ? [...baseSelected.value].sort((a, b) => b.cents - a.cents || b.date.localeCompare(a.date)) : baseSelected.value)
watch(() => [props.month, props.filter, props.query, props.category, props.sort], () => { page.value = 1 })
const rows = computed(() => props.limit ? selected.value.slice(0, props.limit) : props.paginated ? selected.value.slice((page.value - 1) * size, page.value * size) : selected.value)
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
function open(row: Transaction) {
  go(row.assetId ? 'receipt' : 'entry', row.assetId ? { id: row.assetId, receipt: row.id } : { id: row.id })
}
</script>
<template><view class="transactions">
  <view v-for="group in groups" :key="group.date" class="transaction-day">
    <view v-if="group.date" class="day-heading"><text>{{group.date===today?'今天':group.date.slice(5).replace('-',' 月 ')+' 日'}}</text><text class="meta">{{group.totals.income?'收 '+money(group.totals.income)+'　':''}}净支出 {{money(group.totals.expense)}}</text></view>
    <button v-for="row in group.items" :key="row.key" class="row transaction-row" :class="{'long-value':money(row.cents).length>12}" @click="open(row)">
      <view class="transaction-icon" :class="{incoming:!isExpense(row),refund:row.flow==='refund'}"><AppIcon :src="categoryIcon(row.category,row.flow)"/></view>
      <view class="stack grow"><text class="name" :title="row.name">{{row.name}}</text><text class="meta">{{grouped&&sort!=='amount'?'':row.date.slice(5)+' · '}}{{row.category}}{{row.category===flowLabels[row.flow]?'':' · '+flowLabels[row.flow]}}</text></view>
      <view class="stack transaction-amount"><text :class="['strong','num',!isExpense(row)?'positive':'']">{{isExpense(row)?'−':'+'}}{{money(row.cents)}}</text><text v-if="row.flow==='refund'" class="meta">冲减支出</text></view>
    </button>
  </view>
  <view v-if="!rows.length" class="empty">{{query||category?'没有匹配的流水，试试其他分类或关键词':'这个月还没有'+(filter&&filter!=='全部'?filter:'')+'流水'}}</view>
  <ListPager v-if="paginated" v-model="page" :total="selected.length" :size="size"/>
</view></template>
<style>.day-heading{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin:24px 0 2px;font-size:13px;font-weight:600}.day-heading .meta{font-weight:400;font-size:12px}.transaction-icon{display:flex;align-items:center;justify-content:center;flex:none;width:36px;height:36px;background:var(--accent-soft);border-radius:10px}.transaction-icon.incoming{background:var(--accent-soft)}.transaction-icon.refund{background:var(--warm-soft)}.transaction-icon image,.transaction-icon .app-icon{width:19px;height:19px}.transaction-amount{text-align:right;flex:none;max-width:50%;overflow-wrap:anywhere}.transaction-row{gap:12px;border-radius:10px;padding-inline:6px;margin-inline:-6px}.transaction-amount .num{font-size:16px}@media(max-width:375px){.transaction-icon{display:none}}.transaction-row .name,.transaction-row .meta{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.transaction-row.long-value{display:grid;grid-template-columns:36px minmax(0,1fr);gap:4px 12px}.transaction-row.long-value .transaction-icon{grid-row:1/3}.transaction-row.long-value .transaction-amount{grid-column:2;max-width:none;text-align:left}.transaction-row.long-value .transaction-amount .num{white-space:nowrap;font-size:15px}@media(max-width:375px){.transaction-row.long-value{grid-template-columns:minmax(0,1fr)}.transaction-row.long-value .transaction-amount{grid-column:1}}</style>
