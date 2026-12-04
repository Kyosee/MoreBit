<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import SwitchField from '../../components/SwitchField.vue'
import { interest, isNav, moveMonths, parseMoney, receiptShare } from '../../domain/finance'
import { saveReceipt } from '../../domain/bookkeeping'
import { edit, formatMoney, ledger, today, uuid } from '../../domain/store'
import { back, notify } from '../../domain/navigation'
const dMoney = (cents: number) => formatMoney(cents, false)

const id = ref(''), receiptId = ref(''), date = ref(today.value), period = ref(today.value), amount = ref(''), settled = ref(false), error = ref('')
const ranged = ref(false), periodEnd = ref(today.value), accountId = ref('')
const attributionOpen = ref(false)
const saving = ref(false), missing = ref(false), removing = ref(false), draftId = uuid()

const asset = computed(() => ledger.value.holdings.find(item => item.id === id.value))
const existingReceipt = computed(() => asset.value?.receipts.find(item => item.id === receiptId.value))
const showInterestPeriod = computed(() => asset.value && !isNav(asset.value) && (asset.value.type !== 'other' || existingReceipt.value?.periodEnd || existingReceipt.value?.settled))
const activeAccounts = computed(() => [...(ledger.value.accounts ?? [])].filter(item => !item.archived && item.kind !== 'credit').sort((a, b) => a.order - b.order))

onLoad(options => {
  id.value = String(options?.id || ''); receiptId.value = String(options?.receipt || '')
  if (options?.from && options?.to) {
    attributionOpen.value = true
    ranged.value = true; period.value = String(options.from); periodEnd.value = String(options.to)
    if (String(options.to) <= today.value) date.value = String(options.to)
  }
  if (!receiptId.value) return
  const receipt = existingReceipt.value
  if (!receipt) { missing.value = true; error.value = '该笔到账记录已移除'; return }
  attributionOpen.value = true
  date.value = receipt.date; period.value = receipt.period; amount.value = String(receipt.amount / 100); settled.value = receipt.settled
  ranged.value = !!receipt.periodEnd; periodEnd.value = receipt.periodEnd || receipt.date
  accountId.value = receipt.accountId || ''
})

watch(date, (next, previous) => {
  if (!ranged.value && period.value === previous) period.value = next
})

function chooseRange(value: boolean) {
  if (value === ranged.value) return
  ranged.value = value
  if (value) {
    period.value = asset.value?.start || today.value
    periodEnd.value = asset.value?.end && asset.value.end < date.value ? asset.value.end : date.value
  } else {
    period.value = date.value
  }
}

const alreadyReceived = computed(() => ranged.value ? (asset.value?.receipts || []).filter(item => item.id !== receiptId.value && item.periodEnd && item.date <= today.value).reduce((sum, item) => sum + receiptShare(item, period.value, periodEnd.value), 0) : 0)
const suggestedInterest = computed(() => {
  const item = asset.value
  if (!item || isNav(item)) return 0
  if (ranged.value) {
    const expected = interest(item, period.value, periodEnd.value)
    return Math.max(0, expected - alreadyReceived.value)
  }
  const first = period.value.slice(0, 7) + '-01'
  return Math.max(0, interest(item, first, moveMonths(first, 1)))
})
const attribution = computed(() => {
  try {
    if (!ranged.value) return ''
    const first = date.value.slice(0, 7) + '-01'
    const cents = receiptShare({ id: 'preview', amount: parseMoney(amount.value), date: date.value, period: period.value, periodEnd: periodEnd.value, settled: settled.value }, first, moveMonths(first, 1))
    return Number.isFinite(cents) ? '其中归属 ' + date.value.slice(0, 7) + ' 的收益为 ' + dMoney(cents) : ''
  } catch { return '' }
})

function fillSuggested() {
  if (suggestedInterest.value > 0) amount.value = (suggestedInterest.value / 100).toFixed(2)
}

