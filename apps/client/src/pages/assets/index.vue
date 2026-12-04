<script setup lang="ts">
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
watch(range, days=>{selected.value=days-1})
watch([filter,query],()=>{limit.value=10})
const date=computed(()=>moveDays(today.value,dayOffset.value))
const daily=computed(()=>portfolioDailyReturn(ledger.value,date.value,today.value))
const totals=computed(()=>debtSummary(ledger.value,today.value))
const assets=computed(()=>ledger.value.holdings.map(asset=>({asset,info:valuation(asset,today.value),daily:daily.value.rows.find(row=>row.holding.id===asset.id)})))
const active=computed(()=>assets.value.filter(row=>row.asset.status!=='matured'))
const visible=computed(()=>assets.value.filter(row=>
 (filter.value==='已结清'?row.asset.status==='matured':row.asset.status!=='matured'&&(filter.value==='全部'||kinds[row.asset.type]===filter.value))
 &&(!query.value.trim()||(row.asset.name+row.asset.institution).includes(query.value.trim()))))
const series=computed(()=>portfolioSeries(ledger.value,today.value,range.value))
const point=computed(()=>series.value[selected.value])
const assetPoints=computed(()=>series.value.map(p=>({date:p.date,value:net.value?p.netWorth:p.assets})))
const incomePoints=computed(()=>{let sum=0;return series.value.map(p=>{if(p.income!==null)sum+=p.income;return{date:p.date,value:p.income===null?null:cumulative.value?sum:p.income}})})
const alerts=computed(()=>active.value.filter(row=>row.info.alert).sort((a,b)=>a.asset.end.localeCompare(b.asset.end)))
function togglePrivacy(){edit(data=>{data.preferences.privacyMode=!masked.value})}
</script>
<template>
<PageShell title="资产与收益" active="assets">
  <template #action><button class="secondary" @click="togglePrivacy">{{masked?'显示金额':'隐藏金额'}}</button><button class="primary" @click="go('holding-edit')"><AppIcon src="/static/ui/plus.svg"/>添加资产</button></template>
  <view class="portfolio-summary">
    <view class="panel portfolio-total">
      <view class="line"><text class="meta">总资产</text><text class="meta">{{active.length}} 项存款与投资</text></view>
      <text class="amount">{{formatMoney(totals.assets)}}</text>
      <view class="portfolio-breakdown"><view><text class="meta">存款与投资</text><text class="strong num">{{formatMoney(totals.holdingAssets)}}</text></view><view><text class="meta">日常资金账户</text><text class="strong num">{{formatMoney(totals.accountAssets)}}</text></view><view><text class="meta">净资产 · 扣除负债</text><text class="strong num">{{formatMoney(totals.netWorth)}}</text></view></view>
      <text class="meta portfolio-note">按记录余额与市值合计；估算利息不额外加入总额。同一笔钱只记一处。</text>
    </view>
    <view class="panel portfolio-income">
      <view class="line"><text class="strong">综合收益</text><view class="seg"><button class="chip" :class="{on:dayOffset===-1}" @click="dayOffset=-1">昨日</button><button class="chip" :class="{on:dayOffset===0}" @click="dayOffset=0">今日</button></view></view>
      <text class="meta">{{date}} · {{daily.complete?'已更新全部资产':'已知收益小计'}}</text>
      <text class="amount" :class="daily.cents<0?'negative':'positive'">{{daily.known?formatMoney(daily.cents):'待更新'}}</text>
      <text class="meta">已更新 {{daily.known}} / {{daily.total}} 项<template v-if="daily.known"> · 含估算 {{formatMoney(daily.estimated)}}</template></text>
      <button class="text-btn" :aria-expanded="details" @click="details=!details">{{details?'收起逐笔收益':'查看逐笔收益与日期'}}</button>
    </view>
  </view>
  <view v-if="details" class="panel return-list">
    <view class="section-title"><text>{{date}} 的收益</text><text class="meta">缺失数据不填零</text></view>
    <button v-for="row in daily.rows" :key="row.holding.id" class="return-row" @click="go('holding',{id:row.holding.id})"><view class="grow"><text class="strong">{{row.holding.name}}</text><text class="meta">{{row.note}}</text></view><text class="status-pill">{{row.status==='published'?'已记录':row.status==='estimated'?'估算':'待更新'}}</text><text class="strong num">{{row.cents===null?'—':formatMoney(row.cents)}}</text></button>
    <text v-if="!daily.total" class="meta">添加资产后，可在详情中记录每日收益。</text>
  </view>
  <view v-if="series.some(point=>point.assets!==null||point.income!==null)" class="portfolio-history panel">
    <view class="section-title"><text>变化趋势</text><view class="seg"><button v-for="days in [7,30,90]" :key="days" class="chip" :class="{on:range===days}" @click="range=days">近{{days}}天</button></view></view>
    <view v-if="masked" class="empty">金额已隐藏，曲线同步隐藏</view>
    <template v-else>
      <view class="portfolio-charts">
        <view><view class="line chart-heading"><text class="strong">资产变化</text><view class="seg"><button class="chip" :class="{on:!net}" @click="net=false">总资产</button><button class="chip" :class="{on:net}" @click="net=true">净资产</button></view></view><TrendChart :points="assetPoints" :selected="selected" label="资产记录变化，缺少记录的日期留空"/><text class="meta">仅显示已保存的当日记录；补录流水会修正账户金额。</text></view>
        <view><view class="line chart-heading"><text class="strong">收益变化</text><view class="seg"><button class="chip" :class="{on:!cumulative}" @click="cumulative=false">每日</button><button class="chip" :class="{on:cumulative}" @click="cumulative=true">已知累计</button></view></view><TrendChart :points="incomePoints" :selected="selected" color="#287b6b" label="收益变化，包含估算和部分更新数据"/><text class="meta">不含本金转入转出；部分更新仅统计已知值。</text></view>
      </view>
      <slider :value="selected" :min="0" :max="range-1" :step="1" activeColor="#44699b" aria-label="选择查看日期" @changing="selected=$event.detail.value" @change="selected=$event.detail.value"/>
      <view class="history-detail"><text class="strong">{{point?.date}}</text><text>总资产 {{point?.assets===null?'无记录':formatMoney(point?.assets??0)}}</text><text>收益 {{point?.income===null?'待更新':formatMoney(point?.income??0)}} · {{point?.known}} / {{point?.total}} 项</text></view>
    </template>
  </view>
  <view v-if="active.some(row=>row.asset.quote)" class="notice portfolio-market"><text class="meta" role="status">{{marketMessage||'行情显示来源公布的日期；未更新时保留原金额。'}}</text><button class="secondary" :disabled="marketRefreshing" @click="refreshMarketQuotes(true)">{{marketRefreshing?'更新中…':'更新行情'}}</button></view>
  <view v-if="alerts.length" class="notice line"><view class="grow"><text class="strong">{{alerts.length}} 项存款或投资临近到期</text><text class="meta">{{alerts[0].asset.name}} · {{alerts[0].asset.end}}</text></view><button class="text-btn" @click="go('payments')">查看到期</button></view>
  <view class="section-title holdings-heading"><text>存款与投资</text><input v-model="query" class="holding-search" aria-label="搜索资产" placeholder="搜索名称或机构"/></view>
  <view class="seg portfolio-filter"><button v-for="kind in ['全部',...Object.values(kinds),'已结清']" :key="kind" class="chip" :class="{on:filter===kind}" @click="filter=kind">{{kind}}</button></view>
  <view class="portfolio-holdings">
    <button v-for="row in visible.slice(0,limit)" :key="row.asset.id" class="panel portfolio-holding" @click="go('holding',{id:row.asset.id})">
      <view class="line"><view class="grow"><text class="strong holding-name">{{row.asset.name}}</text><text class="meta">{{row.asset.institution||'未填写机构'}} · {{kinds[row.asset.type]}}</text></view><AppIcon src="/static/ui/chevron-right.svg"/></view>
      <text class="value">{{formatMoney(row.info.value)}}</text>
      <view class="holding-return"><text class="meta">{{dayOffset?'昨日':'今日'}}收益</text><text class="num">{{row.daily?.cents==null?'待更新':formatMoney(row.daily.cents)}}</text><text class="status-pill">{{row.daily?.status==='estimated'?'估算':row.daily?.status==='published'?'已记录':'待补资料'}}</text></view>
      <text class="meta">{{row.asset.quote?.date?'行情日期 '+row.asset.quote.date:row.info.floating?'估值日期 '+row.asset.priceDate:'记录日期 '+(row.asset.amountDate||row.asset.history?.at(-1)?.date||row.asset.start)}}</text>
    </button>
  </view>
  <view v-if="visible.length>limit" class="toolbar"><button class="secondary" @click="limit+=10">继续查看 {{visible.length-limit}} 项</button></view>
  <view v-if="!visible.length" class="panel empty"><text class="h2">{{query||filter!=='全部'?'没有匹配的资产':'从第一项资产开始'}}</text><text class="meta">活期、定期、理财、基金，都可以先记录金额。</text><button class="primary" @click="go('holding-edit')">添加资产</button></view>
