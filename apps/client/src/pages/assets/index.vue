<script setup lang="ts">
import { t } from '../../domain/i18n'
import { computed, ref, watch } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import TrendChart from '../../components/TrendChart.vue'
import { kinds, moveDays, valuation } from '../../domain/finance'
import { debtSummary } from '../../domain/debts'
import { portfolioDailyReturn, portfolioSeries } from '../../domain/portfolio'
import { edit, formatMoney, ledger, masked, today } from '../../domain/store'
import { go } from '../../domain/navigation'
import { marketMessage, marketRefreshing, refreshMarketQuotes } from '../../domain/market-refresh'
onShow(() => { void refreshMarketQuotes() })
const filter=ref('全部'), query=ref(''), limit=ref(10), dayOffset=ref(-1), details=ref(false)
const range=ref(30), selected=ref(29), cumulative=ref(false), net=ref(false)
const infoOpen=ref(false), trendOpen=ref(false), trendKind=ref<'assets'|'income'>('assets')
watch(range, days=>{selected.value=days-1})
watch([filter,query],()=>{limit.value=10})
const date=computed(()=>moveDays(today.value,dayOffset.value))
const daily=computed(()=>portfolioDailyReturn(ledger.value,date.value,today.value))
const totals=computed(()=>debtSummary(ledger.value,today.value))
const assets=computed(()=>ledger.value.holdings.map(asset=>({asset,info:valuation(asset,today.value),daily:daily.value.rows.find(row=>row.holding.id===asset.id)})))
const active=computed(()=>assets.value.filter(row=>row.asset.status!=='matured'))
const visible=computed(()=>assets.value.filter(row=>
 (filter.value==='已结清'?row.asset.status==='matured':row.asset.status!=='matured'&&(filter.value==='全部'||kinds[row.asset.type]===filter.value))
 &&(!query.value.trim()||[row.asset.name,row.asset.institution,t(row.asset.name),t(row.asset.institution)].join(' ').toLowerCase().includes(query.value.trim().toLowerCase()))))
