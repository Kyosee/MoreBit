<script setup lang="ts">
import { t } from '../../domain/i18n'
import { onLoad } from '@dcloudio/uni-app'
import { computed, ref, watch } from 'vue'
import PageShell from '../../components/PageShell.vue'
import SwitchField from '../../components/SwitchField.vue'
import { budget, moveMonths, parseMoney, planFor, type Flow, type RecurringItem } from '../../domain/finance'
import { flowLabels, salaryEntries, saveMonthlyPlan } from '../../domain/bookkeeping'
import { categoryIcon, categoryKey, commonExpenses, defaultFixed, incomeCategories } from '../../domain/categories'
import { bookRecurring, deleteRecurring, isBookedInCurrentCycle, recurringCycleLabel, saveRecurring, toggleRecurring } from '../../domain/recurring'
import {
  categoryBudgetStatus,
  deleteCategoryBudget,
  detectRecurringCandidates,
  RECURRING_LIBRARY,
  rolloverMonthSurplus,
  saveCategoryBudget,
  suggestCategoryBudgetsFromLastMonth,
} from '../../domain/convenience'
import { edit, formatMoney, ledger, today, uuid } from '../../domain/store'
import { notify, go } from '../../domain/navigation'

const dMoney = (cents: number) => formatMoney(cents)
const plainMoney = (cents: number) => formatMoney(cents, false)
const tab = ref<'预算' | '分类预算' | '周期' | '明细'>('预算')
onLoad(options => { if (options?.tab === 'recurring') tab.value = '周期'; else if (options?.tab === 'category') tab.value = '分类预算' })
const current = computed(() => planFor(ledger.value, today.value))
const numbers = computed(() => budget(ledger.value, today.value))
const labels = { opening: t('本月可用期初余额'), fixed: t('本月固定账单预留'), reserve: t('其他专项预留'), salary: t('每月税后工资'), saving: t('按计划每月可为心愿存下') }
const keys = Object.keys(labels) as (keyof typeof labels)[]
const values = ref(Object.fromEntries(keys.map(key => [key, String(current.value[key] / 100)])) as Record<keyof typeof labels, string>)
const payday = ref(String(current.value.payday)), error = ref('')
watch(current, nextPlan => {
  for (const key of keys) values.value[key] = String(nextPlan[key] / 100)
  payday.value = String(nextPlan.payday)
})
const activeAccounts = computed(() => [...(ledger.value.accounts ?? [])].filter(a => !a.archived).sort((a, b) => a.order - b.order))
const activeWishes = computed(() => ledger.value.wishes.filter(w => w.status !== 'completed'))
const rolloverWishId = ref(ledger.value.preferences.monthRolloverWishId || activeWishes.value[0]?.id || '')
watch(activeWishes, list => {
  if (!list.length) rolloverWishId.value = ''
  else if (!list.some(w => w.id === rolloverWishId.value)) rolloverWishId.value = list[0].id
})
const salaries = computed(() => salaryEntries(ledger.value, today.value.slice(0, 7)))
const paid = computed(() => salaries.value.length > 0)

function readPlan() {
  const p = { ...current.value }
  for (const key of keys) p[key] = parseMoney(values.value[key] || '0', true)
  p.payday = Number(payday.value)
  if (!Number.isInteger(p.payday) || p.payday < 1 || p.payday > 31) throw Error(t('发薪日为 1 至 31'))
  return p
}

function confirm(receive: boolean) {
  try {
    error.value = ''
    const p = readPlan()
    edit(data => {
      saveMonthlyPlan(data, p, today.value, receive)
    })
    notify(receive ? t('已登记工资到账') : t('月预算已保存'))
  } catch (problem) {
    error.value = (problem as Error).message
  }
}

const due = computed(() => {
  const base = today.value.slice(0, 7) + '-01'
  const last = new Date(moveMonths(base, 1) + 'T00:00:00Z')
  last.setUTCDate(0)
  return Math.min(Number(payday.value) || 1, last.getUTCDate())
})

