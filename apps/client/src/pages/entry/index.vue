<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import CategoryChooser from '../../components/CategoryChooser.vue'
import { day, parseMoney, type Flow } from '../../domain/finance'
import { reaction } from '../../domain/categories'
import { edit, ledger, today, uuid } from '../../domain/store'
import { back, notify } from '../../domain/navigation'
const flows:{id:Flow;name:string}[]=[{id:'expense',name:'支出'},{id:'income',name:'收入'},{id:'refund',name:'退款'},{id:'fixed',name:'固定账单'}]
const id=ref(''),flow=ref<Flow>('expense'),amount=ref(''),category=ref([...ledger.value.entries].reverse().find(item=>item.flow==='expense')?.category||'午餐'),date=ref(today.value),note=ref(''),error=ref(''),removing=ref(false)
function changeFlow(next:Flow){flow.value=next;category.value=[...ledger.value.entries].reverse().find(item=>item.flow===next)?.category || ({expense:'午餐',income:'工资',refund:'退款',fixed:'房租',salary:'工资'}[next])}
onLoad(options=>{const entry=ledger.value.entries.find(item=>item.id===options?.id);if(entry){id.value=entry.id;flow.value=entry.flow;amount.value=String(entry.cents/100);category.value=entry.category;date.value=entry.date;note.value=entry.note}else if(options?.id){error.value='该笔记录已移除'}})
function submit(){
  try {
    if(!Number.isFinite(day(date.value))||date.value>today.value)throw Error('请选择今天或之前的日期')
    const cents=parseMoney(amount.value),record={id:id.value||uuid(),flow:flow.value,cents,date:date.value,category:category.value,note:note.value.trim().slice(0,120)}
    edit(data=>{const index=data.entries.findIndex(item=>item.id===record.id);if(id.value&&index<0)throw Error('该笔记录已移除');if(index<0)data.entries.push(record);else data.entries[index]=record;if(record.flow==='expense'||record.flow==='fixed')data.zeroDays=data.zeroDays.filter(value=>value!==record.date)})
    const action=reaction(record.note,record.category)
    notify(record.date===today.value&&action==='hotpot'?'已记账，伙伴正在涮火锅':'已保存');back('ledger')
  }catch(problem){error.value=(problem as Error).message}
}
function remove(){try{edit(data=>{data.entries=data.entries.filter(item=>item.id!==id.value)});back('ledger')}catch(problem){error.value=(problem as Error).message}}
</script>
<template><PageShell active="ledger" :title="id?'编辑流水':'记一笔'" parent="ledger"><view class="limited form-grid">
  <view v-if="flow!=='salary'" class="seg full"><button v-for="kind in flows" :key="kind.id" class="chip" :class="{on:flow===kind.id}" @click="changeFlow(kind.id)">{{kind.name}}</button></view>
  <label class="field"><text class="field-label">金额（元）</text><input v-model="amount" type="digit" placeholder="0.00" :focus="!id" @confirm="submit"/></label><DateField v-model="date" label="发生日期" :end="today"/>
  <CategoryChooser v-if="flow!=='salary'" :key="flow" v-model="category" :flow="flow"/>
  <label class="field full"><text class="field-label">备注</text><input v-model="note" maxlength="120" placeholder="例如，午饭吃火锅" @confirm="submit"/></label>
  <text v-if="error" class="error full">{{error}}</text><view class="toolbar full"><button class="primary" @click="submit">保存流水</button><button v-if="id" class="text-btn" @click="removing=!removing">删除</button><button v-if="removing" class="danger" @click="remove">确认删除这笔流水</button></view>
</view></PageShell></template>
