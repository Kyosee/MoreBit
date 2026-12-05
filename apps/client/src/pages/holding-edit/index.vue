<script setup lang="ts">
import { t } from '../../domain/i18n'
import { computed, reactive, ref, watch } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import ChipField from '../../components/ChipField.vue'
import SwitchField from '../../components/SwitchField.vue'
import AssetImport from '../../components/AssetImport.vue'
import type { AssetDraft } from '../../domain/asset-import'
import { accountBalance } from '../../domain/accounts'
import { recordHoldingAmount, recordHoldingReturn } from '../../domain/portfolio'
import { banks, bases, certificates, day, isNav, kinds, moveMonths, parseMoney, renewals, valuation, type Holding, type Kind, type QuoteBinding } from '../../domain/finance'
import { ASSET_CATEGORIES, ASSET_PRESETS, createHoldingWithFunding, rememberedAssetRate, updateHolding, type AssetPreset } from '../../domain/holdings'
import { fetchMarketQuote, quoteFitsHolding, type MarketQuote } from '../../domain/market'
import { requestMarket } from '../../domain/market-transport'
import { makePaymentPlan, paymentChoices, validatePaymentPlan } from '../../domain/payments'
import { activeCurrency, activeProfileId, edit, formatMoney, ledger, today, uuid } from '../../domain/store'
import { back, go, notify } from '../../domain/navigation'

const dMoney = (cents: number) => formatMoney(cents, false)
const kindKeys = Object.keys(kinds) as Kind[]
const id = ref(''), error = ref(''), advanced = ref(false), saving = ref(false), missing = ref(false)
const search = ref(''), showBanks = ref(false), presetId = ref(''), sourceAccountId = ref('')
const picking = ref(true), searchOpen = ref(false), customName = ref(''), productDetails = ref(false), fundingOpen = ref(false), quoteOpen = ref(false), datesOpen = ref(false)
const importOpen=ref(false), imported=ref<AssetDraft>(), importConfirmed=ref(false), returnDate=ref(''), returnAmount=ref(''), amountDate=ref(today.value), duplicateChoice=ref('')
const paymentEvery = ref(0), firstPayment = ref(moveMonths(today.value, 1))
const profile = activeProfileId.value
let lookupVersion = 0
let original: Holding | undefined
onUnload(() => { lookupVersion++ })
const form = reactive({ type: 'term' as Kind, institution: '', name: '', principal: '', rate: '', start: today.value, end: moveMonths(today.value, 12), basis: 0, basisConfirmed:false, amountOnly:false, renew: 0, certificate: certificates[0], include: false, reminder: '7', method: 'reference' as Holding['method'], face: '', units: '', price: '', previous: '', priceDate: today.value, cashManagement: false })
const nav = computed(() => isNav(form as unknown as Holding))
const amountOnly = computed(() => form.type === 'other'||form.amountOnly)
watch(amountDate,value=>{if(!id.value&&amountOnly.value&&form.start>value)form.start=value})
watch(returnDate,value=>{if(!id.value&&imported.value&&!imported.value.start&&value&&value<form.start)form.start=value})
const productLabel = computed(() => form.name.trim() || t(kinds[form.type]))
const needsEnd = computed(() => ['term', 'bond'].includes(form.type))
const dated = computed(() => needsEnd.value || form.type === 'wealth')
const activeAccounts = computed(() => [...(ledger.value.accounts ?? [])].filter(a => !a.archived && a.kind !== 'credit').sort((a, b) => a.order - b.order))
const presets = computed(() => {
  const term = search.value.trim().toLowerCase()
  return ASSET_PRESETS.filter(p => [p.name, t(p.name), p.institution, t(p.institution), p.description, p.fundCode].some(value => value?.toLowerCase().includes(term)))
})
const institutions = computed(() => [...new Set([...ledger.value.holdings.map(item => item.institution).reverse(), ...banks])].filter(name => name && (!form.institution || [name, t(name)].some(text => text.includes(form.institution.trim())))).slice(0, showBanks.value || form.institution ? 50 : 8))
const rememberedRate = computed(() => {
  const months = (Number(form.end.slice(0, 4)) - Number(form.start.slice(0, 4))) * 12 + Number(form.end.slice(5, 7)) - Number(form.start.slice(5, 7))
  const term = months > 0 && form.end === moveMonths(form.start, months) ? months : null
  return rememberedAssetRate(ledger.value, form.institution, term, form.type)
})
const scheduled = computed(() => ['term', 'demand', 'bond'].includes(form.type))
const paymentOptions = computed(() => paymentChoices.filter(choice => choice.every !== 0 || needsEnd.value))
const canQuote = computed(() => !form.amountOnly&&(['fund', 'stock'].includes(form.type) || form.type === 'wealth' && form.method === 'reference'))
const sourcePreview=computed(()=>{const account=activeAccounts.value.find(item=>item.id===sourceAccountId.value);if(!account)return '';try{const before=accountBalance(ledger.value,account,today.value);return t('保存后余额：{0} → {1}', { '0': dMoney(before), '1': dMoney(before-parseMoney(form.principal)) })}catch{return ''}})
function receiveDraft(draft:AssetDraft){
  if(imported.value||form.principal||form.name){
    uni.showModal({title:t('使用新的识别草稿？'),content:t('当前填写的名称、金额和日期将替换为新草稿，请先确认已经核对。'),success:result=>{if(result.confirm)applyDraft(draft)}})
  }else applyDraft(draft)
}
function applyDraft(draft:AssetDraft){
  if(profile!==activeProfileId.value){error.value=t('当前账本已切换，请重新打开资产');return}
  imported.value=draft;importConfirmed.value=false;returnDate.value=draft.returnDate||'';duplicateChoice.value=''
  const currencyMismatch=!!draft.currency&&draft.currency!==activeCurrency.value
  returnAmount.value=currencyMismatch?'':draft.dailyReturn||''
  clearQuote();picking.value=false;productDetails.value=true;form.type=draft.type||'other';form.amountOnly=['fund','stock','wealth'].includes(form.type);form.method='reference'
  form.name=draft.name||'';form.institution=draft.institution||'';form.principal=currencyMismatch?'':draft.amount||''
  form.rate=form.amountOnly?'':draft.rate||'';form.start=draft.start||draft.returnDate||today.value;form.end=draft.end||'';form.priceDate=draft.priceDate||today.value
  amountDate.value=today.value
  form.basisConfirmed=false;form.include=false;form.units='';form.price='';form.previous='';form.face='';sourceAccountId.value='';paymentEvery.value=-1
  quoteCode.value=draft.code||'';datesOpen.value=true;error.value=''
}
const duplicates=computed(()=>id.value?[]:ledger.value.holdings.filter(item=>item.status!=='matured'&&item.name===productLabel.value&&(!form.institution||item.institution===form.institution)))
const quote = ref<QuoteBinding>(), quoteCode = ref(''), candidate = ref<MarketQuote>(), quoteError = ref(''), lookingUp = ref(false)
const quotedValue = ref('')

