<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import ListPager from '../../components/ListPager.vue'
import PageShell from '../../components/PageShell.vue'
import MonthSelector from '../../components/MonthSelector.vue'
import { day, money } from '../../domain/finance'
import { cashflow, categoryTotals, monthTrend, selectTransactions } from '../../domain/bookkeeping'
import { ledger, today } from '../../domain/store'
import { go } from '../../domain/navigation'

const palette = ['#168370', '#d98a4e', '#4c7fb8', '#c86659', '#876eb8', '#7fa668']
const report = ref<'分类' | '趋势'>('分类'), categoryPage = ref(1), showTrendDetails = ref(true)
const month = ref(today.value.slice(0, 7)), direction = ref<'expense' | 'income'>('expense')

onLoad(options => {
  if (options?.month && Number.isFinite(day(options.month + '-01')) && options.month >= '1900-06' && options.month <= today.value.slice(0, 7)) month.value = options.month
})
const rows = computed(() => selectTransactions(ledger.value, month.value, { through: today.value }))
const totals = computed(() => cashflow(rows.value))
const categories = computed(() => categoryTotals(rows.value, direction.value))
const trend = computed(() => monthTrend(ledger.value, month.value, today.value))
watch([month, direction], () => { categoryPage.value = 1 })
const scale = computed(() => Math.max(1, ...trend.value.flatMap(row => [row.income, row.grossExpense])))

const donutStyle = computed(() => {
  if (!categories.value.length) return { background: 'var(--surface-soft)' }
  const top = categories.value.slice(0, 5)
  let angle = 0
  const stops: string[] = []
  top.forEach((item, index) => {
    const start = angle
    angle += Math.max(0.5, item.percent) * 3.6
    stops.push(`${palette[index % palette.length]} ${start.toFixed(1)}deg ${Math.min(360, angle).toFixed(1)}deg`)
  })
  if (angle < 360) stops.push(`${palette[5]} ${angle.toFixed(1)}deg 360deg`)
  return { background: `conic-gradient(${stops.join(', ')})` }
})

const previousComparison = computed(() => {
  const current = trend.value.at(-1), prev = trend.value.at(-2)
  if (!current || !prev || prev.expense <= 0) return ''
  const diff = current.expense - prev.expense
  if (diff === 0) return '与上月净支出持平'
  return `较上月净支出${diff > 0 ? '增加 ' : '减少 '}${money(Math.abs(diff))}`
})
</script>
<template><PageShell title="收支统计" active="statistics" parent="ledger"><template #action><button class="secondary" @click="go('ledger',{month})">查看流水</button></template>
  <MonthSelector v-model="month"/>
  <view class="panel report-summary"><view class="stats"><view class="stat"><text class="meta">已到账收入</text><text class="value positive">{{money(totals.income)}}</text></view><view class="stat"><text class="meta">净支出</text><text class="value">{{money(totals.expense)}}</text></view><view class="stat"><text class="meta">收支结余</text><text class="value" :class="totals.net<0?'negative':'positive'">{{money(totals.net)}}</text></view></view>
  <text class="meta report-note">净支出已扣除退款。结余按实际收支计算；预算预留、资产本金与浮动盈亏不计入。{{previousComparison ? ' · ' + previousComparison : ''}}</text></view>
  <view class="toolbar report-tabs"><view class="seg"><button v-for="tab in (['分类','趋势'] as const)" :key="tab" class="chip" :class="{on:report===tab}" :aria-pressed="report===tab" @click="report=tab">{{tab==='分类'?'分类分布':'月度趋势'}}</button></view></view>
  <view class="report-columns" :class="'active-'+report">
    <view class="panel report-col col-category"><view class="section-title"><text>分类分布</text><view class="seg"><button class="chip" :class="{on:direction==='expense'}" @click="direction='expense'">支出</button><button class="chip" :class="{on:direction==='income'}" @click="direction='income'">收入</button></view></view>
      <view v-if="categories.length" class="donut-wrap">
        <view class="donut-ring" :style="donutStyle">
          <view class="donut-hole">
            <text class="meta">{{direction==='expense'?'分类总额':'收入总额'}}</text>
            <text class="strong num">{{money(direction==='expense'?totals.grossExpense:totals.income)}}</text>
          </view>
        </view>
        <view class="donut-legend">
          <view v-for="(item,index) in categories.slice(0,5)" :key="item.name" class="legend-item">
            <view class="legend-swatch" :style="{background:palette[index%palette.length]}"/>
            <text class="grow">{{item.name}}</text>
            <text class="num">{{item.percent.toFixed(0)}}%</text>
          </view>
        </view>
      </view>
      <text v-if="direction==='expense'&&totals.refunds" class="meta">按支出原额分类；本月退款 {{money(totals.refunds)}} 单独冲减总支出。</text>
      <button v-for="(item,index) in categories.slice((categoryPage-1)*6,categoryPage*6)" :key="item.name" class="category-stat" @click="go('ledger',{month,filter:direction==='expense'?'支出':'收入',category:item.name})"><view class="line"><text class="name"><text class="cat-dot" :style="{background:palette[((categoryPage-1)*6+index)%palette.length]}"/>{{item.name}}</text><text class="strong num">{{money(item.cents)}}</text><AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></view><view class="bar"><view class="bar-fill" :style="{width:item.percent+'%',background:palette[((categoryPage-1)*6+index)%palette.length]}"/></view><view class="line"><text class="meta">{{item.count}} 笔</text><text class="meta">{{item.percent.toFixed(1)}}%</text></view></button>
      <ListPager v-model="categoryPage" :total="categories.length" :size="6"/><view v-if="!categories.length" class="empty">这个月还没有{{direction==='expense'?'支出':'收入'}}记录</view>
    </view>
    <view class="panel report-col col-trend"><view class="section-title"><text>近六个月对比</text><text class="meta">点击月份切换</text></view>
      <view class="trend-chart" role="group" aria-label="近六个月收入与支出对比">
        <button v-for="row in trend" :key="row.month" class="trend-column" :class="{current:row.month===month}" :aria-pressed="row.month===month" @click="month=row.month">
          <view class="trend-bars"><view class="trend-bar income-bar" :style="{height:Math.max(row.income?4:0,row.income/scale*100)+'%'}"/><view class="trend-bar expense-bar" :style="{height:Math.max(row.grossExpense?4:0,row.grossExpense/scale*100)+'%'}"/></view>
          <text class="trend-label">{{Number(row.month.slice(5))}}月</text>
        </button>
      </view>
      <view class="trend-legend"><text><text class="legend-dot income-bar"/> 收入</text><text><text class="legend-dot expense-bar"/> 支出</text></view>
      <button class="text-btn" :aria-expanded="showTrendDetails" @click="showTrendDetails=!showTrendDetails">{{showTrendDetails?'收起月度明细':'查看月度明细'}}</button>
      <view v-if="showTrendDetails"><button v-for="row in [...trend].reverse()" :key="row.month" class="row" :class="{selected:row.month===month}" @click="month=row.month"><text>{{row.month}}</text><view class="trend-values"><text class="positive">+{{money(row.income)}}</text><text>−{{money(row.grossExpense)}}</text></view></button></view>
    </view>
  </view>
