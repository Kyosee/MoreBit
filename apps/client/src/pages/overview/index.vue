<script setup lang="ts">
import { t } from '../../domain/i18n'
import { computed, ref } from 'vue'
import { onLoad, onReady } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import Transactions from '../../components/Transactions.vue'
import SwitchField from '../../components/SwitchField.vue'
import { budget, day, moveMonths, parseMoney, valuation } from '../../domain/finance'
import { cashflow, saveMonthlyPlan, selectTransactions } from '../../domain/bookkeeping'
import { bookRecurring, dueRecurring, markRecurringBooked, recurringCycleLabel } from '../../domain/recurring'
import { creditCardStatement } from '../../domain/accounts'
import { debtSummary } from '../../domain/debts'
import { payments } from '../../domain/payments'
import { applyOnboarding, applyTemplate, confirmAllInbox, confirmInboxDraft, detectTemplateSuggestions, dismissInboxDraft, PERSONAS } from '../../domain/convenience'
import { uiArt } from '../../domain/finance-art'
import { edit, formatMoney, ledger, masked, today, uuid } from '../../domain/store'
import { financeHomeModules, go, notify } from '../../domain/navigation'

const numbers = computed(() => budget(ledger.value, today.value))
const mode = computed(() => ledger.value.preferences.mode)
const showModeInfo = ref(false)
// Wide screens have room beside the assets column for more recent entries.
const recentLimit = ref(3)
// #ifdef H5
if (typeof window !== 'undefined' && window.innerWidth > 900) recentLimit.value = 7
// #endif
const focusInbox = ref(false)
onLoad(query => { focusInbox.value = query?.section === 'inbox' })
onReady(() => {
  if (focusInbox.value) uni.pageScrollTo({ selector: '#overview-inbox', duration: 0 })
})
const dMoney = (cents: number) => formatMoney(cents)
const visibleModules = computed(() => financeHomeModules(ledger.value.preferences.homeModules))
const moduleOrder = (key: string) => {
  const idx = visibleModules.value.indexOf(key)
  return idx >= 0 ? idx + 1 : 99
}
const hasModule = (key: string) => visibleModules.value.includes(key)

const totals = computed(() => cashflow(selectTransactions(ledger.value, today.value.slice(0, 7), { through: today.value })))
const due = computed(() => ledger.value.holdings.map(asset => ({ asset, info: valuation(asset, today.value) })).filter(row => row.info.alert).sort((a, b) => a.asset.end.localeCompare(b.asset.end)))
const remainingDays = computed(() => Math.max(1, day(moveMonths(today.value.slice(0, 7) + '-01', 1)) - day(today.value)))

const dailyAllowance = computed(() => {
  if (!numbers.value.configured || numbers.value[mode.value] <= 0) return 0
  return Math.floor(numbers.value[mode.value] / remainingDays.value)
})
const spendRatio = computed(() => {
  if (!numbers.value.configured) return 0
  const available = numbers.value[mode.value] + numbers.value.spent
  if (available <= 0) return numbers.value.spent > 0 ? 100 : 0
  return Math.min(100, Math.max(0, Math.round(numbers.value.spent / available * 100)))
})

const recurringDue = computed(() => dueRecurring(ledger.value, today.value))
const debts = computed(() => debtSummary(ledger.value, today.value))
const dueDebts = computed(() => debts.value.dueList.filter(item => item.daysLeft <= 7))
const dueCreditAccounts = computed(() =>
  (ledger.value.accounts ?? [])
    .filter(acct => !acct.archived && acct.kind === 'credit')
    .map(acct => ({ acct, stmt: creditCardStatement(ledger.value, acct, today.value) }))
    .filter((row): row is { acct: typeof row.acct; stmt: NonNullable<typeof row.stmt> } => !!row.stmt && row.stmt.statementRemaining > 0 && row.stmt.daysUntilDue <= 7),
)
const duePayments = computed(() => payments(ledger.value, today.value, today.value).filter(row => row.due <= today.value && row.remaining > 0))
const inboxDrafts = computed(() => ledger.value.inbox ?? [])
const pinnedTemplates = computed(() => (ledger.value.templates ?? []).filter(item => item.pinned).slice(0, 6))
// Without pinned templates, frequent combinations open 记一笔 filled in.
const templateSuggestions = computed(() => pinnedTemplates.value.length ? [] : detectTemplateSuggestions(ledger.value).slice(0, 4))
function openSuggestion(s: { flow: string; cents: number; category: string; note: string; accountId?: string }) {
  go('entry', { flow: s.flow, amount: String(s.cents / 100), category: s.category, note: s.note, ...(s.accountId ? { accountId: s.accountId } : {}) })
}
const cycleWord = (interval?: string) => interval === 'weekly' ? t('本周') : interval === 'yearly' ? t('今年') : t('本月')
const pendingCount = computed(() => recurringDue.value.items.length + (recurringDue.value.salary ? 1 : 0) + dueDebts.value.length + dueCreditAccounts.value.length + duePayments.value.length + inboxDrafts.value.length)

