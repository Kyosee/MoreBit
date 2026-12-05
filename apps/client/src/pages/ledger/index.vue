<script setup lang="ts">
import { t } from '../../domain/i18n'
import { computed, ref, watch } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import Transactions from '../../components/Transactions.vue'
import MonthSelector from '../../components/MonthSelector.vue'
import { edit, formatMoney, ledger, today, uuid } from '../../domain/store'
import { day, parseMoney, type Entry } from '../../domain/finance'
import { cashflow, confirmZeroDay, flowLabels, saveEntry, selectTransactions, spentOn, type Transaction } from '../../domain/bookkeeping'
import { commonExpenses } from '../../domain/categories'
import { deleteFilterPreset, loadLedgerFilters, saveFilterPreset, saveSearchHistory, type FilterPreset } from '../../domain/convenience'
import { exportTransactionsCsv } from '../../domain/backup'
import { go, notify } from '../../domain/navigation'

const month = ref(today.value.slice(0, 7)), filter = ref('全部'), query = ref(''), category = ref(''), accountId = ref('')
const showCategories = ref(false), sort = ref<'date' | 'amount'>('date')
const viewMode = ref<'list' | 'table'>('list')
const tableSortKey = ref<'date' | 'amount' | 'category'>('date')
const tableSortAsc = ref(false)
const inspectedId = ref('')
const inlineEditId = ref('')
const inlineNote = ref('')
const inlineCategory = ref('')
const contextRow = ref<Transaction | null>(null)
const amountFilterOpen = ref(false), minAmount = ref(''), maxAmount = ref('')
const batchMode = ref(false), selectedIds = ref<string[]>([]), batchCategory = ref(commonExpenses[0]), batchAccountId = ref('')
const lastSelectedIdx = ref<number | null>(null)
const filterStore = ref(loadLedgerFilters())
const presetName = ref('')
const undoEntries = ref<Entry[] | null>(null)
let undoTimer: ReturnType<typeof setTimeout> | undefined

const dMoney = (cents: number) => formatMoney(cents)

const minCents = computed(() => {
  if (!minAmount.value.trim()) return null
  try { return parseMoney(minAmount.value, true) } catch { return null }
})
const maxCents = computed(() => {
  if (!maxAmount.value.trim()) return null
  try { return parseMoney(maxAmount.value, true) } catch { return null }
})

const all = computed(() => selectTransactions(ledger.value, month.value, { through: today.value, accountId: accountId.value || undefined }))
const totals = computed(() => cashflow(all.value))
const matches = computed(() =>
  selectTransactions(ledger.value, month.value, { flow: filter.value, query: query.value, category: category.value, accountId: accountId.value || undefined, through: today.value })
    .filter(row => (minCents.value === null || row.cents >= minCents.value) && (maxCents.value === null || row.cents <= maxCents.value)),
)
const matched = computed(() => cashflow(matches.value))
const categories = computed(() => [...new Set(selectTransactions(ledger.value, month.value, { flow: filter.value, accountId: accountId.value || undefined, through: today.value }).map(row => row.category))])
const activeAccountName = computed(() => accountId.value ? t((ledger.value.accounts ?? []).find(item => item.id === accountId.value)?.name) : '')
const activeAccounts = computed(() => [...(ledger.value.accounts ?? [])].filter(item => !item.archived).sort((a, b) => a.order - b.order))
const sortedTableRows = computed(() => {
  const list = [...matches.value]
  list.sort((a, b) => {
    let cmp = 0
    if (tableSortKey.value === 'amount') cmp = a.cents - b.cents
    else if (tableSortKey.value === 'category') cmp = a.category.localeCompare(b.category)
    else cmp = a.date.localeCompare(b.date)
    return tableSortAsc.value ? cmp : -cmp
  })
  return list
})
const inspectedEntry = computed(() => inspectedId.value ? ledger.value.entries.find(e => e.id === inspectedId.value) ?? null : null)

