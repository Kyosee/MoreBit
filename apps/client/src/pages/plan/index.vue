<script setup lang="ts">
import { t } from '../../domain/i18n'
import { computed } from 'vue'
import PageShell from '../../components/PageShell.vue'
import { budget, saved } from '../../domain/finance'
import { debtSummary } from '../../domain/debts'
import { bookRecurring, dueRecurring, markRecurringBooked, recurringCycleLabel } from '../../domain/recurring'
import { edit, formatMoney, ledger, today, uuid } from '../../domain/store'
import { go, notify } from '../../domain/navigation'
import { uiArt, wishArt, wishIcon, wishIconTone } from '../../domain/finance-art'

const dMoney = (cents: number) => formatMoney(cents)

const numbers = computed(() => budget(ledger.value, today.value))
const activeWishes = computed(() => ledger.value.wishes.filter(w => w.status !== 'completed'))
const debts = computed(() => debtSummary(ledger.value, today.value))
const recurringDue = computed(() => dueRecurring(ledger.value, today.value))
const mode = computed(() => ledger.value.preferences.mode)
const wishPct = (w: { target: number }, savedCents: number) => Math.max(0, Math.min(100, Math.round(savedCents / Math.max(1, w.target) * 100)))
const debtPct = computed(() => {
  const total = (ledger.value.debts ?? []).filter(d => d.active && d.remainingCents > 0).reduce((s, d) => s + d.totalCents, 0)
  if (!total) return 0
  return Math.max(0, Math.min(100, Math.round((1 - debts.value.totalRemaining / total) * 100)))
})

// A bill already recorded by hand this cycle is only marked, so it is not booked twice.
function quickBook(id: string, name: string, recorded: boolean) {
  try {
    edit(data => recorded ? markRecurringBooked(data, id, today.value) : bookRecurring(data, id, today.value, uuid()))
    notify(recorded ? t('已标记入账：{name}', { name: t(name) }) : t('已入账：{name}', { name: t(name) }))
  } catch (err) {
    notify((err as Error).message)
  }
}
</script>

<template>
  <PageShell :title="t('计划')" active="plan">
    <view class="plan-grid">
      <button class="plan-card plan-budget" @click="go('budget')">
        <view class="plan-head"><view class="plan-icon green"><AppIcon src="/static/ui/target.svg"/></view><text class="h2">{{t('本月预算')}}</text><AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></view>
        <text class="amount">{{ numbers.configured ? dMoney(numbers[mode]) : t('待设置') }}</text>
        <text class="meta">{{ numbers.configured ? t('还能花 · 固定预留 {0} · 心愿预留 {1}', { '0': dMoney(numbers.fixed), '1': dMoney(numbers.reserved) }) : t('设置工资与固定支出，自动算出每天可花') }}</text>
      </button>

      <view class="plan-card">
        <view class="plan-head"><view class="plan-icon coral"><AppIcon src="/static/ui/wishes.svg"/></view><text class="h2">{{t('心愿')}}</text><text class="plan-count">{{ activeWishes.length }}</text><view class="grow"/><button class="text-btn" @click="go('wish-edit')"><AppIcon class="button-icon" src="/static/ui/plus.svg"/>{{t('新建')}}</button></view>
        <view v-if="!activeWishes.length" class="plan-empty"><image :src="uiArt('empty-wish')" mode="aspectFit"/><text class="meta">{{t('先建一个目标，再记录每次存入')}}</text></view>
        <button v-for="w in activeWishes.slice(0, 3)" :key="w.id" class="plan-wish" @click="go('wish-edit', { id: w.id })">
          <view v-if="wishIcon(w.image)" class="plan-wish-icon" :class="wishIconTone(w.image)"><AppIcon :src="wishIcon(w.image)" /></view>
          <image v-else :src="wishArt(w.image)" mode="aspectFit"/>
          <view class="grow"><view class="line"><text class="strong">{{ t(w.name) }}</text><text class="meta">{{ wishPct(w, saved(w, ledger, today)) }}%</text></view><view class="bar"><view class="bar-fill" :style="{ width: wishPct(w, saved(w, ledger, today)) + '%' }"/></view><text class="meta">{{ dMoney(saved(w, ledger, today)) }} / {{ dMoney(w.target) }}</text></view>
        </button>
        <button v-if="activeWishes.length" class="text-btn plan-more" @click="go('wishes')">{{t('全部心愿')}}<AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button>
      </view>

      <button class="plan-card" @click="go('debts')">
        <view class="plan-head"><view class="plan-icon violet"><AppIcon src="/static/ui/credit-card.svg"/></view><text class="h2">{{t('还款')}}</text><text class="plan-count">{{ debts.activeCount }}</text><view class="grow"/><AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></view>
        <template v-if="debts.activeCount || debts.creditAccountDebt > 0">
          <view class="line"><text class="meta">{{t('剩余待还')}}</text><text class="strong num">{{ dMoney(debts.totalLiabilities) }}</text></view>
          <view v-if="debts.activeCount" class="bar"><view class="bar-fill violet" :style="{ width: debtPct + '%' }"/></view>
          <text class="meta">{{t('本月应还 {0} · 已还 {1}', { '0': (dMoney(debts.monthDue)), '1': (dMoney(debts.monthPaid)) })}}<template v-if="debts.creditAccountDebt > 0">{{' '+t('· 信用账户 {0}', { '0': (dMoney(debts.creditAccountDebt)) })}}</template></text>
        </template>
        <view v-else class="plan-empty"><image :src="uiArt('empty-debts')" mode="aspectFit"/><text class="meta">{{t('没有待还的分期或贷款')}}</text></view>
      </button>

      <view class="plan-card">
        <view class="plan-head"><view class="plan-icon blue"><AppIcon src="/static/ui/calendar-check.svg"/></view><text class="h2">{{t('周期账单')}}</text><text class="plan-count">{{ (ledger.recurring ?? []).length }}</text><view class="grow"/><button class="text-btn" @click="go('budget', { tab: 'recurring' })">{{t('管理')}}</button></view>
        <view v-if="!recurringDue.items.length" class="plan-empty"><image :src="uiArt('empty-plan')" mode="aspectFit"/><text class="meta">{{t('本月到期的账单都处理好了')}}</text></view>
        <view v-for="item in recurringDue.items.slice(0, 4)" :key="item.id" class="plan-row">
          <view class="grow"><text class="strong">{{ t(item.name) }}</text><text class="meta">{{ item.recorded ? t('已记 {amount}（{date}）', { amount: dMoney(item.recorded.cents), date: item.recorded.date.slice(5) }) : recurringCycleLabel(item) + ' · ' + dMoney(item.cents) }}</text></view>
          <button class="secondary compact-btn" @click="quickBook(item.id, item.name, !!item.recorded)">{{ item.recorded ? t('标记已入账') : t('入账') }}</button>
        </view>
      </view>
    </view>

    <view class="plan-links">
      <button class="plan-link" @click="go('assets')"><view class="plan-icon blue"><AppIcon src="/static/ui/trending-up.svg"/></view><text>{{t('资产')}}</text></button>
      <button class="plan-link" @click="go('accounts')"><view class="plan-icon green"><AppIcon src="/static/ui/wallet.svg"/></view><text>{{t('账户')}}</text></button>
      <button class="plan-link" @click="go('payments')"><view class="plan-icon gold"><AppIcon src="/static/ui/calendar.svg"/></view><text>{{t('付息')}}</text></button>
    </view>
  </PageShell>
