<script setup lang="ts">
import { computed } from 'vue'
import PageShell from '../../components/PageShell.vue'
import Transactions from '../../components/Transactions.vue'
import { budget, day, money, moveMonths, valuation } from '../../domain/finance'
import { cashflow, saveMonthlyPlan, selectTransactions } from '../../domain/bookkeeping'
import { bookRecurring, dueRecurring } from '../../domain/recurring'
import { debtSummary } from '../../domain/debts'
import { payments } from '../../domain/payments'
import { edit, ledger, today, uuid } from '../../domain/store'
import { go, notify } from '../../domain/navigation'

const numbers = computed(() => budget(ledger.value, today.value))
const mode = computed(() => ledger.value.preferences.mode)
const total = computed(() => ledger.value.holdings.filter(asset => asset.start <= today.value).reduce((sum, asset) => sum + valuation(asset, today.value).value, 0))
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
const duePayments = computed(() => payments(ledger.value, today.value, today.value).filter(row => row.due <= today.value && row.remaining > 0))
const pendingCount = computed(() => recurringDue.value.items.length + (recurringDue.value.salary ? 1 : 0) + dueDebts.value.length + duePayments.value.length)

function choose(value: 'cash' | 'spread') {
  edit(data => { data.preferences.mode = value })
}
function confirmSalary() {
  try {
    edit(data => {
      saveMonthlyPlan(data, numbers.value.plan, today.value, true)
    })
    notify('已登记本月工资到账')
  } catch (problem) {
    notify((problem as Error).message)
  }
}
function confirmRecurring(id: string, name: string) {
  try {
    edit(data => {
      bookRecurring(data, id, today.value, uuid())
    })
    notify(`已入账：${name}`)
  } catch (problem) {
    notify((problem as Error).message)
  }
}
</script>
<template><PageShell title="本月总览" active="overview"><template #action><button class="primary" @click="go('entry')"><AppIcon class="button-icon" src="/static/ui/plus.svg"/>记一笔</button></template>
  <view class="overview-top">
    <view class="budget-card" :class="{'long-value':numbers.configured&&money(Math.abs(numbers[mode])).length>12}">
      <view class="budget-top"><text class="budget-label">{{numbers.configured&&numbers[mode]<0?'本月已超出':'本月还能花'}}</text><view class="seg"><button class="chip" :class="{on:mode==='cash'}" :aria-pressed="mode==='cash'" @click="choose('cash')">按到账</button><button class="chip" :class="{on:mode==='spread'}" :aria-pressed="mode==='spread'" @click="choose('spread')">按日均摊</button></view></view>
      <text class="amount" :class="{negative:numbers.configured&&numbers[mode]<0}">{{numbers.configured?money(Math.abs(numbers[mode])):'待设置'}}</text>
      <text class="budget-explanation">{{!numbers.configured?'设置生活费和预留，让每一笔支出心里有数。':mode==='spread'?'含本月预计未到账 '+money(numbers.pending)+' · 日均可花 '+money(dailyAllowance):'日均可花 '+money(dailyAllowance)+' · 已为固定账单与心愿留好预算'}}</text>
      <view v-if="numbers.configured" class="budget-meter" role="progressbar" :aria-valuenow="spendRatio" aria-valuemin="0" aria-valuemax="100">
        <view class="budget-meter-fill" :class="{warn:numbers[mode]<0||spendRatio>=85}" :style="{width:spendRatio+'%'}"/>
      </view>
      <view v-if="numbers.configured" class="budget-breakdown"><view><text>固定账单</text><text>{{money(numbers.fixed)}}</text></view><view><text>专项与心愿</text><text>{{money(numbers.plan.reserve+numbers.reserved)}}</text></view><view><text>日常净支出</text><text>{{money(numbers.spent)}}</text></view></view>
      <button class="budget-mobile-flow" :class="{'wide-values':[totals.income,totals.expense].some(value=>money(value).length>12)}" aria-label="收支统计" @click="go('statistics')"><view><text>本月收入</text><text class="num">{{money(totals.income)}}</text></view><view><text>本月净支出</text><text class="num">{{money(totals.expense)}}</text></view><AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button><view class="budget-footer"><text>{{mode==='spread'&&numbers.configured?'按到账 '+money(numbers.cash):'本月还剩 '+remainingDays+' 天'}}</text><button class="text-btn" @click="go('budget')">{{numbers.configured?'查看预算明细':'设置本月预算'}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view>
    </view>
    <view class="panel overview-cashflow"><view class="section-title"><text>这个月的收支</text><button class="text-btn" @click="go('statistics')">统计 <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view>
      <view class="cashflow-item"><view class="cashflow-symbol income-symbol"><AppIcon src="/static/ui/arrow-down-left.svg"/></view><view class="grow"><text class="meta">已到账收入</text><text class="value positive">{{money(totals.income)}}</text></view><AppIcon src="/static/ui/overview.svg"/></view>
      <view class="cashflow-item"><view class="cashflow-symbol expense-symbol"><AppIcon src="/static/ui/arrow-up-right.svg"/></view><view class="grow"><text class="meta">净支出</text><text class="value">{{money(totals.expense)}}</text></view><AppIcon src="/static/ui/ledger.svg"/></view>
      <view class="cashflow-balance"><text>收支结余</text><text class="strong num" :class="totals.net<0?'negative':''">{{money(totals.net)}}</text></view>
      <text v-if="totals.refunds" class="meta refund-note">已退回支出 {{money(totals.refunds)}}</text>
    </view>
  </view>
  <view class="quick-actions">
    <button aria-label="记支出" @click="go('entry',{flow:'expense'})"><view class="quick-icon warm"><AppIcon src="/static/ui/ledger.svg"/></view><view><text>记支出</text><text class="quick-caption">日常花销</text></view></button>
    <button aria-label="记收入" @click="go('entry',{flow:'income'})"><view class="quick-icon green"><AppIcon src="/static/ui/wallet.svg"/></view><view><text>记收入</text><text class="quick-caption">每一份进账</text></view></button>
    <button aria-label="还款计划" @click="go('debts')"><view class="quick-icon violet"><AppIcon src="/static/ui/rotate-ccw.svg"/></view><view><text>还款计划</text><text class="quick-caption">{{debts.activeCount?debts.activeCount+' 项进行中':'信用卡与分期'}}</text></view></button>
    <button aria-label="查看收益" @click="go('earnings')"><view class="quick-icon blue"><AppIcon src="/static/ui/hand-coins.svg"/></view><view><text>查看收益</text><text class="quick-caption">存款与投资</text></view></button>
  </view>
  <view v-if="pendingCount" class="panel pending-banner">
    <view class="section-title"><text>本月待办核对 <text class="count-label">{{pendingCount}} 项</text></text><button class="text-btn" @click="go('budget')">管理周期项 <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view>
    <view class="pending-list">
      <view v-if="recurringDue.salary" class="pending-item">
        <view class="grow"><text class="strong">本月工资待确认到账</text><text class="meta">计划发薪日 {{recurringDue.salary.date}} · {{money(recurringDue.salary.cents)}}</text></view>
        <button class="secondary compact-btn" @click="confirmSalary">确认到账</button>
      </view>
      <view v-for="item in recurringDue.items.slice(0,3)" :key="item.id" class="pending-item">
        <view class="grow"><text class="strong">{{item.name}}</text><text class="meta">每月 {{item.dayOfMonth}} 日 · {{item.category}} · {{money(item.cents)}}</text></view>
        <button class="secondary compact-btn" @click="confirmRecurring(item.id,item.name)">一键入账</button>
      </view>
      <view v-for="row in dueDebts.slice(0,2)" :key="row.debt.id" class="pending-item">
        <view class="grow"><text class="strong">{{row.debt.name}} · 待还 {{money(row.remaining)}}</text><text class="meta">{{row.daysLeft<0?'已逾期 '+Math.abs(row.daysLeft)+' 天':row.daysLeft===0?'今天还款日':row.daysLeft+' 天后到期'}}（{{row.due}}）</text></view>
        <button class="secondary compact-btn" @click="go('debts')">去登记</button>
      </view>
      <view v-for="row in duePayments.slice(0,2)" :key="row.asset.id+'/'+row.due" class="pending-item">
        <view class="grow"><text class="strong">{{row.asset.name}} · 付息待核对</text><text class="meta">计划付息 {{row.due}} · 预计 {{money(row.remaining)}}</text></view>
        <button class="secondary compact-btn" @click="go('receipt',{id:row.asset.id,from:row.from,to:row.due})">核对到账</button>
      </view>
    </view>
  </view>
  <view class="overview-bottom">
    <view class="panel overview-ledger"><view class="section-title"><text>最近流水 <text class="count-label">{{totals.count}} 笔</text></text><button class="text-btn" @click="go('ledger')">全部流水 <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view><Transactions :month="today.slice(0,7)" :limit="3"/><view v-if="!totals.count" class="overview-first"><view class="empty-symbol"><AppIcon src="/static/ui/ledger.svg"/></view><text class="strong">从今天的第一笔开始</text><text class="meta">午饭、通勤，或者刚收到的工资。</text><button class="primary" @click="go('entry')">记下第一笔</button></view></view>
    <view class="overview-side">
      <view class="panel asset-glance"><view class="section-title"><text>资产与净值</text><button class="text-btn" @click="go('assets')">管理 <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view><button class="asset-total-link" @click="go('assets')"><text class="meta">已登记资产 <text>{{ledger.holdings.length}} 项</text></text><text class="value">{{money(total)}}</text></button>
        <view v-if="debts.totalRemaining>0||(ledger.debts?.length??0)>0" class="networth-line">
          <view><text class="meta">净资产（扣除待还）</text><text class="strong num" :class="debts.netWorth<0?'negative':''">{{money(debts.netWorth)}}</text></view>
          <button class="text-btn" @click="go('debts')">待还 {{money(debts.totalRemaining)}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button>
        </view>
        <view class="asset-income-line"><view><text class="meta">本月收益到账</text><text class="strong num positive">{{money(totals.yieldIncome)}}</text></view><button class="text-btn" @click="go('payments')">付息计划 <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view>
        <button v-for="row in due.slice(0,2)" :key="row.asset.id" class="row maturity-row" @click="go('holding',{id:row.asset.id})"><view class="maturity-dot"/><view class="grow"><text>{{row.asset.name}}</text><text class="meta">{{row.info.daysLeft!<0?'已到期，请核对':row.info.daysLeft===0?'今天到期':row.info.daysLeft+' 天后到期'}}</text></view><AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button>
      </view>
    </view>
  </view>
</PageShell></template>
<style>
.overview-top{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:22px}.budget-card{padding:26px 28px 17px;background:#173f4a;border-radius:22px;color:#fff;min-width:0;display:flex;flex-direction:column}.budget-top{display:flex;align-items:center;justify-content:space-between;gap:10px}.budget-label{font-size:14px;color:#d3e3e5}.budget-card .seg{background:#ffffff0f;padding:3px;border:1px solid #ffffff15;border-radius:8px}.shell .budget-card .chip{color:#a9c7cd;font-size:11px;padding:4px 9px;min-height:29px}.shell .budget-card .chip.on{background:#d6ede4;color:#24514e;box-shadow:none;border-radius:5px}.budget-card .amount{color:#fff;font-size:48px;letter-spacing:-1.4px;margin:18px 0 6px}.budget-card .amount.negative{color:#ffb7a0}.budget-explanation{color:#9fbbc1;font-size:11px;line-height:1.6}
.budget-meter{height:6px;border-radius:99px;background:#ffffff1c;overflow:hidden;margin:14px 0 2px}.budget-meter-fill{height:100%;border-radius:99px;background:#7fe0c4;transition:width .25s ease}.budget-meter-fill.warn{background:#ff9f84}
.budget-breakdown{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:18px 0 18px}.budget-breakdown text{display:block;color:#9dbcc1;font-size:10px}.budget-breakdown text+text{font-family:"Aptos","Segoe UI",sans-serif;font-size:16px;color:#e9f2f2;margin-top:5px;overflow-wrap:anywhere}.budget-footer{display:flex;align-items:center;justify-content:space-between;gap:8px;border-top:1px solid #ffffff17;padding-top:9px;margin-top:auto}.budget-footer>text{font-size:11px;color:#9fbdc4}.shell .budget-footer .text-btn{font-size:11px;color:#d7ebe8;font-weight:500;min-height:30px}
.overview-cashflow{padding:23px 24px}.overview-cashflow .section-title{margin-bottom:15px}.cashflow-item{display:flex;align-items:center;gap:12px;padding:9px 0}.cashflow-symbol{display:grid;place-items:center;width:38px;height:38px;border-radius:12px;font-size:20px;flex:none}.income-symbol{color:var(--accent);background:var(--accent-soft)}.expense-symbol{color:var(--warm-text);background:var(--warm-soft)}.cashflow-item .value{font-size:25px;font-weight:650;line-height:1.3}.cashflow-item .meta{font-size:11px;margin-bottom:2px}.cashflow-item>image,.cashflow-item>.app-icon{width:25px;height:25px;opacity:.2}.cashflow-balance{border-top:1px solid var(--border);display:flex;justify-content:space-between;gap:10px;margin-top:17px;padding-top:14px;font-size:12px;color:var(--text-muted)}.cashflow-balance .strong{font-size:17px;color:var(--text-main)}.refund-note{font-size:10px;text-align:right}
.quick-actions{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));background:var(--surface);border:1px solid var(--border);border-radius:18px;padding:17px 10px;margin:20px 0 22px}.quick-actions button{display:flex;gap:12px;align-items:center;justify-content:center;font-size:13px;font-weight:600;min-width:0;background:transparent}.quick-actions button+button{border-left:1px solid var(--border)}.quick-icon{display:grid;place-items:center;width:42px;height:42px;border-radius:13px;flex:none}.quick-icon image,.quick-icon .app-icon{width:21px;height:21px;opacity:.8}.quick-icon.warm{background:var(--warm-soft)}.quick-icon.green{background:var(--accent-soft)}.quick-icon.blue{background:var(--blue-soft)}.quick-icon.violet{background:var(--violet-soft)}.quick-caption{display:block;font-size:10px;font-weight:400;color:var(--text-muted);margin-top:3px}
.pending-banner{margin:0 0 22px;padding:18px 22px;border-color:var(--accent-soft)}.pending-banner .section-title{margin-bottom:8px}.pending-list{display:grid;gap:2px}.pending-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--border)}.pending-item:first-child{border-top:0;padding-top:4px}.compact-btn{min-height:36px;padding:6px 13px;font-size:12px!important;flex:none}
.overview-bottom{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:22px;align-items:start}.overview-side{display:grid;gap:20px}.count-label{font-size:11px;color:var(--text-muted);font-weight:400;margin-left:7px}.overview-ledger{min-height:0}.overview-ledger .transactions .day-heading{background:transparent}.asset-total-link{display:block;text-align:left;width:100%;background:transparent}.asset-total-link .meta{display:flex;gap:9px;align-items:center}.asset-total-link .meta text{background:var(--surface-soft);color:var(--text-muted);font-size:10px;padding:1px 6px;border-radius:4px}.asset-total-link>.value{display:block;font-size:30px;letter-spacing:-1px;font-weight:650;margin:7px 0 15px}.networth-line,.asset-income-line{display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--border);padding:12px 0}.asset-income-line{padding-bottom:0}.asset-income-line .strong,.networth-line .strong{font-size:18px}.asset-income-line .text-btn,.networth-line .text-btn{font-size:11px}.maturity-row{font-size:12px;margin-top:12px;border-top:1px solid var(--border);min-height:52px;padding:12px 0}.maturity-dot{height:7px;width:7px;background:var(--warm-text);border-radius:50%;flex:none}.maturity-row .meta{font-size:10px}.overview-first{padding:17px 0 30px;display:flex;flex-direction:column;align-items:center;gap:9px;text-align:center}.empty-symbol{display:grid;place-items:center;width:62px;height:62px;background:var(--accent-soft);border-radius:21px;margin-bottom:8px}.empty-symbol image,.empty-symbol .app-icon{width:27px;height:27px;opacity:.55}.overview-first .primary{margin-top:10px}.overview-ledger .transactions>.empty{display:none}
@media(max-width:1100px){.overview-top,.overview-bottom{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:18px}.budget-card{padding:23px 22px 15px}.budget-card .amount{font-size:43px}.quick-actions{padding-inline:5px}.quick-actions button{gap:8px}.quick-icon{width:35px;height:35px}.quick-caption{font-size:9px}.overview-cashflow{padding:21px}}
@media(max-width:900px){.overview-top,.overview-bottom{grid-template-columns:minmax(0,1fr)}.overview-top{gap:18px}.budget-card{padding:25px 26px 15px}.budget-card .amount{font-size:44px}.overview-cashflow{display:grid;grid-template-columns:1fr 1fr;gap:0 20px}.overview-cashflow .section-title,.cashflow-balance,.refund-note{grid-column:1/-1}.cashflow-item{padding:0}.cashflow-balance{margin-top:17px}.quick-actions{margin-top:18px}.quick-actions button{gap:9px}.quick-caption{font-size:10px}.overview-side{grid-template-columns:repeat(2,minmax(0,1fr))}.asset-glance{grid-column:1/-1}.overview-ledger{min-height:280px}.page-overview .page-actions{display:none}.overview-cashflow .section-title{margin-bottom:18px}}
@media(max-width:480px){.budget-card{padding:22px 20px 13px;border-radius:20px}.budget-top{gap:8px}.budget-label{font-size:13px}.shell .budget-card .chip{font-size:10px;padding:4px 7px}.budget-card .amount{font-size:41px;margin-top:18px}.budget-breakdown{margin-top:16px;margin-bottom:15px}.budget-breakdown text+text{font-size:15px}.budget-footer>text{font-size:10px}.quick-actions{padding:15px 4px;border-radius:16px}.quick-actions button{flex-direction:column;gap:7px;font-size:11px}.quick-caption{display:none}.quick-icon{width:37px;height:37px;border-radius:12px}.quick-icon image,.quick-icon .app-icon{width:19px;height:19px}.quick-actions button+button{border:0}.pending-banner{padding:16px}.pending-item{flex-wrap:wrap}.overview-cashflow{padding:20px 18px;gap:0 14px}.cashflow-item{gap:9px}.cashflow-symbol{width:31px;height:33px;font-size:18px;border-radius:10px}.cashflow-item>image,.cashflow-item>.app-icon{display:none}.cashflow-item .value{font-size:22px}.overview-side{grid-template-columns:minmax(0,1fr)}.asset-glance{grid-column:auto}.asset-total-link>.value{font-size:29px}.cashflow-balance .strong{font-size:16px}}
@media(max-width:375px){.budget-card{padding-inline:16px}.budget-card .amount{font-size:37px}.shell .budget-card .chip{padding-inline:5px;font-size:9px}.budget-label{font-size:12px}.budget-breakdown text+text{font-size:13px}.cashflow-item{gap:6px}.cashflow-item .value{font-size:19px}.cashflow-symbol{width:26px;height:29px;font-size:17px}.overview-cashflow{gap:0 10px}}
.budget-mobile-flow{display:none}.overview-ledger .transaction-row:last-child{border-bottom:0}
@media(max-width:900px){.overview-cashflow,.asset-glance,.budget-breakdown{display:none}.overview-side{display:none}.budget-mobile-flow{display:flex;align-items:center;gap:22px;text-align:left;margin:16px 0 13px;padding:0;background:transparent!important}.budget-mobile-flow>view{flex:1;min-width:0}.budget-mobile-flow text{display:block;font-size:11px;color:#b9d1d4}.budget-mobile-flow .num{font-size:19px;font-weight:600;color:#f2f8f7;margin-top:5px;overflow-wrap:anywhere}.budget-mobile-flow .flow-chevron{font-size:22px}.overview-ledger{min-height:0}.overview-ledger .section-title{margin-bottom:8px}.overview-ledger .transaction-row{min-height:65px;padding-block:12px}.overview-first{padding:12px 0}.overview-first .empty-symbol{display:none}.budget-card .amount{margin:13px 0 5px}.quick-actions{margin:16px 0}.budget-card{padding-top:21px}.budget-footer{padding-top:5px}}
@media(max-width:600px){.page-overview .titlebar{display:none}.page-overview .main{padding-bottom:calc(86px + env(safe-area-inset-bottom))}.budget-card{padding:18px 19px 10px}.budget-card .amount{font-size:38px}.shell .budget-card .chip{font-size:11px;min-height:36px}.budget-mobile-flow{margin:14px 0 11px}.budget-mobile-flow .num{font-size:18px}.quick-actions{padding-block:12px}.overview-ledger{padding:16px}.overview-ledger .transaction-row{min-height:61px}.budget-footer>text{font-size:11px}}
@media(max-width:375px){.budget-top{flex-wrap:wrap}.budget-card{padding-inline:15px}.budget-card .amount{font-size:34px}.budget-mobile-flow .num{font-size:16px}.budget-footer{flex-wrap:wrap;gap:0}.budget-footer .text-btn{margin-left:auto}}
.budget-card.long-value .amount{font-size:clamp(20px,3.4vw,42px)}@media(max-width:900px){.budget-card.long-value .amount{font-size:clamp(20px,5.3vw,34px);white-space:nowrap}.budget-mobile-flow.wide-values{display:block;position:relative;padding-right:15px}.budget-mobile-flow.wide-values>view{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-top:8px}.budget-mobile-flow.wide-values .num{font-size:15px;margin:0;white-space:nowrap}.budget-mobile-flow.wide-values .flow-chevron{position:absolute;right:0;top:12px}}
</style>