onLoad(options => {
  if (options?.month && Number.isFinite(day(options.month + '-01')) && options.month <= today.value.slice(0, 7) && options.month >= '1900-06') month.value = options.month
  if (options?.filter && ['全部', '收入', '支出', '退款', '转账/借贷'].includes(options.filter)) filter.value = options.filter
  if (options?.category) category.value = options.category
  if (options?.accountId) accountId.value = String(options.accountId)
})
watch(filter, () => { category.value = '' }, { flush: 'sync' })
const zeroToday = computed(() => ledger.value.zeroDays.includes(today.value))
const spentToday = computed(() => spentOn(ledger.value, today.value))
function confirmZero() {
  try {
    edit(data => confirmZeroDay(data, today.value))
    notify(t('已确认今日零支出'))
  } catch (problem) {
    notify((problem as Error).message)
  }
}
function clear() {
  query.value = ''; category.value = ''; accountId.value = ''; filter.value = '全部'; sort.value = 'date'
  minAmount.value = ''; maxAmount.value = ''
}
function toggleBatch() {
  batchMode.value = !batchMode.value
  if (!batchMode.value) selectedIds.value = []
}
function toggleSelectId(id: string) {
  if (selectedIds.value.includes(id)) selectedIds.value = selectedIds.value.filter(x => x !== id)
  else selectedIds.value = [...selectedIds.value, id]
}
function batchSetCategory() {
  if (!selectedIds.value.length || !batchCategory.value.trim()) return
  const targets = new Set(selectedIds.value)
  edit(data => {
    for (const entry of data.entries) {
      if (targets.has(entry.id)) entry.category = batchCategory.value.trim()
    }
  })
  notify(t('已更新 {size} 笔流水分类', { size: targets.size }))
  selectedIds.value = []
}
function batchSetAccount() {
  if (!selectedIds.value.length) return
  const targets = new Set(selectedIds.value)
  edit(data => {
    for (const entry of data.entries) {
      if (targets.has(entry.id)) entry.accountId = batchAccountId.value || undefined
    }
  })
  notify(t('已更新 {size} 笔流水账户', { size: targets.size }))
  selectedIds.value = []
}
function batchDeleteSelected() {
  if (!selectedIds.value.length) return
  const targets = new Set(selectedIds.value)
  const removed = ledger.value.entries.filter(item => targets.has(item.id)).map(item => ({ ...item }))
  edit(data => { data.entries = data.entries.filter(item => !targets.has(item.id)) })
  selectedIds.value = []
  batchMode.value = false
  undoEntries.value = removed
  clearTimeout(undoTimer)
  undoTimer = setTimeout(() => { undoEntries.value = null }, 6000)
}
function undoDelete() {
  if (!undoEntries.value?.length) return
  const restore = undoEntries.value
  edit(data => {
    for (const item of restore) {
      if (!data.entries.some(e => e.id === item.id)) data.entries.push(item)
    }
  })
  undoEntries.value = null
  clearTimeout(undoTimer)
  notify(t('已撤销删除'))
}
function removeSingleEntry(id: string) {
  const target = ledger.value.entries.find(item => item.id === id)
  if (!target) return
  edit(data => { data.entries = data.entries.filter(item => item.id !== id) })
  undoEntries.value = [{ ...target }]
  clearTimeout(undoTimer)
  undoTimer = setTimeout(() => { undoEntries.value = null }, 6000)
  notify(t('已删除，可点击撤销'))
}
function handleLongPress(id: string) {
  if (!batchMode.value) batchMode.value = true
  toggleSelectId(id)
}
function sortTableBy(k: 'date' | 'amount' | 'category') {
  if (tableSortKey.value === k) tableSortAsc.value = !tableSortAsc.value
  else { tableSortKey.value = k; tableSortAsc.value = false }
}
function onTableRowSelect(row: Transaction, idx: number, event: any) {
  if (row.assetId) { go('receipt', { id: row.assetId, receipt: row.id }); return }
  inspectedId.value = row.id
  if (batchMode.value || event?.shiftKey) {
    batchMode.value = true
    if (event?.shiftKey && lastSelectedIdx.value !== null) {
      const from = Math.min(lastSelectedIdx.value, idx), to = Math.max(lastSelectedIdx.value, idx)
      const rangeIds = sortedTableRows.value.slice(from, to + 1).filter(r => !r.assetId).map(r => r.id)
      selectedIds.value = [...new Set([...selectedIds.value, ...rangeIds])]
    } else {
      toggleSelectId(row.id)
    }
    lastSelectedIdx.value = idx
  }
}
function beginInlineEdit(row: Transaction) {
  if (row.assetId) return
  inlineEditId.value = row.id
  inlineCategory.value = row.category
  inlineNote.value = row.note
}
function saveInlineEdit() {
  const target = ledger.value.entries.find(e => e.id === inlineEditId.value)
  if (!target) return
  edit(data => {
    const item = data.entries.find(e => e.id === target.id)
    if (item) {
      item.category = inlineCategory.value.trim() || item.category
      item.note = inlineNote.value.trim().slice(0, 120)
    }
  })
  inlineEditId.value = ''
  notify(t('已内联更新流水'))
}
function recordSearch() {
  if (!query.value.trim()) return
  saveSearchHistory(query.value)
  filterStore.value = loadLedgerFilters()
}
function saveCurrentPreset() {
  const name = presetName.value.trim() || [t(filter.value), t(category.value), query.value].filter(Boolean).join('·') || t('自定义视图')
  saveFilterPreset({ id: uuid(), name, flow: filter.value, query: query.value, category: category.value, accountId: accountId.value } as FilterPreset)
  presetName.value = ''
  filterStore.value = loadLedgerFilters()
  notify(t('已保存当前筛选视图'))
}
function applyPreset(p: FilterPreset) {
  filter.value = p.flow; query.value = p.query; category.value = p.category; accountId.value = p.accountId
}
function removePreset(id: string) {
  deleteFilterPreset(id)
  filterStore.value = loadLedgerFilters()
}
function duplicateRow(row: Transaction) {
  const flow = row.flow
  if (flow === 'yield' || flow === 'salary' || flow === 'adjust') return
  edit(data => {
    saveEntry(data, {
      id: uuid(),
      date: today.value,
      cents: row.cents,
      flow,
      category: row.category,
      note: row.note,
      accountId: row.accountId,
      toAccountId: row.toAccountId,
    }, today.value)
  })
  notify(t('已复制记入今天：{category} {1}', { category: t(row.category), '1': dMoney(row.cents) }))
}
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
  notify(t('已导出 {value} 流水 CSV', { value: month.value }))
  return
  // #endif
  // #ifndef H5
  uni.setClipboardData({ data: csv, success: () => notify(t('已复制本月 CSV 到剪贴板')) })
  // #endif
}
</script>
<template><PageShell :title="t('账本')" active="ledger"><template #action><view class="choices"><button class="secondary" @click="viewMode = viewMode === 'list' ? 'table' : 'list'">{{ viewMode === 'list' ? t('表格视图') : t('列表视图') }}</button><button v-if="all.length" class="secondary" @click="toggleBatch">{{batchMode?t('退出批量'):t('批量')}}</button><button v-if="all.length" class="secondary" @click="exportMonth">{{t('导出本月')}}</button><button class="secondary" @click="go('statistics',{month})">{{t('收支统计')}}</button><button class="primary" @click="go('entry')"><AppIcon class="button-icon" src="/static/ui/plus.svg"/>{{t('记一笔')}}</button></view></template>
  <view class="panel ledger-width">
    <view class="ledger-month"><MonthSelector v-model="month"/><text class="meta">{{t('{length} 笔收支记录', { length: all.length })}}</text></view>
    <view class="stats ledger-summary"><view class="stat"><text class="meta"><text class="summary-dot"/>{{t('本月收入')}}</text><text class="value positive">{{dMoney(totals.income)}}</text></view><view class="stat"><text class="meta"><text class="summary-dot expense-dot"/>{{t('本月净支出')}}</text><text class="value">{{dMoney(totals.expense)}}</text></view><view class="stat"><text class="meta">{{t('本月结余')}}</text><text class="value" :class="totals.net<0?'negative':''">{{dMoney(totals.net)}}</text></view></view>
    <text class="meta summary-note">{{t('支出 {0}，已退回 {1}。收益到账计入收入。', { '0': (dMoney(totals.grossExpense)), '1': (dMoney(totals.refunds)) })}}<template v-if="totals.reimbursePending">{{t('待收回报销 {0}（不计入消费）。', { '0': (dMoney(totals.reimbursePending)) })}}</template></text>
    <view v-if="month===today.slice(0,7)&&!spentToday" class="line zero-day-note"><text class="meta">{{zeroToday?t('今天已确认没有支出，会计入心愿储蓄预测。'):t('今天没有花钱，也可以补全当天的记账记录。')}}</text><button class="text-btn" :disabled="zeroToday" @click="confirmZero">{{zeroToday?t('已确认零支出'):t('确认今日零支出')}}</button></view>
    <view v-if="undoEntries" class="notice undo-bar"><text>{{t('已删除 {length} 笔流水', { length: undoEntries.length })}}</text><button class="primary compact-undo" @click="undoDelete">{{t('撤销删除')}}</button></view>
    <view v-if="batchMode" class="notice batch-bar">
      <text class="strong">{{t('已选择 {length} 笔流水', { length: selectedIds.length })}}</text>
      <view class="choices batch-controls">
        <button v-for="cat in commonExpenses" :key="cat" class="chip" :class="{on:batchCategory===cat}" @click="batchCategory=cat">{{cat}}</button>
        <input v-model="batchCategory" class="range-input batch-cat-input" maxlength="60" :placeholder="t('或输入任意分类')" />
        <button class="secondary compact-undo" :disabled="!selectedIds.length || !batchCategory.trim()" @click="batchSetCategory">{{t('批量改分类')}}</button>
      </view>
      <view v-if="activeAccounts.length" class="choices batch-controls">
        <button class="chip" :class="{on:!batchAccountId}" @click="batchAccountId=''">{{t('不指定账户')}}</button>
        <button v-for="acct in activeAccounts" :key="'ba-'+acct.id" class="chip" :class="{on:batchAccountId===acct.id}" @click="batchAccountId=acct.id">{{t(acct.name)}}</button>
        <button class="secondary compact-undo" :disabled="!selectedIds.length" @click="batchSetAccount">{{t('批量改账户')}}</button>
      </view>
      <view class="choices batch-controls">
        <button class="danger compact-undo" :disabled="!selectedIds.length" @click="batchDeleteSelected">{{t('批量删除所选')}}</button>
      </view>
    </view>
    <view class="ledger-tools">
      <view class="ledger-seg-group">
        <view class="seg"><button v-for="label in ['全部','收入','支出','退款','转账/借贷']" :key="label" class="chip" :class="{on:filter===label}" :aria-pressed="filter===label" @click="filter=label">{{t(String(label))}}</button></view>
        <view class="seg sort-seg" :aria-label="t('排序方式')"><button class="chip" :class="{on:sort==='date'}" :aria-pressed="sort==='date'" @click="sort='date'">{{t('最新')}}</button><button class="chip" :class="{on:sort==='amount'}" :aria-pressed="sort==='amount'" @click="sort='amount'">{{t('大额')}}</button></view>
      </view>
      <view class="ledger-search-tools"><label class="field search-ledger"><AppIcon src="/static/ui/search.svg"/><input v-model="query" :aria-label="t('搜索流水')" :placeholder="t('搜索备注、分类或金额（按 / 聚焦）')" confirm-type="search" maxlength="120" @confirm="recordSearch" @blur="recordSearch"/></label><button class="secondary category-filter-button" :aria-expanded="showCategories" @click="showCategories=!showCategories"><AppIcon src="/static/ui/settings.svg"/>{{category?t(category):t('筛选分类')}}</button><button class="secondary category-filter-button" @click="amountFilterOpen=!amountFilterOpen">{{t('金额区间')}}</button><button class="secondary category-filter-button" @click="saveCurrentPreset">{{t('存视图')}}</button></view>
    </view>
    <view v-if="filterStore.history.length || filterStore.presets.length" class="choices filter-history-bar">
      <button v-for="h in filterStore.history" :key="'h-'+h" class="chip" @click="query=h">{{t('搜：{h}', { h: h })}}</button>
      <view v-for="p in filterStore.presets" :key="'p-'+p.id" class="preset-chip">
        <button class="chip on" @click="applyPreset(p)">{{t('视图 · {name}', { name: t(p.name) })}}</button>
        <button class="text-btn" @click="removePreset(p.id)">×</button>
      </view>
    </view>
    <view v-if="amountFilterOpen" class="choices category-filters">
      <input v-model="minAmount" class="range-input" type="digit" :placeholder="t('最低金额（元）')" />
      <text class="meta">{{t('至')}}</text>
      <input v-model="maxAmount" class="range-input" type="digit" :placeholder="t('最高金额（元）')" />
    </view>
    <view v-if="showCategories" class="choices category-filters"><button class="chip" :class="{on:!category}" @click="category=''">{{t('全部分类')}}</button><button v-for="name in categories" :key="name" class="chip" :class="{on:category===name}" @click="category=name">{{t(name)}}</button></view>
    <view v-if="query||category||accountId||minCents!==null||maxCents!==null||filter!=='全部'||sort==='amount'" class="line filter-description"><text class="meta">{{t('{0}{count} 笔{2} · 流入 {3} · 流出 {4}', { '0': (activeAccountName?t('账户「{activeAccountName}」 · ', { activeAccountName: activeAccountName }):''), count: matched.count, '2': (sort==='amount'?t(' · 按金额从高到低'):''), '3': (dMoney(matched.income+matched.refunds)), '4': (dMoney(matched.grossExpense)) })}}</text><button class="text-btn" @click="clear">{{t('重置视图')}}</button></view>

    <view v-if="viewMode === 'table'" class="ledger-table-layout">
      <view class="ledger-table">
        <view class="table-head">
          <button class="text-btn" @click="sortTableBy('date')">{{t('日期 {0}', { '0': (tableSortKey==='date' ? (tableSortAsc?'↑':'↓') : '') })}}</button>
          <button class="text-btn" @click="sortTableBy('category')">{{t('分类 {0}', { '0': (tableSortKey==='category' ? (tableSortAsc?'↑':'↓') : '') })}}</button>
          <text class="meta">{{t('备注')}}</text>
          <button class="text-btn" @click="sortTableBy('amount')">{{t('金额 {0}', { '0': (tableSortKey==='amount' ? (tableSortAsc?'↑':'↓') : '') })}}</button>
          <text class="meta">{{t('操作')}}</text>
        </view>
        <view v-for="(row, rIdx) in sortedTableRows" :key="row.key" class="table-row" :class="{ selected: selectedIds.includes(row.id) || inspectedId===row.id }" @click="onTableRowSelect(row, rIdx, $event)" @contextmenu.prevent="contextRow = row">
          <text class="meta">{{ row.date }}</text>
          <template v-if="inlineEditId === row.id">
            <input v-model="inlineCategory" class="inline-in" maxlength="60" />
            <input v-model="inlineNote" class="inline-in" maxlength="120" />
            <text class="strong num">{{ dMoney(row.cents) }}</text>
            <button class="primary compact-undo" @click.stop="saveInlineEdit">{{t('保存')}}</button>
          </template>
          <template v-else>
            <text class="strong">{{ t(row.category) }}</text>
            <text class="meta">{{ t(row.note || flowLabels[row.flow]) }}</text>
            <text class="strong num">{{ dMoney(row.cents) }}</text>
            <view v-if="!row.assetId" class="choices">
              <button class="text-btn" @click.stop="beginInlineEdit(row)">{{t('快改')}}</button>
              <button class="text-btn" @click.stop="duplicateRow(row)">{{t('再记')}}</button>
            </view>
          </template>
        </view>
        <view v-if="contextRow && !contextRow.assetId" class="notice undo-bar">
          <text class="meta">{{t('右键菜单 · {category} {1}', { category: t(contextRow.category), '1': (dMoney(contextRow.cents)) })}}</text>
          <view class="choices">
            <button class="secondary compact-undo" @click="go('entry', { id: contextRow.id }); contextRow = null">{{t('编辑')}}</button>
            <button class="secondary compact-undo" @click="duplicateRow(contextRow); contextRow = null">{{t('复制今天')}}</button>
            <button class="danger compact-undo" @click="removeSingleEntry(contextRow.id); contextRow = null">{{t('删除')}}</button>
            <button class="text-btn" @click="contextRow = null">{{t('关闭')}}</button>
          </view>
        </view>
      </view>
      <view v-if="inspectedEntry" class="panel table-inspector">
        <view class="section-title"><text>{{t('流水详情')}}</text><button class="text-btn" @click="go('entry', { id: inspectedEntry.id })">{{t('完整编辑')}}</button></view>
        <text class="strong">{{ t(inspectedEntry.category) }} · {{ dMoney(inspectedEntry.cents) }}</text>
        <text class="meta">{{ inspectedEntry.date }} · {{ t(flowLabels[inspectedEntry.flow]) }}</text>
        <text class="meta">{{t('备注：{0}', { '0': (inspectedEntry.note || t('无')) })}}</text>
        <text v-if="inspectedEntry.tags?.length" class="meta">{{t('标签：{0}', { '0': (inspectedEntry.tags.map(t => '#' + t).join(' ')) })}}</text>
        <text v-if="inspectedEntry.currency && inspectedEntry.originalCents" class="meta">{{t('原币：{currency} {1}', { currency: inspectedEntry.currency, '1': ((inspectedEntry.originalCents/100).toFixed(2)) })}}</text>
        <image v-if="inspectedEntry.attachment" class="attach-thumb" :src="inspectedEntry.attachment" mode="aspectFit" />
      </view>
    </view>

    <Transactions v-else :month="month" :filter="filter" :query="query" :category="category" :account-id="accountId" :sort="sort" :selectable="batchMode" :selected-ids="selectedIds" :min-cents="minCents" :max-cents="maxCents" grouped paginated @toggle-select="toggleSelectId" @longpress-select="handleLongPress" @duplicate="duplicateRow" @remove-row="removeSingleEntry"/>
    <view v-if="!all.length" class="toolbar ledger-empty-action"><button class="primary" @click="go('entry')">{{t('记下第一笔收支')}}</button><button class="secondary" @click="go('settings')">{{t('导入微信/支付宝账单')}}</button></view>
  </view>