function clearQuote() {
  lookupVersion++; lookingUp.value = false; quote.value = undefined; candidate.value = undefined; quoteError.value = ''; quoteCode.value = ''; quotedValue.value = ''
}
function setRecordingMode(type: Kind, method: Holding['method']) {
  const wasCost = nav.value || ['term', 'bond'].includes(form.type)
  form.type = type; form.method = method
  form.amountOnly=['fund','stock'].includes(type)&&method==='reference'
  // Current value and purchase cost are different amounts, including when a quote changes the type.
  if (wasCost !== (nav.value || ['term', 'bond'].includes(type))) form.principal = ''
}
function applyPreset(p: AssetPreset) {
  clearQuote(); presetId.value = p.id; picking.value = false; productDetails.value = !p.institution; quoteOpen.value = false; datesOpen.value = false; error.value = ''; showBanks.value = false; sourceAccountId.value = ''
  setRecordingMode(p.type, ['fund','stock'].includes(p.type)?'reference':p.method); form.name = t(p.name); form.basis = p.basis; form.certificate = p.certificate
  form.basisConfirmed=false;form.cashManagement = !!p.cashManagement; form.include = false
  form.institution = p.institution ? t(p.institution) : p.type === 'stock' ? t('证券账户') : p.type === 'fund' ? t('基金账户') : ''
  form.end = p.termMonths ? moveMonths(form.start, p.termMonths) : ''
  form.rate = ''; paymentEvery.value = p.paymentEvery
  form.units = ''; form.price = ''; form.previous = ''; form.face = ''
  if (p.paymentEvery > 0) firstPayment.value = moveMonths(form.start, p.paymentEvery)
  quoteCode.value = p.fundCode ?? ''
}
function chooseCategory(preset: string) {
  if (presetId.value === preset) { picking.value = false; form.name = customName.value.trim(); return }
  const product = ASSET_PRESETS.find(item => item.id === preset)!
  applyPreset(product)
  form.name = customName.value.trim()
  productDetails.value = false
}
function useCustomName() {
  customName.value = search.value.trim(); search.value = ''; searchOpen.value = false
}
function chooseType(index: number) {
  if (kindKeys[index] === form.type) return
  clearQuote(); presetId.value = ''; form.cashManagement = false
  setRecordingMode(kindKeys[index], 'reference')
  form.include = false;form.basisConfirmed=false
  form.end = ''; form.rate = ''; form.units = ''; form.price = ''; form.previous = ''; form.face = ''; sourceAccountId.value = ''
  paymentEvery.value = form.type === 'term' ? 0 : -1
  datesOpen.value = false; error.value = ''
}
function chooseMethod(index: number) {
  const method = index ? 'nav' : 'reference'
  if (form.method === method) return
  clearQuote(); setRecordingMode(form.type, method); error.value = ''
  if (method === 'nav') {
    form.cashManagement = false
    if (form.units === '0') form.units = ''
    if (form.price === '0') form.price = ''
  }
}
function quickTerm(months: number) { form.end = moveMonths(form.start, months) }
function choosePayment(index: number) {
  const every = paymentOptions.value[index].every
  if (paymentEvery.value === every) return
  paymentEvery.value = every
  if (every > 0) firstPayment.value = moveMonths(form.start, every)
}