</PageShell>
</template>
<style>
.portfolio-summary{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);gap:18px;margin-bottom:18px}.portfolio-total,.portfolio-income{min-width:0;padding:24px}.portfolio-total .amount{font-size:clamp(28px,3vw,42px);overflow-wrap:anywhere;margin:10px 0 20px}.portfolio-income .amount{font-size:34px;margin:8px 0}.portfolio-income>.meta,.portfolio-income>.amount{display:block}.portfolio-breakdown{display:flex;flex-wrap:wrap;gap:16px 28px}.portfolio-breakdown text{display:block}.portfolio-note{display:block;margin-top:18px;font-size:12px}.portfolio-history,.return-list{margin-bottom:18px}.portfolio-charts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px}.chart-heading{margin-bottom:10px;flex-wrap:wrap}.chart-heading .chip{font-size:12px;min-height:34px}.portfolio-charts>view{min-width:0}.history-detail{display:flex;gap:12px 24px;flex-wrap:wrap;padding:12px;background:var(--surface-soft);border-radius:10px;font-size:12px}.return-row{display:flex;align-items:center;text-align:left;gap:12px;padding:12px 0;border-bottom:1px solid var(--border);width:100%}.return-row text{display:block}.return-row>.num{min-width:85px;text-align:right}.status-pill{font-size:11px;color:var(--text-muted);background:var(--surface-soft);border-radius:5px;padding:3px 6px;flex:none}.portfolio-market{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}.portfolio-filter{flex-wrap:wrap;margin:0 0 16px}.holdings-heading{margin-top:24px;flex-wrap:wrap}.holding-search{max-width:240px}.portfolio-holdings{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:14px}.portfolio-holding{text-align:left;padding:20px;display:grid;gap:12px;min-width:0}.portfolio-holding .value{font-size:28px;font-weight:650}.holding-name{display:block;overflow-wrap:anywhere}.holding-return{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.holding-return>.num{margin-left:auto}.portfolio-holding>.meta{font-size:11px}
@container(max-width:780px){.portfolio-summary,.portfolio-charts{grid-template-columns:minmax(0,1fr)}.portfolio-total,.portfolio-income{padding:20px}.portfolio-charts{gap:24px}.portfolio-total .amount{font-size:34px}.portfolio-holdings{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){.portfolio-summary,.portfolio-charts{grid-template-columns:minmax(0,1fr)}.portfolio-summary{gap:12px}.portfolio-breakdown{gap:12px 22px}.portfolio-breakdown .strong{font-size:14px}.portfolio-total,.portfolio-income{padding:18px}.portfolio-history{padding:16px}.portfolio-history>.section-title{flex-wrap:wrap}.return-row{flex-wrap:wrap}.return-row .grow{flex-basis:45%}}
</style>
