<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import ChipField from '../../components/ChipField.vue'
import SwitchField from '../../components/SwitchField.vue'
import ListPager from '../../components/ListPager.vue'
import { debtKinds, money, parseMoney, type DebtItem, type DebtKind } from '../../domain/finance'
import { debtDueDate, debtSummary, deleteDebt, deleteRepayment, recordRepayment, saveDebt } from '../../domain/debts'
import { edit, ledger, today, uuid } from '../../domain/store'
import { go, notify } from '../../domain/navigation'

type FilterTab = '进行中' | '已结清' | '全部'
const filterTabs: FilterTab[] = ['进行中', '已结清', '全部']
const filter = ref<FilterTab>('进行中')
const page = ref(1)
watch(filter, () => { page.value = 1 })

const kindKeys = Object.keys(debtKinds) as DebtKind[]
const kindLabels = kindKeys.map(key => debtKinds[key])

const formOpen = ref(false)
const editingId = ref('')
const formError = ref('')
const form = ref({
  kind: 'credit' as DebtKind,
  name: '',
  institution: '',
  total: '',
  remaining: '',
  monthly: '',
  totalPeriods: '',
  paidPeriods: '',
  dueDay: '10',
  apr: '0',
  note: '',
})

const repayDebtId = ref('')
const repayAmount = ref('')
const repayDate = ref(today.value)
const repayNote = ref('')
const repayBookEntry = ref(true)
const repayError = ref('')

const historyDebtId = ref('')
const confirmDeleteId = ref('')

const summary = computed(() => debtSummary(ledger.value, today.value))
const monthUnpaid = computed(() => Math.max(0, summary.value.monthDue - summary.value.monthPaid))
const dueMap = computed(() => new Map(summary.value.dueList.map(row => [row.debt.id, row])))

const allCards = computed(() => {
  const month = today.value.slice(0, 7)
  return (ledger.value.debts ?? []).map(debt => {
    const isSettled = !debt.active || debt.remainingCents <= 0
    const repaidCents = Math.max(0, debt.totalCents - debt.remainingCents)
    const ratio = debt.totalCents > 0 ? Math.min(100, Math.max(0, (repaidCents / debt.totalCents) * 100)) : 0
    const progress = Math.round(ratio)
    const dueRow = dueMap.value.get(debt.id)
    const dueDate = debtDueDate(month, debt.dueDay)
    let dueLabel = '本月已还'
    let dueTone: 'settled' | 'paid' | 'warn' | 'overdue' | 'normal' = 'paid'
    if (isSettled) {
      dueLabel = '已结清'
      dueTone = 'settled'
    } else if (dueRow) {
      if (dueRow.daysLeft === 0) {
        dueLabel = '今天还款日'
        dueTone = 'warn'
      } else if (dueRow.daysLeft < 0) {
        dueLabel = `已逾期 ${Math.abs(dueRow.daysLeft)} 天`
        dueTone = 'overdue'
      } else {
        dueLabel = `还有 ${dueRow.daysLeft} 天到期`
        dueTone = dueRow.daysLeft <= 3 ? 'warn' : 'normal'
      }
    }
    return {
      debt,
      isSettled,
      repaidCents,
      ratio,
      progress,
      dueRow,
      dueDate,
      dueLabel,
      dueTone,
      records: [...debt.records].reverse(),
    }
  })
})

const counts = computed(() => ({
  进行中: allCards.value.filter(card => !card.isSettled).length,
  已结清: allCards.value.filter(card => card.isSettled).length,
  全部: allCards.value.length,
}))

const visibleCards = computed(() => {
  const list = allCards.value.filter(card =>
    filter.value === '全部' ? true : filter.value === '进行中' ? !card.isSettled : card.isSettled
  )
  return [...list].sort((a, b) => {
    if (a.isSettled !== b.isSettled) return Number(a.isSettled) - Number(b.isSettled)
    const aDays = a.dueRow ? a.dueRow.daysLeft : 999
    const bDays = b.dueRow ? b.dueRow.daysLeft : 999
    return aDays - bDays || a.debt.dueDay - b.debt.dueDay
  })
})