onLoad(options => {
  if (!options?.id) return
  id.value = String(options.id)
  picking.value = false
  const holding = ledger.value.holdings.find(item => item.id === id.value)
  if (!holding) { missing.value = true; error.value = t('该项资产已移除'); return }
  original = JSON.parse(JSON.stringify(holding)) as Holding
  Object.assign(form, { ...holding, cashManagement: !!holding.cashManagement, principal: String(holding.principal / 100), rate: holding.rateUnknown ? '' : String(holding.rate), face: String(holding.face / 100), units: String(holding.units), price: String(holding.price), previous: holding.previous === null ? '' : String(holding.previous), reminder: holding.reminder === null ? '' : String(holding.reminder) })
  form.amountOnly=!!holding.amountOnly;form.basisConfirmed=holding.basisConfirmed!==false;productDetails.value=true
  amountDate.value=holding.amountDate||today.value
  paymentEvery.value = holding.payment?.every ?? -1; firstPayment.value = holding.payment?.first || moveMonths(holding.start, 1)
  datesOpen.value = !!holding.end
  quote.value = holding.quote ? { ...holding.quote } : undefined; quoteCode.value = holding.quote?.code ?? ''
  quotedValue.value = nav.value ? `${form.price}|${form.priceDate}` : form.rate
})

