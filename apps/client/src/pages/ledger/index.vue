<script setup lang="ts">
import { t } from '../../domain/i18n'
import { computed, ref, watch } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import Transactions from '../../components/Transactions.vue'
import MonthSelector from '../../components/MonthSelector.vue'
import { edit, formatMoney, ledger, today, uuid } from '../../domain/store'
import { day, moveDays, parseMoney, type Entry } from '../../domain/finance'
import { cashflow, categoryTotals, confirmZeroDay, flowLabels, saveEntry, selectTransactions, spentOn, type Transaction } from '../../domain/bookkeeping'
import { categoryKey, commonExpenses } from '../../domain/categories'
import { deleteFilterPreset, loadLedgerFilters, saveFilterPreset, saveSearchHistory, type FilterPreset } from '../../domain/convenience'
import { exportTransactionsCsv } from '../../domain/backup'
import { go, notify, savedEntry } from '../../domain/navigation'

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
const filterOpen = ref(false), infoOpen = ref(false)
// A search looks through every month unless narrowed.
const scope = ref<'month' | 'recent' | 'all'>('all')
const scopeOptions = [{ id: 'month', label: t('本月') }, { id: 'recent', label: t('近 3 个月') }, { id: 'all', label: t('全部') }] as const
const undoState = ref<{ kind: 'delete' | 'add'; entries: Entry[] } | null>(null)
const highlightKey = ref('')
let undoTimer: ReturnType<typeof setTimeout> | undefined
const batchCategoryText = computed({ get: () => t(batchCategory.value), set: (text: string) => { batchCategory.value = categoryKey(text) } })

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
const searching = computed(() => Boolean(query.value.trim()))
const listMonth = computed(() => searching.value && scope.value !== 'month' ? '' : month.value)
const listSince = computed(() => searching.value && scope.value === 'recent' ? moveDays(today.value, -90) : undefined)
const matches = computed(() =>
  selectTransactions(ledger.value, listMonth.value, { flow: filter.value, query: query.value, category: category.value, accountId: accountId.value || undefined, through: today.value, since: listSince.value })
    .filter(row => (minCents.value === null || row.cents >= minCents.value) && (maxCents.value === null || row.cents <= maxCents.value)),
)
const matched = computed(() => cashflow(matches.value))
const categories = computed(() => [...new Set(selectTransactions(ledger.value, month.value, { flow: filter.value, accountId: accountId.value || undefined, through: today.value }).map(row => row.category))])
const activeAccountName = computed(() => accountId.value ? t((ledger.value.accounts ?? []).find(item => item.id === accountId.value)?.name) : '')
const activeAccounts = computed(() => [...(ledger.value.accounts ?? [])].filter(item => !item.archived).sort((a, b) => a.order - b.order))
const summaryExtras = computed(() => [
  totals.value.refunds ? t('含退款 {0}', { '0': dMoney(totals.value.refunds) }) : '',
  totals.value.reimbursePending ? t('待报销 {0}', { '0': dMoney(totals.value.reimbursePending) }) : '',
].filter(Boolean).join(' · '))
const topCategories = computed(() => categoryTotals(all.value, 'expense').slice(0, 5))
const amountRangeLabel = computed(() => minCents.value !== null && maxCents.value !== null ? `${dMoney(minCents.value)} – ${dMoney(maxCents.value)}`
  : minCents.value !== null ? `≥ ${dMoney(minCents.value)}` : `≤ ${dMoney(maxCents.value ?? 0)}`)
/** Conditions in effect, each removable on its own. */
const activeFilters = computed(() => {
  const list: { key: string; label: string; clear: () => void }[] = []
  if (filter.value !== '全部') list.push({ key: 'flow', label: t(filter.value), clear: () => { filter.value = '全部' } })
  if (category.value) list.push({ key: 'category', label: t(category.value), clear: () => { category.value = '' } })
  if (accountId.value) list.push({ key: 'account', label: activeAccountName.value, clear: () => { accountId.value = '' } })
  if (minCents.value !== null || maxCents.value !== null) list.push({ key: 'amount', label: amountRangeLabel.value, clear: () => { minAmount.value = ''; maxAmount.value = '' } })
  if (sort.value === 'amount') list.push({ key: 'sort', label: t('按金额'), clear: () => { sort.value = 'date' } })
  return list
})
const undoText = computed(() => {
  const state = undoState.value
  if (!state) return ''
  if (state.kind === 'delete') return t('已删除 {length} 笔流水', { length: state.entries.length })
  const [entry] = state.entries
  return t('已记入 {category} {amount}', { category: t(entry.note || entry.category), amount: dMoney(entry.cents) })
})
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