const series=computed(()=>portfolioSeries(ledger.value,today.value,range.value))
const point=computed(()=>series.value[selected.value])
const assetPoints=computed(()=>series.value.map(p=>({date:p.date,value:net.value?p.netWorth:p.assets})))
const incomePoints=computed(()=>{let sum=0;return series.value.map(p=>{if(p.income!==null)sum+=p.income;return{date:p.date,value:p.income===null?null:cumulative.value?sum:p.income}})})
const alerts=computed(()=>active.value.filter(row=>row.info.alert).sort((a,b)=>a.asset.end.localeCompare(b.asset.end)))
function togglePrivacy(){edit(data=>{data.preferences.privacyMode=!masked.value})}
// Only kinds you hold, so the filter fits in one row.
const kindOptions=computed(()=>['全部',...Object.values(kinds).filter(label=>active.value.some(row=>kinds[row.asset.type]===label)),...(assets.value.some(row=>row.asset.status==='matured')?['已结清']:[])])
const signed=(cents:number)=>(cents>0?'+':cents<0?'−':'')+formatMoney(Math.abs(cents))
const trendSummary=computed(()=>{
  const known=series.value.filter(p=>p.assets!==null)
  if(known.length<2||masked.value)return t('近{days}天', { days: range.value })
  return t('近 {days} 天 · 总资产 {delta}', { days: range.value, delta: signed((known.at(-1)!.assets??0)-(known[0].assets??0)) })
})
function holdingMeta(row:typeof assets.value[number]){
  const parts=[t(row.asset.institution)||t('未填写机构'),t(kinds[row.asset.type])]
  if(row.asset.quote?.date)parts.push(t('行情 {date}', { date: row.asset.quote.date.slice(5) }))
  else if(row.info.floating&&row.asset.priceDate)parts.push(t('估值 {date}', { date: row.asset.priceDate.slice(5) }))
  return parts.join(' · ')
}
function holdingReturn(row:typeof assets.value[number]){
  const cents=row.daily?.cents
  if(cents==null)return row.daily?.status==='missing'||!row.daily?t('待更新'):t('待补资料')
  const day=dayOffset.value?t('昨日'):t('今日')
  return row.daily?.status==='estimated'?t('{day}约 {amount}', { day, amount: signed(cents) }):t('{day} {amount}', { day, amount: signed(cents) })
}
</script>
<template>
<PageShell :title="t('存款与投资')" active="assets" section="assets">
  <template #action><button class="primary" @click="go('holding-edit')"><AppIcon src="/static/ui/plus.svg"/>{{t('添加资产')}}</button></template><template #more><button class="secondary" @click="togglePrivacy">{{masked?t('显示金额'):t('隐藏金额')}}</button></template>
  <view class="panel portfolio-total">
    <view class="line"><text class="meta">{{t('总资产')}}</text><view class="line portfolio-count"><text class="meta">{{t('{length} 项存款与投资', { length: active.length })}}</text><button class="icon-button portfolio-info" :aria-label="t('口径说明')" :aria-expanded="infoOpen" @click="infoOpen=!infoOpen"><AppIcon src="/static/ui/info.svg"/></button></view></view>
    <text class="amount">{{formatMoney(totals.assets)}}</text>
    <view class="portfolio-breakdown"><view><text class="meta">{{t('存款与投资')}}</text><text class="strong num">{{formatMoney(totals.holdingAssets)}}</text></view><view><text class="meta">{{t('日常资金账户')}}</text><text class="strong num">{{formatMoney(totals.accountAssets)}}</text></view><view><text class="meta">{{t('净资产 · 扣除负债')}}</text><text class="strong num">{{formatMoney(totals.netWorth)}}</text></view></view>
    <text v-if="infoOpen" class="meta portfolio-note">{{t('按记录余额与市值合计；估算利息不额外加入总额。同一笔钱只记一处。')}}</text>
    <!-- One line for the day's returns; tap it for each holding's figure. -->
    <view class="line portfolio-income">
      <button class="income-link" :aria-expanded="details" @click="details=!details"><text class="meta">{{t('{0}收益', { '0': (dayOffset?t('昨日'):t('今日')) })}}</text><text class="strong num" :class="daily.cents<0?'negative':'positive'">{{daily.known?formatMoney(daily.cents):t('待更新')}}</text><text class="meta income-count">{{t('已更新 {known} / {total} 项', { known: daily.known, total: daily.total })}}</text><AppIcon class="inline-chevron" :src="details?'/static/ui/chevron-up.svg':'/static/ui/chevron-down.svg'"/></button>
    </view>
    <view v-if="details" class="return-list">
      <view class="seg"><button class="chip" :class="{on:dayOffset===-1}" @click="dayOffset=-1">{{t('昨日')}}</button><button class="chip" :class="{on:dayOffset===0}" @click="dayOffset=0">{{t('今日')}}</button></view>
      <text class="meta">{{date}} · {{daily.complete?t('已更新全部资产'):t('已知收益小计')}}<template v-if="daily.known">{{' '+t('· 含估算 {0}', { '0': (formatMoney(daily.estimated)) })}}</template> · {{t('缺失数据不填零')}}</text>
      <button v-for="row in daily.rows" :key="row.holding.id" class="return-row" @click="go('holding',{id:row.holding.id})"><view class="grow"><text class="strong">{{t(row.holding.name)}}</text><text class="meta">{{row.note}}</text></view><text class="status-pill">{{row.status==='published'?t('已记录'):row.status==='estimated'?t('估算'):t('待更新')}}</text><text class="strong num">{{row.cents===null?'—':formatMoney(row.cents)}}</text></button>
      <text v-if="!daily.total" class="meta">{{t('添加资产后，可在详情中记录每日收益。')}}</text>
    </view>
  </view>
  <view v-if="series.some(point=>point.assets!==null||point.income!==null)" class="panel portfolio-history">
    <!-- Folded to one line by default; open shows one chart at a time. -->
    <button class="trend-toggle" :aria-expanded="trendOpen" @click="trendOpen=!trendOpen"><text class="strong">{{t('变化趋势')}}</text><text class="meta">{{trendSummary}}</text><AppIcon class="inline-chevron" :src="trendOpen?'/static/ui/chevron-up.svg':'/static/ui/chevron-down.svg'"/></button>
    <template v-if="trendOpen">
      <view class="line chart-heading"><view class="seg"><button class="chip" :class="{on:trendKind==='assets'}" @click="trendKind='assets'">{{t('资产变化')}}</button><button class="chip" :class="{on:trendKind==='income'}" @click="trendKind='income'">{{t('收益变化')}}</button></view><view class="seg"><button v-for="days in [7,30,90]" :key="days" class="chip" :class="{on:range===days}" @click="range=days">{{t('近{days}天', { days: days })}}</button></view></view>
      <view v-if="masked" class="empty">{{t('金额已隐藏，曲线同步隐藏')}}</view>
      <template v-else>
        <template v-if="trendKind==='assets'"><view class="seg chart-option"><button class="chip" :class="{on:!net}" @click="net=false">{{t('总资产')}}</button><button class="chip" :class="{on:net}" @click="net=true">{{t('净资产')}}</button></view><TrendChart :points="assetPoints" :selected="selected" :label="t('资产记录变化，缺少记录的日期留空')"/><text class="meta">{{t('仅显示已保存的当日记录；补录流水会修正账户金额。')}}</text></template>
        <template v-else><view class="seg chart-option"><button class="chip" :class="{on:!cumulative}" @click="cumulative=false">{{t('每日')}}</button><button class="chip" :class="{on:cumulative}" @click="cumulative=true">{{t('已知累计')}}</button></view><TrendChart :points="incomePoints" :selected="selected" color="#287b6b" :label="t('收益变化，包含估算和部分更新数据')"/><text class="meta">{{t('不含本金转入转出；部分更新仅统计已知值。')}}</text></template>
        <slider :value="selected" :min="0" :max="range-1" :step="1" activeColor="#44699b" :aria-label="t('选择查看日期')" @changing="selected=$event.detail.value" @change="selected=$event.detail.value"/>
        <view class="history-detail"><text class="strong">{{point?.date}}</text><text>{{t('总资产 {0}', { '0': (point?.assets===null?t('无记录'):formatMoney(point?.assets??0)) })}}</text><text>{{t('收益 {0} · {known} / {total} 项', { '0': (point?.income===null?t('待更新'):formatMoney(point?.income??0)), known: point?.known, total: point?.total })}}</text></view>
      </template>
    </template>
  </view>
  <view v-if="alerts.length" class="notice line"><view class="grow"><text class="strong">{{t('{length} 项存款或投资临近到期', { length: alerts.length })}}</text><text class="meta">{{t(alerts[0].asset.name)}} · {{alerts[0].asset.end}}</text></view><button class="text-btn" @click="go('payments')">{{t('查看到期')}}</button></view>
  <view class="panel holdings-panel">
    <view class="section-title holdings-heading"><text>{{t('存款与投资')}}</text><input v-model="query" class="holding-search" :aria-label="t('搜索资产')" :placeholder="t('搜索名称或机构')"/></view>
    <view v-if="active.some(row=>row.asset.quote)" class="line portfolio-market"><text class="meta" role="status">{{marketMessage||t('行情显示来源公布的日期；未更新时保留原金额。')}}</text><button class="secondary compact-btn" :disabled="marketRefreshing" @click="refreshMarketQuotes(true)">{{marketRefreshing?t('更新中…'):t('更新行情')}}</button></view>
    <view class="portfolio-filter-scroll"><view class="seg portfolio-filter"><button v-for="kind in kindOptions" :key="kind" class="chip" :class="{on:filter===kind}" @click="filter=kind">{{t(String(kind))}}</button></view></view>
    <button v-for="row in visible.slice(0,limit)" :key="row.asset.id" class="row holding-row" @click="go('holding',{id:row.asset.id})">
      <view class="grow stack"><text class="name holding-name">{{t(row.asset.name)}}</text><text class="meta">{{holdingMeta(row)}}</text></view>
      <view class="stack holding-side"><text class="strong num">{{formatMoney(row.info.value)}}</text><text class="meta" :class="{positive:(row.daily?.cents??0)>0,negative:(row.daily?.cents??0)<0}">{{holdingReturn(row)}}</text></view>
    </button>
    <view v-if="visible.length>limit" class="toolbar"><button class="secondary" @click="limit+=20">{{t('继续查看 {0} 项', { '0': (visible.length-limit) })}}</button></view>
    <view v-if="!visible.length" class="empty"><text class="h2">{{query||filter!=='全部'?t('没有匹配的资产'):t('从第一项资产开始')}}</text><text class="meta">{{t('活期、定期、理财、基金，都可以先记录金额。')}}</text><button class="primary" @click="go('holding-edit')">{{t('添加资产')}}</button></view>
  </view>