async function lookupQuote() {
  const version = ++lookupVersion, code = quoteCode.value.trim()
  lookingUp.value = true; quoteError.value = ''; candidate.value = undefined
  try {
    const result = await fetchMarketQuote(form.type === 'stock' ? 'stock' : 'fund', code, today.value, requestMarket)
    if (version === lookupVersion && code === quoteCode.value.trim()) candidate.value = result
  } catch (problem) { if (version === lookupVersion) quoteError.value = (problem as Error).message }
  finally { if (version === lookupVersion) lookingUp.value = false }
}
function confirmQuote() {
  const result = candidate.value
  if (!result) return
  if (result.kind !== 'money' && result.date < form.start) { datesOpen.value = true; quoteError.value = t('最新公布日期早于起始日，请按实际持有日期填写，或稍后再绑定'); return }
  setRecordingMode(result.kind === 'money' ? 'wealth' : result.kind, result.kind === 'money' ? 'reference' : 'nav')
  form.cashManagement = result.kind === 'money'; form.include = false; paymentEvery.value = -1
  if (result.kind !== 'money') form.end = ''
  if (!form.name || ASSET_PRESETS.some(p => p.id === presetId.value && t(p.name) === form.name)) form.name = result.name
  if (!form.institution) form.institution = result.kind === 'stock' ? t('证券账户') : t('基金账户')
  if (result.kind === 'money') form.rate = String(result.rate)
  else { form.price = String(result.price); form.priceDate = result.date }
  quote.value = { kind: result.kind, code: result.code, name: result.name, auto: true, date: result.date, ...(result.kind === 'money' ? { incomePer10k: result.incomePer10k } : {}) }
  quotedValue.value = nav.value ? `${form.price}|${form.priceDate}` : form.rate
  quoteError.value = ''; candidate.value = undefined
}
function decimal(raw: string, label: string, positive = false) {
  if (!/^\d{1,12}(?:\.\d{1,6})?$/.test(raw) || positive && Number(raw) <= 0) throw Error(t('请填写有效的{label}', { label: label }))
  return Number(raw)
}
function record(): Holding {
  if (profile !== activeProfileId.value) throw Error(t('当前账本已切换，请返回后重新打开资产'))
  if(imported.value&&!importConfirmed.value)throw Error(t('请先核对截图中的金额、日期和币种，再勾选确认'))
  if (amountOnly.value && !form.name.trim()) throw Error(t('给这项资产起个名称，方便以后找到它'))
  if (!Number.isFinite(day(form.start)) || form.start > today.value) throw Error(t('请选择今天或之前的起始日'))
  const end = dated.value ? form.end : ''
  if (needsEnd.value && !end) throw Error(t('请选择到期日，或点击存期快捷填写'))
  if ((needsEnd.value || end) && !(day(end) > day(form.start))) throw Error(t('到期日需要晚于起始日'))
  const existing = id.value ? ledger.value.holdings.find(item => item.id === id.value) : undefined
  const holding: Holding = {
    ...existing, id: id.value || 'draft', type: form.type, institution: form.institution.trim(), name: productLabel.value.trim(), principal: parseMoney(form.principal), rate: nav.value || amountOnly.value || !form.rate.trim() ? 0 : decimal(form.rate, t('年收益率')), rateUnknown: !nav.value && !amountOnly.value && !form.rate.trim(), start: form.start, end, basis: form.basis, certificate: form.certificate, renew: form.renew, reminder: end && form.reminder !== '' ? Number(form.reminder) : null, include: !nav.value && !amountOnly.value && !!form.rate.trim() && form.include, method: form.method, face: form.type === 'bond' ? parseMoney(form.face || form.principal) : 0, units: nav.value ? decimal(form.units, t('持有份额 / 股数'), true) : 0, price: nav.value ? decimal(form.price, t('单位净值 / 股价'), true) : 0, previous: nav.value && form.previous !== '' ? decimal(form.previous, t('上次价格')) : null, priceDate: form.priceDate, cashManagement: form.type === 'wealth' && form.method === 'reference' && form.cashManagement, receipts: existing?.receipts ?? [],
    quote: quote.value ? { ...quote.value } : undefined,
    amountOnly:form.amountOnly||undefined,basisConfirmed:form.basisConfirmed,amountDate:amountDate.value,
  }
  if (holding.rate > 100) throw Error(t('年收益率最大为 100%'))
  if(!Number.isFinite(day(amountDate.value))||amountDate.value<form.start||amountDate.value>today.value)throw Error(t('金额日期应在开始记录日至今天之间'))
  if (holding.reminder !== null && (!Number.isInteger(holding.reminder) || holding.reminder < 0 || holding.reminder > 365)) throw Error(t('提醒天数应为 0 至 365'))
  if (nav.value && (!Number.isFinite(day(form.priceDate)) || form.priceDate < form.start || form.priceDate > today.value)) throw Error(t('价格日期应在起始日和今天之间'))
  if (nav.value) {
    if ((holding.previous ?? 0) * holding.units * 100 > 1e13) throw Error(t('持仓市值超出可记录范围'))
  }
  holding.priceHistory = undefined
  if (holding.quote && !quoteFitsHolding(holding, holding.quote.kind)) throw Error(t('产品类型已改变，请移除原行情关联后重新查询'))
  if (holding.quote && quotedValue.value !== (nav.value ? `${form.price}|${form.priceDate}` : form.rate)) {
    delete holding.quote.date; delete holding.quote.incomePer10k
  }
  if (holding.receipts.some(receipt => receipt.period < form.start || receipt.date < form.start)) throw Error(t('起始日期晚于已有的收益记录'))
  if (holding.receipts.some(receipt => receipt.periodEnd && (nav.value || end && receipt.periodEnd > end))) throw Error(t('已有按期间登记的收益，请核对资产类型及到期日'))
  holding.payment = scheduled.value ? makePaymentPlan(paymentEvery.value, firstPayment.value, end) : undefined
  validatePaymentPlan(holding)
  return holding
}
const preview = computed(() => {
  try {
    const holding = record(), info = valuation(holding, today.value)
    if (amountOnly.value) return t('仅记录当前金额，不估算收益；以后可修改类型并补充资料。')
    if (holding.rateUnknown) return t('先记录金额，收益率可以以后再补充。')
    if(!nav.value&&!form.basisConfirmed)return t('已记录金额；确认合同计息方式后才会估算收益。')
    return info.floating ? t('持仓市值 {value} · 持仓盈亏 {pnl}', { value: dMoney(info.value), pnl: dMoney(info.pnl) }) : info.reference ? t('参考日收益 {daily}', { daily: dMoney(info.daily) }) : t('日均利息 {daily}', { daily: dMoney(info.daily) })
  } catch { return '' }
})
function submit() {
  if (saving.value || missing.value) return
  try {
    if(profile!==activeProfileId.value)throw Error(t('当前账本已切换，请重新打开资产'))
    if(duplicates.value.length&&!duplicateChoice.value)throw Error(t('已有同名资产，请选择更新已有或新增另一笔'))
    if(imported.value&&!importConfirmed.value)throw Error(t('请先核对截图中的金额、日期和币种'))
    const target=duplicates.value.find(item=>item.id===duplicateChoice.value)
    const holding = target?{...target}:record(); if (!id.value&&!target) holding.id = uuid(); saving.value = true
    edit(data => {
      if(target)recordHoldingAmount(data.holdings.find(item=>item.id===target.id)!,parseMoney(form.principal),amountDate.value,today.value)
      else if (id.value) updateHolding(data, holding, today.value, original)
      else createHoldingWithFunding(data, holding, today.value, { sourceAccountId: sourceAccountId.value || undefined, transferEntryId: uuid() })
      if(imported.value&&returnAmount.value.trim()){
        if(!returnDate.value)throw Error(t('填写收益金额后，请选择它对应的日期；不导入时清空收益金额'))
        const raw=returnAmount.value.trim(), cents=parseMoney(raw.replace(/^[-+]/,''),true)*(raw.startsWith('-')?-1:1)
        recordHoldingReturn(data.holdings.find(item=>item.id===holding.id)!,{date:returnDate.value,cents,source:'screenshot'},today.value)
      }
    })
    notify(id.value||target ? t('资产修改已保存') : t('资产已添加'))
    if (id.value) back('assets'); else go('holding', { id: holding.id }, true)
  } catch (problem) { saving.value = false; error.value = (problem as Error).message }
}
</script>