</template>

<style>
.plan-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-bottom:16px}
.plan-card{display:grid;gap:10px;align-content:start;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card);padding:18px 20px;box-shadow:var(--card-shadow);text-align:left;min-width:0}
.plan-head{display:flex;align-items:center;gap:10px}
.plan-count{min-width:22px;height:22px;padding:0 7px;border-radius:999px;background:var(--surface-soft);color:var(--text-muted);font-size:12px;font-weight:800;display:grid;place-items:center}
.plan-icon{width:38px;height:38px;border-radius:13px;display:grid;place-items:center;flex:none}
.plan-icon .app-icon{width:19px;height:19px}
.plan-icon.green{background:var(--accent-soft);color:var(--accent-strong)}.plan-icon.coral{background:var(--coral-soft);color:var(--negative)}.plan-icon.violet{background:var(--violet-soft);color:var(--violet-text)}.plan-icon.blue{background:var(--blue-soft);color:var(--blue-text)}.plan-icon.gold{background:var(--warm-soft);color:var(--warm-text)}
.plan-head .inline-chevron{margin-left:auto}
.plan-budget{background:var(--hero-fill);color:#fff;border:0;box-shadow:0 14px 30px rgba(52,79,128,.2)}
.plan-budget .amount{color:#fff;font-size:34px}
.plan-budget .meta{color:rgba(255,255,255,.85)}
.plan-budget .plan-icon{background:rgba(255,255,255,.2);color:#fff}
.plan-empty{display:flex;align-items:center;gap:12px;padding:4px 0}
.plan-empty image{width:64px;height:64px;flex:none}
.plan-wish{display:flex;align-items:center;gap:12px;padding:8px 0;text-align:left;width:100%}
.plan-wish image{width:46px;height:46px;flex:none}
.plan-wish-icon{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;flex:none}
.plan-wish-icon .app-icon{width:22px;height:22px}
.plan-wish-icon.blue{background:var(--blue-soft);color:var(--blue-text)}.plan-wish-icon.green{background:var(--accent-soft);color:var(--accent-strong)}.plan-wish-icon.coral{background:var(--coral-soft);color:var(--negative)}.plan-wish-icon.gold{background:var(--warm-soft);color:var(--warm-text)}
.plan-wish .bar{margin:5px 0 3px}
.plan-more{justify-self:start;padding-left:0}
.plan-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid var(--border)}
.plan-row:last-child{border-bottom:0}
.plan-row .strong,.plan-row .meta{display:block}
.bar-fill.violet{background:linear-gradient(90deg,#8f7bff,#6a4fd6)}
.plan-links{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.plan-link{display:flex;flex-direction:column;align-items:center;gap:6px;padding:14px 4px;border-radius:20px;background:var(--surface);border:1px solid var(--border);box-shadow:var(--card-shadow);font-size:13px;font-weight:700}
.plan-link .plan-icon{width:44px;height:44px;border-radius:15px}
@media(max-width:760px){.plan-grid{grid-template-columns:minmax(0,1fr)}}
</style>