</PageShell></template>
<style>
.report-summary{margin:18px 0 24px}.report-summary .stats{margin:0;gap:24px}.report-summary .stat+.stat{border-left:1px solid var(--border);padding-left:24px}.report-summary .value{font-size:29px}.report-note{padding-top:19px;margin-top:19px;border-top:1px solid var(--border)}
.report-tabs{display:none}.report-columns{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);gap:22px;align-items:start}
.donut-wrap{display:flex;align-items:center;gap:22px;padding:12px 14px;margin:4px 0 14px;background:var(--surface-soft);border-radius:16px}
.donut-ring{width:128px;height:128px;border-radius:50%;display:grid;place-items:center;flex:none}
.donut-hole{width:84px;height:84px;border-radius:50%;background:var(--surface);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:6px;text-align:center}
.donut-hole .meta{font-size:10px}.donut-hole .strong{font-size:13px;line-height:1.25}
.donut-legend{flex:1;min-width:0;display:grid;gap:7px}.legend-item{display:flex;align-items:center;gap:8px;font-size:12px}.legend-item .grow{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.legend-swatch{width:9px;height:9px;border-radius:3px;flex:none}
.cat-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:7px;vertical-align:middle}
.shell .category-stat{display:block;width:100%;text-align:left;padding:16px 0;border-bottom:1px solid var(--border);background:transparent}.category-stat:last-child{border:0}.category-stat .line{flex-wrap:wrap;gap:6px}.category-stat .bar{margin:10px 0 6px}.category-stat .meta{font-size:12px}.category-stat .strong{overflow-wrap:anywhere}
.trend-chart{display:flex;gap:10px;height:186px;margin-top:18px;align-items:stretch}.trend-column{display:flex;flex:1;min-width:0;flex-direction:column;gap:8px;text-align:center;font-size:12px;color:var(--text-muted);padding:8px 4px 4px;border-radius:12px;background:transparent}.trend-column.current{background:var(--accent-soft);color:var(--accent);font-weight:650}.trend-bars{height:142px;display:flex;gap:5px;align-items:flex-end;justify-content:center;border-bottom:1px solid var(--border);width:100%}.trend-bar{width:16px;max-width:38%;border-radius:5px 5px 0 0;transition:height .25s ease}.income-bar{background:var(--positive)}.expense-bar{background:var(--warm-text)}.trend-legend{display:flex;justify-content:flex-end;gap:18px;margin:14px 0;color:var(--text-muted);font-size:12px}.legend-dot{display:inline-block;width:8px;height:8px;border-radius:3px}.trend-values{display:flex;flex:1;justify-content:flex-end;gap:14px;min-width:0;font-variant-numeric:tabular-nums}.trend-values text{width:45%;text-align:right;overflow-wrap:anywhere}.report-columns .row{font-size:13px}.report-columns .row.selected{color:var(--accent);font-weight:600}.report-columns .row>text{flex:none}
@media(max-width:960px){.report-tabs{display:flex}.report-columns{grid-template-columns:minmax(0,1fr)}.report-columns.active-分类 .col-trend{display:none}.report-columns.active-趋势 .col-category{display:none}.report-summary .value{font-size:25px}}
@media(max-width:600px){.report-summary .stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.report-summary .stat:last-child{grid-column:1/-1;display:flex;align-items:baseline;justify-content:space-between;gap:10px;border-left:0;border-top:1px solid var(--border);padding:12px 0 0}.trend-chart{gap:6px}}
@media(max-width:480px){.report-summary .stats{gap:12px}.report-summary .stat{min-width:0}.report-summary .stat+.stat{padding-left:12px}.report-summary .stat .value{font-size:21px}.report-summary .stat .meta{font-size:11px}.report-note{font-size:11px}.report-columns{gap:18px}.trend-values{gap:10px}.donut-wrap{flex-direction:column;align-items:center;padding:16px}.donut-legend{width:100%}}
</style>