const currentMonth = computed(() => today.value.slice(0, 7))
const catBudgets = computed(() => categoryBudgetStatus(ledger.value, currentMonth.value, today.value))
const catBudgetCategory = ref('餐饮')
// Category inputs show preset names in the current language and save the stored name.
const catBudgetCategoryText = computed({ get: () => t(catBudgetCategory.value), set: (text: string) => { catBudgetCategory.value = categoryKey(text) } })
const catBudgetLimit = ref('')
const catBudgetError = ref('')

function addCatBudget() {
  try {
    catBudgetError.value = ''
    const limitCents = parseMoney(catBudgetLimit.value)
    edit(data => {
      saveCategoryBudget(data, { id: uuid(), month: currentMonth.value, category: catBudgetCategory.value, limitCents })
    })
    catBudgetLimit.value = ''
    notify(t('已保存分类预算'))
  } catch (problem) {
    catBudgetError.value = (problem as Error).message
  }
}
function removeCatBudget(id: string) {
  edit(data => deleteCategoryBudget(data, id))
  notify(t('已删除分类预算'))
}
const prevMonth = computed(() => moveMonths(currentMonth.value + '-01', -1).slice(0, 7))
const alreadyRolledPrev = computed(() => (ledger.value.preferences.monthRolloverHistory ?? []).includes(prevMonth.value))
function applyRollover(target: 'next_month' | 'wish') {
  try {
    let msg = ''
    edit(data => {
      if (target === 'wish' && rolloverWishId.value) {
        data.preferences.monthRolloverWishId = rolloverWishId.value
      }
      const res = rolloverMonthSurplus(data, prevMonth.value, currentMonth.value, target, today.value, {
        wishId: target === 'wish' ? (rolloverWishId.value || undefined) : undefined,
      })
      msg = res.alreadyRolled
        ? t('{month} 结余此前已结转过', { month: prevMonth.value })
        : res.rolledCents > 0
          ? target === 'wish'
            ? t('已将 {month} 结余 {amount} 转入心愿进度（不扣减本月预算）', { month: prevMonth.value, amount: plainMoney(res.rolledCents) })
            : t('已将 {month} 结余 {amount} 转入本月期初可用', { month: prevMonth.value, amount: plainMoney(res.rolledCents) })
          : t('{month} 暂无可结转正结余', { month: prevMonth.value })
    })
    notify(msg)
  } catch (err) {
    notify((err as Error).message)
  }
}
function applyBudgetSuggestions() {
  const suggestions = suggestCategoryBudgetsFromLastMonth(ledger.value, currentMonth.value)
  if (!suggestions.length) {
    notify(t('上月暂无足够消费数据'))
    return
  }
  edit(data => {
    for (const s of suggestions) {
      saveCategoryBudget(data, { id: uuid(), month: currentMonth.value, category: s.category, limitCents: s.limitCents })
    }
  })
  notify(t('已按上月消费生成 {length} 项分类预算', { length: suggestions.length }))
}

const recurringRows = computed(() => (ledger.value.recurring ?? []).map(item => {
  const booked = isBookedInCurrentCycle(item, today.value)
  const status = !item.enabled ? '已停用' : booked ? '本周期已入账' : '待入账'
  const statusLabel = !item.enabled ? t('已停用') : booked ? t('本周期已入账') : t('待入账')
  const canBook = item.enabled && !booked
  return { item, status, statusLabel, canBook }
}))
const detectedCandidates = computed(() => detectRecurringCandidates(ledger.value))

