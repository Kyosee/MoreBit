<script setup lang="ts">
import { t } from '../../domain/i18n'
import { uiArt } from '../../domain/finance-art'
import {computed,ref,watch} from 'vue'
import PageShell from '../../components/PageShell.vue'
import MonthSelector from '../../components/MonthSelector.vue'
import Transactions from '../../components/Transactions.vue'
import {monthlyYields} from '../../domain/bookkeeping'
import {formatMoney,ledger,today} from '../../domain/store'
import {go} from '../../domain/navigation'
const dMoney=(cents:number)=>formatMoney(cents)
const tab=ref('资产'),infoOpen=ref(false)
// Up to 20 holdings show at once; more appear on request instead of pages of four.
const shownCount=ref(20)
const month=ref(today.value.slice(0,7))
watch(month,()=>{shownCount.value=20})
const rows=computed(()=>monthlyYields(ledger.value,month.value,today.value))
const shownRows=computed(()=>rows.value.slice(0,shownCount.value))
function estimateText(row:typeof rows.value[number]){
  if(row.asset.type==='other')return t('按实际到账登记')
  if(row.asset.rateUnknown)return t('未填写收益率')
  if(row.info.floating)return t('净值型 · 分红按实收登记')
  return row.info.reference?t('全月参考 {amount}', { amount: dMoney(row.info.estimate) }):t('全月估算 {amount}', { amount: dMoney(row.info.estimate) })
}
const totals=computed(()=>rows.value.reduce((sum,row)=>({received:sum.received+row.received,fixed:sum.fixed+(row.info.reference?0:row.info.estimate),reference:sum.reference+(row.info.reference?row.info.estimate:0)}),{received:0,fixed:0,reference:0}))
</script>
<template><PageShell :title="t('收益到账')" active="earnings" section="earnings">
  <view class="panel earnings-summary">
    <view class="line"><text class="meta">{{t('本月实际到账')}}</text><button class="icon-button earnings-info" :aria-label="t('口径说明')" :aria-expanded="infoOpen" @click="infoOpen=!infoOpen"><AppIcon src="/static/ui/info.svg"/></button></view>
    <view class="earnings-top"><text class="amount positive">{{dMoney(totals.received)}}</text><view class="earnings-estimates"><text class="meta">{{t('合同利息估算 {amount}', { amount: dMoney(totals.fixed) })}}</text><text class="meta">{{t('理财参考估算 {amount}', { amount: dMoney(totals.reference) })}}</text></view></view>
    <text v-if="infoOpen" class="meta earnings-note">{{t('按到账日期计入本月收入与预算')}} · {{t('估算含本月后续日期，不会自动记为收入。')}}</text>
  </view>
  <!-- Month and view on one line. -->
  <view class="line earnings-controls"><MonthSelector v-model="month"/><view class="seg"><button v-for="name in ['资产','到账']" :key="name" class="chip" :class="{on:tab===name}" :aria-pressed="tab===name" @click="tab=name">{{name==='资产'?t('各项资产'):t('到账记录')}}</button></view></view>
  <view class="earnings-columns">
    <view class="panel earnings-assets" :class="{'tab-hidden':tab!=='资产'}"><view class="section-title"><text>{{t('各项资产')}}</text><text class="meta">{{t('{length} 项', { length: rows.length })}}</text></view>
      <view v-for="row in shownRows" :key="row.asset.id" class="yield-row">
        <button class="yield-main" @click="go('holding',{id:row.asset.id})"><view class="stack grow"><view class="line yield-title"><text class="name" :title="t(row.asset.name)">{{t(row.asset.name)}}</text><text class="budget-tag" :class="{off:!row.asset.include||row.info.floating}">{{row.info.floating?t('浮盈不计预算'):row.asset.include?t('计入预算'):t('不计预算')}}</text></view><text class="meta">{{[t(row.asset.institution), estimateText(row)].filter(Boolean).join(' · ')}}</text></view><view class="stack yield-number"><text class="strong num">{{dMoney(row.received)}}</text><text class="meta">{{t('本月到账')}}</text></view></button>
        <button class="icon-button yield-add" :aria-label="t('登记到账')" :title="t('登记到账')" @click="go('receipt',{id:row.asset.id})"><AppIcon src="/static/ui/plus.svg"/></button>
      </view>
      <view v-if="rows.length>shownCount" class="toolbar"><button class="secondary" @click="shownCount+=20">{{t('继续查看 {0} 项', { '0': rows.length-shownCount })}}</button></view>
      <view v-if="!rows.length" class="empty"><image class="empty-art" :src="uiArt('empty-assets')" mode="aspectFit"/>{{ledger.holdings.length?t('该月份暂无持有资产'):t('添加存款或理财，开始记录第一份收益。')}}<view class="toolbar"><button class="primary" @click="go('holding-edit')"><AppIcon class="button-icon" src="/static/ui/plus.svg"/>{{t('新增资产')}}</button></view></view>
    </view>
    <view class="panel earnings-records" :class="{'tab-hidden':tab!=='到账'}"><view class="section-title"><text>{{t('到账记录')}}</text><text class="meta">{{t('点击查看详情')}}</text></view><Transactions :month="month" filter="yield" grouped paginated/></view>
  </view>
</PageShell></template>
<style>
.earnings-summary{display:grid;gap:2px;margin-bottom:12px}
.earnings-info{color:var(--text-faint)}.earnings-info .app-icon{width:18px;height:18px}
.earnings-top{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap}
.earnings-top .amount{font-size:28px;color:var(--accent)}
.earnings-estimates{display:grid;gap:2px;text-align:right}
.earnings-note{margin-top:6px}
.earnings-controls{flex-wrap:wrap;gap:8px;margin:0 0 12px}
.earnings-columns{display:grid;gap:16px;align-items:start}
.yield-row{display:flex;align-items:center;gap:4px;border-bottom:1px solid var(--border)}.yield-row:last-child{border-bottom:0}
.yield-main{display:flex;align-items:center;gap:12px;flex:1;min-width:0;min-height:60px;padding:8px 0;text-align:left}
.yield-title{justify-content:flex-start;gap:6px;min-width:0}.yield-title .name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
/* The budget tag takes at most half the line, so a long tag cannot squeeze the name away. */
.yield-title .name{flex:0 1 auto}.yield-title .budget-tag{max-width:55%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.yield-main .meta{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.budget-tag{flex:none;font-size:12px;line-height:1.5;padding:0 6px;border-radius:6px;background:var(--accent-soft);color:var(--accent-strong)}.budget-tag.off{background:var(--surface-soft);color:var(--text-muted)}
.yield-number{flex:none;max-width:45%;text-align:right}.yield-number .strong{font-size:16px}
.yield-add{flex:none;color:var(--accent-strong)}
/* Wide screens show both lists side by side instead of tabs. */
@media(min-width:1100px){.earnings-columns{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr)}.earnings-controls .seg{display:none}.tab-hidden{display:block}}
@media(max-width:1099px){.tab-hidden{display:none}}
@media(max-width:600px){.earnings-top .amount{font-size:26px}.earnings-estimates{text-align:left}}
</style>
