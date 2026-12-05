<script setup lang="ts">
import { currentLocale, t } from '../../domain/i18n'
import { uiArt } from '../../domain/finance-art'
import { computed, ref, watch } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import ListPager from '../../components/ListPager.vue'
import PageShell from '../../components/PageShell.vue'
import MonthSelector from '../../components/MonthSelector.vue'
import { day, moveDays } from '../../domain/finance'
import { cashflow, categoryTotals, monthTrend, selectTransactions } from '../../domain/bookkeeping'
import { buildAnnualReport, monthHeatmap, rangeReport, tagTotals } from '../../domain/reports'
import { formatMoney, ledger, today } from '../../domain/store'
import { go } from '../../domain/navigation'

const palette = ['#426391', '#bc864b', '#739ac2', '#c86659', '#8c7cb0', '#c6a65c']
type ReportTab = '分类' | '趋势' | '热力图' | '区间与标签' | '周报' | '年报'
const report = ref<ReportTab>('分类'), categoryPage = ref(1), showTrendDetails = ref(true)
const month = ref(today.value.slice(0, 7)), direction = ref<'expense' | 'income'>('expense')
const selectedYear = ref(today.value.slice(0, 4))
const selectedHeatDate = ref('')
const rangeFrom = ref(moveDays(today.value, -29))
const rangeTo = ref(today.value)

const dMoney = (cents: number) => formatMoney(cents)

onLoad(options => {
  if (options?.month && Number.isFinite(day(options.month + '-01')) && options.month >= '1900-06' && options.month <= today.value.slice(0, 7)) month.value = options.month
})
const rows = computed(() => selectTransactions(ledger.value, month.value, { through: today.value }))
const totals = computed(() => cashflow(rows.value))
// Daily spending is the default view: one rent payment would otherwise fill most of the chart.
const includeFixed = ref(false), infoOpen = ref(false)
const fixedRows = computed(() => rows.value.filter(row => row.flow === 'fixed' && row.reimburse !== 'pending'))
const fixedTotal = computed(() => fixedRows.value.reduce((sum, row) => sum + row.cents, 0))
const fixedNames = computed(() => [...new Set(fixedRows.value.map(row => t(row.category)))].slice(0, 3).join(currentLocale() === 'en' ? ', ' : '、'))
const categories = computed(() => categoryTotals(direction.value === 'expense' && !includeFixed.value ? rows.value.filter(row => row.flow !== 'fixed') : rows.value, direction.value))
const categorySum = computed(() => categories.value.reduce((sum, item) => sum + item.cents, 0))
// Linked refunds are already taken off their category; the rest reduce the total separately.
const looseRefunds = computed(() => rows.value.filter(row => row.flow === 'refund' && !(row.refundOf && categories.value.some(item => item.name === row.category))).reduce((sum, row) => sum + row.cents, 0))
const pagedCategories = computed(() => categories.value.length > 12 ? categories.value.slice((categoryPage.value - 1) * 12, categoryPage.value * 12) : categories.value)
const categoryOffset = computed(() => categories.value.length > 12 ? (categoryPage.value - 1) * 12 : 0)
const trend = computed(() => monthTrend(ledger.value, month.value, today.value))
const heatmap = computed(() => monthHeatmap(ledger.value, month.value, today.value))
const selectedHeatDay = computed(() => heatmap.value.find(h => h.date === selectedHeatDate.value) ?? null)
const customRange = computed(() => rangeReport(ledger.value, rangeFrom.value, rangeTo.value))
const projectTags = computed(() => tagTotals(ledger.value, rangeFrom.value, rangeTo.value))
const weeklyReport = computed(() => rangeReport(ledger.value, moveDays(today.value, -6), today.value))
const yearOptions = computed(() => {
  const ys = new Set([today.value.slice(0, 4), month.value.slice(0, 4)])
  for (const e of ledger.value.entries) ys.add(e.date.slice(0, 4))
  return [...ys].sort((a, b) => b.localeCompare(a))
})
const annual = computed(() => buildAnnualReport(ledger.value, selectedYear.value, today.value))
const snapshots = computed(() => [...(ledger.value.snapshots ?? [])].filter(item => item.id.length === 7).sort((a, b) => a.id.localeCompare(b.id)).slice(-6))
watch([month, direction, includeFixed], () => { categoryPage.value = 1; selectedHeatDate.value = '' })
const scale = computed(() => Math.max(1, ...trend.value.flatMap(row => [row.income, Math.max(0, row.expense)])))
const annualScale = computed(() => Math.max(1, ...annual.value.monthlyBars.flatMap(row => [row.income, Math.max(0, row.expense)])))

