<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import ListPager from '../../components/ListPager.vue'
import PageShell from '../../components/PageShell.vue'
import { bases, kinds, money, receiptPeriod, renewals, valuation } from '../../domain/finance'
import { paymentLabel } from '../../domain/payments'
import { edit, ledger, today } from '../../domain/store'
import { go, notify } from '../../domain/navigation'

const id = ref(''), removing = ref(false), tab = ref('资料'), page = ref(1), details = ref(false)
const updatingNav = ref(false), newPrice = ref(''), navError = ref('')
onLoad(options => { id.value = String(options?.id || '') })
const asset = computed(() => ledger.value.holdings.find(item => item.id === id.value))
const info = computed(() => asset.value ? valuation(asset.value, today.value) : null)
watch(asset, item => { if (item) newPrice.value = String(item.price) }, { immediate: true })
const receipts = computed(() => [...(asset.value?.receipts || [])].reverse().sort((a, b) => b.date.localeCompare(a.date)))
const rows = computed(() => {
  const item = asset.value, v = info.value
  if (!item || !v) return []
  const fields = [['所属机构', item.institution], ['资产类型', kinds[item.type] + (['term', 'demand'].includes(item.type) ? ' · ' + item.certificate : '')], ['起始日', item.start], ['本金 / 成本', money(item.principal)]]
  if (v.floating) fields.push(['持有份额', String(item.units)], ['单位价格', String(item.price)], ['估值日期', item.priceDate], ['持仓市值', money(v.value)], ['持仓浮盈', money(v.pnl)], ['较上次估值', v.change === null ? '待录入' : money(v.change)])
  else {
    if (item.type === 'bond') fields.push(['债券面值', money(item.face)])
    fields.push([v.reference ? '参考年化' : '合同年利率', item.rate + '%'], ['计息方式', bases[item.basis]], [v.reference ? '参考日收益' : '日均利息', money(v.daily)], ['本月预计', money(v.estimate)], ['均摊预算', item.include ? '计入' : '未计入'])
    if (v.maturity !== null) { fields.push(['全期预计收益', money(v.maturity)]); if (item.type === 'term') fields.push(['预计到期本息', money(item.principal + v.maturity)]) }
  }
  if (item.end) fields.push(['到期日', item.end], ['应用内到期提醒', item.reminder === null ? '关闭' : '提前 ' + item.reminder + ' 天'])
  if (item.type === 'term') fields.push(['续存方式', renewals[item.renew]])
  if (['term', 'demand', 'bond'].includes(item.type)) fields.push(['合同付息周期', paymentLabel(item)])
  if (item.payment) fields.push(['首次付息日', item.payment.first])
  return fields
})
const shownRows = computed(() => details.value ? rows.value : rows.value.filter(([label]) => ['所属机构', '资产类型', '本金 / 成本', '持仓市值', '日均利息', '参考日收益', '本月预计', '持仓浮盈', '估值日期', '到期日', '合同付息周期'].includes(label)))

function quickUpdateNav() {
  navError.value = ''
  const raw = newPrice.value.trim()
  if (!/^\d{1,12}(?:\.\d{1,6})?$/.test(raw) || Number(raw) <= 0) { navError.value = '请填写大于零的单位净值或股价'; return }
  const nextPrice = Number(raw)
  try {
    edit(data => {
      const target = data.holdings.find(item => item.id === id.value)
      if (!target) throw new Error('资产已移除')
      if (!Number.isSafeInteger(Math.round(nextPrice * target.units * 100)) || nextPrice * target.units * 100 > 1e13) throw new Error('持仓市值超出可记录范围')
      if (target.price !== nextPrice) target.previous = target.price
      target.price = nextPrice
      target.priceDate = today.value
    })
    updatingNav.value = false
    notify('已更新最新净值并记录上次估值对比')
  } catch (problem) {
    navError.value = (problem as Error).message
  }
}
function remove() {
  try {
    edit(data => { data.holdings = data.holdings.filter(item => item.id !== id.value) })
    notify('资产已删除'); go('assets', {}, true)
  } catch (problem) {
    notify((problem as Error).message)
  }
}
</script>
<template><PageShell active="assets" :title="asset?.name||'资产详情'" parent="assets"><view v-if="asset" class="limited">
  <view class="toolbar"><button class="primary" @click="go('receipt',{id})">{{info?.floating?'登记分红到账':'登记到账'}}</button><button v-if="info?.floating" class="secondary" @click="updatingNav=!updatingNav">{{updatingNav?'收起估值':'更新净值'}}</button><button v-if="asset.payment" class="secondary" @click="go('payments',{id})">付息计划</button><button class="secondary" @click="go('holding-edit',{id})">编辑资产</button></view>
  <view v-if="updatingNav&&info?.floating" class="quick-nav-box">
    <view class="quick-nav-row">
      <label class="field grow"><text class="field-label">最新单位净值 / 股价（当前 {{asset.price}}，自动保留上次对比）</text><input v-model="newPrice" type="digit" placeholder="输入最新净值" @confirm="quickUpdateNav"/></label>
      <button class="primary" @click="quickUpdateNav">确认更新</button>
    </view>
    <text v-if="navError" class="error">{{navError}}</text>
  </view>
  <view class="seg holding-tabs"><button v-for="name in ['资料','到账']" :key="name" class="chip" :class="{on:tab===name}" :aria-pressed="tab===name" @click="tab=name">{{name==='资料'?'资产资料':'收益到账（'+receipts.length+'）'}}</button></view>
  <template v-if="tab==='资料'"><view class="metric-list"><view v-for="field in shownRows" :key="field[0]" class="pair" :class="{'wide-value':field[1].startsWith('¥')&&field[1].length>12}"><text>{{field[0]}}</text><text>{{field[1]}}</text></view></view><button class="text-btn" :aria-expanded="details" @click="details=!details">{{details?'收起详细资料':'更多合同与计息资料'}}</button></template>
  <view v-if="tab==='到账'" class="section"><view class="section-title"><text>已到账收益</text><text class="meta">点击可修改或删除</text></view><button v-for="receipt in receipts.slice((page-1)*5,page*5)" :key="receipt.id" class="row" @click="go('receipt',{id,receipt:receipt.id})"><view class="stack"><text>{{receipt.date}}</text><text class="meta">归属 {{receiptPeriod(receipt)}}{{receipt.settled?' · 已结清':''}}</text></view><text class="strong num positive">+{{money(receipt.amount)}}</text><AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button><ListPager v-model="page" :total="receipts.length" :size="5"/><text v-if="!receipts.length" class="empty">暂未登记收益到账</text></view>
  <button class="text-btn" @click="removing=!removing">删除资产</button><view v-if="removing" class="notice"><text>同时删除该项资产的 {{asset.receipts.length}} 笔到账记录，并重新计算预算。</text><button class="danger" @click="remove">确认删除</button></view>
</view><text v-else class="empty">该项资产已移除</text></PageShell></template>
<style>
.holding-tabs{width:100%;margin:2px 0 12px}.holding-tabs .chip{flex:1}.page-content .metric-list .pair>text{flex:1}.page-content .metric-list .pair>text:first-child{max-width:46%}.metric-list .pair.wide-value{flex-direction:column;align-items:stretch;gap:5px}.metric-list .pair.wide-value>text:last-child{white-space:nowrap}
.quick-nav-box{padding:16px;margin:0 0 16px;background:var(--surface-soft);border:1px solid var(--border);border-radius:14px}.quick-nav-row{display:flex;align-items:flex-end;gap:10px}@media(max-width:480px){.quick-nav-row{flex-direction:column;align-items:stretch}}
</style>
