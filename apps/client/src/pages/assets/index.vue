<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import PageShell from '../../components/PageShell.vue'
import { kinds, valuation } from '../../domain/finance'
import { debtSummary } from '../../domain/debts'
import { formatMoney, ledger, today } from '../../domain/store'
import { go } from '../../domain/navigation'
import { onShow } from '@dcloudio/uni-app'
import { marketErrors, marketMessage, marketRefreshing, refreshMarketQuotes } from '../../domain/market-refresh'
onShow(() => { void refreshMarketQuotes() })

const filter = ref('全部'), visibleLimit = ref(10)
const dMoney = (cents: number) => formatMoney(cents)
const hasFundingAccount = computed(() => (ledger.value.accounts ?? []).some(a => !a.archived && a.kind !== 'credit'))
watch(filter, () => { visibleLimit.value = 10 })
const assets = computed(() => ledger.value.holdings.map(asset => ({ asset, info: valuation(asset, today.value) })))
const debts = computed(() => debtSummary(ledger.value, today.value))
const activeAssets = computed(() => assets.value.filter(row => row.asset.status !== 'matured'))
const maturedAssets = computed(() => assets.value.filter(row => row.asset.status === 'matured'))
const alerts = computed(() => activeAssets.value.filter(row => row.info.alert).sort((left, right) => left.asset.end.localeCompare(right.asset.end)))
const filterTabs = computed(() => [
  '全部', '存款', '理财与投资',
  ...(activeAssets.value.some(row => row.asset.type === 'other') ? ['其他资产'] : []),
  ...(alerts.value.length ? ['到期提醒'] : []),
  ...(maturedAssets.value.length ? ['已结清'] : []),
])
const visible = computed(() => {
  if (filter.value === '已结清') return maturedAssets.value
  return activeAssets.value.filter(row =>
    filter.value === '全部'
    || (filter.value === '到期提醒' && row.info.alert)
    || ((row.asset.type === 'other' ? '其他资产' : row.asset.type === 'term' || row.asset.type === 'demand' ? '存款' : '理财与投资') === filter.value),
  )
})
const stats = computed(() => activeAssets.value.reduce((out, { asset, info }) => {
  if (asset.start <= today.value) { out.value += info.value; out.pnl += info.pnl }
  if (info.reference) out.reference += info.daily
  else out.fixed += info.daily
  out.cash += asset.receipts.filter(r => r.date === today.value).reduce((sum, r) => sum + r.amount, 0)
  return out
}, { value: 0, fixed: 0, reference: 0, pnl: 0, cash: 0 }))
</script>
<template><PageShell title="我的资产" active="assets"><template #action><view class="choices"><button class="secondary" @click="go('accounts')">资金账户</button><button class="secondary" @click="go('debts')">还款计划{{debts.activeCount?' · '+debts.activeCount:''}}</button><button class="secondary" @click="go('earnings')">收益明细</button><button class="primary" @click="go('holding-edit')"><AppIcon class="button-icon" src="/static/ui/plus.svg"/>新增资产</button></view></template>
  <view class="panel assets-hero"><view class="assets-total" :class="{'long-value':dMoney(stats.value).length>12}"><view class="asset-summary-icon"><AppIcon src="/static/ui/assets.svg"/></view><view><text class="meta">持仓总额</text><text class="amount">{{dMoney(stats.value)}}</text><text class="meta">在持 {{activeAssets.length}} 项<template v-if="debts.accountAssets>0"> · 账户资金 {{dMoney(debts.accountAssets)}}</template><template v-if="debts.totalLiabilities>0||debts.accountAssets>0"> · 净资产 {{dMoney(debts.netWorth)}}</template></text></view><view class="assets-hero-links"><button class="text-btn" @click="go('accounts')">资金账户 <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button><button class="text-btn" @click="go('payments')">付息计划 <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button><button v-if="debts.totalRemaining>0" class="text-btn" @click="go('debts')">待还 {{dMoney(debts.totalRemaining)}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view></view>
    <view class="assets-metrics" :class="{'wide-values':[stats.fixed,stats.reference,stats.cash,stats.pnl].some(value=>dMoney(value).length>12)}"><view><text class="meta">今日固定收益估算</text><text class="value positive">{{dMoney(stats.fixed)}}</text></view><view><text class="meta">理财参考日收益</text><text class="value">{{dMoney(stats.reference)}}</text></view><view><text class="meta">今日已到账</text><text class="value positive">{{dMoney(stats.cash)}}</text></view><view><text class="meta">持仓浮动盈亏</text><text class="value" :class="stats.pnl<0?'negative':''">{{dMoney(stats.pnl)}}</text></view></view>
    <text v-if="hasFundingAccount && activeAssets.length" class="meta" style="display:block;margin-top:12px">总资产会合计这里的资产和资金账户余额。同一笔钱只记一处；买入资产时可选择资金来源，自动扣减对应账户。</text>
  </view>
  <view v-if="activeAssets.some(row=>row.asset.quote)" class="notice asset-market"><text class="meta" role="status">{{marketMessage||'已关联的产品可自动更新行情；参考收益不会自动记作收入。'}}</text><button class="secondary" :disabled="marketRefreshing" @click="refreshMarketQuotes(true)">{{marketRefreshing?'更新中…':'更新行情'}}</button></view>
  <view v-if="alerts.length" class="notice asset-alerts"><view class="line"><text class="strong">到期提醒</text><button class="text-btn" @click="filter='到期提醒'">{{alerts.length}} 项 · 查看全部</button></view><button v-for="row in alerts.slice(0,1)" :key="row.asset.id" class="row" @click="go('holding',{id:row.asset.id})"><text>{{row.asset.name}}</text><text>{{row.asset.end}} {{row.info.daysLeft===0?'今天到期':row.info.daysLeft!<0?'已到期':'到期'}} ›</text></button></view>
  <view class="toolbar asset-filter"><view class="seg"><button v-for="kind in filterTabs" :key="kind" class="chip" :class="{on:filter===kind}" @click="filter=kind">{{kind}}</button></view><text class="meta">{{visible.length}} 项资产</text></view>
  <view class="asset-grid">
    <view v-for="row in visible.slice(0,visibleLimit)" :key="row.asset.id" class="asset-tile">
      <button class="asset-card" :class="{'long-value':dMoney(row.info.value).length>12}" @click="go('holding',{id:row.asset.id})">
        <view class="asset-card-head"><view class="holding-icon" :class="{investment:row.info.floating}"><AppIcon :src="'/static/ui/'+(row.info.floating?'chart':'assets')+'.svg'"/></view><view class="grow"><text class="name" :title="row.asset.name">{{row.asset.name}}</text><text class="meta">{{row.asset.institution}}</text></view><text class="asset-tag">{{row.asset.status==='matured'?'已结清':row.asset.cashManagement?'现金类':kinds[row.asset.type]}}</text></view>
        <view class="asset-card-value"><text class="meta">{{row.asset.status==='matured'?'原记录本金 / 金额':row.asset.type==='other'||row.info.reference?'当前记录金额':row.info.floating?'持仓市值':'本金 / 余额'}}</text><text class="value">{{dMoney(row.asset.status==='matured'?row.asset.principal:row.info.value)}}</text></view>
        <view class="asset-card-foot"><view v-if="row.asset.type==='other'"><text class="meta">仅记录金额</text><text class="strong">未估算收益</text></view><view v-else><text class="meta">{{row.info.floating?'持仓浮盈':row.info.reference?'参考日收益':'日均利息'}}</text><text class="strong num" :class="row.info.floating&&row.info.pnl<0?'negative':'positive'">{{row.asset.rateUnknown?'待补充':dMoney(row.info.floating?row.info.pnl:row.info.daily)}}</text></view><view class="asset-card-date"><text class="meta">{{row.info.floating?'估值日期':row.asset.end?'到期日':'起始日'}}</text><text>{{row.info.floating?row.asset.priceDate:row.asset.end||row.asset.start}}</text></view></view>
      </button>
      <view class="asset-controls"><text class="meta">{{marketErrors[row.asset.id]?'行情更新失败，保留旧值':row.asset.quote?.date?'行情日期 '+row.asset.quote.date:row.asset.quote?'待更新行情':'手动记录'}}</text><button class="text-btn" :aria-label="'编辑'+row.asset.name" @click="go('holding-edit',{id:row.asset.id})">编辑资产</button></view>
    </view>
  </view>
  <view v-if="visible.length>visibleLimit" class="toolbar"><button class="secondary" @click="visibleLimit+=10">继续展开剩余 {{visible.length-visibleLimit}} 项资产</button></view>
  <view v-if="!visible.length" class="panel empty asset-empty"><view class="asset-summary-icon"><AppIcon src="/static/ui/assets.svg"/></view><text class="h2">还没有{{filter==='全部'?'资产':filter}}记录</text><text class="meta">记录实际持有的存款和投资，收益慢慢积累。</text><button class="primary" @click="go('holding-edit')"><AppIcon class="button-icon" src="/static/ui/plus.svg"/>添加第一项资产</button></view>
</PageShell></template>
<style>
.asset-tile{min-width:0;border:1px solid var(--border);border-radius:19px;background:var(--surface);overflow:hidden}.asset-tile .asset-card{width:100%;border:0;border-radius:0}.asset-controls{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:0 16px 8px}.asset-controls .meta{font-size:11px}.asset-controls .text-btn{color:var(--accent-strong);min-height:44px;flex:none}.asset-market{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.assets-hero{padding:28px 30px}.assets-total{display:flex;gap:20px;align-items:center}.assets-hero-links{display:flex;flex-direction:column;align-items:flex-end;gap:2px}.asset-summary-icon{display:grid;place-items:center;width:60px;height:60px;background:var(--accent-soft);border-radius:18px;flex:none}.asset-summary-icon image,.asset-summary-icon .app-icon{width:29px;height:29px;opacity:.8}.assets-total>view:nth-child(2){flex:1;min-width:0}.assets-total .amount{margin:4px 0;font-size:40px}.assets-total .meta{font-size:11px}.assets-hero-links .text-btn{font-size:12px;min-height:32px}.assets-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px;margin-top:27px;padding-top:24px;border-top:1px solid var(--border)}.assets-metrics .value{display:block;font-size:22px;font-weight:600;margin-top:4px;overflow-wrap:anywhere}.assets-metrics .meta{font-size:11px}.asset-filter{justify-content:space-between;margin:27px 0 18px}.asset-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.asset-card{display:block;text-align:left;background:var(--surface);border:1px solid var(--border);border-radius:19px;padding:24px;min-width:0}.asset-card-head{display:flex;align-items:center;gap:13px}.holding-icon{display:grid;place-items:center;background:var(--accent-soft);width:43px;height:43px;border-radius:13px;flex:none}.holding-icon.investment{background:var(--blue-soft)}.holding-icon image,.holding-icon .app-icon{width:22px;height:22px;opacity:.8}.asset-card .name{display:block;font-size:15px;font-weight:600;overflow-wrap:anywhere}.asset-card .meta{font-size:11px}.asset-tag{border:1px solid var(--border);border-radius:6px;padding:3px 7px;color:var(--text-muted);font-size:10px;flex:none}.asset-card-value{margin:24px 0 18px}.asset-card-value>.value{font-size:30px;font-weight:600;letter-spacing:-.6px;display:block;overflow-wrap:anywhere}.asset-card-foot{display:flex;justify-content:space-between;gap:14px;align-items:center;border-top:1px solid var(--border);padding-top:15px}.asset-card-foot .strong{font-size:17px}.asset-card-date{text-align:right;font-size:12px;color:var(--text-muted)}.asset-card-foot text{display:block}.asset-alerts .row{font-size:12px;min-height:43px;padding:8px 0}.asset-empty{display:flex;align-items:center;flex-direction:column;gap:14px;padding:45px 20px}.asset-empty .primary{margin-top:10px}
@media(max-width:600px){.assets-hero{padding:20px}.assets-total{gap:13px;align-items:flex-start;flex-wrap:wrap}.asset-summary-icon{width:43px;height:43px;border-radius:13px}.asset-summary-icon image,.asset-summary-icon .app-icon{width:23px;height:23px}.assets-total .amount{font-size:33px;letter-spacing:-1px}.assets-hero-links{flex-direction:row;margin-left:auto;gap:8px}.assets-metrics{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px;padding-top:14px}.assets-metrics .value{font-size:19px}.asset-grid{grid-template-columns:minmax(0,1fr);gap:12px}.asset-card{display:grid;grid-template-columns:1fr auto;gap:10px 14px;padding:16px}.asset-card-head{grid-column:1/-1}.asset-card-value{margin:0;align-self:center;min-width:0}.asset-card-value>.value{font-size:25px}.asset-card-foot{border:0;padding:0;display:block;text-align:right;min-width:0}.asset-card-date{display:none}.asset-card-foot .strong{font-size:16px}.asset-card .holding-icon{width:34px;height:34px}.asset-card .holding-icon image,.asset-card .holding-icon .app-icon{width:19px;height:19px}.asset-filter{margin-top:22px}.asset-filter>.meta{font-size:10px}.asset-filter .chip{font-size:12px}.asset-tag{font-size:9px}.asset-alerts .row{flex-wrap:wrap;gap:3px}}
@media(max-width:375px){.asset-filter{gap:5px}.asset-filter .chip{padding-inline:8px;font-size:11px}.asset-card{padding:19px 16px}.asset-card-head{gap:9px}.asset-card .name{font-size:14px}.asset-tag{max-width:66px;text-align:center}.assets-total .amount{font-size:29px}}
.asset-card-head .meta{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.asset-card .name{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.asset-alerts .row>text:first-child{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.assets-total.long-value .amount{font-size:clamp(20px,3.5vw,34px)}.asset-card.long-value .asset-card-value>.value{font-size:22px;white-space:nowrap}@media(max-width:600px){.assets-total.long-value .asset-summary-icon{display:none}.assets-total.long-value>.assets-hero-links{flex-basis:100%;justify-content:flex-end}.assets-total.long-value .amount{font-size:clamp(20px,5.3vw,30px)}.assets-metrics.wide-values{grid-template-columns:minmax(0,1fr)}.assets-metrics.wide-values>view{display:flex;justify-content:space-between;align-items:baseline;gap:10px;min-width:0}.assets-metrics.wide-values .value{font-size:16px;margin:0;white-space:nowrap}.asset-card.long-value{grid-template-columns:minmax(0,1fr)}.asset-card.long-value .asset-card-value{grid-column:1/-1}.asset-card.long-value .asset-card-foot{text-align:left}.asset-card.long-value .asset-card-foot>view:first-child{display:flex;justify-content:space-between;gap:12px}.asset-card.long-value .asset-card-value>.value{font-size:22px}.asset-card.long-value .asset-card-head{grid-column:1}}
</style>