const previousComparison = computed(() => {
  const current = trend.value.at(-1), prev = trend.value.at(-2)
  if (!current || !prev || prev.expense <= 0) return ''
  const diff = current.expense - prev.expense
  if (diff === 0) return t('与上月净支出持平')
  return diff > 0 ? t('较上月净支出增加 {amount}', { amount: dMoney(diff) }) : t('较上月净支出减少 {amount}', { amount: dMoney(-diff) })
})

</script>
<template><PageShell :title="t('收支统计')" active="statistics" section="statistics">
  <MonthSelector v-model="month"/>
  <view class="panel report-summary"><view class="report-cells"><view class="summary-cell"><text class="meta">{{t('已到账收入')}}</text><text class="value positive">{{dMoney(totals.income)}}</text></view><view class="summary-cell"><text class="meta">{{t('净支出')}}</text><text class="value">{{dMoney(totals.expense)}}</text></view><view class="summary-cell"><text class="meta">{{t('收支结余')}}</text><text class="value" :class="totals.net<0?'negative':'positive'">{{dMoney(totals.net)}}</text></view></view>
  <view class="line report-note"><text class="meta grow">{{infoOpen?t('净支出已扣除退款。结余按实际收支计算；预算预留、资产本金与浮动盈亏不计入。{0}', { '0': (previousComparison ? ' · ' + previousComparison : '') }):previousComparison}}</text><button class="icon-button report-info" :aria-label="t('口径说明')" :aria-expanded="infoOpen" @click="infoOpen=!infoOpen"><AppIcon src="/static/ui/info.svg"/></button></view></view>

  <view v-if="snapshots.length&&report==='年报'" class="panel snap-strip">
    <view class="section-title"><text>{{t('近月净资产走势快照')}}</text><button class="text-btn" @click="go('assets')">{{t('资产详情')}}</button></view>
    <view class="snap-list">
      <view v-for="s in snapshots" :key="s.id" class="snap-card">
        <text class="meta">{{ s.id }}</text>
        <text class="strong num" :class="s.netWorthCents < 0 ? 'negative' : 'positive'">{{ dMoney(s.netWorthCents) }}</text>
        <text class="meta">{{t('总资产 {0}', { '0': (dMoney(s.accountsCents + s.holdingsCents)) })}}</text>
      </view>
    </view>
  </view>

  <view class="toolbar report-tabs"><view class="seg">
    <button v-for="tab in (['分类','趋势','热力图','区间与标签','周报','年报'] as const)" :key="tab" class="chip" :class="{on:report===tab}" :aria-pressed="report===tab" @click="report=tab">
      {{ tab === '分类' ? t('分类分布') : tab === '趋势' ? t('月度趋势') : tab === '热力图' ? t('消费热力图') : tab === '区间与标签' ? t('区间与标签') : tab === '周报' ? t('近七天周报') : t('年度报告') }}
    </button>
  </view></view>

  <view v-if="report === '分类' || report === '趋势'" class="report-columns" :class="'active-'+report">
    <view class="panel report-col col-category"><view class="section-title"><text>{{t('分类分布')}}</text><view class="seg"><button class="chip" :class="{on:direction==='expense'}" @click="direction='expense'">{{t('支出')}}</button><button class="chip" :class="{on:direction==='income'}" @click="direction='income'">{{t('收入')}}</button></view></view>
      <view v-if="direction==='expense'&&fixedTotal" class="line fixed-line"><text class="meta">{{t('固定账单 {amount}（{names}）', { amount: dMoney(fixedTotal), names: fixedNames })}}</text><button class="chip" :class="{on:includeFixed}" :aria-pressed="includeFixed" @click="includeFixed=!includeFixed">{{t('含固定账单')}}</button></view>
      <view v-if="categories.length" class="share-bar" aria-hidden="true"><view v-for="(item,index) in categories.slice(0,6)" :key="item.name" :style="{width:item.percent+'%',background:palette[index%palette.length]}"/></view>
      <text v-if="categories.length" class="meta category-sum">{{direction==='expense'?t('分类合计 {amount}', { amount: dMoney(categorySum) }):t('收入合计 {amount}', { amount: dMoney(categorySum) })}}<template v-if="direction==='expense'&&looseRefunds">{{t(' · 退款 {0} 另行冲减', { '0': dMoney(looseRefunds) })}}</template></text>
      <button v-for="(item,index) in pagedCategories" :key="item.name" class="category-stat" @click="go('ledger',{month,filter:direction==='expense'?'支出':'收入',category:item.name})"><view class="line"><text class="name"><text class="cat-dot" :style="{background:palette[(categoryOffset+index)%palette.length]}"/>{{t(item.name)}}</text><text class="meta">{{t('{count} 笔', { count: item.count })}} · {{item.percent.toFixed(1)}}%</text><text class="strong num">{{dMoney(item.cents)}}</text></view><view class="bar"><view class="bar-fill" :style="{width:item.percent+'%',background:palette[(categoryOffset+index)%palette.length]}"/></view></button>
      <ListPager v-if="categories.length>12" v-model="categoryPage" :total="categories.length" :size="12"/><view v-if="!categories.length" class="empty"><image class="empty-art" :src="uiArt('empty-stats')" mode="aspectFit"/>{{t('这个月还没有{0}记录', { '0': (direction==='expense'?t('支出'):t('收入')) })}}</view>
    </view>
    <view class="panel report-col col-trend"><view class="section-title"><text>{{t('近六个月对比')}}</text><text class="meta">{{t('点击月份切换')}}</text></view>
      <view class="trend-chart" role="group" :aria-label="t('近六个月收入与支出对比')">
        <button v-for="row in trend" :key="row.month" class="trend-column" :class="{current:row.month===month}" :aria-pressed="row.month===month" @click="month=row.month">
          <view class="trend-bars"><view class="trend-bar income-bar" :style="{height:Math.max(row.income?4:0,row.income/scale*100)+'%'}"/><view class="trend-bar expense-bar" :style="{height:Math.max(row.expense>0?4:0,Math.max(0,row.expense)/scale*100)+'%'}"/></view>
          <text class="trend-label">{{t('{0}月', { '0': (Number(row.month.slice(5))) })}}</text>
        </button>
      </view>
      <view class="trend-legend"><text><text class="legend-dot income-bar"/> {{t('收入')}}</text><text><text class="legend-dot expense-bar"/> {{t('净支出')}}</text></view>
      <button class="text-btn" :aria-expanded="showTrendDetails" @click="showTrendDetails=!showTrendDetails">{{showTrendDetails?t('收起月度明细'):t('查看月度明细')}}</button>
      <view v-if="showTrendDetails"><button v-for="row in [...trend].reverse()" :key="row.month" class="row" :class="{selected:row.month===month}" @click="month=row.month"><text>{{row.month}}</text><view class="trend-values"><text class="positive">+{{dMoney(row.income)}}</text><text>−{{dMoney(Math.max(0,row.expense))}}</text></view></button></view>
    </view>
  </view>

  <view v-else-if="report === '热力图'" class="panel">
    <view class="section-title"><text>{{t('{month} 日消费热力图', { month: month })}}</text><text class="meta">{{t('点击日期查看当日消费')}}</text></view>
    <view class="heat-grid">
      <button v-for="cell in heatmap" :key="cell.date" class="heat-cell" :class="['heat-'+cell.level, { zero: cell.zeroDay, picked: selectedHeatDate === cell.date }]" @click="selectedHeatDate = cell.date">
        <text class="heat-num">{{ cell.dayOfMonth }}</text>
        <text class="meta">{{ cell.zeroDay ? t('零') : cell.spentCents ? '·' : '' }}</text>
      </button>
    </view>
    <view v-if="selectedHeatDay" class="heat-detail">
      <text class="strong">{{ selectedHeatDay.date }}</text>
      <text class="meta">{{t('{0}共 {count} 笔记录 · 净支出 {2}', { '0': (selectedHeatDay.zeroDay ? t('已确认零支出 · ') : ''), count: selectedHeatDay.count, '2': (dMoney(selectedHeatDay.spentCents)) })}}</text>
    </view>
  </view>

  <view v-else-if="report === '区间与标签'" class="panel case-stack">
    <view class="section-title"><text>{{t('自定义区间与项目标签汇总')}}</text><text class="meta">{{t('证据完整度 {percent}%', { percent: customRange.evidence.percent })}}</text></view>
    <view class="form-grid">
      <label class="field"><text class="field-label">{{t('开始日期')}}</text><input v-model="rangeFrom" placeholder="YYYY-MM-DD" /></label>
      <label class="field"><text class="field-label">{{t('结束日期')}}</text><input v-model="rangeTo" placeholder="YYYY-MM-DD" /></label>
    </view>
    <view class="stats annual-stats">
      <view class="stat"><text class="meta">{{t('区间收入')}}</text><text class="value positive">{{ dMoney(customRange.totals.income) }}</text></view>
      <view class="stat"><text class="meta">{{t('区间净支出')}}</text><text class="value">{{ dMoney(customRange.totals.expense) }}</text></view>
      <view class="stat"><text class="meta">{{t('区间结余')}}</text><text class="value">{{ dMoney(customRange.totals.net) }}</text></view>
      <view class="stat"><text class="meta">{{t('记录天数')}}</text><text class="value">{{ customRange.evidence.coveredDays }}/{{ customRange.evidence.totalDays }}</text></view>
    </view>
    <view v-if="projectTags.length" class="annual-cats">
      <text class="strong">{{t('标签 / 专项支出汇总')}}</text>
      <view v-for="tagRow in projectTags" :key="tagRow.tag" class="row">
        <text>{{t('#{tag}（{count} 笔 · {2}%）', { tag: tagRow.tag, count: tagRow.count, '2': (tagRow.percent.toFixed(1)) })}}</text>
        <text class="strong num">{{ dMoney(tagRow.cents) }}</text>
      </view>
    </view>
    <text v-else class="meta">{{t('该区间内暂无带标签的支出，可在「记一笔」填写专项标签或在备注中输入 #标签（如“#日本旅行”）。')}}</text>
  </view>

  <view v-else-if="report === '周报'" class="panel">
    <view class="section-title"><text>{{t('近七天收支')}}</text><text class="meta">{{t('{from} 至 {to}', { from: weeklyReport.from, to: weeklyReport.to })}}</text></view>
    <view class="stats">
      <view class="stat"><text class="meta">{{t('收入')}}</text><text class="value positive">{{ dMoney(weeklyReport.totals.income) }}</text></view>
      <view class="stat"><text class="meta">{{t('净支出')}}</text><text class="value">{{ dMoney(weeklyReport.totals.expense) }}</text></view>
      <view class="stat"><text class="meta">{{t('结余')}}</text><text class="value">{{ dMoney(weeklyReport.totals.net) }}</text></view>
    </view>
    <text class="meta">{{t('有记账或零支出确认的天数：{coveredDays} 天', { coveredDays: weeklyReport.evidence.coveredDays })}}</text>
  </view>

  <view v-else class="panel annual-panel">
    <view class="section-title">
      <text>{{t('{year} 年度报告', { year: annual.year })}}</text>
      <view class="seg">
        <button v-for="y in yearOptions" :key="y" class="chip" :class="{ on: selectedYear === y }" @click="selectedYear = y">{{ y }}</button>
      </view>
    </view>
    <view class="stats annual-stats">
      <view class="stat"><text class="meta">{{t('年度总收入')}}</text><text class="value positive">{{ dMoney(annual.income) }}</text></view>
      <view class="stat"><text class="meta">{{t('年度净支出')}}</text><text class="value">{{ dMoney(annual.expense) }}</text></view>
      <view class="stat"><text class="meta">{{t('储蓄率')}}</text><text class="value">{{ annual.savingsRate }}%</text></view>
      <view class="stat"><text class="meta">{{t('年度资产收益')}}</text><text class="value positive">{{ dMoney(annual.yieldIncome) }}</text></view>
    </view>
    <view class="annual-meta-grid">
      <text class="meta">{{t('活跃记账天数：{activeDays} 天（其中零支出 {zeroDaysCount} 天）', { activeDays: annual.activeDays, zeroDaysCount: annual.zeroDaysCount })}}</text>
      <text class="meta">{{t('当年实现心愿：{wishesCompleted} 个 · 累计还款：{1}', { wishesCompleted: annual.wishesCompleted, '1': (dMoney(annual.debtsRepaidCents)) })}}</text>
      <text v-if="annual.netWorthDeltaCents !== null" class="meta">{{t('年度净资产变化：{0}{1}', { '0': (annual.netWorthDeltaCents >= 0 ? '+' : ''), '1': (dMoney(annual.netWorthDeltaCents)) })}}</text>
    </view>
    <view class="annual-bars-wrap">
      <text class="strong">{{t('12 个月收支趋势')}}</text>
      <view class="trend-chart annual-chart" role="group" :aria-label="t('全年 12 个月收入与净支出对比')">
        <button v-for="bar in annual.monthlyBars" :key="bar.month" class="trend-column" @click="month = bar.month; report = '分类'">
          <view class="trend-bars">
            <view class="trend-bar income-bar" :style="{ height: Math.max(bar.income ? 4 : 0, (bar.income / annualScale) * 100) + '%' }" />
            <view class="trend-bar expense-bar" :style="{ height: Math.max(bar.expense > 0 ? 4 : 0, (Math.max(0, bar.expense) / annualScale) * 100) + '%' }" />
          </view>
          <text class="trend-label">{{ Number(bar.month.slice(5)) }}</text>
        </button>
      </view>
      <view class="trend-legend"><text><text class="legend-dot income-bar"/> {{t('收入')}}</text><text><text class="legend-dot expense-bar"/> {{t('净支出')}}</text></view>
    </view>
    <view v-if="annual.topCategories.length" class="annual-cats">
      <text class="strong">{{t('年度消费排行前 {length}', { length: annual.topCategories.length })}}</text>
      <view v-for="cat in annual.topCategories" :key="cat.name" class="row">
        <text>{{t('{name} ({count} 笔 · {2}%)', { name: t(cat.name), count: cat.count, '2': (cat.percent.toFixed(1)) })}}</text>
        <text class="strong num">{{ dMoney(cat.cents) }}</text>
      </view>
    </view>
  </view>