const pagedCards = computed(() => visibleCards.value.slice((page.value - 1) * 4, page.value * 4))

function resetForm() {
  editingId.value = ''
  formError.value = ''
  form.value = {
    kind: 'credit',
    name: '',
    institution: '',
    total: '',
    remaining: '',
    monthly: '',
    totalPeriods: '',
    paidPeriods: '',
    dueDay: '10',
    apr: '0',
    note: '',
  }
}

function toggleAddPanel() {
  if (formOpen.value && !editingId.value) {
    formOpen.value = false
    formError.value = ''
    return
  }
  resetForm()
  formOpen.value = true
}

function startEdit(debt: DebtItem) {
  editingId.value = debt.id
  formError.value = ''
  form.value = {
    kind: debt.kind,
    name: debt.name,
    institution: debt.institution,
    total: String(debt.totalCents / 100),
    remaining: String(debt.remainingCents / 100),
    monthly: debt.monthlyCents ? String(debt.monthlyCents / 100) : '',
    totalPeriods: debt.totalPeriods ? String(debt.totalPeriods) : '',
    paidPeriods: debt.paidPeriods ? String(debt.paidPeriods) : '',
    dueDay: String(debt.dueDay),
    apr: String(debt.apr || 0),
    note: debt.note,
  }
  formOpen.value = true
  try { uni.pageScrollTo({ scrollTop: 0, duration: 150 }) } catch { /* ignore */ }
}

function closeForm() {
  formOpen.value = false
  resetForm()
}

function submitDebt() {
  try {
    formError.value = ''
    if (!form.value.name.trim()) throw Error('请填写还款名称')
    if (!form.value.institution.trim()) throw Error('请填写机构或对象')
    const totalCents = parseMoney(form.value.total)
    const remainingRaw = form.value.remaining.trim()
    const remainingCents = remainingRaw === '' && !editingId.value ? totalCents : parseMoney(remainingRaw || '0', true)
    const monthlyCents = form.value.monthly.trim() ? parseMoney(form.value.monthly, true) : 0
    const totalPeriods = form.value.totalPeriods.trim() ? Number(form.value.totalPeriods) : 0
    const paidPeriods = form.value.paidPeriods.trim() ? Number(form.value.paidPeriods) : 0
    const dueDay = Number(form.value.dueDay)
    const apr = form.value.apr.trim() ? Number(form.value.apr) : 0

    const item: DebtItem = {
      id: editingId.value || uuid(),
      kind: form.value.kind,
      name: form.value.name,
      institution: form.value.institution,
      totalCents,
      remainingCents,
      monthlyCents,
      totalPeriods,
      paidPeriods,
      dueDay,
      apr,
      note: form.value.note,
      active: remainingCents > 0,
      records: [],
    }
    const wasEditing = Boolean(editingId.value)
    edit(data => saveDebt(data, item))
    if (remainingCents === 0 && filter.value === '进行中') filter.value = '已结清'
    else if (remainingCents > 0 && filter.value === '已结清') filter.value = '进行中'
    closeForm()
    notify(wasEditing ? '还款计划已更新' : '已新增还款计划')
  } catch (problem) {
    formError.value = (problem as Error).message
  }
}

function toggleRepay(debt: DebtItem) {
  if (repayDebtId.value === debt.id) {
    repayDebtId.value = ''
    repayError.value = ''
    return
  }
  const suggested = Math.min(debt.remainingCents, debt.monthlyCents || debt.remainingCents)
  repayDebtId.value = debt.id
  repayAmount.value = String(suggested / 100)
  repayDate.value = today.value
  repayNote.value = ''
  repayBookEntry.value = true
  repayError.value = ''
}