</PageShell>
</template>
<style>
.portfolio-total{display:grid;gap:4px;margin-bottom:12px}
.portfolio-count{gap:2px}.portfolio-info{color:var(--text-faint)}.portfolio-info .app-icon{width:18px;height:18px}
.portfolio-total .amount{overflow-wrap:anywhere;margin:0 0 6px}
.portfolio-breakdown{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.portfolio-breakdown>view{min-width:0}.portfolio-breakdown text{display:block}.portfolio-breakdown .meta{font-size:12px;line-height:1.35}.portfolio-breakdown>view{display:flex;flex-direction:column;justify-content:flex-end}.portfolio-breakdown .strong{font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.portfolio-note{display:block;margin-top:6px}
.portfolio-income{margin-top:10px;padding-top:8px;border-top:1px solid var(--border);gap:8px}
.income-link{display:flex;align-items:baseline;gap:8px;flex:1;min-width:0;min-height:44px;text-align:left}.income-link .strong{font-size:16px;flex:none}.income-link .meta{flex:none}.income-link .income-count{flex:0 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.income-link .inline-chevron{align-self:center;flex:none}
.return-list>.seg{width:fit-content;margin:4px 0}
.return-list{display:grid;gap:0;margin-top:4px}
.return-row{display:flex;align-items:center;text-align:left;gap:12px;min-height:52px;padding:8px 0;border-bottom:1px solid var(--border);width:100%}.return-row:last-child{border-bottom:0}.return-row text{display:block}.return-row>.num{min-width:85px;text-align:right}
.status-pill{font-size:12px;color:var(--text-muted);background:var(--surface-soft);border-radius:6px;padding:2px 6px;flex:none}
.portfolio-history{margin-bottom:12px;padding-top:6px;padding-bottom:6px}
.trend-toggle{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;text-align:left}.trend-toggle .meta{flex:1;min-width:0;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chart-heading{flex-wrap:wrap;gap:8px;margin:4px 0 8px}.chart-option{margin:0 0 6px}
.history-detail{display:flex;gap:8px 20px;flex-wrap:wrap;padding:10px 12px;margin-bottom:10px;background:var(--surface-soft);border-radius:10px;font-size:13px}
.holdings-panel{padding-top:12px;padding-bottom:6px}
.holdings-heading{flex-wrap:wrap;margin-bottom:8px}.holding-search{flex:1;max-width:240px;min-width:120px;height:40px;padding:0 12px;border-radius:10px;background:var(--surface-soft);font-size:14px}
.portfolio-market{justify-content:space-between;gap:8px;margin:0 0 8px;padding:6px 10px;border-radius:12px;background:var(--surface-soft)}.portfolio-market .meta{flex:1;min-width:0}
.portfolio-filter-scroll{width:100%;overflow-x:auto;scrollbar-width:none;margin-bottom:4px}.portfolio-filter-scroll::-webkit-scrollbar{display:none}.portfolio-filter{flex-wrap:nowrap;display:inline-flex}.portfolio-filter .chip{flex:none}
.holding-row{gap:12px;align-items:center}.holding-name{display:block;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.holding-row .meta{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.holding-side{flex:none;max-width:48%;text-align:right}.holding-side .strong{font-size:16px}
@media(max-width:600px){.portfolio-breakdown{gap:8px}.portfolio-breakdown .strong{font-size:14px}.holding-search{max-width:none}}
</style>