<template>
  <PageShell active="assets" :title="id ? t('编辑资产') : t('添加资产')" parent="assets" editing>
    <view class="holding-workspace" :class="{'has-import':importOpen}"><view class="holding-import-column">
    <view v-if="!id" class="holding-import-wrap"><button class="secondary" :aria-expanded="importOpen" @click="importOpen=!importOpen">{{importOpen?t('收起截图工具'):t('截图自动填写')}}</button><AssetImport v-if="importOpen" @draft="receiveDraft"/></view>
    <view v-if="imported" class="notice holding-import-wrap"><text class="strong">{{t('待核对草稿')}}</text><text v-for="warning in imported.warnings" :key="warning" class="meta" style="display:block">{{warning}}</text><text class="meta" style="display:block">{{t('{0} 当前账本：{activeCurrency}。名称、金额与日期均可修改。', { '0': (imported.currency?t('截图币种：{currency}', { currency: imported.currency }):t('截图未明确币种，请确认与当前账本一致。')), activeCurrency: activeCurrency })}}</text><text v-if="imported.currency&&imported.currency!==activeCurrency" class="error">{{t('币种不一致，金额与收益已留空，请换算后手动填写。')}}</text><label class="field"><text class="field-label">{{t('当日收益（选填，亏损填负数）')}}</text><input v-model="returnAmount" type="text" inputmode="decimal" :placeholder="t('留空不导入收益')"/></label><DateField v-if="returnAmount" v-model="returnDate" :label="t('这笔收益对应哪一天')" :end="today"/><SwitchField v-model="importConfirmed" :label="t('已核对金额、日期和币种')" :tip="t('开启仅表示已检查草稿，点击保存资产后才会写入账本。')"/></view>
    </view><view v-if="picking&&!id" class="limited holding-picker">
      <view class="field">
        <text class="meta">{{t('1 / 2 · 选择类型')}}</text>
        <text class="h2">{{t('想记录哪类资产？')}}</text>
        <text class="meta">{{t('不限银行和产品。不确定类型，也能先记金额。')}}</text>
        <view v-if="customName" class="custom-product"><text class="strong">{{customName}}</text><text class="meta">{{t('选一个合适的类型继续')}}</text><button class="text-btn" @click="customName=''">{{t('清除名称')}}</button></view>
        <view class="preset-grid category-grid"><button v-for="category in ASSET_CATEGORIES" :key="category.preset" class="preset-card" @click="chooseCategory(category.preset)"><text class="strong">{{t(category.name)}}</text><text class="meta">{{category.description}}</text></button></view>
        <button class="text-btn holding-disclosure preset-toggle" :aria-expanded="searchOpen" @click="searchOpen=!searchOpen">{{t('按产品名称找快捷模板')}}<text class="meta">{{searchOpen?t('收起'):t('选填 ›')}}</text></button>
        <view v-if="searchOpen" class="field">
          <text class="meta">{{t('模板只帮助填资料，没找到的产品也可以自行添加。')}}</text>
          <input v-model="search" class="preset-search" :aria-label="t('搜索快捷模板')" :placeholder="t('输入产品名称、机构或基金代码')" maxlength="60"/>
          <view v-if="search.trim()&&presets.length" class="preset-grid"><button v-for="p in presets" :key="p.id" class="preset-card" @click="applyPreset(p)"><text class="strong">{{t(p.name)}}</text><text class="meta">{{t(p.institution)||p.description||t(kinds[p.type])}}</text></button></view>
          <text v-if="search.trim()&&!presets.length" class="meta">{{t('未找到快捷模板，仍可使用这个名称。')}}</text>
          <button v-if="search.trim()" class="secondary" @click="useCustomName">{{t('用“{0}”选择类型', { '0': (search.trim()) })}}</button>
        </view>
        <view class="account-hint"><text class="meta">{{t('日常收付款的银行卡、现金和钱包余额，记在“资金账户”；单独跟踪存款或投资及其收益，记在这里。同一笔钱只记一处。')}}</text><button class="text-btn" @click="go('accounts')">{{t('管理日常资金账户 ›')}}</button></view>
      </view>
    </view>
    <view v-else class="limited form-grid holding-form">
      <view class="selected-product full"><view class="stack"><text class="meta">{{id?t('修改已有记录'):t('2 / 2 · 填写资料')}}</text><text class="h2">{{productLabel}}</text><text v-if="form.institution" class="meta">{{t(form.institution)}}</text></view><button v-if="!id" class="text-btn" @click="picking=true;customName=form.name">{{t('更换类型')}}</button></view>
      <template v-if="['wealth','fund','stock'].includes(form.type)"><ChipField :label="t('怎样记录这笔资产？')" :options="[t('先记当前金额'),t('补充份额与成本')]" :index="nav?1:0" @choose="chooseMethod"/><text class="meta full">{{nav?t('实际买入花费是成本，不是当前市值；结合份额和价格计算盈亏。'):t('只填当前金额也能保存。成本未知时不计算浮盈，之后可补资料。')}}</text></template>
      <text v-if="form.type==='fund'&&nav" class="meta full">{{t('按持仓详情填写份额和净值。按实时交易价格显示的产品可选择“股票 / 场内基金”。')}}</text>
      <text v-if="form.type==='stock'&&nav" class="meta full">{{t('按证券持仓填写股数或份额、当前交易价格。')}}</text>
      <text v-if="form.type==='demand'" class="meta full">{{t('这里单独跟踪本金和利息。日常收付款的银行卡余额请记在“资金账户”，同一笔钱只记一处。')}}</text>
      <DateField v-if="amountOnly&&advanced" v-model="form.start" :label="t('开始持有 / 记录日期')" :end="today"/>
      <text v-if="form.type==='bond'" class="meta full">{{t('这里按债券票面利率和期限估算利息。债券基金请选“基金（场外）”或“股票 / 场内基金”。')}}</text>
      <label v-if="productDetails||amountOnly" class="field full"><text class="field-label">{{amountOnly?t('资产名称'):t('产品名称（选填）')}}</text><input v-model="form.name" maxlength="60" :placeholder="amountOnly?t('起个方便自己识别的名称'):productLabel"/></label>
      <view v-if="productDetails" class="field full"><text class="field-label">{{t('银行 / 平台 / 机构（选填）')}}</text><input v-model="form.institution" maxlength="60" :placeholder="t('可填写任意机构，不限于预设')"/><button class="text-btn" :aria-expanded="showBanks" @click="showBanks=!showBanks">{{showBanks?t('收起常用机构'):t('选择常用银行 / 平台')}}</button><view v-if="showBanks" class="choices"><button v-for="bank in institutions" :key="bank" class="chip" :class="{on:bank===form.institution||t(bank)===form.institution}" @click="form.institution=t(bank);showBanks=false">{{t(bank)}}</button><text v-if="!institutions.length" class="meta">{{t('没有匹配的预设，保留输入的名称即可。')}}</text><button v-if="form.institution" class="text-btn" @click="form.institution=''">{{t('重新选择')}}</button></view></view>
      <label class="field full amount-field"><text class="field-label">{{t('{0}（元）', { '0': (amountOnly||form.type==='wealth'&&!nav?t('当前记录金额'):nav||form.type==='bond'?t('买入时一共花了多少'):form.type==='term'?t('存入本金'):t('当前余额')) })}}</text><input v-model="form.principal" type="digit" placeholder="0.00"/></label>
      <DateField v-if="amountOnly||imported" v-model="amountDate" :label="t('这个金额对应哪一天')" :start="form.start" :end="today"/>
      <view v-if="duplicates.length" class="notice full"><text class="strong">{{t('已有同名资产')}}</text><text class="meta">{{t('同一笔持仓可更新金额；同款产品的不同存单可新增另一笔。')}}</text><view class="choices"><template v-for="item in duplicates" :key="item.id"><button v-if="!isNav(item)" class="chip" :class="{on:duplicateChoice===item.id}" @click="duplicateChoice=item.id">{{t('更新已有 · {0} · {start}', { '0': (dMoney(item.principal)), start: item.start })}}</button><button v-else class="chip" @click="go('holding',{id:item.id})">{{t('查看并更新已有份额资产')}}</button></template><button class="chip" :class="{on:duplicateChoice==='new'}" @click="duplicateChoice='new'">{{t('新增另一笔')}}</button></view><text v-if="duplicateChoice&&duplicateChoice!=='new'" class="meta">{{t('本次更新当前金额、金额日期及填写的每日收益，不会再次扣款。')}}</text></view>
      <text v-if="id&&ledger.holdings.find(item=>item.id===id)?.fundingEntryId" class="meta full">{{t('{0}日常金额变化请在资产详情选择“更新当前金额”。', { '0': (ledger.holdings.find(item=>item.id===id)?.fundingPrincipal!==undefined?t('此资产已有后续金额更新，原买入流水保持原金额。'):t('修正金额或买入日期会同步修正原买入流水。')) })}}</text>
      <text v-if="id&&ledger.holdings.find(item=>item.id===id)?.status==='matured'" class="meta full">{{t('此资产已结清，本金和买入日期保留原记录；名称和其他资料仍可修改。')}}</text>
      <button v-if="!id&&activeAccounts.length" class="text-btn full holding-disclosure" :aria-expanded="fundingOpen" @click="fundingOpen=!fundingOpen">{{sourceAccountId?t('已选择资金来源'):t('这笔钱已经从账户扣过了吗？')}}<text class="meta">{{fundingOpen?t('收起'):t('选填 ›')}}</text></button>
      <view v-if="!id&&activeAccounts.length&&fundingOpen" class="field full"><text class="meta">{{t('已经扣过就不再扣。选择账户后，本次保存会转出所填金额；账户余额与这笔资产合计不变。')}}</text><view class="choices"><button class="chip" :class="{on:!sourceAccountId}" @click="sourceAccountId=''">{{t('已经扣过 / 仅补记录')}}</button><button v-for="acct in activeAccounts" :key="acct.id" class="chip" :class="{on:sourceAccountId===acct.id}" @click="sourceAccountId=acct.id">{{t('从{name}转入', { name: t(acct.name) })}}</button></view><text v-if="sourcePreview" class="strong">{{sourcePreview}}</text></view>
      <button v-if="canQuote" class="text-btn full holding-disclosure" :aria-expanded="quoteOpen" @click="quoteOpen=!quoteOpen">{{form.type==='wealth'?t('参考收益与自动更新'):quote?t('行情：{0}', { '0': (quote.auto?t('自动更新'):t('手动更新')) }):t('自动更新行情')}}<text class="meta">{{quoteOpen?t('收起'):quote?t('已关联 ›'):t('选填 ›')}}</text></button>
      <view v-if="canQuote&&quoteOpen" class="field full quote-box">
        <text class="field-label">{{t('让行情自动更新（选填）')}}</text>
        <text class="meta">{{t('{0}查询只发送产品代码。', { '0': (form.type==='stock'?t('输入沪深股票或场内基金代码。'):t('输入购买平台显示的 6 位基金代码；没有对应公开代码的产品可手动填写。')) })}}</text>
        <view class="quote-search"><input v-model="quoteCode" :placeholder="form.type==='stock'?t('例如 600036'):t('例如 000693')" maxlength="12" @input="candidate=undefined"/><button class="secondary" :disabled="lookingUp||!quoteCode.trim()" @click="lookupQuote">{{lookingUp?t('查询中…'):t('查询产品')}}</button></view>
        <text v-if="quoteError" class="error" role="alert">{{quoteError}}</text>
        <view v-if="candidate" class="quote-candidate"><text class="strong">{{candidate.name}} · {{candidate.code}}</text><text class="meta">{{candidate.date}} · {{candidate.kind==='money'?t('七日年化 {rate}% · 每万份收益 {incomePer10k} 元', { rate: candidate.rate, incomePer10k: candidate.incomePer10k }):t('单位价格 {price}', { price: candidate.price })}}</text><button class="secondary" @click="confirmQuote">{{t('确认是我的产品，并填入')}}</button></view>
        <template v-if="quote"><text class="strong">{{t('已关联 {name} · {code}', { name: t(quote.name), code: quote.code })}}</text><SwitchField v-model="quote.auto" :label="t('自动更新行情')"/><text class="meta">{{t('打开应用时及前台每 5 分钟检查；显示来源公布的数据日期。只更新价格或参考收益，不改变金额、份额或到账记录。{0}', { '0': (quote.kind==='stock'?t('来源：腾讯财经。'):t('来源：天天基金。')) })}}</text><button class="text-btn" @click="clearQuote">{{t('移除行情关联')}}</button></template>
      </view>
      <template v-if="nav"><label class="field"><text class="field-label">{{form.type==='stock'?t('持有股数 / 份额'):t('持有份额')}}</text><input v-model="form.units" type="digit" :placeholder="t('在购买平台的持仓详情查看')"/></label><label class="field"><text class="field-label">{{form.type==='stock'?t('每股 / 每份当前价格'):t('每份净值')}}</text><input v-model="form.price" type="digit" :placeholder="canQuote?t('可通过上方查询自动填入'):t('填写购买平台显示的最新净值')"/></label><DateField v-model="form.priceDate" :label="t('价格对应日期')" :end="today"/></template>
      <label v-else-if="!amountOnly&&(form.type!=='wealth'||quoteOpen||form.rate)" class="field full"><text class="field-label">{{t('{0}（%，选填）', { '0': (form.cashManagement?t('七日年化 / 参考年收益率'):form.type==='wealth'?t('参考年收益率'):t('年利率')) })}}</text><input v-model="form.rate" type="digit" :placeholder="t('不知道可留空，以购买平台为准')"/><button v-if="rememberedRate!==null" class="text-btn" @click="form.rate=String(rememberedRate)">{{t('填入同类存款记录的 {rememberedRate}%（请核对）', { rememberedRate: rememberedRate })}}</button></label>
      <text v-if="form.type==='wealth'&&(form.rate||quoteOpen)" class="meta full">{{t('参考收益会变化；实际到账后再登记收入。')}}</text>
      <template v-if="!nav&&!amountOnly&&form.rate"><ChipField :label="t('合同按什么方式计息？')" :options="[t('暂不确定'),...bases.map(item=>t(item))]" :index="form.basisConfirmed?form.basis+1:0" @choose="form.basisConfirmed=$event>0;form.basis=Math.max(0,$event-1)"/><text class="meta full">{{t('不确定时先保存金额，暂不估算利息。365、360与对年对月以合同为准。')}}</text></template>
      <button v-if="form.type==='wealth'" class="text-btn full holding-disclosure" :aria-expanded="datesOpen" @click="datesOpen=!datesOpen">{{t('日期与期限')}}<text class="meta">{{datesOpen?t('收起'):form.end?t('到期 {end}', { end: form.end }):t('选填 ›')}}</text></button>
      <DateField v-if="!amountOnly&&(form.type!=='wealth'||datesOpen)" v-model="form.start" :label="form.type==='wealth'&&!nav?t('开始记录金额的日期'):['term','demand'].includes(form.type)?t('存入日期'):t('买入日期')" :end="today"/>
      <view v-if="dated&&(needsEnd||datesOpen)" class="field"><DateField v-model="form.end" :label="needsEnd?t('到期日'):t('到期日（没有固定期限可留空）')"/><view class="choices"><button v-for="m in [3,6,12,24,36,60]" :key="m" class="chip" @click="quickTerm(m)">{{m>=12?t('{0}年', { '0': (m/12) }):t('{m}个月', { m: m })}}</button></view><button v-if="!needsEnd&&form.end" class="text-btn" @click="form.end=''">{{t('没有固定到期日')}}</button></view>
      <view class="holding-more full"><button class="text-btn" :aria-expanded="productDetails" @click="productDetails=!productDetails">{{productDetails?t('收起资料'):amountOnly?t('补充机构'):t('修改名称 / 机构')}}</button><button class="text-btn" :aria-expanded="advanced" @click="advanced=!advanced">{{advanced?t('收起设置'):t('更多设置')}}</button></view>
      <template v-if="advanced">
        <ChipField :label="t('资产类型')" :options="Object.values(kinds).map(item=>t(item))" :index="kindKeys.indexOf(form.type)" @choose="chooseType"/>
        <label v-if="form.type==='bond'" class="field"><text class="field-label">{{t('债券票面总额（元，留空按买入金额）')}}</text><input v-model="form.face" type="digit"/></label>
        <template v-if="scheduled"><ChipField :label="t('什么时候付利息')" :options="paymentOptions.map(option=>option.label)" :index="paymentOptions.findIndex(option=>option.every===paymentEvery)" @choose="choosePayment"/><DateField v-if="paymentEvery>0" v-model="firstPayment" :label="t('首次付息日')" :start="form.start" :end="form.end||undefined"/></template>
        <ChipField v-if="['term','demand'].includes(form.type)" :label="t('存款凭证')" :options="certificates.map(item=>t(item))" :index="certificates.indexOf(form.certificate)" @choose="form.certificate=certificates[$event]"/>
        <ChipField v-if="form.type==='term'" :label="t('到期处理')" :options="renewals.map(item=>t(item))" :index="form.renew" @choose="form.renew=$event"/>
        <label v-if="dated&&form.end" class="field"><text class="field-label">{{t('提前提醒（天）')}}</text><input v-model="form.reminder" type="number" :placeholder="t('留空关闭，0 为当天')"/></label>
        <label v-if="nav" class="field"><text class="field-label">{{t('上次价格（选填）')}}</text><input v-model="form.previous" type="digit"/></label>
        <SwitchField v-else-if="!amountOnly" v-model="form.include" :label="t('将估算收益计入按日均摊预算')" :tip="t('只影响“按日均摊”的可花预算，不增加账户余额或总资产；不确定时保持关闭。')"/>
      </template>
      <text v-if="preview" class="meta full">{{preview}}</text><text v-if="error" class="error full" role="alert">{{error}}</text>
      <button class="primary full holding-save sticky-save" :disabled="saving||missing" @click="submit">{{saving?t('保存中…'):id?t('保存修改'):t('保存资产')}}</button>
    </view>
    </view>
  </PageShell>