</PageShell></template>
<style>
.zero-day-note{justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:12px}
.filter-history-bar{margin:0 0 12px}.preset-chip{display:inline-flex;align-items:center;gap:2px}
.ledger-table-layout{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:18px;align-items:start}
.ledger-table{display:grid;gap:4px;overflow-x:auto}.table-head,.table-row{display:grid;grid-template-columns:96px 96px minmax(120px,1fr) 96px 110px;gap:8px;align-items:center;padding:8px 10px;border-bottom:1px solid var(--border);border-radius:10px}
.table-row.selected{background:var(--accent-soft)}.inline-in{border:1px solid var(--border);border-radius:6px;padding:4px 6px;font-size:12px;background:var(--surface)}.attach-thumb{width:100%;max-height:180px;margin-top:8px;border-radius:10px}
@media(max-width:960px){.ledger-table-layout{grid-template-columns:minmax(0,1fr)}}
.undo-bar{display:flex;align-items:center;justify-content:space-between;gap:12px}.batch-bar{display:flex;flex-direction:column;gap:8px}.batch-controls{margin-top:2px}.compact-undo{min-height:34px!important;padding:5px 12px!important;font-size:12px!important}.range-input{width:130px;min-height:38px;height:38px;padding:6px 10px;border:1px solid var(--border);border-radius:9px;background:var(--surface)}
.ledger-width{min-height:520px;padding:24px 28px}.ledger-month{display:flex;align-items:center;justify-content:space-between;gap:12px}.ledger-summary{padding:22px 24px;background:var(--surface-soft);border-radius:14px;margin:18px 0 12px;gap:24px}.ledger-summary .value{font-size:28px;letter-spacing:-.8px}.ledger-summary .stat+.stat{padding-left:24px;border-left:1px solid var(--border)}.ledger-summary .meta{font-size:11px;display:flex;gap:6px;align-items:center}.summary-dot{height:5px;width:5px;display:inline-block;background:var(--positive);border-radius:50%}.summary-dot.expense-dot{background:var(--warm-text)}.summary-note{font-size:11px;margin-bottom:22px}.ledger-tools{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:23px 0 22px;flex-wrap:wrap}.ledger-seg-group{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.sort-seg .chip{font-size:12px;padding-inline:10px}.ledger-search-tools{display:flex;gap:10px;min-width:0;flex-wrap:wrap}.search-ledger{position:relative;max-width:270px;min-width:140px}.search-ledger input{height:41px;min-height:41px;font-size:12px;padding-left:35px;border-color:transparent;background:var(--surface-soft)}.search-ledger>image,.search-ledger>.app-icon{position:absolute;left:12px;top:50%;transform:translateY(-50%);width:15px;height:15px;opacity:.6;z-index:1;pointer-events:none}.category-filter-button{font-size:12px!important;gap:6px;min-height:41px;white-space:nowrap;padding-inline:12px}.category-filter-button image,.category-filter-button .app-icon{width:14px;height:14px;opacity:.7}.category-filters{padding:16px;background:var(--surface-soft);border-radius:12px;margin:0 0 16px}.filter-description{margin:12px 0;flex-wrap:wrap}.ledger-empty-action{justify-content:center;gap:10px}
@media(max-width:1100px){.ledger-search-tools{flex:1;justify-content:flex-end}.ledger-search-tools .search-ledger{flex:1;max-width:260px}}
@media(max-width:600px){.ledger-width{padding:18px 14px;border-radius:18px}.ledger-month{flex-wrap:wrap;gap:5px}.ledger-month>.meta{display:none}.ledger-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin:15px 0 11px;padding:16px 12px;gap:10px}.ledger-summary .stat{min-width:0}.ledger-summary .stat+.stat{padding-left:10px}.ledger-summary .stat:last-child{grid-column:1/-1;display:flex;align-items:baseline;justify-content:space-between;border-left:0;border-top:1px solid var(--border);padding:9px 0 0;margin-top:3px}.ledger-summary .value{font-size:20px;letter-spacing:-.6px}.ledger-summary .stat:last-child .value{font-size:17px}.ledger-summary .meta{font-size:10px}.ledger-search-tools{flex-basis:100%;justify-content:stretch}.ledger-search-tools .search-ledger{max-width:none;min-width:100px}.ledger-tools{margin:20px 0 18px;gap:10px}.ledger-seg-group{width:100%;justify-content:space-between}.ledger-seg-group>.seg:first-child{flex:1;justify-content:space-between}.ledger-seg-group>.seg:first-child .chip{flex:1;padding-inline:8px}.category-filter-button{font-size:11px!important;padding-inline:9px;max-width:112px;white-space:normal}.summary-note{font-size:10px;line-height:1.7}.ledger-month .month-selector .field{width:160px}}
</style>
