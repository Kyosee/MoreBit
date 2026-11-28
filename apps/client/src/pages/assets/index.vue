<script setup lang="ts">
import {computed,ref} from 'vue'
import PageShell from '../../components/PageShell.vue'
import { kinds,money,valuation } from '../../domain/finance'
import { ledger,today } from '../../domain/store'
import { go } from '../../domain/navigation'
const filter=ref('全部')
const assets=computed(()=>ledger.value.holdings.map(asset=>({asset,info:valuation(asset,today.value)})))
const alerts=computed(()=>assets.value.filter(row=>row.info.alert).sort((left,right)=>left.asset.end.localeCompare(right.asset.end)))
const visible=computed(()=>assets.value.filter(row=>filter.value==='全部'||(row.asset.type==='term'||row.asset.type==='demand'?'存款':'理财与投资')===filter.value))
const stats=computed(()=>assets.value.reduce((out,{asset,info})=>{if(asset.start<=today.value){out.value+=info.value;out.pnl+=info.pnl}if(info.reference)out.reference+=info.daily;else out.fixed+=info.daily;out.cash+=asset.receipts.filter(r=>r.date===today.value).reduce((sum,r)=>sum+r.amount,0);return out},{value:0,fixed:0,reference:0,pnl:0,cash:0}))
</script>
<template><PageShell title="我的资产" active="assets"><template #action><button class="primary" @click="go('holding-edit')">＋ 新增资产</button></template>
  <view class="summary-band"><text class="meta">资产总额</text><text class="amount">{{money(stats.value)}}</text><view class="stats"><view class="stat"><text class="meta">今日固定收益估算</text><text class="value">{{money(stats.fixed)}}</text></view><view class="stat"><text class="meta">理财参考日收益</text><text class="value">{{money(stats.reference)}}</text></view><view class="stat"><text class="meta">今日已到账</text><text class="value">{{money(stats.cash)}}</text></view><view class="stat"><text class="meta">持仓浮动盈亏</text><text class="value">{{money(stats.pnl)}}</text></view></view></view>
  <view v-if="alerts.length" class="notice"><text class="strong">到期提醒</text><button v-for="row in alerts" :key="row.asset.id" class="row" @click="go('holding',{id:row.asset.id})"><text>{{row.asset.name}}</text><text>{{row.asset.end}} {{row.info.daysLeft===0?'今天到期':row.info.daysLeft!<0?'已到期':'到期'}} ›</text></button></view>
  <view class="toolbar"><view class="seg"><button v-for="kind in ['全部','存款','理财与投资']" :key="kind" class="chip" :class="{on:filter===kind}" @click="filter=kind">{{kind}}</button></view></view>
  <button v-for="row in visible" :key="row.asset.id" class="row" @click="go('holding',{id:row.asset.id})"><view class="stack"><text class="name">{{row.asset.name}}</text><text class="meta">{{row.asset.institution}} · {{kinds[row.asset.type]}}</text></view><view class="stack" style="text-align:right"><text class="strong">{{money(row.info.value)}}</text><text class="meta">{{row.info.floating?'浮盈 '+money(row.info.pnl):'日收益 '+money(row.info.daily)}}</text></view></button><text v-if="!visible.length" class="empty">还没有{{filter==='全部'?'资产':filter}}记录</text>
</PageShell></template>
