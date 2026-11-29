<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import Transactions from '../../components/Transactions.vue'
import MonthSelector from '../../components/MonthSelector.vue'
import { edit, ledger, today } from '../../domain/store'
import { day, money } from '../../domain/finance'
import { cashflow, confirmZeroDay, selectTransactions } from '../../domain/bookkeeping'
import { exportTransactionsCsv } from '../../domain/backup'
import { go, notify } from '../../domain/navigation'

const month = ref(today.value.slice(0, 7)), filter = ref('全部'), query = ref(''), category = ref('')
const showCategories = ref(false), sort = ref<'date' | 'amount'>('date')
const all = computed(() => selectTransactions(ledger.value, month.value, { through: today.value }))
const totals = computed(() => cashflow(all.value))
const matches = computed(() => selectTransactions(ledger.value, month.value, { flow: filter.value, query: query.value, category: category.value, through: today.value }))
const matched = computed(() => cashflow(matches.value))
const categories = computed(() => [...new Set(selectTransactions(ledger.value, month.value, { flow: filter.value, through: today.value }).map(row => row.category))])

onLoad(options => {
  if (options?.month && Number.isFinite(day(options.month + '-01')) && options.month <= today.value.slice(0, 7) && options.month >= '1900-06') month.value = options.month
  if (options?.filter && ['全部', '收入', '支出', '退款'].includes(options.filter)) filter.value = options.filter
  if (options?.category) category.value = options.category
})
watch(filter, () => { category.value = '' }, { flush: 'sync' })
const zeroToday = computed(() => ledger.value.zeroDays.includes(today.value))
function confirmZero() {
  try {
    edit(data => confirmZeroDay(data, today.value))
    notify('已确认今日零支出')
  } catch (problem) {
    notify((problem as Error).message)
  }
}
function clear() { query.value = ''; category.value = ''; filter.value = '全部'; sort.value = 'date' }
function exportMonth() {
  const csv = exportTransactionsCsv(ledger.value, month.value)
  // #ifdef H5
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `morebit-${month.value}.csv`
  document.body.appendChild(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  notify(`已导出 ${month.value} 流水 CSV`)
  return
  // #endif
  // #ifndef H5
  uni.setClipboardData({ data: csv, success: () => notify('已复制本月 CSV 到剪贴板') })
  // #endif
}
</script>
<template><PageShell title="账本" active="ledger"><template #action><view class="choices"><button v-if="all.length" class="secondary" @click="exportMonth">导出本月</button><button class="secondary" @click="go('statistics',{month})">收支统计</button><button class="primary" @click="go('entry')"><AppIcon class="button-icon" src="/static/ui/plus.svg"/>记一笔</button></view></template>
  <view class="panel ledger-width">
    <view class="ledger-month"><MonthSelector v-model="month"/><text class="meta">{{all.length}} 笔收支记录</text></view>
    <view class="stats ledger-summary"><view class="stat"><text class="meta"><text class="summary-dot"/>本月收入</text><text class="value positive">{{money(totals.income)}}</text></view><view class="stat"><text class="meta"><text class="summary-dot expense-dot"/>本月净支出</text><text class="value">{{money(totals.expense)}}</text></view><view class="stat"><text class="meta">本月结余</text><text class="value" :class="totals.net<0?'negative':''">{{money(totals.net)}}</text></view></view>
    <text class="meta summary-note">支出 {{money(totals.grossExpense)}}，已退回 {{money(totals.refunds)}}。收益到账计入收入。</text>
    <view v-if="month===today.slice(0,7)" class="line zero-day-note"><text class="meta">{{zeroToday?'今天已确认没有支出，会计入心愿储蓄预测。':'今天没有花钱，也可以补全当天的记账记录。'}}</text><button class="text-btn" :disabled="zeroToday" @click="confirmZero">{{zeroToday?'已确认零支出':'确认今日零支出'}}</button></view>
    <view class="ledger-tools">
      <view class="ledger-seg-group">
        <view class="seg"><button v-for="label in ['全部','收入','支出','退款']" :key="label" class="chip" :class="{on:filter===label}" :aria-pressed="filter===label" @click="filter=label">{{label}}</button></view>
        <view class="seg sort-seg" aria-label="排序方式"><button class="chip" :class="{on:sort==='date'}" :aria-pressed="sort==='date'" @click="sort='date'">最新</button><button class="chip" :class="{on:sort==='amount'}" :aria-pressed="sort==='amount'" @click="sort='amount'">大额</button></view>
      </view>
      <view class="ledger-search-tools"><label class="field search-ledger"><AppIcon src="/static/ui/search.svg"/><input v-model="query" aria-label="搜索流水" placeholder="搜索备注、分类或金额（按 / 聚焦）" confirm-type="search" maxlength="120"/></label><button class="secondary category-filter-button" :aria-expanded="showCategories" @click="showCategories=!showCategories"><AppIcon src="/static/ui/settings.svg"/>{{category||'筛选分类'}}</button></view>
    </view>
    <view v-if="showCategories" class="choices category-filters"><button class="chip" :class="{on:!category}" @click="category=''">全部分类</button><button v-for="name in categories" :key="name" class="chip" :class="{on:category===name}" @click="category=name">{{name}}</button></view>
    <view v-if="query||category||filter!=='全部'||sort==='amount'" class="line filter-description"><text class="meta">{{matched.count}} 笔{{sort==='amount'?' · 按金额从高到低':''}} · 流入 {{money(matched.income+matched.refunds)}} · 流出 {{money(matched.grossExpense)}}</text><button class="text-btn" @click="clear">重置视图</button></view>
    <Transactions :month="month" :filter="filter" :query="query" :category="category" :sort="sort" grouped paginated/>
    <view v-if="!all.length" class="toolbar ledger-empty-action"><button class="primary" @click="go('entry')">记下第一笔收支</button><button class="secondary" @click="go('settings')">导入微信/支付宝账单</button></view>
  </view>
</PageShell></template>
<style>
.zero-day-note{justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:12px}
.ledger-width{min-height:520px;padding:24px 28px}.ledger-month{display:flex;align-items:center;justify-content:space-between;gap:12px}.ledger-summary{padding:22px 24px;background:var(--surface-soft);border-radius:14px;margin:18px 0 12px;gap:24px}.ledger-summary .value{font-size:28px;letter-spacing:-.8px}.ledger-summary .stat+.stat{padding-left:24px;border-left:1px solid var(--border)}.ledger-summary .meta{font-size:11px;display:flex;gap:6px;align-items:center}.summary-dot{height:5px;width:5px;display:inline-block;background:var(--positive);border-radius:50%}.summary-dot.expense-dot{background:var(--warm-text)}.summary-note{font-size:11px;margin-bottom:22px}.ledger-tools{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:23px 0 22px;flex-wrap:wrap}.ledger-seg-group{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.sort-seg .chip{font-size:12px;padding-inline:10px}.ledger-search-tools{display:flex;gap:10px;min-width:0}.search-ledger{position:relative;max-width:270px;min-width:140px}.search-ledger input{height:41px;min-height:41px;font-size:12px;padding-left:35px;border-color:transparent;background:var(--surface-soft)}.search-ledger>image,.search-ledger>.app-icon{position:absolute;left:12px;top:13px;width:15px;height:15px;opacity:.6;z-index:1}.category-filter-button{font-size:12px!important;gap:6px;min-height:41px;white-space:nowrap;padding-inline:12px}.category-filter-button image,.category-filter-button .app-icon{width:14px;height:14px;opacity:.7}.category-filters{padding:16px;background:var(--surface-soft);border-radius:12px;margin:0 0 16px}.filter-description{margin:12px 0;flex-wrap:wrap}.ledger-empty-action{justify-content:center;gap:10px}
@media(max-width:1100px){.ledger-search-tools{flex:1;justify-content:flex-end}.ledger-search-tools .search-ledger{flex:1;max-width:260px}}
@media(max-width:600px){.ledger-width{padding:18px 14px;border-radius:18px}.ledger-month{flex-wrap:wrap;gap:5px}.ledger-month>.meta{display:none}.ledger-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin:15px 0 11px;padding:16px 12px;gap:10px}.ledger-summary .stat{min-width:0}.ledger-summary .stat+.stat{padding-left:10px}.ledger-summary .stat:last-child{grid-column:1/-1;display:flex;align-items:baseline;justify-content:space-between;border-left:0;border-top:1px solid var(--border);padding:9px 0 0;margin-top:3px}.ledger-summary .value{font-size:20px;letter-spacing:-.6px}.ledger-summary .stat:last-child .value{font-size:17px}.ledger-summary .meta{font-size:10px}.ledger-search-tools{flex-basis:100%;justify-content:stretch}.ledger-search-tools .search-ledger{max-width:none;min-width:100px}.ledger-tools{margin:20px 0 18px;gap:10px}.ledger-seg-group{width:100%;justify-content:space-between}.ledger-seg-group>.seg:first-child{flex:1;justify-content:space-between}.ledger-seg-group>.seg:first-child .chip{flex:1;padding-inline:8px}.category-filter-button{font-size:11px!important;padding-inline:9px;max-width:112px;white-space:normal}.summary-note{font-size:10px;line-height:1.7}.ledger-month .month-selector .field{width:160px}}
</style>
