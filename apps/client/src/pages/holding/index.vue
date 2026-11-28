<script setup lang="ts">
import {computed,ref} from 'vue'
import {onLoad} from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import {bases,kinds,money,renewals,valuation} from '../../domain/finance'
import {edit,ledger,today} from '../../domain/store'
import {go,notify} from '../../domain/navigation'
const id=ref(''),removing=ref(false)
onLoad(options=>{id.value=String(options?.id||'')})
const asset=computed(()=>ledger.value.holdings.find(item=>item.id===id.value))
const rows=computed(()=>{const item=asset.value;if(!item)return [];const info=valuation(item,today.value)
  const fields=[['所属机构',item.institution],['资产类型',kinds[item.type]+(['term','demand'].includes(item.type)?' · '+item.certificate:'')],['起始日',item.start],['本金 / 成本',money(item.principal)]]
  if(info.floating)fields.push(['持有份额',String(item.units)],['单位价格',String(item.price)],['估值日期',item.priceDate],['持仓浮盈',money(info.pnl)],['较上次估值',info.change===null?'待录入':money(info.change)])
  else {if(item.type==='bond')fields.push(['债券面值',money(item.face)]);fields.push([info.reference?'参考年化':'合同年利率',item.rate+'%'],['计息方式',bases[item.basis]],[info.reference?'参考日收益':'日均利息',money(info.daily)],['本月预计',money(info.estimate)],['均摊预算',item.include?'计入':'未计入']);if(info.maturity!==null){fields.push(['全期预计收益',money(info.maturity)]);if(item.type==='term')fields.push(['预计到期本息',money(item.principal+info.maturity)])}}
  if(item.end)fields.push(['到期日',item.end],['应用内到期提醒',item.reminder===null?'关闭':'提前 '+item.reminder+' 天'])
  if(item.type==='term')fields.push(['续存方式',renewals[item.renew]])
  return fields
})
function remove(){try{edit(data=>{data.holdings=data.holdings.filter(item=>item.id!==id.value)});notify('资产已删除');go('assets',{},true)}catch(problem){notify((problem as Error).message)}}
</script>
<template><PageShell active="assets" :title="asset?.name||'资产详情'" parent="assets"><view v-if="asset" class="limited"><view class="toolbar"><button class="primary" @click="go('receipt',{id})">登记到账</button><button class="secondary" @click="go('holding-edit',{id})">编辑资产</button></view><view class="metric-list"><view v-for="field in rows" :key="field[0]" class="pair"><text>{{field[0]}}</text><text>{{field[1]}}</text></view></view><view v-if="asset.receipts.length" class="section"><text class="h2">已到账收益</text><view v-for="receipt in asset.receipts" :key="receipt.id" class="row"><view class="stack"><text>{{receipt.date}}</text><text class="meta">归属 {{receipt.period.slice(0,7)}}{{receipt.settled?' · 已结清':''}}</text></view><text>{{money(receipt.amount)}}</text></view></view><button class="text-btn" @click="removing=!removing">删除资产</button><view v-if="removing" class="notice"><text>同时删除该项资产的 {{asset.receipts.length}} 笔到账记录，并重新计算预算。</text><button class="danger" @click="remove">确认删除</button></view></view><text v-else class="empty">该项资产已移除</text></PageShell></template>