const recFlowOptions: { id: 'fixed' | 'expense' | 'income'; label: string }[] = [
  { id: 'fixed', label: t('固定账单') },
  { id: 'expense', label: t('日常支出') },
  { id: 'income', label: t('固定收入') },
]
const recEditingId = ref('')
const recName = ref('')
const recFlow = ref<'fixed' | 'expense' | 'income'>('fixed')
const recCategory = ref('房租')
const recCategoryText = computed({ get: () => t(recCategory.value), set: (text: string) => { recCategory.value = categoryKey(text) } })
const recAmount = ref('')
const recDay = ref('1')
const recMonth = ref(String(Number(today.value.slice(5, 7))))
const recAccountId = ref('')
const recNote = ref('')
const recInterval = ref<'monthly' | 'weekly' | 'yearly'>('monthly')
const recAutoBook = ref(false)
const recError = ref('')

function resetRecForm() {
  recEditingId.value = ''
  recName.value = ''
  recFlow.value = 'fixed'
  recCategory.value = '房租'
  recAmount.value = ''
  recDay.value = '1'
  recMonth.value = String(Number(today.value.slice(5, 7)))
  recAccountId.value = ''
  recNote.value = ''
  recInterval.value = 'monthly'
  recAutoBook.value = false
  recError.value = ''
}

function editRecurringItem(item: RecurringItem) {
  recEditingId.value = item.id
  recName.value = item.name
  recFlow.value = (item.flow === 'income' || item.flow === 'expense' ? item.flow : 'fixed')
  recCategory.value = item.category
  recAmount.value = String(item.cents / 100)
  recDay.value = String(item.dayOfMonth)
  recMonth.value = String(item.monthOfYear ?? 1)
  recAccountId.value = item.accountId || ''
  recNote.value = item.note
  recInterval.value = item.interval ?? 'monthly'
  recAutoBook.value = Boolean(item.autoBook)
  recError.value = ''
}

const categoryChips = computed(() =>
  recFlow.value === 'fixed' ? defaultFixed : recFlow.value === 'income' ? incomeCategories.slice(0, 8) : commonExpenses,
)

function pickRecFlow(nextFlow: 'fixed' | 'expense' | 'income') {
  recFlow.value = nextFlow
  const defaults = nextFlow === 'fixed' ? defaultFixed : nextFlow === 'income' ? incomeCategories : commonExpenses
  if (!recCategory.value.trim() || [...defaultFixed, ...commonExpenses, ...incomeCategories].includes(recCategory.value)) {
    recCategory.value = defaults[0]
  }
}

function prefillFromLibrary(tpl: typeof RECURRING_LIBRARY[number]) {
  recEditingId.value = ''
  recName.value = t(tpl.name)
  recFlow.value = tpl.flow as 'fixed' | 'expense' | 'income'
  recCategory.value = tpl.category
  recDay.value = String(tpl.dayOfMonth)
  recMonth.value = String(tpl.monthOfYear ?? 1)
  recNote.value = t(tpl.note)
  recInterval.value = tpl.interval ?? 'monthly'
  recAutoBook.value = Boolean(tpl.autoBook)
}

function adoptCandidate(c: ReturnType<typeof detectRecurringCandidates>[number]) {
  edit(data => {
    saveRecurring(data, {
      id: uuid(),
      name: c.name,
      flow: c.flow,
      cents: c.cents,
      category: c.category,
      dayOfMonth: c.dayOfMonth,
      note: t('周期识别添加'),
      enabled: true,
      interval: 'monthly',
      autoBook: false,
    })
  })
  notify(t('已添加周期账单：{name}', { name: t(c.name) }))
}

