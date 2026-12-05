<script setup lang="ts">
import { t } from '../../domain/i18n'
import { computed, ref, watch } from 'vue'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import ChipField from '../../components/ChipField.vue'
import ListPager from '../../components/ListPager.vue'
import { debtKinds, parseMoney, repayMethods, type DebtItem, type DebtKind, type RepayMethod } from '../../domain/finance'
import {
  calculateInstallmentIrr,
  calculateMonthlyPayment,
  convertLegacyCreditRepayments,
  debtDueDate,
  debtInsights,
  debtSummary,
  deleteDebt,
  deleteRepayment,
  estimatePeriodSplit,
  recordRepayment,
  repayCategory,
  saveDebt,
} from '../../domain/debts'
import { convertCreditDebtToAccount, preferredAccountId } from '../../domain/accounts'
import { edit, formatMoney, ledger, today, uuid } from '../../domain/store'
import { go, notify } from '../../domain/navigation'

const dMoney = (cents: number) => formatMoney(cents)
const plainMoney = (cents: number) => formatMoney(cents, false)

type FilterTab = '进行中' | '已结清' | '全部'
const filterTabs: FilterTab[] = ['进行中', '已结清', '全部']
const filter = ref<FilterTab>('进行中')
const page = ref(1)
watch(filter, () => { page.value = 1 })

const kindKeys = Object.keys(debtKinds) as DebtKind[]
const kindLabels = kindKeys.map(key => t(debtKinds[key]))
const methodKeys = Object.keys(repayMethods) as RepayMethod[]
const methodLabels = methodKeys.map(key => t(repayMethods[key]))

