<script setup lang="ts">
import { computed, ref } from 'vue'
import PageShell from '../../components/PageShell.vue'
import { budget, money, moveMonths, parseMoney, planFor, type Flow, type RecurringItem } from '../../domain/finance'
import { flowLabels, salaryEntries, saveMonthlyPlan } from '../../domain/bookkeeping'
import { categoryIcon, commonExpenses, defaultFixed, incomeCategories } from '../../domain/categories'
import { bookRecurring, deleteRecurring, saveRecurring, toggleRecurring } from '../../domain/recurring'
import { edit, ledger, today, uuid } from '../../domain/store'
import { notify, go } from '../../domain/navigation'

const tab = ref<'预算' | '周期' | '明细'>('预算')
const current = planFor(ledger.value, today.value)
const numbers = computed(() => budget(ledger.value, today.value))
const labels = { opening: '本月可用期初余额', fixed: '本月固定账单预留', reserve: '其他专项预留', salary: '每月税后工资', saving: '按计划每月可为心愿存下' }
const keys = Object.keys(labels) as (keyof typeof labels)[]
const values = ref(Object.fromEntries(keys.map(key => [key, String(current[key] / 100)])) as Record<keyof typeof labels, string>)
const payday = ref(String(current.payday)), error = ref('')
const salaries = computed(() => salaryEntries(ledger.value, today.value.slice(0, 7)))
const paid = computed(() => salaries.value.length > 0)

function readPlan() {
  const p = { ...current }
  for (const key of keys) p[key] = parseMoney(values.value[key] || '0', true)
  p.payday = Number(payday.value)
  if (!Number.isInteger(p.payday) || p.payday < 1 || p.payday > 31) throw Error('发薪日为 1 至 31')
  return p
}