function addRecurring() {
  try {
    recError.value = ''
    const cents = parseMoney(recAmount.value)
    const dayOfMonth = Number(recDay.value)
    const monthOfYear = recInterval.value === 'yearly' ? Number(recMonth.value) : undefined
    const existing = recEditingId.value ? (ledger.value.recurring ?? []).find(r => r.id === recEditingId.value) : undefined
    const item: RecurringItem = {
      id: recEditingId.value || uuid(),
      name: recName.value,
      flow: recFlow.value as Flow,
      cents,
      category: recCategory.value,
      dayOfMonth,
      ...(monthOfYear !== undefined ? { monthOfYear } : {}),
      ...(recAccountId.value ? { accountId: recAccountId.value } : {}),
      note: recNote.value,
      enabled: existing ? existing.enabled : true,
      interval: recInterval.value,
      autoBook: recAutoBook.value,
    }
    const wasEdit = Boolean(recEditingId.value)
    edit(data => saveRecurring(data, item))
    resetRecForm()
    notify(wasEdit ? t('周期账单模板已更新') : t('已添加周期账单模板'))
  } catch (problem) {
    recError.value = (problem as Error).message
  }
}

function bookTemplate(id: string) {
  try {
    edit(data => {
      bookRecurring(data, id, today.value, uuid())
    })
    notify(t('已记入本月流水'))
  } catch (problem) {
    notify((problem as Error).message)
  }
}

function toggleTemplate(id: string) {
  try {
    edit(data => toggleRecurring(data, id))
  } catch (problem) {
    notify((problem as Error).message)
  }
}

function removeTemplate(id: string) {
  try {
    edit(data => deleteRecurring(data, id))
    notify(t('已删除周期模板'))
  } catch (problem) {
    notify((problem as Error).message)
  }
}
</script>