function submitRepay(debt: DebtItem) {
  try {
    repayError.value = ''
    const cents = parseMoney(repayAmount.value)
    let settled = false
    edit(data => {
      const res = recordRepayment(data, debt.id, {
        id: uuid(),
        date: repayDate.value,
        amount: cents,
        note: repayNote.value,
        bookEntry: repayBookEntry.value,
      }, today.value)
      settled = res.settled
    })
    repayDebtId.value = ''
    notify(settled ? '太棒了，这笔还款已全部结清！' : '已登记本期还款')
  } catch (problem) {
    repayError.value = (problem as Error).message
  }
}

function toggleHistory(id: string) {
  historyDebtId.value = historyDebtId.value === id ? '' : id
}

function undoRepayment(debtId: string, recordId: string) {
  try {
    edit(data => deleteRepayment(data, debtId, recordId))
    notify('已撤销该笔还款记录')
  } catch (problem) {
    notify((problem as Error).message)
  }
}

function removeDebt(id: string) {
  try {
    edit(data => deleteDebt(data, id))
    if (confirmDeleteId.value === id) confirmDeleteId.value = ''
    if (editingId.value === id) closeForm()
    notify('已删除还款计划')
  } catch (problem) {
    notify((problem as Error).message)
  }
}
</script>

<template>
  <PageShell title="还款计划" active="debts" parent="assets">
    <template #action>
      <button class="primary" @click="toggleAddPanel">
        <AppIcon v-if="!(formOpen && !editingId)" class="button-icon" src="/static/ui/plus.svg" />
        {{ formOpen && !editingId ? '收起表单' : '新增还款计划' }}
      </button>
    </template>

    <view class="summary-band debts-hero">
      <view class="debts-hero-head">
        <view class="debts-hero-icon"><AppIcon src="/static/ui/wallet.svg" /></view>
        <view class="grow">
          <text class="meta">待还总额</text>
          <text class="amount" :class="{ 'long-amount': money(summary.totalRemaining).length > 12 }">{{ money(summary.totalRemaining) }}</text>
          <text class="meta">
            进行中 {{ summary.activeCount }} 项
            <template v-if="summary.overdue.length"> · 逾期 {{ summary.overdue.length }} 项</template>
          </text>
        </view>
        <button class="text-btn debts-asset-btn" @click="go('assets')">
          查看资产 <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg" />
        </button>
      </view>
      <view class="stats debts-stats">
        <view class="stat">
          <text class="meta">本月仍需还</text>
          <text class="value" :class="{ negative: summary.overdue.length > 0 && monthUnpaid > 0 }">{{ money(monthUnpaid) }}</text>
        </view>
        <view class="stat">
          <text class="meta">本月已还</text>
          <text class="value positive">{{ money(summary.monthPaid) }}</text>
        </view>
        <view class="stat">
          <text class="meta">净资产参考</text>
          <text class="value" :class="summary.netWorth < 0 ? 'negative' : ''">{{ money(summary.netWorth) }}</text>
        </view>
      </view>
    </view>

    <view v-if="formOpen" class="panel debt-form-panel">
      <view class="section-title">
        <text>{{ editingId ? '编辑还款计划' : '新增还款计划' }}</text>
        <button class="text-btn" @click="closeForm">取消</button>
      </view>
      <view class="form-grid">
        <ChipField
          label="还款类型"
          :options="kindLabels"
          :index="kindKeys.indexOf(form.kind)"
          @choose="idx => { form.kind = kindKeys[idx] }"
        />
        <label class="field">
          <text class="field-label">名称</text>
          <input v-model="form.name" maxlength="60" placeholder="如：招行信用卡 / 房贷" />
        </label>
        <label class="field">
          <text class="field-label">机构或对象</text>
          <input v-model="form.institution" maxlength="60" placeholder="如：招商银行 / 朋友" />
        </label>
        <label class="field">
          <text class="field-label">应还总额（元）</text>
          <input v-model="form.total" type="digit" placeholder="0.00" />
        </label>
        <label class="field">
          <text class="field-label">当前剩余待还（元）</text>
          <input v-model="form.remaining" type="digit" :placeholder="editingId ? '0.00' : '留空默认等于应还总额'" />
        </label>
        <label class="field">
          <text class="field-label">每期应还（元，选填）</text>
          <input v-model="form.monthly" type="digit" placeholder="不固定可填 0 或留空" />
        </label>
        <label class="field">
          <text class="field-label">每月还款日（1-31）</text>
          <input v-model="form.dueDay" type="number" placeholder="1 - 31" />
        </label>
        <label class="field">
          <text class="field-label">总期数（选填，0 表示不固定）</text>
          <input v-model="form.totalPeriods" type="number" placeholder="0" />
        </label>
        <label class="field">
          <text class="field-label">已还期数（选填）</text>
          <input v-model="form.paidPeriods" type="number" placeholder="0" />
        </label>
        <label class="field">
          <text class="field-label">年化利率 %（选填）</text>
          <input v-model="form.apr" type="digit" placeholder="0" />
        </label>
        <label class="field">
          <text class="field-label">备注（选填）</text>
          <input v-model="form.note" maxlength="120" placeholder="卡号尾号、免息期说明等" />
        </label>
        <text v-if="formError" class="error full" role="alert">{{ formError }}</text>
        <view class="toolbar full debt-form-actions">
          <button class="primary" @click="submitDebt">{{ editingId ? '保存修改' : '保存还款计划' }}</button>
          <button class="secondary" @click="closeForm">取消</button>
        </view>
      </view>
    </view>

    <view class="toolbar debt-filter-bar">
      <view class="seg" aria-label="还款状态筛选">
        <button
          v-for="tabName in filterTabs"
          :key="tabName"
          class="chip"
          :class="{ on: filter === tabName }"
          :aria-pressed="filter === tabName"
          @click="filter = tabName"
        >
          {{ tabName }}<text class="debt-tab-count">{{ counts[tabName] }}</text>
        </button>
      </view>
      <text class="meta">共 {{ visibleCards.length }} 项</text>
    </view>

    <view v-if="pagedCards.length" class="debt-list">
      <view v-for="card in pagedCards" :key="card.debt.id" class="panel debt-card" :class="{ settled: card.isSettled }">
        <view class="debt-card-top">
          <view class="grow stack">
            <view class="debt-title-row">
              <text class="h2">{{ card.debt.name }}</text>
              <text class="debt-kind-tag">{{ debtKinds[card.debt.kind] }}</text>
            </view>
            <text class="meta">
              {{ card.debt.institution }} · 每月 {{ card.debt.dueDay }} 日
              <template v-if="card.debt.apr > 0"> · 年化 {{ card.debt.apr }}%</template>
            </text>
          </view>
          <text class="debt-due-badge" :class="'tone-' + card.dueTone">{{ card.dueLabel }}</text>
        </view>

        <view class="debt-amounts">
          <view>
            <text class="meta">当前剩余待还</text>
            <text class="debt-remaining num">{{ money(card.debt.remainingCents) }}</text>
          </view>
          <view class="debt-amounts-right">
            <text class="meta">总额 {{ money(card.debt.totalCents) }}</text>
            <text v-if="card.debt.monthlyCents > 0" class="meta">每期 {{ money(card.debt.monthlyCents) }}</text>
          </view>
        </view>

        <view class="bar debt-bar">
          <view class="bar-fill" :style="{ width: card.ratio + '%' }" />
        </view>
        <view class="debt-progress-foot">
          <text class="meta">已还 {{ money(card.repaidCents) }}（{{ card.progress }}%）</text>
          <text v-if="card.debt.totalPeriods > 0" class="meta">已还 {{ card.debt.paidPeriods }} / {{ card.debt.totalPeriods }} 期</text>
          <text v-else-if="card.dueRow" class="meta">本期应还 {{ money(card.dueRow.remaining) }}</text>
        </view>
        <text v-if="card.debt.note" class="meta debt-note">{{ card.debt.note }}</text>

        <view class="toolbar debt-card-actions">
          <button v-if="!card.isSettled" class="primary" @click="toggleRepay(card.debt)">
            {{ repayDebtId === card.debt.id ? '收起登记' : '登记还款' }}
          </button>
          <button class="secondary" @click="toggleHistory(card.debt.id)">
            还款记录{{ card.debt.records.length ? ' · ' + card.debt.records.length : '' }}
          </button>
          <button class="text-btn" @click="startEdit(card.debt)">编辑</button>
          <button class="text-btn" @click="confirmDeleteId = confirmDeleteId === card.debt.id ? '' : card.debt.id">删除</button>
        </view>

        <view v-if="repayDebtId === card.debt.id && !card.isSettled" class="debt-subpanel">
          <view class="section-title">
            <text>登记本期还款</text>
            <text class="meta">待还上限 {{ money(card.debt.remainingCents) }}</text>
          </view>
          <view class="form-grid">
            <label class="field">
              <text class="field-label">还款金额（元）</text>
              <input v-model="repayAmount" type="digit" placeholder="0.00" />
            </label>
            <DateField v-model="repayDate" label="还款日期" :end="today" />
            <label class="field full">
              <text class="field-label">还款备注（选填）</text>
              <input v-model="repayNote" maxlength="120" placeholder="如：自动扣款 / 提前部分还款" />
            </label>
            <SwitchField v-model="repayBookEntry" label="同步记入本月固定账单流水" />
            <text v-if="repayError" class="error full" role="alert">{{ repayError }}</text>
            <view class="toolbar full debt-subpanel-actions">
              <button class="primary" @click="submitRepay(card.debt)">确认还款</button>
              <button class="secondary" @click="repayDebtId = ''">取消</button>
            </view>
          </view>
        </view>

        <view v-if="confirmDeleteId === card.debt.id" class="notice debt-delete-notice">
          <text class="strong">确认删除「{{ card.debt.name }}」？</text>
          <text class="meta">删除后将一并移除该计划关联的同步还款流水。</text>
          <view class="toolbar">
            <button class="danger" @click="removeDebt(card.debt.id)">确认删除</button>
            <button class="secondary" @click="confirmDeleteId = ''">取消</button>
          </view>
        </view>

        <view v-if="historyDebtId === card.debt.id" class="debt-history">
          <view class="section-title">
            <text>还款记录</text>
            <text class="meta">共 {{ card.records.length }} 笔</text>
          </view>
          <view v-if="!card.records.length" class="meta">暂无已登记的还款记录</view>
          <view v-for="rec in card.records" :key="rec.id" class="debt-record-row">
            <view class="grow stack">
              <text class="strong num">
                {{ money(rec.amount) }}
                <text v-if="rec.period" class="debt-period-pill">第 {{ rec.period }} 期</text>
              </text>
              <text class="meta">
                {{ rec.date }}
                <template v-if="rec.entryId"> · 已记流水</template>
                <template v-if="rec.note"> · {{ rec.note }}</template>
              </text>
            </view>
            <button class="text-btn" @click="undoRepayment(card.debt.id, rec.id)">
              <AppIcon class="record-undo-icon" src="/static/ui/rotate-ccw.svg" />撤销
            </button>
          </view>
        </view>
      </view>
    </view>

    <ListPager v-model="page" :total="visibleCards.length" :size="4" />

    <view v-if="!visibleCards.length" class="panel empty debt-empty">
      <view class="debts-hero-icon"><AppIcon src="/static/ui/wallet.svg" /></view>
      <text class="h2">{{ filter === '已结清' ? '还没有已结清的还款记录' : '当前没有待还的账单或分期' }}</text>
      <text class="meta">集中管理信用卡、分期、房贷车贷与借款，到期提醒不漏还。</text>
      <button v-if="!formOpen" class="primary" @click="toggleAddPanel">
        <AppIcon class="button-icon" src="/static/ui/plus.svg" />新增还款计划
      </button>
    </view>
  </PageShell>