function submit() {
  if (saving.value || missing.value) return
  try {
    const receipt = { id: receiptId.value || draftId, amount: parseMoney(amount.value), date: date.value, period: asset.value?.type === 'other' && !receiptId.value ? date.value : period.value, settled: settled.value, ...(accountId.value ? { accountId: accountId.value } : {}), ...(ranged.value ? { periodEnd: periodEnd.value } : {}) }
    saving.value = true
    edit(data => {
      saveReceipt(data, id.value, receipt, today.value, !!receiptId.value)
    })
    notify(receiptId.value ? '到账记录已更新' : '收益已到账'); back('earnings')
  } catch (problem) {
    saving.value = false; error.value = (problem as Error).message
  }
}
function remove() {
  if (saving.value || missing.value) return
  try {
    saving.value = true
    edit(data => {
      const holding = data.holdings.find(item => item.id === id.value)
      if (!holding) throw Error('资产已移除')
      holding.receipts = holding.receipts.filter(item => item.id !== receiptId.value)
    })
    notify('到账记录已删除'); back('earnings')
  } catch (problem) {
    saving.value = false; error.value = (problem as Error).message
  }
}
</script>
<template><PageShell active="assets" :title="receiptId?'编辑收益到账':'登记收益到账'" parent="earnings" editing>
  <view v-if="asset" class="limited form-grid"><text class="strong full">{{asset.name}}{{asset.institution?' · '+asset.institution:''}}</text>
    <view class="field full">
      <view class="receipt-amount-head">
        <text class="field-label">{{asset.type==='other'?'实际收到的收益（元）':'实收利息或分红（元）'}}</text>
        <button v-if="suggestedInterest>0" class="chip suggest-chip" type="button" @click="fillSuggested">填入合同估算 {{dMoney(suggestedInterest)}}</button>
      </view>
      <input v-model="amount" :aria-label="asset.type==='other'?'实际收到的收益（元）':'实收利息或分红（元）'" type="digit" placeholder="0.00" @confirm="submit"/>
    </view>
    <DateField v-model="date" label="到账日" :start="asset.start" :end="today"/>
    <button v-if="asset.type!=='other'||receiptId" class="text-btn full" :aria-expanded="attributionOpen" @click="attributionOpen=!attributionOpen">{{attributionOpen?'收起收益归属':'调整收益归属（选填）'}}</button>
    <text v-if="!attributionOpen" class="meta full">{{ranged?'按 '+period+' 至 '+periodEnd+' 的期间分配（不含截止日）':period.slice(0,7)===date.slice(0,7)?'记在到账月份。':'收益归属 '+period.slice(0,7)}}</text>
    <template v-if="attributionOpen">
    <view v-if="showInterestPeriod" class="field full"><text class="field-label">收益归属</text><view class="choices"><button class="chip" :class="{on:!ranged}" @click="chooseRange(false)">归属某个月</button><button class="chip" :class="{on:ranged}" @click="chooseRange(true)">按计息期间</button></view></view>
    <template v-if="ranged"><DateField v-model="period" label="计息起始日" :start="asset.start" :end="periodEnd"/><DateField v-model="periodEnd" label="计息截止日（不含当天）" :start="period" :end="asset.end&&asset.end<date?asset.end:date"/>
      <text class="meta full">包含起始日，不包含截止日。跨月收益按实际天数分配到各月，实际收入仍记在到账日。{{attribution}}</text>
      <text v-if="alreadyReceived" class="notice full">这个期间已有 {{dMoney(alreadyReceived)}} 到账。请填写本次新增收到的利息；修改旧记录时不会重复累计本笔。</text>
    </template><DateField v-else-if="asset.type!=='other'||receiptId" v-model="period" label="收益归属日" :start="asset.start" :end="date"/>
    <SwitchField v-if="showInterestPeriod" v-model="settled" :label="ranged?'该计息期间已全部结清':'该归属月已全部结清'" tip="开启后，预算使用该期间实际收到的收益，不再补加原来的利息估算。"/>
    </template>
    <view v-if="activeAccounts.length" class="field full">
      <text class="field-label">收益入账账户（可选）</text>
      <view class="choices">
        <button class="chip" :class="{on:!accountId}" @click="accountId=''">余额已包含 / 仅记到账</button>
        <button v-for="acct in activeAccounts" :key="acct.id" class="chip" :class="{on:accountId===acct.id}" @click="accountId=accountId===acct.id?'':acct.id">{{acct.name}}</button>
      </view>
      <text class="meta">选择账户会增加账户余额；余额已经包含这笔收益时选“仅记到账”，避免重复增加资产。</text>
    </view>
    <text class="meta full">{{asset.type==='other'?'只登记实际收到的收益，请勿包含返还的本金。新收益默认归属到账月份。':'只登记实际收到的利息或分红，请勿包含返还的本金。'}}保存后会同步更新流水、收益统计和预算。</text>
    <text v-if="error" class="error full" role="alert">{{error}}</text><view class="toolbar full"><button class="primary" :disabled="saving||missing" @click="submit">{{receiptId?'保存修改':'确认到账'}}</button><button v-if="receiptId&&!missing" class="text-btn" :disabled="saving" @click="removing=!removing">删除到账记录</button></view>
    <view v-if="removing" class="notice full"><text>删除后，将重新计算该月收入与预算。</text><button class="danger" :disabled="saving" @click="remove">确认删除这笔到账记录</button></view>
  </view><text v-else>该项资产已移除</text>
</PageShell></template>
<style>
.receipt-amount-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}.receipt-amount-head .field-label{margin:0}.suggest-chip{min-height:30px;padding:3px 10px;font-size:11px!important;background:var(--accent-soft)!important;color:var(--accent)!important;font-weight:600}
</style>