function confirm(receive: boolean) {
  try {
    error.value = ''
    const p = readPlan()
    edit(data => {
      saveMonthlyPlan(data, p, today.value, receive)
    })
    notify(receive ? '已登记工资到账' : '月预算已保存')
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
const recurringRows = computed(() => (ledger.value.recurring ?? []).map(item => {
  const status = !item.enabled ? '已停用' : item.lastBookedMonth === currentMonth.value ? '本月已入账' : '待入账'
  const canBook = item.enabled && item.lastBookedMonth !== currentMonth.value
  return { item, status, canBook }
}))

const recFlowOptions: { id: 'fixed' | 'expense' | 'income'; label: string }[] = [
  { id: 'fixed', label: '固定账单' },
  { id: 'expense', label: '日常支出' },
  { id: 'income', label: '固定收入' },
]
const recName = ref('')
const recFlow = ref<'fixed' | 'expense' | 'income'>('fixed')
const recCategory = ref('房租')
const recAmount = ref('')
const recDay = ref('1')
const recNote = ref('')
const recError = ref('')

const categoryChips = computed(() =>
  recFlow.value === 'fixed' ? defaultFixed : recFlow.value === 'income' ? incomeCategories.slice(0, 8) : commonExpenses
)

function pickRecFlow(nextFlow: 'fixed' | 'expense' | 'income') {
  recFlow.value = nextFlow
  const defaults = nextFlow === 'fixed' ? defaultFixed : nextFlow === 'income' ? incomeCategories : commonExpenses
  if (!recCategory.value.trim() || [...defaultFixed, ...commonExpenses, ...incomeCategories].includes(recCategory.value)) {
    recCategory.value = defaults[0]
  }
}

function addRecurring() {
  try {
    recError.value = ''
    const cents = parseMoney(recAmount.value)
    const dayOfMonth = Number(recDay.value)
    const item: RecurringItem = {
      id: uuid(),
      name: recName.value,
      flow: recFlow.value as Flow,
      cents,
      category: recCategory.value,
      dayOfMonth,
      note: recNote.value,
      enabled: true,
    }
    edit(data => saveRecurring(data, item))
    recName.value = ''
    recAmount.value = ''
    recNote.value = ''
    notify('已添加周期账单模板')
  } catch (problem) {
    recError.value = (problem as Error).message
  }
}

function bookTemplate(id: string) {
  try {
    edit(data => {
      bookRecurring(data, id, today.value, uuid())
    })
    notify('已记入本月流水')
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
    notify('已删除周期模板')
  } catch (problem) {
    notify((problem as Error).message)
  }
}
</script>

<template>
  <PageShell title="本月预算" active="overview" parent="overview" editing>
    <view class="toolbar budget-tabs">
      <view class="seg">
        <button
          v-for="name in (['预算', '周期', '明细'] as const)"
          :key="name"
          class="chip"
          :class="{ on: tab === name }"
          :aria-pressed="tab === name"
          @click="tab = name"
        >
          {{ name === '预算' ? '安排预算' : name === '周期' ? '周期账单' : '计算明细' }}
        </button>
      </view>
    </view>

    <view class="budget-layout" :class="{ 'show-recurring': tab === '周期', 'show-details': tab === '明细' }">
      <view class="panel budget-panel">
        <view class="section-title"><text>安排这个月</text></view>
        <text class="meta budget-intro">填写可用余额和预留，工资实际到账后再确认收入。</text>
        <view class="form-grid">
          <label v-for="key in keys" :key="key" class="field">
            <text class="field-label">{{ labels[key] }}（元）</text>
            <input v-model="values[key]" :aria-label="labels[key] + '（元）'" type="digit" />
          </label>
          <label class="field">
            <text class="field-label">发薪日</text>
            <input v-model="payday" aria-label="发薪日" type="number" />
          </label>
          <text v-if="error" class="error full">{{ error }}</text>
          <view class="toolbar full">
            <button class="primary" @click="confirm(false)">保存月预算</button>
            <button class="secondary" :disabled="paid" @click="confirm(true)">{{ paid ? '工资已到账' : '确认工资到账' }}</button>
          </view>
          <view v-if="paid" class="full">
            <text class="meta">本月已记工资 {{ money(salaries.reduce((sum, item) => sum + item.cents, 0)) }}，修改金额或日期请编辑对应流水。</text>
            <button class="text-btn" @click="go('ledger', { filter: '收入', category: '工资' })">
              查看工资流水 <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg" />
            </button>
          </view>
        </view>
      </view>

      <view class="panel metric-list">
        <text class="h2">本月明细</text>
        <view class="pair"><text>已到账收入</text><text>{{ money(numbers.earned) }}</text></view>
        <view class="pair"><text>已到账资产收益</text><text>{{ money(numbers.receipts) }}</text></view>
        <view class="pair"><text>固定账单已付 / 预留</text><text>{{ money(numbers.fixedPaid) }} / {{ money(numbers.fixed) }}</text></view>
        <view class="pair"><text>心愿拨款</text><text>{{ money(numbers.reserved) }}</text></view>
        <view class="pair"><text>按到账可花</text><text>{{ money(numbers.cash) }}</text></view>
        <view class="pair"><text>按日均摊可花</text><text>{{ money(numbers.spread) }}</text></view>
        <text class="meta">本月计划发薪日 {{ due }} 日</text>
        <button class="text-btn" @click="go('assets')">
          查看存款与理财 <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg" />
        </button>
      </view>

      <view class="panel recurring-panel">
        <view class="section-title">
          <text>固定 / 周期账单模板</text>
          <text class="meta">{{ recurringRows.length }} 项模板</text>
        </view>
        <text class="meta budget-intro">登记房租、宽带、会员等每月固定收支，每月一键入账且不重复记账。</text>

        <view v-if="recurringRows.length" class="recurring-list">
          <view v-for="row in recurringRows" :key="row.item.id" class="recurring-item" :class="{ disabled: !row.item.enabled }">
            <view class="recurring-icon">
              <AppIcon :src="categoryIcon(row.item.category, row.item.flow)" />
            </view>
            <view class="grow stack">
              <view class="recurring-title-line">
                <text class="strong">{{ row.item.name }}</text>
                <text class="recurring-status" :class="row.status === '本月已入账' ? 'is-booked' : row.status === '待入账' ? 'is-pending' : 'is-off'">
                  {{ row.status }}
                </text>
              </view>
              <text class="meta">
                {{ row.item.category }} · {{ flowLabels[row.item.flow] }} · 每月 {{ row.item.dayOfMonth }} 日
                <template v-if="row.item.note"> · {{ row.item.note }}</template>
              </text>
            </view>
            <text class="recurring-amount num" :class="row.item.flow === 'income' ? 'positive' : ''">
              {{ money(row.item.cents) }}
            </text>
            <view class="recurring-actions">
              <button v-if="row.canBook" class="primary rec-btn" @click="bookTemplate(row.item.id)">本月入账</button>
              <button class="secondary rec-btn" aria-label="启停" @click="toggleTemplate(row.item.id)">
                {{ row.item.enabled ? '停用' : '启用' }}
              </button>
              <button class="text-btn rec-btn" @click="removeTemplate(row.item.id)">删除</button>
            </view>
          </view>
        </view>
        <view v-else class="empty recurring-empty">还没有添加周期账单模板</view>

        <view class="block recurring-form-block">
          <view class="section-title"><text>新增周期模板</text></view>
          <view class="form-grid">
            <label class="field">
              <text class="field-label">名称</text>
              <input v-model="recName" maxlength="60" placeholder="如：房租 / 宽带 / 视频会员" />
            </label>
            <view class="field">
              <text class="field-label">收支类型</text>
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
            <view class="field full">
              <text class="field-label">分类</text>
              <view class="choices rec-cat-chips">
                <button
                  v-for="cat in categoryChips"
                  :key="cat"
                  class="chip"
                  :class="{ on: recCategory === cat }"
                  @click="recCategory = cat"
                >
                  {{ cat }}
                </button>
              </view>
              <input v-model="recCategory" maxlength="60" placeholder="选择上方常用分类，或输入自定义分类" />
            </view>
            <label class="field">
              <text class="field-label">金额（元）</text>
              <input v-model="recAmount" type="digit" placeholder="0.00" />
            </label>
            <label class="field">
              <text class="field-label">每月几号（1-31）</text>
              <input v-model="recDay" type="number" placeholder="1 - 31" />
            </label>
            <label class="field full">
              <text class="field-label">备注（选填）</text>
              <input v-model="recNote" maxlength="120" placeholder="自动续费说明、房东账户等" />
            </label>
            <text v-if="recError" class="error full" role="alert">{{ recError }}</text>
            <view class="toolbar full rec-submit-bar">
              <button class="primary" @click="addRecurring">
                <AppIcon class="button-icon" src="/static/ui/plus.svg" />添加周期模板
              </button>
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
.recurring-panel { grid-column: 1 / -1 }
.recurring-list { display: grid; gap: 10px; margin-bottom: 22px }
.recurring-item { display: flex; align-items: center; gap: 13px; padding: 14px 16px; border: 1px solid var(--border); border-radius: 14px; background: var(--surface-soft) }
.recurring-item.disabled { opacity: .68 }
.recurring-icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 11px; background: var(--surface); color: var(--accent); flex: none }
.recurring-title-line { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 2px }
.recurring-status { padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600 }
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
  .budget-layout > .recurring-panel { display: none }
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
  .budget-tabs .seg { width: 100%; display: flex }
  .budget-tabs .chip { flex: 1; min-width: 0; font-size: 13px; padding-inline: 8px }
  .budget-layout .toolbar > .primary, .budget-layout .toolbar > .secondary { flex: 1; font-size: 13px; padding-inline: 12px }
  .budget-layout .metric-list .pair { font-size: 13px }
}
</style>
