<script setup lang="ts">
import { t } from '../../domain/i18n'
import { uiArt } from '../../domain/finance-art'
import {computed,ref,watch} from 'vue'
import {onLoad} from '@dcloudio/uni-app'
import ListPager from '../../components/ListPager.vue'
import PageShell from '../../components/PageShell.vue'
import MonthSelector from '../../components/MonthSelector.vue'
import {day,moveDays,moveMonths,receiptPeriod,receiptShare} from '../../domain/finance'
import {payments,paymentLabel} from '../../domain/payments'
import {formatMoney,ledger,today} from '../../domain/store'
import {go} from '../../domain/navigation'
const dMoney=(cents:number)=>formatMoney(cents)

const page=ref(1),section=ref('本月'),expanded=ref(''),unmatchedPage=ref(1),unplannedPage=ref(1)
const month=ref(today.value.slice(0,7)),assetId=ref(''),filter=ref('全部')
const assets=computed(()=>ledger.value.holdings.filter(asset=>!assetId.value||asset.id===assetId.value))
const selected=computed(()=>assets.value.find(asset=>asset.id===assetId.value))
onLoad(options=>{assetId.value=String(options?.id||'');if(options?.month&&Number.isFinite(day(String(options.month)+'-01')))month.value=String(options.month)})
const lastDay=computed(()=>month.value==='2200-12'?'2200-12-31':moveDays(moveMonths(month.value+'-01',1),-1))
const rows=computed(()=>payments({...ledger.value,holdings:assets.value},lastDay.value>today.value?lastDay.value:today.value,today.value))
const current=computed(()=>rows.value.filter(row=>row.due.startsWith(month.value)))
const overdue=computed(()=>rows.value.filter(row=>row.due<today.value&&row.remaining>0&&!row.due.startsWith(month.value)))
const visible=computed(()=>current.value.filter(row=>filter.value==='全部'||(filter.value==='待核对'?row.remaining>0:row.remaining===0)))
const totals=computed(()=>current.value.reduce((sum,row)=>({expected:sum.expected+row.expected,received:sum.received+row.received,remaining:sum.remaining+row.remaining}),{expected:0,received:0,remaining:0}))
const unmatched=computed(()=>assets.value.filter(asset=>asset.payment).flatMap(asset=>asset.receipts.filter(receipt=>!receipt.periodEnd&&receipt.date<=today.value).map(receipt=>({asset,receipt}))))
const unplanned=computed(()=>assets.value.filter(asset=>['term','demand','bond'].includes(asset.type)&&!asset.payment))
const selectedRows=computed(()=>section.value==='以前待核对'?overdue.value:visible.value)
const groups=computed(()=>[{title:section.value==='以前待核对'?t('以前期次待核对'):t('{value} 付息计划', { value: month.value }),rows:selectedRows.value.slice((page.value-1)*2,page.value*2)}])
watch([month,filter,section,assetId],()=>{page.value=1;expanded.value='';unmatchedPage.value=1;unplannedPage.value=1})
function status(row:typeof rows.value[number]){return row.settled?t('已结清'):row.remaining===0?row.received?t('已按估算收齐'):t('预计无利息'):row.due>today.value?t('待付息'):row.due===today.value?t('今天付息'):t('到期待核对')}
function receive(row:typeof rows.value[number]){go('receipt',{id:row.asset.id,from:row.from,to:row.due})}
</script>

