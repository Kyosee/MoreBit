<script setup lang="ts">
import {computed,reactive,ref} from 'vue'
import {onLoad} from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import ChipField from '../../components/ChipField.vue'
import SwitchField from '../../components/SwitchField.vue'
import {banks,bases,certificates,day,isNav,kinds,moveMonths,parseMoney,renewals,valuation,type Holding,type Kind,type NavPoint} from '../../domain/finance'
import {ASSET_PRESETS,createHoldingWithFunding,rememberedAssetRate,type AssetPreset} from '../../domain/holdings'
import {makePaymentPlan,paymentChoices,validatePaymentPlan} from '../../domain/payments'
import {edit,formatMoney,ledger,today,uuid} from '../../domain/store'
import {back,go,notify} from '../../domain/navigation'
const dMoney=(cents:number)=>formatMoney(cents,false)
const kindKeys=Object.keys(kinds) as Kind[], kindLabels=Object.values(kinds)
const step=ref(0)
const id=ref(''),error=ref(''),advanced=ref(false),saving=ref(false),missing=ref(false)
const paymentEvery=ref(0),firstPayment=ref(moveMonths(today.value,1))
const sourceAccountId=ref('')
const activeAccounts=computed(()=>[...(ledger.value.accounts??[])].filter(a=>!a.archived&&a.kind!=='credit').sort((a,b)=>a.order-b.order))
const form=reactive({type:'term' as Kind,institution:'',name:'',principal:'',rate:'',start:today.value,end:moveMonths(today.value,12),basis:0,renew:0,certificate:certificates[0],include:true,reminder:'7',method:'reference' as Holding['method'],face:'',units:'',price:'',previous:'',priceDate:today.value})
const nav=computed(()=>isNav(form as unknown as Holding)), needsEnd=computed(()=>['term','bond'].includes(form.type)),dated=computed(()=>needsEnd.value||form.type==='wealth')
const institutions=computed(()=>[...new Set([...ledger.value.holdings.map(item=>item.institution).reverse(),...banks])].filter(name=>!form.institution||name.includes(form.institution)).slice(0,6))
const rememberedRate=computed(()=>rememberedAssetRate(ledger.value,form.institution))
function applyPreset(p:AssetPreset){
  form.type=p.type;form.name=p.name;form.method=p.method;form.basis=p.basis;form.certificate=p.certificate
  form.end=p.termMonths?moveMonths(form.start,p.termMonths):''
  paymentEvery.value=p.paymentEvery
  if(p.paymentEvery>0)firstPayment.value=moveMonths(form.start,p.paymentEvery)
  const mem=rememberedAssetRate(ledger.value,form.institution,p.termMonths)
  form.rate=String(mem??p.defaultRate)
}
function quickTerm(months:number){
  form.end=moveMonths(form.start,months)
  const mem=rememberedAssetRate(ledger.value,form.institution,months)
  if(mem!==null&&!form.rate)form.rate=String(mem)
}
onLoad(options=>{
  if(!options?.id)return
  id.value=String(options.id)
  const holding=ledger.value.holdings.find(item=>item.id===id.value);if(!holding){missing.value=true;error.value='该项资产已移除';return}
  Object.assign(form,{...holding,principal:String(holding.principal/100),rate:String(holding.rate),face:String(holding.face/100),units:String(holding.units),price:String(holding.price),previous:holding.previous===null?'':String(holding.previous),reminder:holding.reminder===null?'':String(holding.reminder)})
  paymentEvery.value=holding.payment?.every??-1;firstPayment.value=holding.payment?.first||moveMonths(holding.start,1)
})
function chooseType(index:number){form.type=kindKeys[index];form.include=['term','bond','demand'].includes(form.type);form.end=needsEnd.value?moveMonths(form.start,12):'';paymentEvery.value=form.type==='term'?0:-1}
const scheduled=computed(()=>['term','demand','bond'].includes(form.type))
const paymentOptions=computed(()=>paymentChoices.filter(choice=>choice.every!==0||needsEnd.value))
function choosePayment(index:number){paymentEvery.value=paymentOptions.value[index].every;if(paymentEvery.value>0)firstPayment.value=moveMonths(form.start,paymentEvery.value)}
function decimal(raw:string,label:string,positive=false){if(!/^\d{1,12}(?:\.\d{1,6})?$/.test(raw)||positive&&Number(raw)<=0)throw Error('请填写有效的'+label);return Number(raw)}
function record():Holding{
  if(!form.institution.trim())throw Error('请选择银行或填写机构名称')
  if(!Number.isFinite(day(form.start))||form.start>today.value)throw Error('请选择今天或之前的起始日')
  const end=dated.value?form.end:''
  if((needsEnd.value||end)&&!(day(end)>day(form.start)))throw Error('到期日需要晚于起始日')
  const existing=id.value?ledger.value.holdings.find(item=>item.id===id.value):undefined
  const parsedPrice=nav.value?decimal(form.price,'单位价格'):0
  let priceHistory:NavPoint[]|undefined=existing?.priceHistory?[...existing.priceHistory]:undefined
  if(nav.value&&parsedPrice>0&&Number.isFinite(day(form.priceDate))){
    const nextHist=[...(priceHistory??[])]
    if(!nextHist.length&&existing&&existing.price>0&&Number.isFinite(day(existing.priceDate))&&existing.priceDate!==form.priceDate){
      nextHist.push({date:existing.priceDate,price:existing.price})
    }
    const at=nextHist.findIndex(pt=>pt.date===form.priceDate)
    if(at>=0)nextHist[at]={date:form.priceDate,price:parsedPrice}
    else nextHist.push({date:form.priceDate,price:parsedPrice})
    nextHist.sort((a,b)=>a.date.localeCompare(b.date))
    priceHistory=nextHist.slice(-120)
  }else if(!nav.value){
    priceHistory=undefined
  }
  const holding:Holding={id:id.value||'draft',type:form.type,institution:form.institution.trim(),name:form.name.trim()||kinds[form.type],principal:parseMoney(form.principal),rate:nav.value?0:decimal(form.rate,'利率'),start:form.start,end,basis:form.basis,certificate:form.certificate,renew:form.renew,reminder:end&&form.reminder!==''?Number(form.reminder):null,include:!nav.value&&form.include,method:form.method,face:form.type==='bond'?parseMoney(form.face):0,units:nav.value?decimal(form.units,'份额',true):0,price:parsedPrice,previous:nav.value&&form.previous!==''?decimal(form.previous,'上次估值'):null,priceDate:form.priceDate,...(priceHistory?{priceHistory}:{}),receipts:existing?.receipts??[],...(existing?.status?{status:existing.status}:{})}
  if(holding.rate>100)throw Error('年利率最大为 100%')
  if(holding.reminder!==null&&(!Number.isInteger(holding.reminder)||holding.reminder<0||holding.reminder>365))throw Error('提醒天数应为 0 至 365')
  if(nav.value&&(!Number.isFinite(day(form.priceDate))||form.priceDate<form.start||form.priceDate>today.value))throw Error('估值日期应在起始日和今天之间')
  if(nav.value&&[holding.price,holding.previous??0].some(price=>!Number.isSafeInteger(Math.round(price*holding.units*100))||price*holding.units*100>1e13))throw Error('持仓市值超出可记录范围')
  if(holding.receipts.some(receipt=>receipt.period<form.start||receipt.date<form.start))throw Error('起始日期晚于已有的收益记录')
  if(holding.receipts.some(receipt=>receipt.periodEnd&&(nav.value||end&&receipt.periodEnd>end)))throw Error('已有按期间登记的收益，请先核对计息期间与资产类型、到期日')
  holding.payment=scheduled.value?makePaymentPlan(paymentEvery.value,firstPayment.value,end):undefined
  validatePaymentPlan(holding)
  return holding
}
const preview=computed(()=>{try{const holding=record(),info=valuation(holding,today.value);return info.floating?'持仓市值 '+dMoney(info.value)+' · 浮盈 '+dMoney(info.pnl):(info.reference?'参考日收益 ':'日均利息 ')+dMoney(info.daily)+(info.maturity!==null?' · 全期预计收益 '+dMoney(info.maturity):'')}catch{return ''}})
function nextStep(){try{if(!form.institution.trim())throw Error('请选择银行或填写机构名称');parseMoney(form.principal);error.value='';step.value=1}catch(problem){error.value=(problem as Error).message}}
function submit(){if(saving.value||missing.value)return;try{const holding=record();if(!id.value)holding.id=uuid();saving.value=true;edit(data=>{if(id.value){const index=data.holdings.findIndex(item=>item.id===holding.id);if(index<0)throw Error('资产已移除');data.holdings[index]=holding}else{createHoldingWithFunding(data,holding,today.value,{sourceAccountId:sourceAccountId.value||undefined,transferEntryId:uuid()})}});notify(sourceAccountId.value&&!id.value?'资产已保存并同步扣减来源账户':'资产已保存');if(id.value)back('assets');else go('holding',{id:holding.id},true)}catch(problem){saving.value=false;error.value=(problem as Error).message}}
</script>
<template><PageShell active="assets" :title="id?'编辑资产':'新增资产'" parent="assets" editing><view class="limited form-grid holding-form"><view class="seg full holding-steps"><button class="chip" :class="{on:step===0}" :aria-pressed="step===0" @click="step=0">资产资料</button><button class="chip" :class="{on:step===1}" :aria-pressed="step===1" @click="nextStep">收益与付息</button></view><template v-if="step===0">
  <view class="field full"><text class="field-label">常见产品模板（点选快速预设）</text><view class="choices"><button v-for="p in ASSET_PRESETS" :key="p.id" class="chip" @click="applyPreset(p)">{{p.name}}</button></view></view>
  <ChipField label="资产类型" :options="kindLabels" :index="kindKeys.indexOf(form.type)" @choose="chooseType"/>
  <ChipField v-if="form.type==='wealth'" label="收益依据" :options="['参考年化','单位净值']" :index="form.method==='nav'?1:0" @choose="form.method=$event?'nav':'reference'"/>
  <view class="field full"><text class="field-label">银行 / 机构</text><input v-model="form.institution" maxlength="60" placeholder="搜索或输入机构名称"/><view class="toolbar choices"><button v-for="bank in institutions" :key="bank" class="chip" :class="{on:bank===form.institution}" @click="form.institution=bank">{{bank}}</button></view></view>
  <label class="field"><text class="field-label">产品名称（选填）</text><input v-model="form.name" maxlength="60" :placeholder="kinds[form.type]"/></label>
  <label class="field"><text class="field-label">{{nav||form.type==='bond'?'买入成本':'本金 / 余额'}}（元）</text><input v-model="form.principal" type="digit" placeholder="0.00"/></label>
  <view v-if="!id&&activeAccounts.length" class="field full"><text class="field-label">资金来源账户（选填，保存时自动记一笔转出流水，避免总资产重复计算）</text><view class="choices"><button class="chip" :class="{on:!sourceAccountId}" @click="sourceAccountId=''">不联动账户</button><button v-for="acct in activeAccounts" :key="acct.id" class="chip" :class="{on:sourceAccountId===acct.id}" @click="sourceAccountId=acct.id">{{acct.name}}</button></view></view>
  </template><template v-else><label v-if="form.type==='bond'" class="field"><text class="field-label">票面总额（元）</text><input v-model="form.face" type="digit"/></label>
  <template v-if="nav"><label class="field"><text class="field-label">份额 / 股数</text><input v-model="form.units" type="digit"/></label><label class="field"><text class="field-label">最新单位净值 / 股价</text><input v-model="form.price" type="digit"/></label><DateField v-model="form.priceDate" label="估值日期" :end="today"/></template>
  <label v-else class="field"><text class="field-label">{{form.type==='wealth'?'参考年化':'年利率'}}（%）</text><input v-model="form.rate" type="digit" placeholder="例如 2.5"/><button v-if="rememberedRate!==null" class="text-btn" @click="form.rate=String(rememberedRate)">用上次 {{rememberedRate}}%</button></label>
  <DateField v-model="form.start" label="起始日" :end="today"/><view v-if="dated"><DateField v-model="form.end" label="到期日"/><view class="choices"><button v-for="m in [3,6,12,24,36,60]" :key="m" class="chip" @click="quickTerm(m)">{{m>=12?(m/12)+'年':m+'个月'}}</button></view><button v-if="!needsEnd && form.end" class="text-btn" @click="form.end=''">清除到期日</button></view>
  <template v-if="scheduled"><ChipField label="合同付息周期" :options="paymentOptions.map(option=>option.label)" :index="paymentOptions.findIndex(option=>option.every===paymentEvery)" @choose="choosePayment"/>
    <DateField v-if="paymentEvery>0" v-model="firstPayment" label="首次付息日" :start="form.start" :end="form.end||undefined"/>
    <text class="meta full">按合同填写。计划只用于核对收益，收到钱后再确认到账；实际结息额以回单为准。</text>
  </template>
  <button class="text-btn full" @click="advanced=!advanced">{{advanced?'收起':'更多设置'}} · 凭证与收益</button>
  <template v-if="advanced">
    <ChipField v-if="['term','demand'].includes(form.type)" label="存款凭证" :options="certificates" :index="certificates.indexOf(form.certificate)" @choose="form.certificate=certificates[$event]"/>
    <ChipField v-if="!nav" label="计息方式" :options="bases" :index="form.basis" @choose="form.basis=$event"/>
    <ChipField v-if="form.type==='term'" label="到期处理" :options="renewals" :index="form.renew" @choose="form.renew=$event"/>
    <label v-if="dated" class="field"><text class="field-label">提前提醒（天）</text><input v-model="form.reminder" type="number" placeholder="留空关闭，0 为当天"/></label>
    <label v-if="nav" class="field"><text class="field-label">上次单位净值 / 股价（选填）</text><input v-model="form.previous" type="digit"/></label>
    <SwitchField v-else v-model="form.include" label="计入按日均摊预算"/>
  </template></template><text v-if="preview" class="meta full">{{preview}}</text><text v-if="error" class="error full" role="alert">{{error}}</text><button v-if="step===0" class="primary full" :disabled="missing" @click="nextStep">下一步：收益与付息</button><view v-else class="toolbar full holding-save"><button class="secondary" @click="step=0">上一步</button><button class="primary" :disabled="saving||missing" @click="submit">保存资产</button></view>
</view></PageShell></template>
<style>.holding-steps{justify-content:center}.holding-steps .chip{flex:1}.holding-save{margin:0;display:flex}.holding-save>.primary{flex:1}.holding-form .choices{margin:12px 0 0}.holding-form>.text-btn{min-height:36px}</style>