// Coming back from 记一笔: show the saved entry, and offer undo when it is new.
onShow(() => {
  const saved = savedEntry.value
  if (!saved) return
  savedEntry.value = null
  const entry = ledger.value.entries.find(item => item.id === saved.id)
  if (!entry) return
  if (!searching.value && entry.date.slice(0, 7) !== month.value && entry.date <= today.value) month.value = entry.date.slice(0, 7)
  const key = 'entry/' + entry.id
  highlightKey.value = key
  setTimeout(() => { if (highlightKey.value === key) highlightKey.value = '' }, 2200)
  // An entry that also opened a repayment plan is not undone here; it can still be edited.
  if (saved.created && !entry.debtId) showUndo('add', [{ ...entry }])
})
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
  showUndo('delete', removed)
}
function showUndo(kind: 'delete' | 'add', entries: Entry[]) {
  undoState.value = { kind, entries }
  clearTimeout(undoTimer)
  undoTimer = setTimeout(() => { undoState.value = null }, 6000)
}
function undoLast() {
  const state = undoState.value
  if (!state?.entries.length) return
  if (state.kind === 'delete') {
    edit(data => {
      for (const item of state.entries) {
        if (!data.entries.some(e => e.id === item.id)) data.entries.push(item)
      }
    })
  } else {
    const ids = new Set(state.entries.map(item => item.id))
    edit(data => { data.entries = data.entries.filter(item => !ids.has(item.id)) })
  }
  undoState.value = null
  clearTimeout(undoTimer)
  notify(state.kind === 'delete' ? t('已撤销删除') : t('已撤销记账'))
}
function editUndone() {
  const entry = undoState.value?.entries[0]
  undoState.value = null
  clearTimeout(undoTimer)
  if (entry) go('entry', { id: entry.id })
}
function removeSingleEntry(id: string) {
  const target = ledger.value.entries.find(item => item.id === id)
  if (!target) return
  edit(data => { data.entries = data.entries.filter(item => item.id !== id) })
  showUndo('delete', [{ ...target }])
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
  const entry: Entry = {
    id: uuid(),
    date: today.value,
    cents: row.cents,
    flow,
    category: row.category,
    note: row.note,
    accountId: row.accountId,
    toAccountId: row.toAccountId,
  }
  edit(data => { saveEntry(data, entry, today.value) })
  showUndo('add', [entry])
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
<template><PageShell :title="t('账本')" active="ledger" section="ledger"><template #action><button class="primary desktop-only" @click="go('entry')"><AppIcon class="button-icon" src="/static/ui/plus.svg"/>{{t('记一笔')}}</button></template><template #more><button class="secondary" @click="viewMode = viewMode === 'list' ? 'table' : 'list'">{{ viewMode === 'list' ? t('表格视图') : t('列表视图') }}</button><button v-if="all.length" class="secondary" @click="toggleBatch">{{batchMode?t('退出批量'):t('批量')}}</button><button v-if="all.length" class="secondary" @click="exportMonth">{{t('导出本月')}}</button></template>
  <view class="panel ledger-width"><view class="ledger-layout">
    <!-- Month, totals and filters. Phones show them above the list; wide screens keep them in a side column. -->
    <view class="ledger-side">
      <view class="ledger-month"><MonthSelector v-model="month"/><text class="meta">{{t('{length} 笔收支记录', { length: all.length })}}</text><button class="icon-button summary-info" :aria-label="t('口径说明')" :aria-expanded="infoOpen" @click="infoOpen=!infoOpen"><AppIcon src="/static/ui/info.svg"/></button></view>
      <view class="ledger-summary">
        <view class="summary-cell"><text class="meta"><text class="summary-dot"/>{{t('收入')}}</text><text class="value positive">{{dMoney(totals.income)}}</text></view>
        <view class="summary-cell"><text class="meta"><text class="summary-dot expense-dot"/>{{t('净支出')}}</text><text class="value">{{dMoney(totals.expense)}}</text></view>
        <view class="summary-cell"><text class="meta">{{t('结余')}}</text><text class="value" :class="totals.net<0?'negative':''">{{dMoney(totals.net)}}</text></view>
      </view>
      <text v-if="infoOpen" class="meta summary-note">{{t('支出 {0}，已退回 {1}。收益到账计入收入。', { '0': (dMoney(totals.grossExpense)), '1': (dMoney(totals.refunds)) })}}<template v-if="totals.reimbursePending">{{t('待收回报销 {0}（不计入消费）。', { '0': (dMoney(totals.reimbursePending)) })}}</template></text>
      <text v-else-if="totals.refunds||totals.reimbursePending" class="meta summary-note">{{summaryExtras}}</text>
      <view v-if="month===today.slice(0,7)&&!spentToday" class="line zero-day-note"><text class="meta">{{zeroToday?t('今天已确认没有支出，会计入心愿储蓄预测。'):t('今天没有花钱，也可以补全当天的记账记录。')}}</text><button class="text-btn" :disabled="zeroToday" @click="confirmZero">{{zeroToday?t('已确认零支出'):t('确认今日零支出')}}</button></view>
      <view class="ledger-search">
        <label class="field search-ledger"><AppIcon src="/static/ui/search.svg"/><input v-model="query" :aria-label="t('搜索流水')" :placeholder="t('搜索备注、分类或金额')" confirm-type="search" maxlength="120" @confirm="recordSearch" @blur="recordSearch"/><button v-if="query" class="clear-query" :aria-label="t('清除搜索')" @click="query=''">×</button></label>
        <button class="secondary filter-button" :class="{on:activeFilters.length}" :aria-expanded="filterOpen" @click="filterOpen=!filterOpen"><AppIcon src="/static/ui/filter.svg"/>{{activeFilters.length?t('筛选 · {count}', { count: activeFilters.length }):t('筛选')}}</button>
      </view>
      <view v-if="searching" class="seg scope-seg" :aria-label="t('搜索范围')"><button v-for="option in scopeOptions" :key="option.id" class="chip" :class="{on:scope===option.id}" :aria-pressed="scope===option.id" @click="scope=option.id">{{option.label}}</button></view>
      <view v-if="activeFilters.length" class="choices active-filters"><button v-for="item in activeFilters" :key="item.key" class="chip on" :aria-label="t('去掉筛选：{label}', { label: item.label })" @click="item.clear()">{{item.label}} ×</button></view>
      <view v-else-if="!searching&&(filterStore.history.length||filterStore.presets.length)" class="choices filter-history-bar">
        <button v-for="h in filterStore.history" :key="'h-'+h" class="chip" @click="query=h">{{t('搜：{h}', { h: h })}}</button>
        <view v-for="p in filterStore.presets" :key="'p-'+p.id" class="preset-chip">
          <button class="chip on" @click="applyPreset(p)">{{t('视图 · {name}', { name: t(p.name) })}}</button>
          <button class="text-btn" :aria-label="t('删除视图')" @click="removePreset(p.id)">×</button>
        </view>
      </view>
      <view v-if="searching||activeFilters.length" class="line filter-description"><text class="meta">{{t('{0}{count} 笔{2} · 流入 {3} · 流出 {4}', { '0': (activeAccountName?t('账户「{activeAccountName}」 · ', { activeAccountName: activeAccountName }):''), count: matched.count, '2': (sort==='amount'?t(' · 按金额从高到低'):''), '3': (dMoney(matched.income+matched.refunds)), '4': (dMoney(matched.grossExpense)) })}}</text><button class="text-btn" @click="clear">{{t('重置视图')}}</button></view>
      <view v-if="filterOpen" class="sheet-mask" @click="filterOpen=false"/>
      <view class="filter-sheet" :class="{open:filterOpen}" role="dialog" :aria-label="t('筛选流水')">
        <view class="section-title"><text>{{t('筛选')}}</text><button class="text-btn sheet-close" @click="filterOpen=false">{{t('完成')}}</button></view>
        <text class="field-label">{{t('类型')}}</text>
        <view class="seg"><button v-for="label in ['全部','收入','支出','退款','转账/借贷']" :key="label" class="chip" :class="{on:filter===label}" :aria-pressed="filter===label" @click="filter=label">{{t(String(label))}}</button></view>
        <text class="field-label">{{t('排序')}}</text>
        <view class="seg" :aria-label="t('排序方式')"><button class="chip" :class="{on:sort==='date'}" :aria-pressed="sort==='date'" @click="sort='date'">{{t('最新')}}</button><button class="chip" :class="{on:sort==='amount'}" :aria-pressed="sort==='amount'" @click="sort='amount'">{{t('大额')}}</button></view>
        <text class="field-label">{{t('分类')}}</text>
        <view class="choices"><button class="chip" :class="{on:!category}" @click="category=''">{{t('全部分类')}}</button><button v-for="name in categories" :key="name" class="chip" :class="{on:category===name}" @click="category=name">{{t(name)}}</button></view>
        <template v-if="activeAccounts.length"><text class="field-label">{{t('账户')}}</text>
        <view class="choices"><button class="chip" :class="{on:!accountId}" @click="accountId=''">{{t('全部账户')}}</button><button v-for="acct in activeAccounts" :key="'f-'+acct.id" class="chip" :class="{on:accountId===acct.id}" @click="accountId=acct.id">{{t(acct.name)}}</button></view></template>
        <text class="field-label">{{t('金额区间')}}</text>
        <view class="line amount-range"><input v-model="minAmount" class="range-input" type="digit" :placeholder="t('最低金额（元）')" /><text class="meta">{{t('至')}}</text><input v-model="maxAmount" class="range-input" type="digit" :placeholder="t('最高金额（元）')" /></view>
        <text class="field-label">{{t('保存为视图')}}</text>
        <view class="line save-view"><input v-model="presetName" class="range-input view-name" maxlength="30" :placeholder="t('视图名称（选填）')" /><button class="secondary" @click="saveCurrentPreset">{{t('存视图')}}</button></view>
        <view class="toolbar sheet-actions"><button class="secondary" @click="clear">{{t('重置')}}</button><button class="primary" @click="filterOpen=false">{{t('查看 {count} 笔', { count: matched.count })}}</button></view>
      </view>
      <view v-if="topCategories.length" class="side-categories">
        <text class="field-label">{{t('本月支出最多')}}</text>
        <button v-for="item in topCategories" :key="item.name" class="side-category" :class="{on:category===item.name}" @click="category=category===item.name?'':item.name"><view class="line"><text>{{t(item.name)}}</text><text class="num">{{dMoney(item.cents)}}</text></view><view class="bar"><view class="bar-fill" :style="{width:Math.max(4,item.percent)+'%'}"/></view></button>
      </view>
    </view>
    <view class="ledger-main">
      <view v-if="batchMode" class="notice batch-bar">
        <text class="strong">{{t('已选择 {length} 笔流水', { length: selectedIds.length })}}</text>
        <view class="choices batch-controls">
          <button v-for="cat in commonExpenses" :key="cat" class="chip" :class="{on:batchCategory===cat}" @click="batchCategory=cat">{{t(cat)}}</button>
          <input v-model="batchCategoryText" class="range-input batch-cat-input" maxlength="60" :placeholder="t('或输入任意分类')" />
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
      <Transactions v-else :month="listMonth" :since="listSince" :filter="filter" :query="query" :category="category" :account-id="accountId" :sort="sort" :selectable="batchMode" :selected-ids="selectedIds" :min-cents="minCents" :max-cents="maxCents" :highlight-key="highlightKey" grouped paginated @toggle-select="toggleSelectId" @longpress-select="handleLongPress" @duplicate="duplicateRow" @remove-row="removeSingleEntry"/>
      <view v-if="!all.length&&!searching" class="toolbar ledger-empty-action"><button class="primary" @click="go('entry')">{{t('记下第一笔收支')}}</button><button class="secondary" @click="go('settings')">{{t('导入微信/支付宝账单')}}</button></view>
    </view>
  </view></view>
  <!-- Undo stays in reach at the bottom of the screen, however far the list is scrolled. -->
  <view v-if="undoState" class="undo-bar" role="status"><text>{{undoText}}</text><view class="choices"><button v-if="undoState.kind==='add'" class="text-btn" @click="editUndone">{{t('修改')}}</button><button class="primary compact-undo" @click="undoLast">{{undoState.kind==='delete'?t('撤销删除'):t('撤销')}}</button></view></view>
</PageShell></template>
<style>
.zero-day-note{justify-content:space-between;flex-wrap:wrap;gap:8px;margin:8px 0 0}
.filter-history-bar{margin:8px 0 0}.preset-chip{display:inline-flex;align-items:center;gap:2px}
.ledger-table-layout{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:16px;align-items:start}
.ledger-table{display:grid;gap:4px;overflow-x:auto}.table-head,.table-row{display:grid;grid-template-columns:96px 96px minmax(120px,1fr) 96px 110px;gap:8px;align-items:center;padding:8px 10px;border-bottom:1px solid var(--border);border-radius:10px}
.table-row.selected{background:var(--accent-soft)}.inline-in{border:1px solid var(--border);border-radius:6px;padding:4px 6px;font-size:13px;background:var(--surface)}.attach-thumb{width:100%;max-height:180px;margin-top:8px;border-radius:10px}
@media(max-width:960px){.ledger-table-layout{grid-template-columns:minmax(0,1fr)}}
.batch-bar{display:flex;flex-direction:column;gap:8px;margin-top:0}.batch-controls{margin-top:2px}.compact-undo{min-height:36px!important;padding:6px 12px!important;font-size:13px!important}.range-input{width:130px;min-height:40px;height:40px;padding:6px 10px;border:1px solid var(--border);border-radius:10px;background:var(--surface)}
/* Undo sits above the bottom navigation like a snackbar. */
.undo-bar{position:fixed;z-index:25;left:calc(232px + 50% - 116px);transform:translateX(-50%);bottom:24px;width:min(480px,calc(100% - 32px));display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px 10px 16px;border-radius:14px;background:var(--text-main);color:var(--surface);font-size:13px;box-shadow:0 10px 28px rgba(29,42,64,.25)}
.undo-bar .text-btn{color:var(--surface)}
.ledger-width{min-height:420px}
.ledger-month{display:flex;align-items:center;gap:8px}.ledger-month>.meta{margin-left:auto}
.ledger-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;gap:12px;padding:10px 14px;background:var(--surface-soft);border-radius:14px;margin:8px 0 0}
.summary-cell{min-width:0}.summary-cell+.summary-cell{padding-left:12px;border-left:1px solid var(--border)}
.ledger-summary .meta{font-size:12px;line-height:1.4;display:flex;gap:6px;align-items:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ledger-summary .value{display:block;font-size:17px;font-weight:700;letter-spacing:-.3px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.summary-info{margin-left:auto;color:var(--text-faint)}.ledger-month>.meta+.summary-info{margin-left:0}.summary-info .app-icon{width:18px;height:18px}
.summary-dot{height:5px;width:5px;display:inline-block;background:var(--positive);border-radius:50%;flex:none}.summary-dot.expense-dot{background:var(--warm-text)}
.summary-note{margin:6px 2px 0}
.ledger-search{display:flex;gap:8px;align-items:center;margin:12px 0 0}
.search-ledger{position:relative;flex:1;min-width:0}
.search-ledger input{height:44px;min-height:44px;font-size:14px;padding-left:36px;padding-right:36px;border-color:transparent;background:var(--surface-soft)}
.search-ledger>.app-icon{position:absolute;left:12px;top:50%;transform:translateY(-50%);width:16px;height:16px;opacity:.6;z-index:1;pointer-events:none}
.clear-query{position:absolute;right:0;top:0;width:44px;height:44px;display:inline-flex;align-items:center;justify-content:center;font-size:20px;color:var(--text-muted);z-index:1}
.filter-button{gap:6px;min-height:44px;padding-inline:14px;white-space:nowrap;flex:none}.filter-button .app-icon{width:16px;height:16px;opacity:.75}
.filter-button.on{color:var(--accent-strong);border-color:var(--accent)}
.scope-seg{margin:8px 0 0}.active-filters{margin:8px 0 0}
.filter-description{margin:8px 0 0;flex-wrap:wrap;gap:4px 8px}
.ledger-empty-action{justify-content:center;gap:10px}
.ledger-main{min-width:0;margin-top:4px}
/* Filters open as a bottom sheet on phones and narrow windows. */
.sheet-mask{position:fixed;inset:0;z-index:40;background:rgba(15,23,42,.35)}
.filter-sheet{display:none}
.filter-sheet.open{display:grid;gap:8px;position:fixed;z-index:41;left:0;right:0;bottom:0;max-height:82vh;overflow-y:auto;padding:16px 16px calc(16px + env(safe-area-inset-bottom));background:var(--surface);border-radius:20px 20px 0 0;box-shadow:0 -10px 30px rgba(15,23,42,.18)}
.filter-sheet .section-title{margin-bottom:0}.filter-sheet .field-label{margin:6px 0 0}
.filter-sheet .seg{width:fit-content;max-width:100%}
.amount-range,.save-view{justify-content:flex-start;gap:8px}.amount-range .range-input{flex:1;width:auto;min-width:0}.save-view .view-name{flex:1;width:auto;min-width:0}
.sheet-actions{justify-content:flex-end;margin:8px 0 0}
.side-categories{display:none}
@media(min-width:601px){.filter-sheet.open{left:50%;right:auto;transform:translateX(-50%);width:min(560px,100%);bottom:24px;border-radius:20px}}
/* Wide screens: list on the left, month, totals and filters in a sticky column on the right. */
@media(min-width:1100px){
  .ledger-layout{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:24px;align-items:start}
  .ledger-side{grid-column:2;grid-row:1;position:sticky;top:12px;display:grid;gap:0}
  .ledger-main{grid-column:1;grid-row:1;margin-top:0}
  .ledger-month{flex-wrap:wrap}
  .ledger-summary{grid-template-columns:minmax(0,1fr);gap:6px;padding:12px 14px}
  .summary-cell+.summary-cell{padding-left:0;border-left:0}
  .ledger-summary .summary-cell{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
  .sheet-mask{display:none}
  .filter-sheet.open{display:grid;gap:6px;position:static;transform:none;width:auto;max-height:none;overflow:visible;padding:12px 0 0;margin-top:12px;border-top:1px solid var(--border);background:transparent;box-shadow:none;border-radius:0}
  .sheet-actions .primary{display:none}
  .sheet-actions{justify-content:flex-start;margin:4px 0 0}
  .side-categories{display:grid;gap:4px;margin-top:12px;padding-top:12px;border-top:1px solid var(--border)}
  .side-category{display:block;width:100%;padding:6px 8px;border-radius:10px;text-align:left;font-size:13px}
  .side-category.on{background:var(--accent-soft)}
  .side-category .bar{height:4px;margin:6px 0 0}
}
@media(max-width:1100px) and (min-width:601px){.undo-bar{left:calc(92px + 50% - 46px)}}
@media(max-width:600px){
  .ledger-month{flex-wrap:wrap;gap:4px}.ledger-month>.meta{display:none}
  .ledger-month .month-selector .field{width:150px}
  .ledger-summary{gap:8px;padding:8px 10px}.summary-cell+.summary-cell{padding-left:8px}
  .ledger-summary .value{font-size:16px}
  .undo-bar{left:50%;bottom:calc(84px + env(safe-area-inset-bottom))}
  .is-editing .undo-bar{bottom:calc(16px + env(safe-area-inset-bottom))}
}
</style>