const formOpen = ref(false)
const formAdvanced = ref(false)
const editingId = ref('')
const formError = ref('')
const form = ref({
  kind: 'credit' as DebtKind,
  repayMethod: 'custom' as RepayMethod,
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

const irrOpen = ref(false)
const irrPrincipal = ref('')
const irrFee = ref('')
const irrPeriods = ref('12')

const repayDebtId = ref('')
const repayAmount = ref('')
const repayDate = ref(today.value)
const repayNote = ref('')
const repayMode = ref<'transfer' | 'split' | 'fixed' | 'none'>('transfer')
const repayPrincipal = ref('')
const repayInterest = ref('')
const repayAccountId = ref('')
const repayError = ref('')

const historyDebtId = ref('')
const confirmDeleteId = ref('')

const activeAccounts = computed(() => [...(ledger.value.accounts ?? [])].filter(item => !item.archived).sort((a, b) => a.order - b.order))
const summary = computed(() => debtSummary(ledger.value, today.value))
const insights = computed(() => debtInsights(ledger.value, today.value))
const monthUnpaid = computed(() => Math.max(0, summary.value.monthDue - summary.value.monthPaid))
const dueMap = computed(() => new Map(summary.value.dueList.map(row => [row.debt.id, row])))

const legacyCreditRepayCount = computed(() => {
  const creditIds = new Set(
    (ledger.value.debts ?? [])
      .filter(debt => debt.kind === 'credit' || debt.kind === 'credit_line')
      .flatMap(debt => debt.records.map(r => r.entryId).filter(Boolean) as string[]),
  )
  return ledger.value.entries.filter(
    entry => entry.flow === 'fixed' && (creditIds.has(entry.id) || (entry.category === repayCategory && /信用卡|花呗|白条/.test(entry.note))),
  ).length
})

const irrResult = computed(() => {
  if (!irrOpen.value || !irrPrincipal.value.trim()) return null
  try {
    const p = parseMoney(irrPrincipal.value)
    const f = irrFee.value.trim() ? parseMoney(irrFee.value, true) : 0
    const n = Number(irrPeriods.value)
    return { result: calculateInstallmentIrr(p, f, n), error: '' }
  } catch (problem) {
    return { result: null, error: (problem as Error).message }
  }
})

const allCards = computed(() => {
  const month = today.value.slice(0, 7)
  return (ledger.value.debts ?? []).map(debt => {
    const isSettled = !debt.active || debt.remainingCents <= 0
    const repaidCents = Math.max(0, debt.totalCents - debt.remainingCents)
    const ratio = debt.totalCents > 0 ? Math.min(100, Math.max(0, (repaidCents / debt.totalCents) * 100)) : 0
    const progress = Math.round(ratio)
    const dueRow = dueMap.value.get(debt.id)
    const dueDate = debtDueDate(month, debt.dueDay)
    let dueLabel = t('本月已还')
    let dueTone: 'settled' | 'paid' | 'warn' | 'overdue' | 'normal' = 'paid'
    if (isSettled) {
      dueLabel = t('已结清')
      dueTone = 'settled'
    } else if (dueRow) {
      if (dueRow.daysLeft === 0) {
        dueLabel = t('今天还款日')
        dueTone = 'warn'
      } else if (dueRow.daysLeft < 0) {
        dueLabel = t('已逾期 {0} 天', { '0': Math.abs(dueRow.daysLeft) })
        dueTone = 'overdue'
      } else {
        dueLabel = t('还有 {daysLeft} 天到期', { daysLeft: dueRow.daysLeft })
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
    filter.value === '全部' ? true : filter.value === '进行中' ? !card.isSettled : card.isSettled,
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
  formAdvanced.value=false
  editingId.value = ''
  formError.value = ''
  form.value = {
    kind: 'credit',
    repayMethod: 'custom',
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
  formAdvanced.value=true
  editingId.value = debt.id
  formError.value = ''
  form.value = {
    kind: debt.kind,
    repayMethod: debt.repayMethod ?? 'custom',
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

function fillCalculatedMonthly() {
  try {
    const total = parseMoney(form.value.total)
    const periods = Number(form.value.totalPeriods)
    const apr = form.value.apr.trim() ? Number(form.value.apr) : 0
    if (!Number.isInteger(periods) || periods <= 0) throw Error(t('请先填写大于 0 的总期数'))
    const pmt = calculateMonthlyPayment(total, periods, apr, form.value.repayMethod)
    form.value.monthly = (pmt / 100).toFixed(2)
    formError.value = ''
  } catch (problem) {
    formError.value = (problem as Error).message
  }
}

function submitDebt() {
  try {
    formError.value = ''
    if (!form.value.name.trim()) throw Error(t('请填写还款名称'))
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
      repayMethod: form.value.repayMethod,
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
    notify(wasEditing ? t('还款计划已更新') : t('已新增还款计划'))
  } catch (problem) {
    formError.value = (problem as Error).message
  }
}

function syncRepaySplitPreview(debt: DebtItem) {
  try {
    const cents = parseMoney(repayAmount.value)
    const split = estimatePeriodSplit(debt, cents)
    repayPrincipal.value = (split.principalCents / 100).toFixed(2)
    repayInterest.value = (split.interestCents / 100).toFixed(2)
  } catch { /* wait for valid input */ }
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
  repayAccountId.value = preferredAccountId(ledger.value)
  if (debt.kind === 'credit' || debt.kind === 'credit_line') repayMode.value = 'transfer'
  else if (debt.apr > 0 || (debt.repayMethod && debt.repayMethod !== 'custom')) repayMode.value = 'split'
  else repayMode.value = 'transfer'
  syncRepaySplitPreview(debt)
  repayError.value = ''
}

function submitRepay(debt: DebtItem) {
  try {
    repayError.value = ''
    const cents = parseMoney(repayAmount.value)
    let principalCents: number | undefined
    let interestCents: number | undefined
    if (repayMode.value === 'split') {
      principalCents = parseMoney(repayPrincipal.value || '0', true)
      interestCents = parseMoney(repayInterest.value || '0', true)
    }
    let settled = false
    edit(data => {
      const res = recordRepayment(
        data,
        debt.id,
        {
          id: uuid(),
          date: repayDate.value,
          amount: cents,
          note: repayNote.value,
          bookMode: repayMode.value,
          principalCents,
          interestCents,
          accountId: repayMode.value !== 'none' ? (repayAccountId.value || undefined) : undefined,
        },
        today.value,
      )
      settled = res.settled
    })
    repayDebtId.value = ''
    notify(settled ? t('太棒了，这笔还款已全部结清！') : t('已登记本期还款'))
  } catch (problem) {
    repayError.value = (problem as Error).message
  }
}

function fixLegacyCreditEntries() {
  let count = 0
  edit(data => { count = convertLegacyCreditRepayments(data) })
  notify(t('已将 {count} 笔旧信用卡还款转为转账，消除重复支出', { count: count }))
}

function moveToCreditAccount(debt: DebtItem) {
  try {
    edit(data => { convertCreditDebtToAccount(data, debt.id, today.value, uuid()) })
    notify(t('已将「{name}」转为信用卡账户', { name: t(debt.name) }))
  } catch (problem) {
    notify((problem as Error).message)
  }
}

function toggleHistory(id: string) {
  historyDebtId.value = historyDebtId.value === id ? '' : id
}

function undoRepayment(debtId: string, recordId: string) {
  try {
    edit(data => deleteRepayment(data, debtId, recordId))
    notify(t('已撤销该笔还款记录'))
  } catch (problem) {
    notify((problem as Error).message)
  }
}

function removeDebt(id: string) {
  try {
    edit(data => deleteDebt(data, id))
    if (confirmDeleteId.value === id) confirmDeleteId.value = ''
    if (editingId.value === id) closeForm()
    notify(t('已删除还款计划'))
  } catch (problem) {
    notify((problem as Error).message)
  }
}
</script>

<template>
  <PageShell :title="t('还款计划')" active="debts" parent="assets">
    <template #more>
      <button class="secondary" @click="irrOpen = !irrOpen">{{ irrOpen ? t('收起 IRR 测算') : t('分期真实年化') }}</button>
    </template>
    <template #action>
      <view class="choices">
        <button class="primary" @click="toggleAddPanel">
          <AppIcon v-if="!(formOpen && !editingId)" class="button-icon" src="/static/ui/plus.svg" />
          {{ formOpen && !editingId ? t('收起表单') : t('新增还款计划') }}
        </button>
      </view>
    </template>

    <view class="summary-band debts-hero">
      <view class="debts-hero-head">
        <view class="debts-hero-icon"><AppIcon src="/static/ui/wallet.svg" /></view>
        <view class="grow">
          <text class="meta">{{t('待还总额')}}</text>
          <text class="amount" :class="{ 'long-amount': dMoney(summary.totalRemaining).length > 12 }">{{ dMoney(summary.totalRemaining) }}</text>
          <text class="meta">
            {{t('进行中 {activeCount} 项', { activeCount: summary.activeCount })}}
            <template v-if="summary.overdue.length">{{' '+t('· 逾期 {length} 项', { length: summary.overdue.length })}}</template>
            <template v-if="summary.creditAccountDebt > 0">{{' '+t('· 信用卡账户待还 {0}', { '0': (dMoney(summary.creditAccountDebt)) })}}</template>
          </text>
        </view>
        <button class="text-btn debts-asset-btn" @click="go('accounts')">
          {{t('资金账户')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg" />
        </button>
      </view>
      <view class="stats debts-stats">
        <view class="stat">
          <text class="meta">{{t('本月仍需还')}}</text>
          <text class="value" :class="{ negative: summary.overdue.length > 0 && monthUnpaid > 0 }">{{ dMoney(monthUnpaid) }}</text>
        </view>
        <view class="stat">
          <text class="meta">{{t('本月已还')}}</text>
          <text class="value positive">{{ dMoney(summary.monthPaid) }}</text>
        </view>
        <view class="stat">
          <text class="meta">{{t('净资产参考')}}</text>
          <text class="value" :class="summary.netWorth < 0 ? 'negative' : ''">{{ dMoney(summary.netWorth) }}</text>
        </view>
      </view>
    </view>

    <view v-if="legacyCreditRepayCount > 0" class="notice debts-notice-bar">
      <text class="strong">{{t('检测到 {legacyCreditRepayCount} 笔旧版信用卡 / 花呗还款被记为了固定支出', { legacyCreditRepayCount: legacyCreditRepayCount })}}</text>
      <text class="meta">{{t('刷卡消费时已记过一次支出，把还款改为「转账」可避免重复扣减本月消费统计。')}}</text>
      <view class="toolbar">
        <button class="primary" @click="fixLegacyCreditEntries">{{t('一键改为转账')}}</button>
      </view>
    </view>

    <view v-if="irrOpen" class="panel debt-form-panel">
      <view class="section-title">
        <text>{{t('分期真实年化 (IRR) 测算')}}</text>
        <button class="text-btn" @click="irrOpen = false">{{t('收起')}}</button>
      </view>
      <view class="form-grid">
        <label class="field">
          <text class="field-label">{{t('分期本金（元）')}}</text>
          <input v-model="irrPrincipal" type="digit" placeholder="12000" />
        </label>
        <label class="field">
          <text class="field-label">{{t('每期手续费（元）')}}</text>
          <input v-model="irrFee" type="digit" placeholder="72" />
        </label>
        <label class="field">
          <text class="field-label">{{t('总期数（月）')}}</text>
          <input v-model="irrPeriods" type="number" placeholder="12" />
        </label>
        <view v-if="irrResult?.result" class="field">
          <text class="field-label">{{t('真实年化利率 (IRR)')}}</text>
          <text class="strong num">{{t('{apr}% · 每期 {1}（总手续费 {2}）', { apr: irrResult.result.apr, '1': (plainMoney(irrResult.result.monthlyPaymentCents)), '2': (plainMoney(irrResult.result.totalFeeCents)) })}}</text>
        </view>
        <text v-else-if="irrResult?.error" class="error full">{{ irrResult.error }}</text>
      </view>
    </view>

    <view v-if="insights.suggestions.length || summary.activeCount >= 2" class="panel debt-insight-panel">
      <view class="section-title">
        <text>{{t('还款策略与省息建议')}}</text>
        <text v-if="insights.estimatedRemainingInterest > 0" class="meta">{{t('预计剩余利息 {0}', { '0': (dMoney(insights.estimatedRemainingInterest)) })}}</text>
      </view>
      <view v-if="summary.activeCount >= 2" class="insight-lines">
        <text class="meta">{{t('雪崩法（高息优先，最省利息）：{0}', { '0': (insights.avalancheOrder.map(d => `${d.name}${d.apr ? `(${d.apr}%)` : ''}`).join(' → ')) })}}</text>
        <text class="meta">{{t('雪球法（小额优先，快速减项）：{0}', { '0': (insights.snowballOrder.map(d => `${d.name}(${dMoney(d.remainingCents)})`).join(' → ')) })}}</text>
      </view>
      <view v-for="tip in insights.suggestions.slice(0, 2)" :key="tip.debtId" class="insight-tip">
        <text class="strong">{{t('{debtName}（年化 {debtApr}%）高于「{holdingName}」（{holdingRate}%）', { debtName: t(tip.debtName), debtApr: tip.debtApr, holdingName: t(tip.holdingName), holdingRate: tip.holdingRate })}}</text>
        <text class="meta">{{t('若优先用于提前还款，每年预计可净省利息约 {0}。', { '0': (dMoney(tip.annualSpreadSavingsCents)) })}}</text>
      </view>
    </view>

    <view v-if="formOpen" class="panel debt-form-panel">
      <view class="section-title">
        <text>{{ editingId ? t('编辑还款计划') : t('新增还款计划') }}</text>
        <button class="text-btn" @click="closeForm">{{t('取消')}}</button>
      </view>
      <view class="form-grid">
        <ChipField
          :label="t('还款类型')"
          :options="kindLabels"
          :index="kindKeys.indexOf(form.kind)"
          @choose="idx => { form.kind = kindKeys[idx] }"
        />
        <ChipField
          v-if="formAdvanced && form.kind !== 'credit' && form.kind !== 'credit_line'"
          :label="t('计息 / 还款方式')"
          :options="methodLabels"
          :index="methodKeys.indexOf(form.repayMethod)"
          @choose="idx => { form.repayMethod = methodKeys[idx] }"
        />
        <label class="field">
          <text class="field-label">{{t('名称')}}</text>
          <input v-model="form.name" maxlength="60" :placeholder="t('如：招行信用卡 / 房贷')" />
        </label>
        <label v-if="formAdvanced" class="field">
          <text class="field-label">{{t('机构或对象（选填）')}}</text>
          <input v-model="form.institution" maxlength="60" :placeholder="t('如：招商银行 / 朋友')" />
        </label>
        <label class="field">
          <text class="field-label">{{t('应还总额（元）')}}</text>
          <input v-model="form.total" type="digit" placeholder="0.00" />
        </label>
        <label v-if="editingId||formAdvanced" class="field">
          <text class="field-label">{{t('当前剩余待还（元）')}}</text>
          <input v-model="form.remaining" type="digit" :placeholder="editingId ? '0.00' : t('留空默认等于应还总额')" />
        </label>
        <label class="field">
          <text class="field-label">{{t('每期应还（元，选填）')}}</text>
          <view class="monthly-calc-row">
            <input v-model="form.monthly" type="digit" :placeholder="t('不固定可填 0 或留空')" />
            <button v-if="form.total && form.totalPeriods" class="secondary calc-pmt-btn" type="button" @click="fillCalculatedMonthly">{{t('测算月供')}}</button>
          </view>
        </label>
        <label class="field">
          <text class="field-label">{{t('每月还款日（1-31）')}}</text>
          <input v-model="form.dueDay" type="number" placeholder="1 - 31" />
        </label>
        <button class="text-btn full" :aria-expanded="formAdvanced" @click="formAdvanced=!formAdvanced">{{formAdvanced?t('收起详细条件'):t('补充已还金额、利率与分期条件（选填）')}}</button>
        <text v-if="!formAdvanced&&!editingId" class="meta full">{{t('先按账单登记总额、本期应还和还款日。已有部分还款时，可展开补充当前剩余待还。')}}</text>
        <label v-if="formAdvanced" class="field">
          <text class="field-label">{{t('总期数（选填，0 表示不固定）')}}</text>
          <input v-model="form.totalPeriods" type="number" placeholder="0" />
        </label>
        <label v-if="formAdvanced" class="field">
          <text class="field-label">{{t('已还期数（选填）')}}</text>
          <input v-model="form.paidPeriods" type="number" placeholder="0" />
        </label>
        <label v-if="formAdvanced" class="field">
          <text class="field-label">{{t('年化利率 %（选填）')}}</text>
          <input v-model="form.apr" type="digit" placeholder="0" />
        </label>
        <label v-if="formAdvanced" class="field">
          <text class="field-label">{{t('备注（选填）')}}</text>
          <input v-model="form.note" maxlength="120" :placeholder="t('卡号尾号、免息期说明等')" />
        </label>
        <text v-if="formError" class="error full" role="alert">{{ formError }}</text>
        <view class="toolbar full debt-form-actions">
          <button class="primary" @click="submitDebt">{{ editingId ? t('保存修改') : t('保存还款计划') }}</button>
          <button class="secondary" @click="closeForm">{{t('取消')}}</button>
        </view>
      </view>
    </view>

    <view class="toolbar debt-filter-bar">
      <view class="seg" :aria-label="t('还款状态筛选')">
        <button
          v-for="tabName in filterTabs"
          :key="tabName"
          class="chip"
          :class="{ on: filter === tabName }"
          :aria-pressed="filter === tabName"
          @click="filter = tabName"
        >
          {{ t(tabName) }}<text class="debt-tab-count">{{ counts[tabName] }}</text>
        </button>
      </view>
      <text class="meta">{{t('共 {length} 项', { length: visibleCards.length })}}</text>
    </view>

    <view v-if="pagedCards.length" class="debt-list">
      <view v-for="card in pagedCards" :key="card.debt.id" class="panel debt-card" :class="{ settled: card.isSettled }">
        <view class="debt-card-top">
          <view class="grow stack">
            <view class="debt-title-row">
              <text class="h2">{{ t(card.debt.name) }}</text>
              <text class="debt-kind-tag">{{ t(debtKinds[card.debt.kind]) }}</text>
            </view>
            <text class="meta">
              {{t('{institution} · 每月 {dueDay} 日', { institution: t(card.debt.institution), dueDay: card.debt.dueDay })}}
              <template v-if="card.debt.apr > 0">{{' '+t('· 年化 {apr}%', { apr: card.debt.apr })}}</template>
              <template v-if="card.debt.repayMethod && card.debt.repayMethod !== 'custom'"> · {{ t(repayMethods[card.debt.repayMethod]) }}</template>
            </text>
          </view>
          <text class="debt-due-badge" :class="'tone-' + card.dueTone">{{ card.dueLabel }}</text>
        </view>

        <view class="debt-amounts">
          <view>
            <text class="meta">{{t('当前剩余待还')}}</text>
            <text class="debt-remaining num">{{ dMoney(card.debt.remainingCents) }}</text>
          </view>
          <view class="debt-amounts-right">
            <text class="meta">{{t('总额 {0}', { '0': (dMoney(card.debt.totalCents)) })}}</text>
            <text v-if="card.debt.monthlyCents > 0" class="meta">{{t('每期 {0}', { '0': (dMoney(card.debt.monthlyCents)) })}}</text>
          </view>
        </view>

        <view class="bar debt-bar">
          <view class="bar-fill" :style="{ width: card.ratio + '%' }" />
        </view>
        <view class="debt-progress-foot">
          <text class="meta">{{t('已还 {0}（{progress}%）', { '0': (dMoney(card.repaidCents)), progress: card.progress })}}</text>
          <text v-if="card.debt.totalPeriods > 0" class="meta">{{t('已还 {paidPeriods} / {totalPeriods} 期', { paidPeriods: card.debt.paidPeriods, totalPeriods: card.debt.totalPeriods })}}</text>
          <text v-else-if="card.dueRow" class="meta">{{t('本期应还 {0}', { '0': (dMoney(card.dueRow.remaining)) })}}</text>
        </view>
        <text v-if="card.debt.note" class="meta debt-note">{{ card.debt.note }}</text>

        <view class="toolbar debt-card-actions">
          <button v-if="!card.isSettled" class="primary" @click="toggleRepay(card.debt)">
            {{ repayDebtId === card.debt.id ? t('收起登记') : t('登记还款') }}
          </button>
          <button class="secondary" @click="toggleHistory(card.debt.id)">
            {{t('还款记录{0}', { '0': (card.debt.records.length ? ' · ' + card.debt.records.length : '') })}}
          </button>
          <button v-if="!card.isSettled && (card.debt.kind === 'credit' || card.debt.kind === 'credit_line') && !card.debt.accountId" class="text-btn" @click="moveToCreditAccount(card.debt)">{{t('转为信用账户')}}</button>
          <button class="text-btn" @click="startEdit(card.debt)">{{t('编辑')}}</button>
          <button class="text-btn" @click="confirmDeleteId = confirmDeleteId === card.debt.id ? '' : card.debt.id">{{t('删除')}}</button>
        </view>

        <view v-if="repayDebtId === card.debt.id && !card.isSettled" class="debt-subpanel">
          <view class="section-title">
            <text>{{t('登记本期还款')}}</text>
            <text class="meta">{{t('剩余本金 {0}', { '0': (plainMoney(card.debt.remainingCents)) })}}</text>
          </view>
          <view class="form-grid">
            <label class="field">
              <text class="field-label">{{t('还款金额（元）')}}</text>
              <input v-model="repayAmount" type="digit" placeholder="0.00" @input="syncRepaySplitPreview(card.debt)" />
            </label>
            <DateField v-model="repayDate" :label="t('还款日期')" :end="today" />
            <view class="field full">
              <text class="field-label">{{t('流水记账方式')}}</text>
              <view class="choices">
                <button class="chip" :class="{ on: repayMode === 'transfer' }" @click="repayMode = 'transfer'">{{t('还款转账（推荐，不重复算消费）')}}</button>
                <button class="chip" :class="{ on: repayMode === 'split' }" @click="repayMode = 'split'; syncRepaySplitPreview(card.debt)">{{t('拆分本金 + 利息')}}</button>
                <button class="chip" :class="{ on: repayMode === 'fixed' }" @click="repayMode = 'fixed'">{{t('记为固定支出')}}</button>
                <button class="chip" :class="{ on: repayMode === 'none' }" @click="repayMode = 'none'">{{t('仅登记不记流水')}}</button>
              </view>
            </view>
            <template v-if="repayMode === 'split'">
              <label class="field">
                <text class="field-label">{{t('其中归还本金（元，减负债）')}}</text>
                <input v-model="repayPrincipal" type="digit" placeholder="0.00" />
              </label>
              <label class="field">
                <text class="field-label">{{t('其中支付利息（元，计支出）')}}</text>
                <input v-model="repayInterest" type="digit" placeholder="0.00" />
              </label>
            </template>
            <view v-if="activeAccounts.length && repayMode !== 'none'" class="field full">
              <text class="field-label">{{t('付款账户（可选）')}}</text>
              <view class="choices">
                <button v-for="acct in activeAccounts" :key="acct.id" class="chip" :class="{ on: repayAccountId === acct.id }" @click="repayAccountId = repayAccountId === acct.id ? '' : acct.id">{{ t(acct.name) }}</button>
              </view>
            </view>
            <label class="field full">
              <text class="field-label">{{t('还款备注（选填）')}}</text>
              <input v-model="repayNote" maxlength="120" :placeholder="t('如：自动扣款 / 提前部分还款')" />
            </label>
            <text v-if="repayError" class="error full" role="alert">{{ repayError }}</text>
            <view class="toolbar full debt-subpanel-actions">
              <button class="primary" @click="submitRepay(card.debt)">{{t('确认还款')}}</button>
              <button class="secondary" @click="repayDebtId = ''">{{t('取消')}}</button>
            </view>
          </view>
        </view>

        <view v-if="confirmDeleteId === card.debt.id" class="notice debt-delete-notice">
          <text class="strong">{{t('确认删除「{name}」？', { name: t(card.debt.name) })}}</text>
          <text class="meta">{{t('删除后将一并移除该计划关联的同步还款流水。')}}</text>
          <view class="toolbar">
            <button class="danger" @click="removeDebt(card.debt.id)">{{t('确认删除')}}</button>
            <button class="secondary" @click="confirmDeleteId = ''">{{t('取消')}}</button>
          </view>
        </view>

        <view v-if="historyDebtId === card.debt.id" class="debt-history">
          <view class="section-title">
            <text>{{t('还款记录')}}</text>
            <text class="meta">{{t('共 {length} 笔', { length: card.records.length })}}</text>
          </view>
          <view v-if="!card.records.length" class="meta">{{t('暂无已登记的还款记录')}}</view>
          <view v-for="rec in card.records" :key="rec.id" class="debt-record-row">
            <view class="grow stack">
              <text class="strong num">
                {{ dMoney(rec.amount) }}
                <text v-if="rec.period" class="debt-period-pill">{{t('第 {period} 期', { period: rec.period })}}</text>
              </text>
              <text class="meta">
                {{ rec.date }}
                <template v-if="rec.principalCents !== undefined">{{' '+t('· 本金 {0} / 利息 {1}', { '0': (dMoney(rec.principalCents)), '1': (dMoney(rec.interestCents || 0)) })}}</template>
                <template v-else-if="rec.entryId">{{' '+t('· 已记流水')}}</template>
                <template v-if="rec.note"> · {{ rec.note }}</template>
              </text>
            </view>
            <button class="text-btn" @click="undoRepayment(card.debt.id, rec.id)">
              <AppIcon class="record-undo-icon" src="/static/ui/rotate-ccw.svg" />{{t('撤销')}}
            </button>
          </view>
        </view>
      </view>
    </view>

    <ListPager v-model="page" :total="visibleCards.length" :size="4" />

    <view v-if="!visibleCards.length" class="panel empty debt-empty">
      <view class="debts-hero-icon"><AppIcon src="/static/ui/wallet.svg" /></view>
      <text class="h2">{{ filter === '已结清' ? t('还没有已结清的还款记录') : t('当前没有待还的账单或分期') }}</text>
      <text class="meta">{{t('集中管理信用卡、分期、房贷车贷与借款，到期提醒不漏还。')}}</text>
      <button v-if="!formOpen" class="primary" @click="toggleAddPanel">
        <AppIcon class="button-icon" src="/static/ui/plus.svg" />{{t('新增还款计划')}}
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
.debts-notice-bar .toolbar { margin: 10px 0 0 }
.debt-insight-panel { margin-bottom: 20px }
.insight-lines { display: grid; gap: 6px; margin-bottom: 10px }
.insight-tip { padding: 12px 14px; background: var(--surface-soft); border-radius: 12px; margin-top: 8px }
.monthly-calc-row { display: flex; align-items: center; gap: 8px }
.calc-pmt-btn { flex: none; min-height: 44px; padding: 8px 12px; font-size: 12px }
.debt-form-panel { margin-bottom: 22px }
.debt-form-actions { margin-bottom: 0 }
.debt-filter-bar { justify-content: space-between; margin: 20px 0 16px }
.debt-tab-count { margin-left: 5px; font-size: 12px; opacity: .8 }
.debt-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px }
.debt-card { display: flex; flex-direction: column; padding: 22px }
.debt-card.settled { opacity: .88 }
.debt-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px }
.debt-title-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 3px }
.debt-kind-tag { border: 1px solid var(--border); border-radius: 6px; padding: 2px 7px; font-size: 12px; color: var(--text-muted); font-weight: 500 }
.debt-due-badge { flex: none; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 650; background: var(--surface-soft); color: var(--text-muted) }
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
.debt-card-actions > * { white-space: nowrap }
.debt-subpanel, .debt-history { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--border) }
.debt-subpanel .section-title, .debt-history .section-title { margin-bottom: 14px }
.debt-subpanel-actions { margin-bottom: 0 }
.debt-delete-notice { margin: 14px 0 0 }
.debt-delete-notice .toolbar { margin-bottom: 0 }
.debt-record-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 11px 0; border-bottom: 1px solid var(--border) }
.debt-record-row:last-child { border-bottom: 0; padding-bottom: 0 }
.debt-period-pill { display: inline-block; margin-left: 6px; padding: 1px 6px; border-radius: 5px; font-size: 12px; font-weight: 500; background: var(--surface-soft); color: var(--text-muted) }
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