<template><PageShell :title="t('付息计划')" active="earnings" parent="earnings"><template #action><button class="secondary" @click="go('earnings')">{{t('查看实际收益')}}</button></template>
  <view v-if="assetId" class="toolbar"><text class="strong">{{t(selected?.name)||t('资产已移除')}}</text><button class="text-btn" @click="assetId=''">{{t('查看全部资产')}}</button><button v-if="selected" class="text-btn" @click="go('holding-edit',{id:assetId})">{{t('修改付息设置')}}</button></view>
  <MonthSelector v-model="month" end="2200-12"/>
  <view class="summary-band payment-summary"><text class="meta">{{t('本月计划付息 · 合同估算')}}</text><text class="amount">{{dMoney(totals.expected)}}</text>
    <view class="stats"><view class="stat"><text class="meta">{{t('已匹配到账')}}</text><text class="value positive">{{dMoney(totals.received)}}</text></view><view class="stat"><text class="meta">{{t('仍待核对 / 预计待收')}}</text><text class="value">{{dMoney(totals.remaining)}}</text></view></view>
    <text class="meta payment-help">{{t('只计利息，以回单核对后登记；付息日不会自动生成收入。')}}</text>
  </view>
  <view v-if="unmatched.length" class="notice"><button class="text-btn" :aria-expanded="section==='旧到账'" @click="section=section==='旧到账'?'本月':'旧到账'">{{t('查看待匹配记录')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button><text class="strong">{{t('{length} 笔旧到账需要匹配计息期间', { length: unmatched.length })}}</text><text class="meta">{{t('这些记录仍在账本与预算中，暂未抵扣上方的计划待收。请打开原记录补充期间，无需重新记一笔。')}}</text>
    <template v-if="section==='旧到账'"><button v-for="item in unmatched.slice((unmatchedPage-1)*4,unmatchedPage*4)" :key="item.asset.id+'/'+item.receipt.id" class="row payment-unmatched" @click="go('receipt',{id:item.asset.id,receipt:item.receipt.id})"><view class="stack"><text>{{t(item.asset.name)}}</text><text class="meta">{{t('{date} · 原归属 {1}', { date: item.receipt.date, '1': (receiptPeriod(item.receipt)) })}}</text></view><text class="strong">{{dMoney(item.receipt.amount)}}</text><AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button><ListPager v-model="unmatchedPage" :total="unmatched.length" :size="4"/></template>
  </view>
  <view v-if="overdue.length||unplanned.length||section!=='本月'" class="toolbar"><view class="seg"><button class="chip" :class="{on:section==='本月'}" @click="section='本月'">{{t('本月计划')}}</button><button v-if="overdue.length" class="chip" :class="{on:section==='以前待核对'}" @click="section='以前待核对'">{{t('以前待核对 {length}', { length: overdue.length })}}</button><button v-if="unplanned.length" class="chip" :class="{on:section==='设置'}" @click="section='设置'">{{t('未设置 {length}', { length: unplanned.length })}}</button></view></view><template v-if="section==='本月'||section==='以前待核对'"><view v-if="section==='本月'" class="toolbar"><view class="seg"><button v-for="option in ['全部','待核对','已收齐']" :key="option" class="chip" :class="{on:filter===option}" @click="filter=option">{{t(String(option))}}</button></view><text class="meta">{{t('仅筛选所选月份')}}</text></view>
  <view v-for="group in groups" :key="group.title" class="section"><template v-if="group.rows.length"><view class="section-title"><text>{{group.title}}</text><text class="meta">{{t('{length} 期', { length: group.rows.length })}}</text></view>
    <view class="payment-grid"><view v-for="row in group.rows" :key="row.asset.id+'/'+row.due" class="payment-card">
      <view class="payment-heading"><button class="text-btn payment-name" @click="go('holding',{id:row.asset.id})">{{t(row.asset.name)}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button><text class="payment-status" :class="{pending:row.due<=today&&row.remaining>0}">{{status(row)}}</text></view>
      <text class="meta">{{t('{institution} · {1}付息', { institution: t(row.asset.institution), '1': (paymentLabel(row.asset)) })}}</text>
      <view class="payment-date"><text class="strong">{{t('{due} 付息', { due: row.due })}}</text><text class="meta">{{t('计息 {from} 至 {1}', { from: row.from, '1': (moveDays(row.due,-1)) })}}</text></view>
      <view class="stats" :class="{'wide-values':[row.expected,row.received,row.remaining].some(value=>dMoney(value).length>12)}"><view class="stat"><text class="meta">{{t('本期估算')}}</text><text class="value">{{dMoney(row.expected)}}</text></view><view class="stat"><text class="meta">{{t('已匹配')}}</text><text class="value">{{dMoney(row.received)}}</text></view><view class="stat"><text class="meta">{{row.settled?t('剩余待收'):t('预计待收')}}</text><text class="value">{{dMoney(row.remaining)}}</text></view></view>
      <text v-if="row.settled&&row.received!==row.expected" class="meta payment-help">{{t('已按回单结清，实际与估算相差 {0}，不再预计差额到账。', { '0': (dMoney(row.received-row.expected)) })}}</text>
      <button v-if="row.receipts.length" class="text-btn" :aria-expanded="expanded===row.asset.id+row.due" @click="expanded=expanded===row.asset.id+row.due?'':row.asset.id+row.due">{{expanded===row.asset.id+row.due?t('收起到账记录'):t('查看 {length} 笔到账', { length: row.receipts.length })}}</button><view v-if="row.receipts.length&&expanded===row.asset.id+row.due" class="payment-receipts"><button v-for="receipt in row.receipts" :key="receipt.id" class="row" @click="go('receipt',{id:row.asset.id,receipt:receipt.id})"><view class="stack"><text>{{t('{date} 到账', { date: receipt.date })}}</text><text class="meta">{{receiptPeriod(receipt)}}{{receipt.settled?t(' · 已结清'):''}}</text><text v-if="receipt.period<row.from||receipt.periodEnd!>row.due" class="meta">{{t('本期分配 {0} · 整笔 {1}', { '0': (dMoney(receiptShare(receipt,row.from,row.due))), '1': (dMoney(receipt.amount)) })}}</text></view><text>{{dMoney(receiptShare(receipt,row.from,row.due))}}</text><AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button></view>
      <view class="toolbar"><button v-if="row.due<=today&&row.remaining>0" class="primary" @click="receive(row)">{{row.received?t('登记剩余到账'):t('核对并登记到账')}}</button><text v-else-if="row.due>today" class="meta">{{t('到付息日后核对实际收款')}}</text></view>
    </view></view>
  </template></view>
  <ListPager v-model="page" :total="selectedRows.length" :size="2"/><text v-if="!selectedRows.length" class="empty"><image class="empty-art" :src="uiArt('empty-plan')" mode="aspectFit"/>{{current.length?t('本月没有符合筛选的期次'):t('本月没有计划付息，可切换月份查看。')}}</text></template>
  <view v-if="unplanned.length&&section==='设置'" class="section panel payment-unplanned"><view class="section-title"><text>{{t('补充付息设置')}}</text></view><text class="meta">{{t('这些存款或债券仍按手动到账记录，可根据合同设置付息日。')}}</text><button v-for="asset in unplanned.slice((unplannedPage-1)*5,unplannedPage*5)" :key="asset.id" class="row" @click="go('holding-edit',{id:asset.id})"><text>{{t(asset.name)}}</text><text class="meta">{{t('设置周期')}}</text><AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button><ListPager v-model="unplannedPage" :total="unplanned.length" :size="5"/></view>
  <button v-if="!assets.length&&!assetId" class="secondary" @click="go('holding-edit')"><AppIcon class="button-icon" src="/static/ui/plus.svg"/>{{t('新增资产')}}</button>
</PageShell></template>

<style>
.payment-help{margin-top:14px;max-width:780px;font-size:12px}.payment-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;align-items:start}.payment-card{padding:24px;background:var(--surface);border:1px solid var(--border);border-radius:18px;min-width:0}.payment-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.payment-name{text-align:left;justify-content:flex-start;padding:0;min-height:32px;font-size:16px!important;overflow-wrap:anywhere;min-width:0}.payment-status{padding:5px 9px;border-radius:6px;background:var(--accent-soft);color:var(--accent);font-size:11px;flex:none}.payment-status.pending{background:var(--warm-soft);color:var(--warm-text)}.payment-date{margin:16px 0 0;padding-top:16px;border-top:1px solid var(--border);display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center}.payment-date>.strong{font-size:14px}.payment-card .stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:19px}.payment-card .stat{min-width:0}.payment-card .stat .meta{font-size:11px}.payment-card .stat .value{font-size:21px}.payment-receipts{margin-top:17px;padding:0 13px;background:var(--surface-soft);border-radius:10px}.payment-receipts .row{gap:12px;font-size:12px;flex-wrap:wrap}.payment-receipts .row>.stack{flex:1;min-width:120px}.payment-receipts .row>text{overflow-wrap:anywhere;max-width:100%}.payment-unmatched{gap:10px;flex-wrap:wrap}.payment-card .toolbar{margin-bottom:0}.payment-card .toolbar>.primary{width:100%;font-size:13px}.payment-unplanned{margin-top:24px!important}.payment-unplanned .row{gap:12px}.payment-unplanned .row>text:first-child{min-width:0;overflow-wrap:anywhere}
@media(max-width:800px){.payment-grid{grid-template-columns:minmax(0,1fr)}}
@media(max-width:480px){.payment-card{padding:21px 18px}.payment-card .stat .value{font-size:20px}.payment-grid{gap:16px}.payment-heading{flex-wrap:wrap;gap:8px}.payment-help{font-size:11px}}
@media(max-width:375px){.payment-card .stat .value{font-size:18px}.payment-card .stats{gap:9px}}
.payment-receipts{max-height:240px;overflow-y:auto}.payment-summary .amount{font-size:36px}.payment-summary .stats{margin-top:12px;padding-top:12px}.payment-summary{padding:22px 26px}.payment-summary .payment-help{font-size:11px;margin-top:10px}
@media(max-width:600px){.payment-summary{padding:19px}.payment-card{padding:17px}.payment-date{margin-top:10px;padding-top:10px}.payment-card .stats{margin-top:12px}.payment-card .toolbar{margin-top:12px}.payment-card .toolbar .primary{min-height:42px}.payment-grid{gap:12px}}
.payment-name{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.payment-card>.meta{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.payment-card .stats.wide-values{grid-template-columns:minmax(0,1fr);gap:6px}.payment-card .stats.wide-values .stat{display:flex;align-items:baseline;justify-content:space-between;gap:10px}.payment-card .stats.wide-values .value{font-size:18px;white-space:nowrap}
</style>