</template>
<style>
.holding-import-wrap{max-width:760px;margin:0 auto 16px}.holding-import-wrap>.secondary{margin-bottom:12px}
.holding-workspace{min-width:0}.holding-import-column:empty{display:none}@media(min-width:1100px){.holding-workspace.has-import{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start;gap:24px}.holding-workspace.has-import .holding-import-wrap,.holding-workspace.has-import .limited{width:100%;max-width:none;margin:0 0 16px}}
.preset-toggle{margin-top:16px;gap:8px}.account-hint{margin-top:12px;border-top:1px solid var(--border);padding-top:12px}.account-hint .text-btn{min-height:36px}.custom-product{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:12px;background:var(--accent-soft);border-radius:12px;overflow-wrap:anywhere}.selected-product>.stack{min-width:0;overflow-wrap:anywhere}.category-grid .preset-card{min-height:76px}
.holding-picker,.holding-form{max-width:620px}.holding-picker .field{gap:8px}.picker-section{margin-top:16px}.selected-product{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-bottom:14px;border-bottom:1px solid var(--border)}.selected-product>.text-btn{flex:none}.amount-field input{font-size:28px;height:64px}.holding-disclosure{justify-content:space-between;border:1px solid var(--border);padding:12px;color:var(--text-main)}.holding-more{display:flex;justify-content:space-between;gap:8px;border-top:1px solid var(--border);padding-top:8px}
.holding-form .choices{margin:10px 0 0}.holding-form>.text-btn{min-height:44px}.preset-search{margin-top:12px}.preset-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px}.preset-card{display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:4px;padding:12px;border:1px solid var(--border);border-radius:14px;background:var(--surface)}.preset-card.on{border-color:var(--accent-strong);background:var(--accent-soft)}.preset-card .meta{font-size:12px}.quote-box{padding:14px;border:1px solid var(--border);border-radius:16px;gap:10px}.quote-search{display:flex;gap:8px}.quote-search input{flex:1;min-width:0}.quote-search button{flex:none}.quote-candidate{display:grid;gap:8px}.holding-save{min-height:48px}@media(max-width:360px){.preset-grid{grid-template-columns:1fr}}
</style>