const showOnboarding = computed(() =>
  ledger.value.preferences.onboarded === false
  || (ledger.value.preferences.onboarded === undefined && !ledger.value.entries.length && !ledger.value.plans.length),
)
const obStep = ref(0)
const obPersonas = ref<string[]>(['renter'])
const obAccounts = ref(true)
const obSalary = ref('8000')
const obPayday = ref('10')
const obFixed = ref('2000')
const obSaving = ref('1500')
const obRecurring = ref<string[]>(['房租', '宽带与话费'])

function toggleObPersona(pid: string) {
  if (obPersonas.value.includes(pid)) obPersonas.value = obPersonas.value.filter(x => x !== pid)
  else obPersonas.value = [...obPersonas.value, pid]
}
function toggleObRecurring(name: string) {
  if (obRecurring.value.includes(name)) obRecurring.value = obRecurring.value.filter(x => x !== name)
  else obRecurring.value = [...obRecurring.value, name]
}
function finishOnboarding() {
  try {
    const salaryCents = obSalary.value.trim() ? parseMoney(obSalary.value, true) : 0
    const fixedCents = obFixed.value.trim() ? parseMoney(obFixed.value, true) : 0
    const savingCents = obSaving.value.trim() ? parseMoney(obSaving.value, true) : 0
    const payday = Math.min(31, Math.max(1, Number(obPayday.value || 10)))
    edit(data => {
      applyOnboarding(data, {
        personaIds: obPersonas.value,
        salaryCents,
        payday,
        fixedCents,
        savingCents,
        createAccounts: obAccounts.value,
        recurringIds: obRecurring.value,
      }, today.value, uuid)
    })
    notify(t('配置完成！已经为你算好本月预算'))
  } catch (problem) {
    notify((problem as Error).message)
  }
}
function skipOnboarding() {
  edit(data => { data.preferences.onboarded = true })
}

