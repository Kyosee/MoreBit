<script setup lang="ts">
import {computed,ref} from 'vue'
import PageShell from '../../components/PageShell.vue'
import { budget, money, moveMonths, parseMoney, planFor } from '../../domain/finance'
import { edit, ledger, today } from '../../domain/store'
import { notify, go } from '../../domain/navigation'
const current=planFor(ledger.value,today.value), numbers=computed(()=>budget(ledger.value,today.value))
const labels={opening:'本月可用期初余额',fixed:'本月固定账单预留',reserve:'其他专项预留',salary:'每月税后工资',saving:'按计划每月可为心愿存下'}
const keys=Object.keys(labels) as (keyof typeof labels)[]
const values=ref(Object.fromEntries(keys.map(key=>[key,String(current[key]/100)])) as Record<keyof typeof labels,string>)
const payday=ref(String(current.payday)),error=ref('')
const salaryId=computed(()=>'salary-'+today.value.slice(0,7))
const paid=computed(()=>ledger.value.entries.some(item=>item.id===salaryId.value))
function save(){
  const p={...current}
  for(const key of keys)p[key]=parseMoney(values.value[key]||'0',true)
  p.payday=Number(payday.value)
  if(!Number.isInteger(p.payday)||p.payday<1||p.payday>31)throw Error('发薪日为 1 至 31')
  edit(data=>{data.plans=data.plans.filter(item=>item.id!==p.id);data.plans.push(p)})
  return p
}
function confirm(receive:boolean){try{error.value='';const p=save();if(receive){if(p.salary<=0)throw Error('请先填写税后工资');if(paid.value)return;edit(data=>{data.entries.push({id:salaryId.value,cents:p.salary,date:today.value,flow:'salary',category:'工资',note:'工资到账'})})}notify(receive?'已登记工资到账':'月预算已保存')}catch(problem){error.value=(problem as Error).message}}
const due=computed(()=>{const base=today.value.slice(0,7)+'-01';const last=new Date(moveMonths(base,1)+'T00:00:00Z');last.setUTCDate(0);return Math.min(Number(payday.value)||1,last.getUTCDate())})
</script>
<template><PageShell title="本月预算" active="overview" parent="overview"><view class="split"><view class="form-grid"><label v-for="key in keys" :key="key" class="field"><text class="field-label">{{labels[key]}}（元）</text><input v-model="values[key]" type="digit"/></label><label class="field"><text class="field-label">发薪日</text><input v-model="payday" type="number"/></label><text v-if="error" class="error full">{{error}}</text><view class="toolbar full"><button class="primary" @click="confirm(false)">保存月预算</button><button class="secondary" :disabled="paid" @click="confirm(true)">{{paid?'工资已到账':'确认工资到账'}}</button></view></view>
  <view class="section metric-list"><text class="h2">本月明细</text><view class="pair"><text>已到账收入</text><text>{{money(numbers.earned)}}</text></view><view class="pair"><text>已到账资产收益</text><text>{{money(numbers.receipts)}}</text></view><view class="pair"><text>固定账单已付 / 预留</text><text>{{money(numbers.fixedPaid)}} / {{money(numbers.fixed)}}</text></view><view class="pair"><text>心愿拨款</text><text>{{money(numbers.reserved)}}</text></view><view class="pair"><text>按到账可花</text><text>{{money(numbers.cash)}}</text></view><view class="pair"><text>按日均摊可花</text><text>{{money(numbers.spread)}}</text></view><text class="meta">本月计划发薪日 {{due}} 日</text><button class="text-btn" @click="go('assets')">查看存款与理财 ›</button></view></view></PageShell></template>