<template>
  <PageShell :title="t('本月预算')" active="overview" parent="overview" editing>
    <view class="toolbar budget-tabs">
      <view class="seg">
        <button
          v-for="name in (['预算', '分类预算', '周期', '明细'] as const)"
          :key="name"
          class="chip"
          :class="{ on: tab === name }"
          :aria-pressed="tab === name"
          @click="tab = name"
        >
          {{ name === '预算' ? t('安排预算') : name === '分类预算' ? t('分类限额') : name === '周期' ? t('周期账单') : t('计算明细') }}
        </button>
      </view>
    </view>

    <view class="budget-layout" :class="{ 'show-cat-budget': tab === '分类预算', 'show-recurring': tab === '周期', 'show-details': tab === '明细' }">
      <view class="panel budget-panel">
        <view class="section-title"><text>{{t('安排这个月')}}</text></view>
        <text class="meta budget-intro">{{t('填写可用余额和预留，工资实际到账后再确认收入。')}}</text>
        <view class="form-grid">
          <label v-for="key in keys" :key="key" class="field">
            <text class="field-label">{{t('{0}（元）', { '0': labels[key] })}}</text>
            <input v-model="values[key]" :aria-label="t('{0}（元）', { '0': labels[key] })" type="digit" />
          </label>
          <label class="field">
            <text class="field-label">{{t('发薪日')}}</text>
            <input v-model="payday" :aria-label="t('发薪日')" type="number" />
          </label>
          <text v-if="error" class="error full">{{ error }}</text>
          <view class="toolbar full">
            <button class="primary" @click="confirm(false)">{{t('保存月预算')}}</button>
            <button class="secondary" :disabled="paid" @click="confirm(true)">{{ paid ? t('工资已到账') : t('确认工资到账') }}</button>
          </view>
          <view v-if="paid" class="full">
            <text class="meta">{{t('本月已记工资 {0}，修改金额或日期请编辑对应流水。', { '0': (dMoney(salaries.reduce((sum, item) => sum + item.cents, 0))) })}}</text>
            <button class="text-btn" @click="go('ledger', { filter: '收入', category: '工资' })">
              {{t('查看工资流水')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg" />
            </button>
          </view>
          <view class="field full rollover-box">
            <text class="field-label">{{t('上月（{prevMonth}）结余滚存{1}', { prevMonth: prevMonth, '1': (alreadyRolledPrev ? t(' · 已完成结转') : '') })}}</text>
            <view v-if="activeWishes.length > 1 && !alreadyRolledPrev" class="choices rec-cat-chips">
              <button v-for="w in activeWishes" :key="'rw-'+w.id" class="chip" :class="{ on: rolloverWishId === w.id }" @click="rolloverWishId = w.id">{{t('转入心愿：{name}', { name: t(w.name) })}}</button>
            </view>
            <view class="choices">
              <button class="secondary compact-btn" :disabled="alreadyRolledPrev" @click="applyRollover('next_month')">{{t('结余滚入本月可用')}}</button>
              <button class="secondary compact-btn" :disabled="alreadyRolledPrev || !activeWishes.length" @click="applyRollover('wish')">{{t('结余全部投入心愿')}}</button>
            </view>
          </view>
        </view>
      </view>

      <view class="panel metric-list">
        <text class="h2">{{t('本月明细')}}</text>
        <view class="pair"><text>{{t('已到账收入')}}</text><text>{{ dMoney(numbers.earned) }}</text></view>
        <view class="pair"><text>{{t('已到账资产收益')}}</text><text>{{ dMoney(numbers.receipts) }}</text></view>
        <view class="pair"><text>{{t('固定账单已付')}}</text><text>{{ dMoney(numbers.fixedPaid) }}</text></view>
        <view v-if="numbers.debtTransferPaid > 0" class="pair"><text>{{t('本月已还贷款本金')}}</text><text>{{ dMoney(numbers.debtTransferPaid) }}</text></view>
        <view v-if="numbers.autoReserved > 0" class="pair"><text>{{t('自动预留待付（未入账周期+待还）')}}</text><text>{{ dMoney(numbers.autoReserved) }}</text></view>
        <view class="pair"><text>{{t('固定与还款总预留')}}</text><text>{{ dMoney(numbers.fixed) }}</text></view>
        <view class="pair"><text>{{t('心愿拨款')}}</text><text>{{ dMoney(numbers.reserved) }}</text></view>
        <view class="pair"><text>{{t('按到账可花')}}</text><text>{{ dMoney(numbers.cash) }}</text></view>
        <view class="pair"><text>{{t('按日均摊可花')}}</text><text>{{ dMoney(numbers.spread) }}</text></view>
        <text class="meta">{{t('本月计划发薪日 {due} 日', { due: due })}}</text>
        <button class="text-btn" @click="go('assets')">
          {{t('查看存款与理财')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg" />
        </button>
      </view>

      <view class="panel cat-budget-panel">
        <view class="section-title">
          <text>{{t('分类限额预算（{currentMonth}）', { currentMonth: currentMonth })}}</text>
          <button class="text-btn" @click="applyBudgetSuggestions">{{t('按上月消费生成建议')}}</button>
        </view>
        <view v-if="catBudgets.length" class="cat-budget-list">
          <view v-for="row in catBudgets" :key="row.budget.id" class="cat-budget-item">
            <view class="line">
              <text class="strong">{{ t(row.budget.category) }}</text>
              <text class="meta" :class="{ negative: row.status === 'over100' }">
                {{t('已花 {0} / {1}（{ratio}%{3}）', { '0': (dMoney(row.spentCents)), '1': (dMoney(row.budget.limitCents)), ratio: row.ratio, '3': (row.status === 'over100' ? t(' · 已超支') : row.status === 'warn80' ? t(' · 接近上限') : '') })}}
              </text>
              <button class="text-btn" @click="removeCatBudget(row.budget.id)">{{t('删除')}}</button>
            </view>
            <view class="bar"><view class="bar-fill" :class="{ warn: row.status !== 'ok' }" :style="{ width: Math.min(100, row.ratio) + '%' }" /></view>
          </view>
        </view>
        <view v-else class="empty recurring-empty">{{t('可为餐饮、购物等分类单独设每月限额（满 80% 预警）')}}</view>
        <view class="form-grid cat-budget-form">
          <view class="field full">
            <text class="field-label">{{t('分类')}}</text>
            <view class="choices">
              <button v-for="cat in commonExpenses" :key="cat" class="chip" :class="{ on: catBudgetCategory === cat }" @click="catBudgetCategory = cat">{{ t(cat) }}</button>
            </view>
          </view>
          <label class="field">
            <text class="field-label">{{t('分类名称')}}</text>
            <input v-model="catBudgetCategoryText" maxlength="60" :placeholder="t('输入或点选上方分类')" />
          </label>
          <label class="field">
            <text class="field-label">{{t('本月限额（元）')}}</text>
            <input v-model="catBudgetLimit" type="digit" placeholder="1000" />
          </label>
          <text v-if="catBudgetError" class="error full">{{ catBudgetError }}</text>
          <view class="toolbar full rec-submit-bar">
            <button class="primary" @click="addCatBudget">{{t('保存分类预算')}}</button>
          </view>
        </view>
      </view>

      <view class="panel recurring-panel">
        <view class="section-title">
          <text>{{t('固定 / 周期账单模板')}}</text>
          <text class="meta">{{t('{length} 项模板', { length: recurringRows.length })}}</text>
        </view>
        <text class="meta budget-intro">{{t('支持每月、每周、每年固定收支，开启自动入账后将在到期打开应用时自动记账。')}}</text>

        <view v-if="detectedCandidates.length" class="notice">
          <text class="strong">{{t('智能识别到 {length} 项周期消费规律', { length: detectedCandidates.length })}}</text>
          <view v-for="cand in detectedCandidates.slice(0, 3)" :key="cand.category + cand.cents" class="line cand-row">
            <text class="meta">{{t('{name}（{category} · 约 {2} · 每月 {dayOfMonth} 日附近，已连续 {months} 个月）', { name: t(cand.name), category: t(cand.category), '2': (dMoney(cand.cents)), dayOfMonth: cand.dayOfMonth, months: cand.months })}}</text>
            <button class="secondary rec-btn" @click="adoptCandidate(cand)">{{t('加入周期')}}</button>
          </view>
        </view>

        <view v-if="recurringRows.length" class="recurring-list">
          <view v-for="row in recurringRows" :key="row.item.id" class="recurring-item" :class="{ disabled: !row.item.enabled }">
            <view class="recurring-icon">
              <AppIcon :src="categoryIcon(row.item.category, row.item.flow)" />
            </view>
            <view class="grow stack">
              <view class="recurring-title-line">
                <text class="strong">{{ t(row.item.name) }}</text>
                <text class="recurring-status" :class="row.status === '本周期已入账' ? 'is-booked' : row.status === '待入账' ? 'is-pending' : 'is-off'">
                  {{ row.statusLabel }}
                </text>
              </view>
              <text class="meta">
                {{ t(row.item.category) }} · {{ t(flowLabels[row.item.flow]) }} · {{ recurringCycleLabel(row.item) }}{{ row.item.autoBook ? t(' · 自动入账') : '' }}
                <template v-if="row.item.note"> · {{ t(row.item.note) }}</template>
              </text>
            </view>
            <text class="recurring-amount num" :class="row.item.flow === 'income' ? 'positive' : ''">
              {{ dMoney(row.item.cents) }}
            </text>
            <view class="recurring-actions">
              <button v-if="row.canBook" class="primary rec-btn" @click="bookTemplate(row.item.id)">{{t('立即入账')}}</button>
              <button class="secondary rec-btn" @click="editRecurringItem(row.item)">{{t('编辑')}}</button>
              <button class="secondary rec-btn" :aria-label="t('启停')" @click="toggleTemplate(row.item.id)">
                {{ row.item.enabled ? t('停用') : t('启用') }}
              </button>
              <button class="text-btn rec-btn" @click="removeTemplate(row.item.id)">{{t('删除')}}</button>
            </view>
          </view>
        </view>
        <view v-else class="empty recurring-empty">{{t('还没有添加周期账单模板')}}</view>

        <view class="block recurring-form-block">
          <view class="section-title">
            <text>{{ recEditingId ? t('编辑周期模板') : t('新增周期模板') }}</text>
            <button v-if="recEditingId" class="text-btn" @click="resetRecForm">{{t('取消编辑')}}</button>
          </view>
          <view class="field full">
            <text class="field-label">{{t('常用模板库（点一下自动填好）')}}</text>
            <view class="choices rec-cat-chips">
              <button v-for="tpl in RECURRING_LIBRARY" :key="tpl.name" class="chip" @click="prefillFromLibrary(tpl)">{{ t(tpl.name) }}</button>
            </view>
          </view>
          <view class="form-grid">
            <label class="field">
              <text class="field-label">{{t('名称')}}</text>
              <input v-model="recName" maxlength="60" :placeholder="t('如：房租 / 宽带 / 视频会员')" />
            </label>
            <view class="field">
              <text class="field-label">{{t('收支类型')}}</text>
              <view class="choices">
                <button
                  v-for="opt in recFlowOptions"
                  :key="opt.id"
                  class="chip"
                  :class="{ on: recFlow === opt.id }"
                  @click="pickRecFlow(opt.id)"
                >
                  {{ opt.label }}
                </button>
              </view>
            </view>
            <view class="field">
              <text class="field-label">{{t('重复频率')}}</text>
              <view class="choices">
                <button v-for="iv in ([['monthly','每月'],['weekly','每周'],['yearly','每年']] as const)" :key="iv[0]" class="chip" :class="{ on: recInterval === iv[0] }" @click="recInterval = iv[0]">{{ t(String(iv[1])) }}</button>
              </view>
            </view>
            <view class="field full">
              <text class="field-label">{{t('分类')}}</text>
              <view class="choices rec-cat-chips">
                <button
                  v-for="cat in categoryChips"
                  :key="cat"
                  class="chip"
                  :class="{ on: recCategory === cat }"
                  @click="recCategory = cat"
                >
                  {{ t(cat) }}
                </button>
              </view>
              <input v-model="recCategoryText" maxlength="60" :placeholder="t('选择上方常用分类，或输入自定义分类')" />
            </view>
            <label class="field">
              <text class="field-label">{{t('金额（元）')}}</text>
              <input v-model="recAmount" type="digit" placeholder="0.00" />
            </label>
            <label v-if="recInterval === 'yearly'" class="field">
              <text class="field-label">{{t('每年月份（1-12）')}}</text>
              <input v-model="recMonth" type="number" placeholder="1 - 12" />
            </label>
            <label class="field">
              <text class="field-label">{{ recInterval === 'weekly' ? t('每周几（1周一-7周日）') : t('扣款日（1-31）') }}</text>
              <input v-model="recDay" type="number" :placeholder="recInterval === 'weekly' ? '1 - 7' : '1 - 31'" />
            </label>
            <view v-if="activeAccounts.length" class="field full">
              <text class="field-label">{{t('入账账户（选填，默认沿用偏好）')}}</text>
              <view class="choices">
                <button v-for="acct in activeAccounts" :key="'ra-'+acct.id" class="chip" :class="{ on: recAccountId === acct.id }" @click="recAccountId = recAccountId === acct.id ? '' : acct.id">{{ t(acct.name) }}</button>
              </view>
            </view>
            <label class="field full">
              <text class="field-label">{{t('备注（选填）')}}</text>
              <input v-model="recNote" maxlength="120" :placeholder="t('自动续费说明、房东账户等')" />
            </label>
            <SwitchField v-model="recAutoBook" :label="t('到期后自动入账')" :tip="t('开启后，打开应用会直接生成流水并影响所选账户和预算。关闭时先提醒，由你确认入账。')" />
            <text v-if="recError" class="error full" role="alert">{{ recError }}</text>
            <view class="toolbar full rec-submit-bar">
              <button class="primary" @click="addRecurring">
                <AppIcon v-if="!recEditingId" class="button-icon" src="/static/ui/plus.svg" />{{ recEditingId ? t('保存修改') : t('添加周期模板') }}
              </button>
              <button v-if="recEditingId" class="secondary" @click="resetRecForm">{{t('取消')}}</button>
            </view>
          </view>
        </view>
      </view>
    </view>
  </PageShell>
</template>

<style>
.budget-layout { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 24px; align-items: start }
.budget-intro { margin: -6px 0 24px }
.budget-layout .toolbar { gap: 10px }
.budget-layout .metric-list > .meta { margin-top: 18px }
.budget-layout .metric-list > .h2 { display: block; margin-bottom: 10px }
.budget-tabs { display: none }
.cat-budget-panel, .recurring-panel { grid-column: 1 / -1 }
.cat-budget-list { display: grid; gap: 12px; margin-bottom: 16px }
.cat-budget-item { padding: 12px 14px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface-soft) }
.cat-budget-item .bar { margin: 8px 0 0 }
.cat-budget-item .bar-fill.warn { background: var(--negative) }
.cat-budget-form { margin-top: 12px }
.cand-row { margin-top: 8px }
.recurring-list { display: grid; gap: 10px; margin-bottom: 22px }
.recurring-item { display: flex; align-items: center; gap: 13px; padding: 14px 16px; border: 1px solid var(--border); border-radius: 14px; background: var(--surface-soft) }
.recurring-item.disabled { opacity: .68 }
.recurring-icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 11px; background: var(--surface); color: var(--accent); flex: none }
.recurring-title-line { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 2px }
.recurring-status { padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600 }
.recurring-status.is-booked { background: var(--accent-soft); color: var(--positive) }
.recurring-status.is-pending { background: var(--warm-soft); color: var(--warm-text) }
.recurring-status.is-off { background: var(--surface); color: var(--text-muted); border: 1px solid var(--border) }
.recurring-amount { font-size: 16px; font-weight: 650; flex: none }
.recurring-actions { display: flex; align-items: center; gap: 6px; flex: none }
.rec-btn { min-height: 36px; padding: 7px 12px; font-size: 12px }
.recurring-empty { padding: 18px 12px; margin-bottom: 8px }
.recurring-form-block { padding-bottom: 0 }
.rec-cat-chips { margin-bottom: 10px }
.rec-submit-bar { margin-bottom: 0 }
@media (max-width: 1000px) {
  .budget-tabs { display: flex; margin-top: 0 }
  .budget-layout > .metric-list,
  .budget-layout > .cat-budget-panel,
  .budget-layout > .recurring-panel { display: none }
  .budget-layout.show-cat-budget > .budget-panel { display: none }
  .budget-layout.show-cat-budget > .cat-budget-panel { display: block }
  .budget-layout.show-recurring > .budget-panel { display: none }
  .budget-layout.show-recurring > .recurring-panel { display: block }
  .budget-layout.show-details > .budget-panel { display: none }
  .budget-layout.show-details > .metric-list { display: block }
  .budget-layout { grid-template-columns: minmax(0, 1fr); gap: 20px }
}
@media (max-width: 600px) {
  .recurring-item { flex-wrap: wrap; padding: 13px 14px }
  .recurring-actions { width: 100%; justify-content: flex-end; padding-top: 8px; border-top: 1px solid var(--border) }
}
@media (max-width: 480px) {
  .budget-tabs .seg { width: 100%; display: flex; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none }
  .budget-tabs .chip { flex: 1 0 auto; font-size: 12px; padding-inline: 6px }
  .budget-layout .toolbar > .primary, .budget-layout .toolbar > .secondary { flex: 1; font-size: 13px; padding-inline: 12px }
  .budget-layout .metric-list .pair { font-size: 13px }
}
</style>
