<script setup lang="ts">
import {computed,reactive,ref} from 'vue'
import {onLoad} from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import SelectField from '../../components/SelectField.vue'
import ChipField from '../../components/ChipField.vue'
import SwitchField from '../../components/SwitchField.vue'
import {banks,bases,certificates,day,isNav,kinds,money,moveMonths,parseMoney,renewals,valuation,type Holding,type Kind} from '../../domain/finance'
import {edit,ledger,today,uuid} from '../../domain/store'
import {back,go,notify} from '../../domain/navigation'
const kindKeys=Object.keys(kinds) as Kind[], kindLabels=Object.values(kinds)
const id=ref(''),error=ref(''),advanced=ref(false)
const form=reactive({type:'term' as Kind,institution:'',name:'',principal:'',rate:'',start:today.value,end:moveMonths(today.value,12),basis:0,renew:0,certificate:certificates[0],include:true,reminder:'7',method:'reference' as Holding['method'],face:'',units:'',price:'',previous:'',priceDate:today.value})
const nav=computed(()=>isNav(form as unknown as Holding)), needsEnd=computed(()=>['term','bond'].includes(form.type)),dated=computed(()=>needsEnd.value||form.type==='wealth')
const institutions=computed(()=>[...new Set([...ledger.value.holdings.map(item=>item.institution).reverse(),...banks])].filter(name=>!form.institution||name.includes(form.institution)).slice(0,6))
onLoad(options=>{
  if(!options?.id)return
  id.value=String(options.id)
  const holding=ledger.value.holdings.find(item=>item.id===id.value);if(!holding){error.value='该项资产已移除';return}
  Object.assign(form,{...holding,principal:String(holding.principal/100),rate:String(holding.rate),face:String(holding.face/100),units:String(holding.units),price:String(holding.price),previous:holding.previous===null?'':String(holding.previous),reminder:holding.reminder===null?'':String(holding.reminder)})
})
function chooseType(index:number){form.type=kindKeys[index];form.include=['term','bond','demand'].includes(form.type);form.end=needsEnd.value?moveMonths(form.start,12):''}
function decimal(raw:string,label:string,positive=false){if(!/^\d{1,12}(?:\.\d{1,6})?$/.test(raw)||positive&&Number(raw)<=0)throw Error('请填写有效的'+label);return Number(raw)}
function record():Holding{
  if(!form.institution.trim())throw Error('请选择银行或填写机构名称')
  if(!Number.isFinite(day(form.start))||form.start>today.value)throw Error('请选择今天或之前的起始日')
  const end=dated.value?form.end:''
  if((needsEnd.value||end)&&!(day(end)>day(form.start)))throw Error('到期日需要晚于起始日')
  const holding:Holding={id:id.value||'draft',type:form.type,institution:form.institution.trim(),name:form.name.trim()||kinds[form.type],principal:parseMoney(form.principal),rate:nav.value?0:decimal(form.rate,'利率'),start:form.start,end,basis:form.basis,certificate:form.certificate,renew:form.renew,reminder:end&&form.reminder!==''?Number(form.reminder):null,include:!nav.value&&form.include,method:form.method,face:form.type==='bond'?parseMoney(form.face):0,units:nav.value?decimal(form.units,'份额',true):0,price:nav.value?decimal(form.price,'单位价格'):0,previous:nav.value&&form.previous!==''?decimal(form.previous,'上次估值'):null,priceDate:form.priceDate,receipts:ledger.value.holdings.find(item=>item.id===id.value)?.receipts??[]}
  if(holding.rate>100)throw Error('年利率最大为 100%')
  if(holding.reminder!==null&&(!Number.isInteger(holding.reminder)||holding.reminder<0||holding.reminder>365))throw Error('提醒天数应为 0 至 365')
  if(nav.value&&(!Number.isFinite(day(form.priceDate))||form.priceDate<form.start||form.priceDate>today.value))throw Error('估值日期应在起始日和今天之间')
  if(nav.value&&[holding.price,holding.previous??0].some(price=>!Number.isSafeInteger(Math.round(price*holding.units*100))||price*holding.units*100>1e13))throw Error('持仓市值超出可记录范围')
  if(holding.receipts.some(receipt=>receipt.period<form.start||receipt.date<form.start))throw Error('起始日期晚于已有的收益记录')
  return holding
}
const preview=computed(()=>{try{const holding=record(),info=valuation(holding,today.value);return info.floating?'持仓市值 '+money(info.value)+' · 浮盈 '+money(info.pnl):(info.reference?'参考日收益 ':'日均利息 ')+money(info.daily)+(info.maturity!==null?' · 全期预计收益 '+money(info.maturity):'')}catch{return ''}})
function submit(){try{const holding=record();if(!id.value)holding.id=uuid();edit(data=>{const index=data.holdings.findIndex(item=>item.id===holding.id);if(id.value&&index<0)throw Error('资产已移除');if(index<0)data.holdings.push(holding);else data.holdings[index]=holding});notify('资产已保存');if(id.value)back('assets');else go('holding',{id:holding.id},true)}catch(problem){error.value=(problem as Error).message}}
</script>
<template><PageShell active="assets" :title="id?'编辑资产':'新增资产'" parent="assets"><view class="limited form-grid">
  <ChipField label="资产类型" :options="kindLabels" :index="kindKeys.indexOf(form.type)" @choose="chooseType"/>
  <ChipField v-if="form.type==='wealth'" label="收益依据" :options="['参考年化','单位净值']" :index="form.method==='nav'?1:0" @choose="form.method=$event?'nav':'reference'"/>
  <view class="field full"><text class="field-label">银行 / 机构</text><input v-model="form.institution" maxlength="60" placeholder="搜索或输入机构名称"/><view class="toolbar choices"><button v-for="bank in institutions" :key="bank" class="chip" :class="{on:bank===form.institution}" @click="form.institution=bank">{{bank}}</button></view></view>
  <label class="field"><text class="field-label">产品名称（选填）</text><input v-model="form.name" maxlength="60" :placeholder="kinds[form.type]"/></label>
  <label class="field"><text class="field-label">{{nav||form.type==='bond'?'买入成本':'本金 / 余额'}}（元）</text><input v-model="form.principal" type="digit" placeholder="0.00"/></label>
  <label v-if="form.type==='bond'" class="field"><text class="field-label">票面总额（元）</text><input v-model="form.face" type="digit"/></label>
  <template v-if="nav"><label class="field"><text class="field-label">份额 / 股数</text><input v-model="form.units" type="digit"/></label><label class="field"><text class="field-label">最新单位净值 / 股价</text><input v-model="form.price" type="digit"/></label><DateField v-model="form.priceDate" label="估值日期" :end="today"/></template>
  <label v-else class="field"><text class="field-label">{{form.type==='wealth'?'参考年化':'年利率'}}（%）</text><input v-model="form.rate" type="digit" placeholder="例如 2.5"/></label>
  <DateField v-model="form.start" label="起始日" :end="today"/><view v-if="dated"><DateField v-model="form.end" label="到期日"/><button v-if="!needsEnd && form.end" class="text-btn" @click="form.end=''">清除到期日</button></view>
  <button class="text-btn full" @click="advanced=!advanced">{{advanced?'收起':'更多设置'}} · 凭证与收益</button>
  <template v-if="advanced">
    <ChipField v-if="['term','demand'].includes(form.type)" label="存款凭证" :options="certificates" :index="certificates.indexOf(form.certificate)" @choose="form.certificate=certificates[$event]"/>
    <SelectField v-if="!nav" label="计息方式" :options="bases" :index="form.basis" @choose="form.basis=$event"/>
    <ChipField v-if="form.type==='term'" label="到期处理" :options="renewals" :index="form.renew" @choose="form.renew=$event"/>
    <label v-if="dated" class="field"><text class="field-label">提前提醒（天）</text><input v-model="form.reminder" type="number" placeholder="留空关闭，0 为当天"/></label>
    <label v-if="nav" class="field"><text class="field-label">上次单位净值 / 股价（选填）</text><input v-model="form.previous" type="digit"/></label>
    <SwitchField v-else v-model="form.include" label="计入按日均摊预算"/>
  </template><text v-if="preview" class="meta full">{{preview}}</text><text v-if="error" class="error full">{{error}}</text><button class="primary full" @click="submit">保存资产</button>
</view></PageShell></template>