function choose(value: 'cash' | 'spread') {
  edit(data => { data.preferences.mode = value })
}
function togglePrivacy() {
  edit(data => { data.preferences.privacyMode = !data.preferences.privacyMode })
}
function quickBookTemplate(id: string, name: string) {
  try {
    edit(data => applyTemplate(data, id, today.value, uuid()))
    notify(t('已一键记入：{name}', { name: t(name) }))
  } catch (problem) {
    notify((problem as Error).message)
  }
}
function confirmDraft(id: string) {
  try {
    edit(data => confirmInboxDraft(data, id, today.value, uuid()))
    notify(t('草稿已确认入账'))
  } catch (problem) {
    notify((problem as Error).message)
  }
}
function confirmAllDrafts() {
  let count = 0
  edit(data => { count = confirmAllInbox(data, today.value, uuid).length })
  notify(t('已确认 {count} 笔草稿入账', { count: count }))
}
function dismissDraft(id: string) {
  edit(data => dismissInboxDraft(data, id))
}
function confirmSalary() {
  try {
    edit(data => {
      saveMonthlyPlan(data, numbers.value.plan, today.value, true)
    })
    notify(t('已登记本月工资到账'))
  } catch (problem) {
    notify((problem as Error).message)
  }
}
function markRecurring(id: string, name: string) {
  try {
    edit(data => markRecurringBooked(data, id, today.value))
    notify(t('已标记入账：{name}', { name: t(name) }))
  } catch (problem) {
    notify((problem as Error).message)
  }
}
function useRecordedAmount(id: string, cents: number) {
  edit(data => {
    const item = (data.recurring ?? []).find(row => row.id === id)
    if (item) item.cents = cents
  })
  notify(t('已更新周期金额'))
}
function confirmRecurring(id: string, name: string) {
  try {
    edit(data => {
      bookRecurring(data, id, today.value, uuid())
    })
    notify(t('已入账：{name}', { name: t(name) }))
  } catch (problem) {
    notify((problem as Error).message)
  }
}
</script>
<template><PageShell :title="t('本月总览')" active="overview"><template #action><button class="primary desktop-only" @click="go('entry')"><AppIcon class="button-icon" src="/static/ui/plus.svg"/>{{t('记一笔')}}</button></template><template #more><button class="secondary" @click="togglePrivacy">{{masked?t('显示金额'):t('隐私模式')}}</button></template>
  <view v-if="showOnboarding" class="panel onboarding-card">
    <view class="ob-head">
      <image class="onboarding-art" :src="uiArt('welcome')" mode="aspectFit"/>
      <view class="grow"><text class="h2">{{t('1 分钟完成配置')}}</text><view class="ob-dots"><view v-for="n in 3" :key="n" class="ob-dot" :class="{on: n <= obStep + 1}"/><text class="meta">{{t('第 {0} / 3 步', { '0': (obStep + 1) })}}</text></view></view>
      <button class="text-btn" @click="skipOnboarding">{{t('跳过')}}</button>
    </view>
    <template v-if="obStep === 0">
      <text class="meta">{{t('选择最贴近你的身份（可多选），为你整理常用分类与默认账户：')}}</text>
      <view class="choices ob-chips">
        <button v-for="p in PERSONAS" :key="p.id" class="chip" :class="{on: obPersonas.includes(p.id)}" @click="toggleObPersona(p.id)">{{p.label}}</button>
      </view>
      <SwitchField v-model="obAccounts" :label="t('一键创建常用账户（微信 / 支付宝 / 储蓄卡 / 现金）')" />
      <view class="toolbar"><button class="primary" @click="obStep = 1">{{t('下一步：工资与预算')}}</button></view>
    </template>
    <template v-else-if="obStep === 1">
      <view class="form-grid">
        <label class="field"><text class="field-label">{{t('每月税后工资（元）')}}</text><input v-model="obSalary" type="digit" /></label>
        <label class="field"><text class="field-label">{{t('每月发薪日（1-31）')}}</text><input v-model="obPayday" type="number" /></label>
        <label class="field"><text class="field-label">{{t('每月固定支出估算（元）')}}</text><input v-model="obFixed" type="digit" /></label>
        <label class="field"><text class="field-label">{{t('每月计划储蓄（元）')}}</text><input v-model="obSaving" type="digit" /></label>
      </view>
      <view class="toolbar"><button class="secondary" @click="obStep = 0">{{t('上一步')}}</button><button class="primary" @click="obStep = 2">{{t('下一步：常用固定账单')}}</button></view>
    </template>
    <template v-else>
      <text class="meta">{{t('勾选你每月常有的固定账单，后续可一键入账：')}}</text>
      <view class="choices ob-chips">
        <button v-for="name in ['房租','房贷月供','物业费','水电燃气','宽带与话费','视频会员']" :key="name" class="chip" :class="{on: obRecurring.includes(name)}" @click="toggleObRecurring(name)">{{t(String(name))}}</button>
      </view>
      <view class="toolbar"><button class="secondary" @click="obStep = 1">{{t('上一步')}}</button><button class="primary" @click="finishOnboarding">{{t('完成配置，开始记账')}}</button></view>
    </template>
  </view>

  <view class="overview-top">
    <view class="budget-card" :class="{'long-value':numbers.configured&&dMoney(Math.abs(numbers[mode])).length>12}">
      <view class="budget-top"><text class="budget-label">{{numbers.configured&&numbers[mode]<0?t('本月已超出'):t('本月还能花')}}</text><button class="info-pill" :aria-label="t('口径说明')" @click="showModeInfo=!showModeInfo">ⓘ {{mode==='spread'?t('按日均摊'):t('按到账')}}</button></view>
      <text class="amount" :class="{negative:numbers.configured&&numbers[mode]<0}">{{numbers.configured?dMoney(Math.abs(numbers[mode])):t('待设置')}}</text>
      <text v-if="!numbers.configured||showModeInfo||mode==='spread'" class="budget-explanation">{{!numbers.configured?t('设置生活费和预留，让每一笔支出心里有数。'):showModeInfo?t('可在设置中切换默认口径（按到账含本月实收，按日均摊含估算收益）；当前已扣除固定预留与心愿。'):t('含本月预计未到账 {0}', { '0': dMoney(numbers.pending) })}}</text>
      <view v-if="numbers.configured" class="budget-meter" role="progressbar" :aria-valuenow="spendRatio" aria-valuemin="0" aria-valuemax="100">
        <view class="budget-meter-fill" :class="{warn:numbers[mode]<0||spendRatio>=85}" :style="{width:spendRatio+'%'}"/>
      </view>
      <view v-if="numbers.configured" class="budget-breakdown"><view><text>{{t('固定账单')}}</text><text>{{dMoney(numbers.fixed)}}</text></view><view><text>{{t('专项与心愿')}}</text><text>{{dMoney(numbers.plan.reserve+numbers.reserved)}}</text></view><view><text>{{t('日常净支出')}}</text><text>{{dMoney(numbers.spent)}}</text></view></view>
      <button class="budget-mobile-flow" :class="{'wide-values':[totals.income,totals.expense].some(value=>dMoney(value).length>12)}" :aria-label="t('收支统计')" @click="go('statistics')"><view><text>{{t('本月收入')}}</text><text class="num">{{dMoney(totals.income)}}</text></view><view><text>{{t('本月净支出')}}</text><text class="num">{{dMoney(totals.expense)}}</text></view></button><view class="budget-footer"><text>{{numbers.configured?t('日均可花 {0} · 还剩 {days} 天', { '0': dMoney(dailyAllowance), days: remainingDays }):t('本月还剩 {remainingDays} 天', { remainingDays: remainingDays })}}</text><button class="text-btn" @click="go('budget')">{{numbers.configured?t('查看预算明细'):t('设置本月预算')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view>
    </view>
    <view class="panel overview-cashflow"><view class="section-title"><text>{{t('这个月的收支')}}</text><button class="text-btn" @click="go('statistics')">{{t('统计')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view>
      <view class="cashflow-item"><view class="cashflow-symbol income-symbol"><AppIcon src="/static/ui/arrow-down-left.svg"/></view><view class="grow"><text class="meta">{{t('已到账收入')}}</text><text class="value positive">{{dMoney(totals.income)}}</text></view></view>
      <view class="cashflow-item"><view class="cashflow-symbol expense-symbol"><AppIcon src="/static/ui/arrow-up-right.svg"/></view><view class="grow"><text class="meta">{{t('净支出')}}</text><text class="value">{{dMoney(totals.expense)}}</text></view></view>
      <view class="cashflow-balance"><text>{{t('收支结余')}}</text><text class="strong num" :class="totals.net<0?'negative':''">{{dMoney(totals.net)}}</text></view>
      <text v-if="totals.refunds" class="meta refund-note">{{t('已退回支出 {0}', { '0': (dMoney(totals.refunds)) })}}</text>
    </view>
  </view>
  <view class="overview-flow-stack">
  <view v-if="hasModule('actions')" class="quick-actions" :style="{order: moduleOrder('actions')}">
    <!-- The + button already adds an expense; this row offers what the bottom bar does not. -->
    <button :aria-label="t('记收入')" @click="go('entry',{flow:'income'})"><view class="quick-icon green"><AppIcon src="/static/ui/wallet.svg"/></view><view><text>{{t('记收入')}}</text><text class="quick-caption">{{t('每一份进账')}}</text></view></button>
    <button :aria-label="t('导入账单')" @click="go('settings',{tab:'backup'})"><view class="quick-icon warm"><AppIcon src="/static/ui/receipt.svg"/></view><view><text>{{t('导入账单')}}</text><text class="quick-caption">{{t('微信 / 支付宝')}}</text></view></button>
    <button :aria-label="t('还款计划')" @click="go('debts')"><view class="quick-icon violet"><AppIcon src="/static/ui/credit-card.svg"/></view><view><text>{{t('还款计划')}}</text><text class="quick-caption">{{debts.activeCount?t('{activeCount} 项进行中', { activeCount: debts.activeCount }):t('信用卡与分期')}}</text></view></button>
    <button :aria-label="t('添加资产')" @click="go('holding-edit')"><view class="quick-icon blue"><AppIcon src="/static/ui/trending-up.svg"/></view><view><text>{{t('添加资产')}}</text><text class="quick-caption">{{t('截图或手动录入')}}</text></view></button>
  </view>
  <view v-if="pinnedTemplates.length" class="panel pinned-tpl-bar">
    <view class="section-title"><text>{{t('快捷一键记')}}</text><button class="text-btn" @click="go('entry')">{{t('管理')}}</button></view>
    <view class="choices">
      <button v-for="tpl in pinnedTemplates" :key="tpl.id" class="chip" @click="quickBookTemplate(tpl.id, tpl.name)">
        {{t(tpl.name)}} · {{dMoney(tpl.cents)}}
      </button>
    </view>
  </view>
  <view v-else-if="templateSuggestions.length" class="panel pinned-tpl-bar">
    <view class="section-title"><text>{{t('常记')}}</text><text class="meta">{{t('点一下填好金额和分类')}}</text></view>
    <view class="choices">
      <button v-for="s in templateSuggestions" :key="s.category+'-'+s.cents" class="chip" @click="openSuggestion(s)">{{t(s.name)}} · {{dMoney(s.cents)}}</button>
    </view>
  </view>
  <view v-if="focusInbox || (pendingCount && hasModule('pending'))" id="overview-inbox" class="panel pending-banner" :style="{order: focusInbox ? 0 : moduleOrder('pending')}">
    <view class="section-title"><text>{{t('本月待办与草稿')}} <text class="count-label">{{t('{pendingCount} 项', { pendingCount: pendingCount })}}</text></text><view class="choices"><button v-if="inboxDrafts.length > 1" class="text-btn" @click="confirmAllDrafts">{{t('全部确认')}}</button><button class="text-btn" @click="go('budget')">{{t('管理周期项')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view></view>
    <view class="pending-list">
      <text v-if="focusInbox && !inboxDrafts.length" class="meta">{{t('收件箱已清空。')}}</text>
      <view v-for="draft in inboxDrafts.slice(0,3)" :key="draft.id" class="pending-item">
        <view class="grow"><text class="strong">{{t('草稿：{0}', { '0': t(draft.note || draft.category) })}}</text><text class="meta">{{draft.date}} · {{t(draft.category)}} · {{dMoney(draft.cents)}}</text></view>
        <view class="choices"><button class="secondary compact-btn" @click="confirmDraft(draft.id)">{{t('确认')}}</button><button class="text-btn" @click="dismissDraft(draft.id)">{{t('忽略')}}</button></view>
      </view>
      <view v-if="recurringDue.salary" class="pending-item">
        <view class="grow"><text class="strong">{{t('本月工资待确认到账')}}</text><text class="meta">{{t('计划发薪日 {date} · {1}', { date: recurringDue.salary.date, '1': (dMoney(recurringDue.salary.cents)) })}}</text></view>
        <button class="secondary compact-btn" @click="confirmSalary">{{t('确认到账')}}</button>
      </view>
      <view v-for="item in recurringDue.items.slice(0,3)" :key="item.id" class="pending-item">
        <!-- Already recorded by hand this cycle: confirm it rather than book it twice. -->
        <template v-if="item.recorded">
          <view class="grow"><text class="strong">{{t(item.name)}}</text><text class="meta">{{t('{cycle}已记 {amount}（{date}）', { cycle: cycleWord(item.interval), amount: dMoney(item.recorded.cents), date: item.recorded.date.slice(5) })}}</text><button v-if="item.recorded.cents!==item.cents" class="text-btn amount-fix" @click="useRecordedAmount(item.id,item.recorded.cents)">{{t('把周期金额改为 {amount}', { amount: dMoney(item.recorded.cents) })}}</button></view>
          <view class="choices"><button class="secondary compact-btn" @click="markRecurring(item.id,item.name)">{{t('标记已入账')}}</button><button class="text-btn" @click="confirmRecurring(item.id,item.name)">{{t('仍要再记')}}</button></view>
        </template>
        <template v-else>
          <view class="grow"><text class="strong">{{t(item.name)}}</text><text class="meta">{{recurringCycleLabel(item)}} · {{t(item.category)}} · {{dMoney(item.cents)}}</text></view>
          <button class="secondary compact-btn" @click="confirmRecurring(item.id,item.name)">{{t('一键入账')}}</button>
        </template>
      </view>
      <view v-for="row in dueDebts.slice(0,2)" :key="row.debt.id" class="pending-item">
        <view class="grow"><text class="strong">{{t('{name} · 待还 {1}', { name: t(row.debt.name), '1': (dMoney(row.remaining)) })}}</text><text class="meta">{{row.daysLeft<0?t('已逾期 {0} 天', { '0': Math.abs(row.daysLeft) }):row.daysLeft===0?t('今天还款日'):t('{daysLeft} 天后到期', { daysLeft: row.daysLeft })}}（{{row.due}}）</text></view>
        <button class="secondary compact-btn" @click="go('debts')">{{t('去登记')}}</button>
      </view>
      <view v-for="row in dueCreditAccounts.slice(0,2)" :key="row.acct.id" class="pending-item">
        <view class="grow"><text class="strong">{{t('{name} · 账单待还 {1}', { name: t(row.acct.name), '1': (dMoney(row.stmt.statementRemaining)) })}}</text><text class="meta">{{row.stmt.daysUntilDue<0?t('已逾期 {0} 天', { '0': Math.abs(row.stmt.daysUntilDue) }):row.stmt.daysUntilDue===0?t('今天还款日'):t('{daysUntilDue} 天后到期', { daysUntilDue: row.stmt.daysUntilDue })}}（{{row.stmt.dueDate}}）</text></view>
        <button class="secondary compact-btn" @click="go('accounts')">{{t('去还款')}}</button>
      </view>
      <view v-for="row in duePayments.slice(0,2)" :key="row.asset.id+'/'+row.due" class="pending-item">
        <view class="grow"><text class="strong">{{t('{name} · 付息待核对', { name: t(row.asset.name) })}}</text><text class="meta">{{t('计划付息 {due} · 预计 {1}', { due: row.due, '1': (dMoney(row.remaining)) })}}</text></view>
        <button class="secondary compact-btn" @click="go('receipt',{id:row.asset.id,from:row.from,to:row.due})">{{t('核对到账')}}</button>
      </view>
    </view>
  </view>
  <view v-if="hasModule('bottom')" class="overview-bottom" :style="{order: moduleOrder('bottom')}">
    <view class="panel overview-ledger"><view class="section-title"><text>{{t('最近流水')}} <text class="count-label">{{t('{count} 笔', { count: totals.count })}}</text></text><button class="text-btn" @click="go('ledger')">{{t('全部流水')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view><Transactions :month="today.slice(0,7)" :limit="recentLimit" hide-empty/><view v-if="!totals.count" class="overview-first empty-state"><image class="empty-art" :src="uiArt('empty-ledger')" mode="aspectFit"/><text class="strong">{{t('从今天的第一笔开始')}}</text><text class="meta">{{t('午饭、通勤，或者刚收到的工资。')}}</text><button class="primary" @click="go('entry')">{{t('记下第一笔')}}</button></view></view>
    <view class="overview-side">
      <view class="panel asset-glance"><view class="section-title"><text>{{t('资产与净值')}}</text><button class="text-btn" @click="go('assets')">{{t('管理')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view><button class="asset-total-link" @click="go('assets')"><text class="meta">{{t('已登记资产 {length} 项', { length: ledger.holdings.length })}}<template v-if="debts.accountAssets>0">{{' '+t('· 账户 {0}', { '0': (dMoney(debts.accountAssets)) })}}</template></text><text class="value">{{dMoney(debts.assets)}}</text></button>
        <view v-if="debts.totalLiabilities>0||(ledger.debts?.length??0)>0||(ledger.accounts?.length??0)>0" class="networth-line">
          <view><text class="meta">{{t('净资产（扣除待还）')}}</text><text class="strong num" :class="debts.netWorth<0?'negative':''">{{dMoney(debts.netWorth)}}</text></view>
          <button class="text-btn" @click="debts.totalRemaining>0?go('debts'):go('accounts')">{{debts.totalLiabilities>0?t('待还 {0}', { '0': dMoney(debts.totalLiabilities) }):t('资金账户')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button>
        </view>
        <view class="asset-income-line"><view><text class="meta">{{t('本月收益到账')}}</text><text class="strong num positive">{{dMoney(totals.yieldIncome)}}</text></view><button class="text-btn" @click="go('payments')">{{t('付息计划')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view>
        <button v-for="row in due.slice(0,2)" :key="row.asset.id" class="row maturity-row" @click="go('holding',{id:row.asset.id})"><view class="maturity-dot"/><view class="grow"><text>{{t(row.asset.name)}}</text><text class="meta">{{row.info.daysLeft!<0?t('已到期，请核对'):row.info.daysLeft===0?t('今天到期'):t('{daysLeft} 天后到期', { daysLeft: row.info.daysLeft })}}</text></view><AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button>
      </view>
    </view>
  </view>
  </view>
</PageShell></template>
<style>
.onboarding-card{margin:0 0 18px}
.ob-head{display:flex;align-items:center;gap:12px;margin-bottom:12px}
.ob-head .h2{display:block}
.onboarding-art{width:68px;height:68px;flex:none}
.ob-dots{display:flex;align-items:center;gap:5px;margin-top:4px}
.ob-dot{width:18px;height:5px;border-radius:999px;background:var(--border)}
.ob-dot.on{background:var(--accent)}
.ob-dots .meta{margin-left:4px}
.ob-chips{margin:12px 0}
.pinned-tpl-bar{margin:0 0 12px;padding:14px 16px}.pinned-tpl-bar .section-title{margin-bottom:8px}.pinned-tpl-bar .section-title>text:first-child{white-space:nowrap}
.amount-fix{min-height:32px;padding:2px 0;font-size:12px;color:var(--accent-strong)}
.overview-flow-stack{display:flex;flex-direction:column}
.overview-top{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);gap:20px;align-items:stretch}

/* Budget hero */
.budget-card{position:relative;overflow:hidden;background:var(--hero-fill);color:#fff;border-radius:24px;padding:20px 22px 12px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 16px 34px rgba(52,79,128,.22);isolation:isolate}
.budget-card::before{content:'';position:absolute;right:-60px;top:-80px;width:240px;height:240px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.14),rgba(255,255,255,0) 70%);z-index:-1}
.budget-card::after{content:'';position:absolute;left:-40px;bottom:-90px;width:220px;height:220px;border-radius:50%;background:radial-gradient(circle,rgba(223,183,108,.14),rgba(223,183,108,0) 70%);z-index:-1}
.budget-top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px}
.budget-label{font-size:14px;font-weight:600;opacity:.9}
.info-pill{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:4px;line-height:1;background:rgba(255,255,255,.18);color:#fff;border-radius:999px;padding:0 12px;font-size:12px;font-weight:600;height:30px}
.info-pill::before{content:'';position:absolute;inset:-7px -2px}
.budget-card .amount{color:#fff;margin:2px 0 4px;font-size:40px}
.budget-card .amount.negative{color:#ffd2c7}
.budget-explanation{font-size:13px;opacity:.88;line-height:1.5}
.budget-meter{height:8px;background:rgba(255,255,255,.2);border-radius:999px;overflow:hidden;margin:10px 0}
.budget-meter-fill{height:100%;background:linear-gradient(90deg,#bfd5f7,#ffffff);border-radius:999px}
.budget-meter-fill.warn{background:linear-gradient(90deg,#ffc3a6,#ff8f73)}
.budget-breakdown{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.budget-breakdown>view{min-width:0;background:rgba(255,255,255,.12);border-radius:14px;padding:10px 12px}
.budget-breakdown text{display:block;font-size:12px;opacity:.8}
.budget-breakdown text:last-child{font-size:15px;font-weight:700;opacity:1;margin-top:3px;font-variant-numeric:tabular-nums}
.budget-mobile-flow{display:none;color:#fff;text-align:left}
.budget-footer{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;padding-top:6px;border-top:1px solid rgba(255,255,255,.16);font-size:13px;opacity:.95}
.budget-footer .text-btn{color:#fff;font-size:13px;min-height:44px;padding:4px 0 4px 8px;font-weight:700;white-space:nowrap;flex:none}

/* Cashflow side */
.overview-cashflow{padding:22px 22px}
.overview-cashflow .section-title{margin-bottom:12px}
.cashflow-item{display:flex;align-items:center;gap:12px;padding:10px 0}
.cashflow-symbol{display:grid;place-items:center;width:42px;height:42px;border-radius:14px;flex:none}
.cashflow-symbol .app-icon{width:20px;height:20px}
.income-symbol{background:var(--accent-soft);color:var(--positive)}
.expense-symbol{background:var(--coral-soft);color:var(--negative)}
.cashflow-item .value{font-size:22px;font-weight:750;display:block}
.cashflow-balance{display:flex;align-items:center;justify-content:space-between;margin-top:12px;padding:12px 14px;border-radius:14px;background:var(--surface-soft);font-size:13px}
.refund-note{margin-top:8px;font-size:12px}

/* Quick actions */
.quick-actions{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0}
.quick-actions button{display:flex;align-items:center;gap:10px;padding:8px 16px;border-radius:12px;text-align:left;background:var(--surface);border:1px solid var(--border);min-width:140px;min-height:52px}
.quick-actions button>view:last-child{min-width:0}
.quick-actions text{display:block;font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.quick-caption{font-weight:500!important;font-size:12px!important;color:var(--text-muted);margin-top:1px}
.quick-icon{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;flex:none}
.quick-icon .app-icon{width:21px;height:21px}
.quick-icon.warm{background:var(--coral-soft);color:var(--negative)}
.quick-icon.green{background:var(--accent-soft);color:var(--accent-strong)}
.quick-icon.blue{background:var(--blue-soft);color:var(--blue-text)}
.quick-icon.violet{background:var(--violet-soft);color:var(--violet-text)}

/* Pending */
.pending-banner{margin:0 0 12px;padding:14px 16px}
.pending-banner .section-title{margin-bottom:6px;flex-wrap:wrap;row-gap:4px}
.pending-banner .section-title>text:first-child{white-space:nowrap}
.pending-list{display:grid;gap:2px}
.pending-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--border)}
.pending-item:last-child{border-bottom:0;padding-bottom:0}


/* Bottom */
.overview-bottom{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:20px;align-items:start}
.overview-side{display:grid;gap:18px}
.count-label{font-size:12px;color:var(--text-muted);font-weight:500;margin-left:6px}
.overview-first{padding-top:6px}
.asset-total-link{display:block;width:100%;text-align:left;padding:14px 16px;border-radius:16px;background:var(--surface-soft)}
.asset-total-link .value{display:block;font-size:28px;font-weight:750;margin-top:2px}
.networth-line,.asset-income-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 2px;border-bottom:1px solid var(--border)}
.networth-line text,.asset-income-line text{display:block}
.maturity-row{min-height:48px;padding:10px 0}
.maturity-dot{width:8px;height:8px;border-radius:50%;background:var(--gold);flex:none}

@media(max-width:900px){
  .overview-top,.overview-bottom{grid-template-columns:minmax(0,1fr)}
  .overview-cashflow,.asset-glance,.budget-breakdown,.overview-side{display:none}
  .budget-mobile-flow{display:flex;align-items:stretch;gap:10px;text-align:left;margin-top:14px;width:100%;padding:0}
  .budget-mobile-flow>view{flex:1;min-width:0;background:rgba(255,255,255,.14);border-radius:14px;padding:9px 12px}
  .budget-mobile-flow text{display:block;font-size:12px;opacity:.85}
  .budget-mobile-flow .num{font-size:16px;font-weight:750;opacity:1;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .budget-mobile-flow>.app-icon{flex:none;opacity:.8}
}
@media(max-width:600px){
  .budget-card{padding:16px 16px 8px;border-radius:22px}
  .budget-card .amount{font-size:32px}
  /* One row of four icon entries. */
  .quick-actions{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:12px 0}
  .quick-actions button{flex-direction:column;gap:4px;padding:8px 2px;text-align:center;align-items:center;justify-content:center;border-radius:14px;min-width:0;min-height:64px}
  .quick-caption{display:none!important}
  .quick-actions text{font-size:12px;white-space:normal;line-height:1.25}
  .pinned-tpl-bar .choices{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.pinned-tpl-bar .chip{flex:none}
  .pending-item{flex-wrap:wrap}
  /* The text keeps a readable width; long button labels move under it instead of squeezing it. */
  .pending-item>.grow{flex:1 1 150px}
}
.budget-card.long-value .amount{font-size:clamp(20px,3.4vw,42px)}
@media(max-width:900px){.budget-card.long-value .amount{font-size:clamp(20px,5.3vw,34px);white-space:nowrap}.budget-mobile-flow.wide-values{flex-wrap:wrap}}
</style>