</template>

<style>
.debts-hero { margin-top: 0 }
.debts-hero-head { display: flex; align-items: flex-start; gap: 18px }
.debts-hero-icon { display: grid; place-items: center; width: 54px; height: 54px; border-radius: 16px; background: var(--accent-soft); color: var(--accent); flex: none }
.debts-hero-icon .app-icon { width: 26px; height: 26px }
.debts-hero-head .amount { margin: 4px 0 }
.debts-hero-head .amount.long-amount { font-size: clamp(22px, 3.6vw, 34px) }
.debts-asset-btn { flex: none; font-size: 12px }
.debt-form-panel { margin-bottom: 22px }
.debt-form-actions { margin-bottom: 0 }
.debt-filter-bar { justify-content: space-between; margin: 20px 0 16px }
.debt-tab-count { margin-left: 5px; font-size: 11px; opacity: .8 }
.debt-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px }
.debt-card { display: flex; flex-direction: column; padding: 22px }
.debt-card.settled { opacity: .88 }
.debt-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px }
.debt-title-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 3px }
.debt-kind-tag { border: 1px solid var(--border); border-radius: 6px; padding: 2px 7px; font-size: 11px; color: var(--text-muted); font-weight: 500 }
.debt-due-badge { flex: none; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 650; background: var(--surface-soft); color: var(--text-muted) }
.debt-due-badge.tone-paid, .debt-due-badge.tone-settled { background: var(--accent-soft); color: var(--positive) }
.debt-due-badge.tone-warn { background: var(--warm-soft); color: var(--warm-text) }
.debt-due-badge.tone-overdue { background: var(--danger-soft); color: var(--negative) }
.debt-amounts { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; margin: 18px 0 6px }
.debt-remaining { display: block; font-size: 28px; font-weight: 650; letter-spacing: -.6px; line-height: 1.3; margin-top: 2px }
.debt-amounts-right { text-align: right }
.debt-bar { margin: 8px 0 }
.debt-progress-foot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px }
.debt-note { margin-top: 8px }
.debt-card-actions { margin: 16px 0 0; padding-top: 14px; border-top: 1px solid var(--border); gap: 8px }
.debt-card-actions .primary, .debt-card-actions .secondary { padding: 9px 14px; min-height: 38px; font-size: 13px }
.debt-card-actions .text-btn { font-size: 13px; min-height: 38px }
.debt-subpanel, .debt-history { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--border) }
.debt-subpanel .section-title, .debt-history .section-title { margin-bottom: 14px }
.debt-subpanel-actions { margin-bottom: 0 }
.debt-delete-notice { margin: 14px 0 0 }
.debt-delete-notice .toolbar { margin-bottom: 0 }
.debt-record-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 11px 0; border-bottom: 1px solid var(--border) }
.debt-record-row:last-child { border-bottom: 0; padding-bottom: 0 }
.debt-period-pill { display: inline-block; margin-left: 6px; padding: 1px 6px; border-radius: 5px; font-size: 11px; font-weight: 500; background: var(--surface-soft); color: var(--text-muted) }
.record-undo-icon { width: 14px; height: 14px; margin-right: 4px }
.debt-empty { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 42px 20px }
.debt-empty .primary { margin-top: 8px }
@media (max-width: 900px) {
  .debt-list { grid-template-columns: minmax(0, 1fr); gap: 14px }
}
@media (max-width: 600px) {
  .debts-hero-head { flex-wrap: wrap; gap: 12px }
  .debts-hero-icon { width: 44px; height: 44px; border-radius: 13px }
  .debts-hero-icon .app-icon { width: 22px; height: 22px }
  .debts-asset-btn { margin-left: auto }
  .debt-card { padding: 18px 16px }
  .debt-remaining { font-size: 24px }
}
@media (max-width: 375px) {
  .debt-filter-bar { gap: 8px }
  .debt-filter-bar .chip { padding-inline: 9px; font-size: 12px }
  .debt-amounts { flex-direction: column; align-items: flex-start; gap: 4px }
  .debt-amounts-right { text-align: left; display: flex; gap: 10px; flex-wrap: wrap }
  .debt-card-actions .primary, .debt-card-actions .secondary { flex: 1; padding-inline: 10px }
}
</style>
