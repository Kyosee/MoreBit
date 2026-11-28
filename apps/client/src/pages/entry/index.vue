<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import CategoryChooser from '../../components/CategoryChooser.vue'
import { day, moveDays, parseMoney, type Flow } from '../../domain/finance'
import { reaction } from '../../domain/categories'
import {coinPurse} from '../../domain/shop'
import { edit, ledger, today, uuid } from '../../domain/store'
import { back, notify } from '../../domain/navigation'
const flows:{id:Flow;name:string}[]=[{id:'expense',name:'支出'},{id:'income',name:'收入'},{id:'refund',name:'退款'},{id:'fixed',name:'固定账单'}]
const id=ref(''),flow=ref<Flow>('expense'),amount=ref(''),category=ref([...ledger.value.entries].reverse().find(item=>item.flow==='expense')?.category||'午餐'),date=ref(today.value),note=ref(''),error=ref(''),removing=ref(false)
const amountFocus=ref(false),saved=ref(false),missing=ref(false)
function changeFlow(next:Flow){
  if(next===flow.value)return
  flow.value=next
  category.value=[...ledger.value.entries].reverse().find(item=>item.flow===next)?.category || ({expense:'午餐',income:'工资',refund:'退款',fixed:'房租',salary:'工资'}[next])
}
onLoad(options=>{
  if(!options?.id){amountFocus.value=true;return}
  const entry=ledger.value.entries.find(item=>item.id===options.id)
  if(!entry){missing.value=true;error.value='该笔记录已移除';return}
  id.value=entry.id;flow.value=entry.flow;amount.value=String(entry.cents/100);category.value=entry.category;date.value=entry.date;note.value=entry.note
})
async function submit(another=false){
  if(saved.value||missing.value)return
  try {
    if(!Number.isFinite(day(date.value))||date.value>today.value)throw Error('请选择今天或之前的日期')
    const cents=parseMoney(amount.value),record={id:id.value||uuid(),flow:flow.value,cents,date:date.value,category:category.value,note:note.value.trim().slice(0,120)}
    saved.value=true
    const dayCount=coinPurse(ledger.value).days
    edit(data=>{const index=data.entries.findIndex(item=>item.id===record.id);if(id.value&&index<0)throw Error('该笔记录已移除');if(index<0)data.entries.push(record);else data.entries[index]=record;if(record.flow==='expense'||record.flow==='fixed')data.zeroDays=data.zeroDays.filter(value=>value!==record.date)})
    const action=reaction(record.note,record.category,record.flow)
    const afterDays=coinPurse(ledger.value).days
    notify(afterDays>dayCount?'已保存，金币 +'+(afterDays%7===0?20:10):record.date===today.value&&action==='hotpot'?'已记账，伙伴正在涮火锅':'已保存')
    if(!another){back('ledger');return}
    amount.value='';note.value='';error.value='';amountFocus.value=false
    await nextTick()
    amountFocus.value=true;saved.value=false
  }catch(problem){saved.value=false;error.value=(problem as Error).message}
}
function remove(){try{edit(data=>{data.entries=data.entries.filter(item=>item.id!==id.value)});back('ledger')}catch(problem){error.value=(problem as Error).message}}
</script>
<template><PageShell active="ledger" :title="id?'编辑流水':'记一笔'" parent="ledger"><view class="limited form-grid">
  <view v-if="flow!=='salary'" class="seg full"><button v-for="kind in flows" :key="kind.id" class="chip" :class="{on:flow===kind.id}" :aria-pressed="flow===kind.id" @click="changeFlow(kind.id)">{{kind.name}}</button></view>
  <label class="field full entry-amount"><text class="field-label">金额（元）</text><input v-model="amount" type="digit" aria-label="金额（元）" placeholder="0.00" :focus="amountFocus" @blur="amountFocus=false" @confirm="submit()"/></label>
  <CategoryChooser v-if="flow!=='salary'" :key="flow" v-model="category" :flow="flow"/>
  <view class="field full"><text class="field-label">发生日期</text><view class="entry-date">
    <button v-for="(label,i) in ['今天','昨天']" :key="label" class="chip" :class="{on:date===moveDays(today,-i)}" :aria-pressed="date===moveDays(today,-i)" @click="date=moveDays(today,-i)">{{label}}</button>
    <DateField v-model="date" label="选择其他日期" compact :end="today"/>
  </view></view>
  <label class="field full"><text class="field-label">备注（选填）</text><input v-model="note" maxlength="120" placeholder="例如，午饭吃火锅" @confirm="submit()"/></label>
  <text v-if="error" class="error full" role="alert">{{error}}</text><view class="toolbar full"><button class="primary" :disabled="saved||missing" @click="submit()">保存流水</button><button v-if="!id&&!missing" class="secondary" :disabled="saved" @click="submit(true)">保存并再记一笔</button><button v-if="id" class="text-btn" @click="removing=!removing">删除</button><button v-if="removing" class="danger" @click="remove">确认删除这笔流水</button></view>
</view></PageShell></template>
<style>
.entry-amount input{height:54px;font-size:27px;font-variant-numeric:tabular-nums;font-weight:650;padding-block:4px}
.entry-date{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.entry-date .chip{min-height:42px;background:#eaf0e9}.entry-date .chip.on{background:#dceadd;color:#194d40}
</style>
