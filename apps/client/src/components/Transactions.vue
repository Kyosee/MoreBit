<script setup lang="ts">
import { computed } from 'vue'
import { ledger } from '../domain/store'
import { money } from '../domain/finance'
import { go } from '../domain/navigation'
const props=defineProps<{month:string;limit?:number;filter?:string}>()
const rows=computed(()=>{
  const records=ledger.value.entries.map(item=>({key:'entry/'+item.id,id:item.id,page:'entry',date:item.date,name:item.note||item.category,category:item.category,cents:item.cents,income:!['fixed','expense'].includes(item.flow)}))
  for(const asset of ledger.value.holdings) for(const rec of asset.receipts) records.push({key:'receipt/'+rec.id,id:asset.id,page:'holding',date:rec.date,name:asset.name+' · 收益到账',category:'资产收益',cents:rec.amount,income:true})
  const selected=records.reverse().filter(row=>row.date.startsWith(props.month)&&(!props.filter||props.filter==='全部'||(row.income?'收入':'支出')===props.filter)).sort((left,right)=>right.date.localeCompare(left.date))
  return props.limit?selected.slice(0,props.limit):selected
})
</script>
<template><view><button v-for="row in rows" :key="row.key" class="row" @click="go(row.page,{id:row.id})"><view class="stack"><text class="name">{{row.name}}</text><text class="meta">{{row.date.slice(5)}} · {{row.category}}</text></view><text :class="['strong','num',row.income?'positive':'']">{{row.income?'+':'−'}}{{money(row.cents)}}</text></button><view v-if="!rows.length" class="empty">这个月还没有{{filter && filter!=='全部' ? filter : ''}}流水</view></view></template>