</PageShell></template>
<style>
.report-summary{margin:12px 0}.report-cells{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;gap:12px}.report-cells .summary-cell{min-width:0}.report-cells .summary-cell+.summary-cell{border-left:1px solid var(--border);padding-left:12px}.report-cells .meta{font-size:12px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.report-cells .value{display:block;font-size:20px;font-weight:700;letter-spacing:-.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.report-info{color:var(--text-faint)}.report-info .app-icon{width:18px;height:18px}.report-note{padding-top:4px;margin-top:8px;border-top:1px solid var(--border);gap:8px}
.fixed-line{flex-wrap:wrap;gap:8px;margin:0 0 10px;padding:8px 10px;border-radius:12px;background:var(--surface-soft)}
.share-bar{display:flex;height:10px;border-radius:999px;overflow:hidden;background:var(--surface-soft);margin:4px 0 8px}.share-bar>view{height:100%;min-width:2px}
.category-sum{margin-bottom:4px}
.snap-strip{margin:0 0 18px}.snap-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(135px,1fr));gap:10px}.snap-card{background:var(--surface-soft);padding:10px 12px;border-radius:12px;display:grid;gap:2px}
.report-tabs{display:flex;overflow-x:auto;max-width:100%;margin:12px 0;scrollbar-width:none}.report-tabs .seg{flex-wrap:nowrap}.report-tabs .chip{flex:none}.report-columns{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);gap:22px;align-items:start}
.cat-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:7px;vertical-align:middle}
.shell .category-stat{display:block;width:100%;min-height:52px;text-align:left;padding:8px 0;border-bottom:1px solid var(--border);background:transparent}.category-stat:last-child{border:0}.category-stat .line{gap:8px}.category-stat .name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.category-stat .bar{height:4px;margin:6px 0 0}.category-stat .meta{font-size:12px;flex:none}.category-stat .strong{flex:none}
.trend-chart{display:flex;gap:10px;height:186px;margin-top:18px;align-items:stretch}.trend-column{display:flex;flex:1;min-width:0;flex-direction:column;gap:8px;text-align:center;font-size:12px;color:var(--text-muted);padding:8px 4px 4px;border-radius:12px;background:transparent}.trend-column.current{background:var(--accent-soft);color:var(--accent);font-weight:650}.trend-bars{height:142px;display:flex;gap:5px;align-items:flex-end;justify-content:center;border-bottom:1px solid var(--border);width:100%}.trend-bar{width:16px;max-width:38%;border-radius:5px 5px 0 0;transition:height .25s ease}.income-bar{background:var(--positive)}.expense-bar{background:var(--warm-text)}.trend-legend{display:flex;justify-content:flex-end;gap:18px;margin:14px 0;color:var(--text-muted);font-size:12px}.legend-dot{display:inline-block;width:8px;height:8px;border-radius:3px}.trend-values{display:flex;flex:1;justify-content:flex-end;gap:14px;min-width:0;font-variant-numeric:tabular-nums}.trend-values text{width:45%;text-align:right;overflow-wrap:anywhere}.report-columns .row{font-size:13px}.report-columns .row.selected{color:var(--accent);font-weight:600}.report-columns .row>text{flex:none}
.heat-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;margin-top:12px}.heat-cell{padding:8px 4px;border-radius:10px;border:1px solid var(--border);display:grid;place-items:center;gap:2px;background:var(--surface-soft)}.heat-cell.heat-1{background:var(--accent-soft);color:var(--accent-strong)}.heat-cell.heat-2{background:#b8cce8;color:#253d62}.heat-cell.heat-3{background:#4b70a3;color:#fff}.heat-cell.heat-4{background:#2e4975;color:#fff}.heat-cell.zero{border-color:var(--accent)}.heat-cell.picked{box-shadow:0 0 0 2px var(--accent)}.heat-num{font-weight:650;font-size:13px}.heat-detail{margin-top:14px;padding:12px;background:var(--surface-soft);border-radius:12px;display:grid;gap:4px}
.case-stack,.annual-panel,.annual-cats{display:grid;gap:12px}.annual-stats{grid-template-columns:repeat(4,minmax(0,1fr));display:grid;gap:12px}.annual-meta-grid{display:grid;gap:4px}.annual-bars-wrap{display:grid;gap:6px}.annual-chart{gap:4px;height:150px}.annual-chart .trend-bars{height:112px}.annual-chart .trend-bar{width:8px}
@media(max-width:960px){.report-columns{grid-template-columns:minmax(0,1fr)}.report-columns.active-分类 .col-trend{display:none}.report-columns.active-趋势 .col-category{display:none}.annual-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:600px){.report-cells{gap:8px}.report-cells .summary-cell+.summary-cell{padding-left:8px}.report-cells .value{font-size:16px}.trend-chart{gap:6px}}
@media(max-width:480px){.report-columns{gap:12px}.trend-values{gap:10px}}
</style>
