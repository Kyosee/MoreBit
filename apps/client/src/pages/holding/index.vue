<script setup lang="ts">
import { t } from '../../domain/i18n'
import { uiArt } from '../../domain/finance-art'
import { computed, ref, watch } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import ListPager from '../../components/ListPager.vue'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import { bases, interest, kinds, moveDays, moveMonths, parseMoney, receiptPeriod, renewals, valuation } from '../../domain/finance'
import { holdingDailyReturn, recordHoldingAmount, recordHoldingReturn } from '../../domain/portfolio'
import { paymentLabel, payments } from '../../domain/payments'
import { recordHoldingNav, settleMaturedHolding } from '../../domain/holdings'
import { activeProfileId, edit, formatMoney, ledger, today, uuid } from '../../domain/store'
import { go, notify } from '../../domain/navigation'
import { marketErrors, marketMessage, marketRefreshing, refreshMarketQuotes } from '../../domain/market-refresh'

const dMoney = (cents: number) => formatMoney(cents)
const profile=activeProfileId.value

const id = ref(''), removing = ref(false), tab = ref('资料'), page = ref(1), details = ref(false)
const updatingNav = ref(false), newPrice = ref(''), navError = ref('')
const dailyOpen=ref(false), dailyDate=ref(moveDays(today.value,-1)), dailyAmount=ref(''), dailyError=ref('')
const amountOpen=ref(false), amountDate=ref(today.value), currentAmount=ref(''), amountError=ref('')
const dailyInfo=computed(()=>asset.value?holdingDailyReturn(asset.value,dailyDate.value,today.value):null)
function saveDaily(){
  try{
    if(profile!==activeProfileId.value)throw Error(t('账本已切换，请重新打开资产'))
    const raw=dailyAmount.value.trim();const cents=parseMoney(raw.replace(/^[-+]/,''),true)*(raw.startsWith('-')?-1:1)
    edit(data=>{const target=data.holdings.find(item=>item.id===id.value);if(!target)throw Error(t('资产已移除'));recordHoldingReturn(target,{date:dailyDate.value,cents,source:'manual'},today.value)})
    dailyOpen.value=false;dailyError.value='';notify(t('每日收益已记录，不改变账户余额'))
  }catch(error){dailyError.value=(error as Error).message}
}
function saveAmount(){
  try{
    if(profile!==activeProfileId.value)throw Error(t('账本已切换，请重新打开资产'))
    const cents=parseMoney(currentAmount.value)
    edit(data=>{const target=data.holdings.find(item=>item.id===id.value);if(!target)throw Error(t('资产已移除'));recordHoldingAmount(target,cents,amountDate.value,today.value)})
    amountOpen.value=false;amountError.value='';notify(t('金额已更新，原买入流水不变'))
  }catch(error){amountError.value=(error as Error).message}
}

const matureOpen = ref(false)
const matureMode = ref<0 | 1 | 2>(0)
const matureDate = ref(today.value)
const matureInterest = ref('')
const matureNewRate = ref('')
const matureNewEnd = ref('')
const matureAccountId = ref('')
const matureWishId = ref('')
const matureError = ref('')

onLoad(options => { id.value = String(options?.id || '') })
const asset = computed(() => ledger.value.holdings.find(item => item.id === id.value))
const info = computed(() => asset.value ? valuation(asset.value, today.value) : null)
const activeAccounts = computed(() => [...(ledger.value.accounts ?? [])].filter(item => !item.archived && item.kind !== 'credit').sort((a, b) => a.order - b.order))
const activeWishes = computed(() => ledger.value.wishes.filter(item => item.status !== 'completed'))

const needsMature = computed(() => Boolean(asset.value && asset.value.end && asset.value.end <= today.value && asset.value.status !== 'matured'))

type HoldingAction = { id: 'receipt' | 'daily' | 'amount' | 'nav' | 'payments'; label: string; primary?: boolean }
/** The main action follows the kind of asset; the others stay one tap away. */
const holdingActions = computed<HoldingAction[]>(() => {
  const item = asset.value
  if (!item || item.status === 'matured') return []
  const floating = Boolean(info.value?.floating)
  const receipt: HoldingAction = { id: 'receipt', label: floating ? t('登记分红到账') : t('登记到账') }
  const daily: HoldingAction = { id: 'daily', label: t('记录每日收益') }
  const amount: HoldingAction = { id: 'amount', label: t('更新当前金额') }
  const list: HoldingAction[] = floating ? [{ id: 'nav', label: t('更新净值'), primary: true }, receipt, daily]
    : item.type === 'term' || item.type === 'bond' ? [{ ...receipt, primary: true }, amount]
    : item.type === 'wealth' ? [{ ...daily, primary: true }, amount, receipt]
    : [{ ...amount, primary: true }, receipt, daily]
  if (item.payment) list.push({ id: 'payments', label: t('付息计划') })
  return list
})
const actionOpen = (action: HoldingAction['id']) => action === 'daily' ? dailyOpen.value : action === 'amount' ? amountOpen.value : action === 'nav' ? updatingNav.value : false
function runAction(action: HoldingAction['id']) {
  if (action === 'receipt') { go('receipt', { id: id.value }); return }
  if (action === 'payments') { go('payments', { id: id.value }); return }
  const open = !actionOpen(action)
  dailyOpen.value = action === 'daily' && open
  amountOpen.value = action === 'amount' && open
  updatingNav.value = action === 'nav' && open
}
const quoteInfoOpen = ref(false)

watch(asset, item => {
  if (!item) return
  if (!['term', 'demand', 'bond'].includes(item.type) && tab.value === '付息') tab.value = '资料'
  newPrice.value = String(item.price)
  currentAmount.value=String(item.principal/100)
  if(dailyDate.value<item.start)dailyDate.value=item.start
  matureMode.value = (item.renew === 1 || item.renew === 2 ? item.renew : 0) as 0 | 1 | 2
  matureDate.value = item.end && item.end <= today.value ? item.end : today.value
  const paidBefore = item.receipts.reduce((sum, r) => sum + r.amount, 0)
  const expectedAll = item.end ? interest(item, item.start, item.end) : 0
  const est = Math.max(0, expectedAll - paidBefore)
  matureInterest.value = est > 0 ? (est / 100).toFixed(2) : '0'
  matureNewRate.value = String(item.rate)
  matureNewEnd.value = item.end ? moveMonths(item.end, 12) : ''
  if (!matureAccountId.value && activeAccounts.value.length) matureAccountId.value = activeAccounts.value[0].id
}, { immediate: true })

const receipts = computed(() => [...(asset.value?.receipts || [])].reverse().sort((a, b) => b.date.localeCompare(a.date)))
const holdingSchedules = computed(() => asset.value ? payments(ledger.value, moveMonths(today.value, 6), today.value).filter(p => p.asset.id === asset.value!.id) : [])
const scheduled = computed(() => asset.value && ['term', 'demand', 'bond'].includes(asset.value.type))
const rows = computed(() => {
  const item = asset.value, v = info.value
  if (!item || !v) return []
  const fields = [[t('所属机构'), t(item.institution) || t('未填写')], [t('资产类型'), t(kinds[item.type]) + (['term', 'demand'].includes(item.type) ? ' · ' + t(item.certificate) : '')], [t('起始日'), item.start], [item.amountOnly || item.type === 'other' || v.reference ? t('当前记录金额') : t('本金 / 成本'), dMoney(item.principal)]]
  if (v.floating) fields.push([t('持有份额'), String(item.units)], [t('单位价格'), String(item.price)], [t('估值日期'), item.priceDate], [t('持仓市值'), dMoney(v.value)], [t('持仓浮盈'), dMoney(v.pnl)], [t('较上次估值'), v.change === null ? t('待录入') : dMoney(v.change)])
  else if (item.type !== 'other'&&!item.amountOnly) {
    if (item.type === 'bond') fields.push([t('债券面值'), dMoney(item.face)])
    const pending=item.rateUnknown?t('待补充收益率'):item.basisConfirmed===false?t('待确认计息方式'):''
    fields.push([v.reference ? t('参考年化') : t('合同年利率'), item.rateUnknown ? t('待补充') : item.rate + '%'], [t('计息方式'), item.basisConfirmed===false?t('待确认'):t(bases[item.basis])], [v.reference ? t('参考日收益') : t('日均利息'), pending||dMoney(v.daily)], [t('本月预计'), pending||dMoney(v.estimate)], [t('均摊预算'), item.include ? t('计入') : t('未计入')])
    if (v.maturity !== null && !pending) { fields.push([t('全期预计收益'), dMoney(v.maturity)]); if (item.type === 'term') fields.push([t('预计到期本息'), dMoney(item.principal + v.maturity)]) }
  }
  if (item.end) fields.push([t('到期日'), item.end], [t('状态'), item.status === 'matured' ? t('已到期结清') : t('持有中')], [t('应用内到期提醒'), item.reminder === null ? t('关闭') : t('提前 {days} 天', { days: item.reminder })])
  if (item.type === 'term') fields.push([t('续存方式'), t(renewals[item.renew])])
  if (['term', 'demand', 'bond'].includes(item.type)) fields.push([t('合同付息周期'), paymentLabel(item)])
  if (item.payment) fields.push([t('首次付息日'), item.payment.first])
  return fields
})
// Rows are built with translated labels, so the summary picks them the same way.
const summaryLabels = ['所属机构', '资产类型', '当前记录金额', '本金 / 成本', '持仓市值', '日均利息', '参考日收益', '本月预计', '持仓浮盈', '估值日期', '到期日', '状态', '合同付息周期'].map(label => t(label))
const shownRows = computed(() => details.value ? rows.value : rows.value.filter(([label]) => summaryLabels.includes(label)))

const navPoints = computed(() => {
  const item = asset.value
  if (!item || !info.value?.floating) return []
  if (item.priceHistory?.length) return item.priceHistory.slice(-14)
  const pts: { date: string; price: number }[] = []
  if (item.previous !== null && item.previous > 0) pts.push({ date: t('上次'), price: item.previous })
  if (item.price > 0) pts.push({ date: item.priceDate, price: item.price })
  return pts
})
const navChart = computed(() => {
  const pts = navPoints.value
  if (pts.length < 2) return null
  const prices = pts.map(p => p.price)
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  const span = max - min
  const first = pts[0].price
  const latest = pts[pts.length - 1].price
  const pct = first > 0 ? ((latest - first) / first) * 100 : 0
  return {
    min,
    max,
    latest,
    pct,
    bars: pts.map(pt => ({
      ...pt,
      label: pt.date.length === 10 ? pt.date.slice(5) : pt.date,
      height: span > 0 ? Math.round(20 + ((pt.price - min) / span) * 80) : 60,
    })),
  }
})

function quickUpdateNav() {
  navError.value = ''
  const raw = newPrice.value.trim()
  if (!/^\d{1,12}(?:\.\d{1,6})?$/.test(raw) || Number(raw) <= 0) { navError.value = t('请填写大于零的单位净值或股价'); return }
  const nextPrice = Number(raw)
  try {
    edit(data => {
      const target = data.holdings.find(item => item.id === id.value)
      if (!target) throw new Error(t('资产已移除'))
      recordHoldingNav(target, nextPrice, today.value)
      if (target.quote) delete target.quote.date
    })
    updatingNav.value = false
    notify(t('已更新最新净值并记录历史走势'))
  } catch (problem) {
    navError.value = (problem as Error).message
  }
}

function submitMature() {
  if (!asset.value) return
  try {
    matureError.value = ''
    const interestCents = matureInterest.value.trim() ? parseMoney(matureInterest.value, true) : 0
    const newRate = matureNewRate.value.trim() ? Number(matureNewRate.value) : asset.value.rate
    let nextId = ''
    edit(data => {
      const res = settleMaturedHolding(
        data,
        asset.value!.id,
        {
          mode: matureMode.value,
          date: matureDate.value,
          interestCents,
          newRate,
          newEnd: matureNewEnd.value || undefined,
          targetAccountId: matureMode.value === 0 || matureMode.value === 1 ? (matureAccountId.value || undefined) : undefined,
          targetWishId: matureMode.value === 0 ? (matureWishId.value || undefined) : undefined,
          newHoldingId: uuid(),
          receiptId: uuid(),
          transferEntryId: uuid(),
          allocId: uuid(),
        },
        today.value,
      )
      nextId = res.newHolding?.id || ''
    })
    matureOpen.value = false
    notify(nextId ? t('已完成到期续存，已生成新一期持仓') : t('已完成到期转出处理'))
    if (nextId) go('holding', { id: nextId }, true)
  } catch (problem) {
    matureError.value = (problem as Error).message
  }
}

function remove() {
  try {
    edit(data => { data.holdings = data.holdings.filter(item => item.id !== id.value) })
    notify(t('资产已删除')); go('assets', {}, true)
  } catch (problem) {
    notify((problem as Error).message)
  }
}
</script>
<template><PageShell active="assets" :title="asset?.name||t('资产详情')" parent="assets"><template #action><button v-if="asset" class="secondary" @click="go('holding-edit',{id})">{{t('编辑资产')}}</button></template><view v-if="asset" class="limited holding-layout"><view class="holding-main">
  <view class="holding-current"><view class="holding-value"><text class="meta">{{info?.floating?t('持仓市值'):t('当前记录金额')}}</text><text class="amount">{{dMoney(info?.value??0)}}</text><text v-if="asset.amountOnly" class="meta">{{t('只记录金额，成本与收益可后续补充')}}</text></view><view class="holding-day"><text class="meta">{{t('{dailyDate} 收益', { dailyDate: dailyDate })}}</text><text class="h2">{{dailyInfo?.cents==null?t('待更新'):dMoney(dailyInfo.cents)}}</text><text v-if="dailyInfo?.cents!=null" class="meta">{{dailyInfo?.note}}</text></view></view>
  <view v-if="holdingActions.length" class="holding-actions"><button v-for="action in holdingActions" :key="action.id" :class="action.primary?'primary':'secondary'" :aria-expanded="['daily','amount','nav'].includes(action.id)?actionOpen(action.id):undefined" @click="runAction(action.id)">{{action.label}}</button></view>
  <view v-if="dailyOpen" class="holding-daily-panel">
    <view class="form-grid"><DateField v-model="dailyDate" :label="t('收益对应日期')" :start="asset.start" :end="today"/><label class="field"><text class="field-label">{{t('当日收益（元，亏损填负数）')}}</text><input v-model="dailyAmount" :placeholder="t('例如 12.34 或 -5.20')"/></label><text class="meta full">{{t('填写购买平台公布的这一天收益，同一天再次保存会修正原值。不会增加账户余额，也不会在到账时再算一次每日收益。')}}</text><text v-if="dailyError" class="error full">{{dailyError}}</text><button class="primary" @click="saveDaily">{{t('保存每日收益')}}</button></view>
  </view>
  <view v-if="amountOpen&&!info?.floating&&asset.status!=='matured'" class="holding-daily-panel"><view class="form-grid"><label class="field"><text class="field-label">{{t('平台显示的当前金额（元）')}}</text><input v-model="currentAmount" type="digit"/></label><DateField v-model="amountDate" :label="t('金额对应日期')" :start="asset.start" :end="today"/><text class="meta full">{{t('只更新这笔资产的金额与日期，不重扣原资金账户。金额变化可能含本金进出，因此不会自动当作收益。')}}</text><text v-if="amountError" class="error full">{{amountError}}</text><button class="primary" @click="saveAmount">{{t('保存当前金额')}}</button></view></view>
  <!-- Quote status in one line; the source note sits behind the info button. -->
  <view v-if="asset.quote" class="holding-quote"><view class="line"><text class="meta grow">{{asset.quote.kind==='stock'?t('腾讯财经'):t('天天基金')}} · {{asset.quote.code}} · {{asset.quote.date?t('数据日期 {date}', { date: asset.quote.date }):t('暂无自动行情日期')}} · {{asset.quote.auto?t('自动更新'):t('手动更新')}}</text><button class="icon-button quote-info" :aria-label="t('口径说明')" :aria-expanded="quoteInfoOpen" @click="quoteInfoOpen=!quoteInfoOpen"><AppIcon src="/static/ui/info.svg"/></button><button class="secondary compact-btn" :disabled="marketRefreshing" @click="refreshMarketQuotes(true,id)">{{marketRefreshing?t('更新中…'):t('更新行情')}}</button></view><text v-if="quoteInfoOpen" class="meta">{{t('{0} · {1}；仅供记录参考，实际收益以购买平台为准。', { '0': t(asset.quote.name), '1': asset.quote.code })}}</text><text v-if="marketErrors[id]" class="error" role="alert">{{marketErrors[id]}}</text><text v-else-if="marketMessage" class="meta" role="status">{{marketMessage}}</text></view>
  <view v-if="asset.rateUnknown" class="notice">{{t('已记录金额，收益率尚未填写。可点击“编辑资产”补充。')}}</view>
  <view v-if="asset.type==='other'" class="notice">{{t('这项资产仅记录金额，不估算收益。确定类型后，可在“编辑资产 → 更多设置”中修改。')}}</view>
  <view v-if="needsMature" class="notice mature-banner">
    <view class="line">
      <view class="grow">
        <text class="strong">{{t('该资产已于 {end} 到期（预设：{1}）', { end: asset.end, '1': renewals[asset.renew] })}}</text>
        <text class="meta">{{t('可按预设一键转出到账户，或生成新一期续存持仓。')}}</text>
      </view>
      <button class="primary" @click="matureOpen = !matureOpen">{{ matureOpen ? t('收起处理') : t('立即到期处理') }}</button>
    </view>
  </view>

  <view v-if="matureOpen && needsMature" class="panel mature-panel">
    <view class="section-title"><text>{{t('到期处理向导')}}</text><button class="text-btn" @click="matureOpen = false">{{t('取消')}}</button></view>
    <view class="form-grid">
      <view class="field full">
        <text class="field-label">{{t('处理方式')}}</text>
        <view class="choices">
          <button v-for="(label, idx) in renewals" :key="label" class="chip" :class="{ on: matureMode === idx }" @click="matureMode = idx as 0 | 1 | 2">{{ t(label) }}</button>
        </view>
      </view>
      <DateField v-model="matureDate" :label="t('处理 / 到账日期')" :start="asset.start" :end="today" />
      <label class="field">
        <text class="field-label">{{t('实收到期利息（元，无新增填 0）')}}</text>
        <input v-model="matureInterest" type="digit" placeholder="0.00" />
      </label>
      <view v-if="(matureMode === 0 || matureMode === 1) && activeAccounts.length" class="field full">
        <text class="field-label">{{ matureMode === 0 ? t('本息转入账户（可选）') : t('利息入账账户（可选，本金继续续存）') }}</text>
        <view class="choices">
          <button v-for="acct in activeAccounts" :key="acct.id" class="chip" :class="{ on: matureAccountId === acct.id }" @click="matureAccountId = matureAccountId === acct.id ? '' : acct.id">{{ t(acct.name) }}</button>
        </view>
      </view>
      <template v-if="matureMode === 0">
        <view v-if="activeWishes.length" class="field full">
          <text class="field-label">{{t('同步拨入心愿（可选，不重复扣减本月预算）')}}</text>
          <view class="choices">
            <button v-for="w in activeWishes" :key="w.id" class="chip" :class="{ on: matureWishId === w.id }" @click="matureWishId = matureWishId === w.id ? '' : w.id">{{ t(w.name) }}</button>
          </view>
        </view>
      </template>
      <template v-else>
        <label class="field">
          <text class="field-label">{{t('新一期年利率（%）')}}</text>
          <input v-model="matureNewRate" type="digit" placeholder="2.5" />
        </label>
        <DateField v-model="matureNewEnd" :label="t('新一期到期日')" :start="asset.end" />
      </template>
      <text v-if="matureError" class="error full" role="alert">{{ matureError }}</text>
      <view class="toolbar full">
        <button class="primary" @click="submitMature">{{ matureMode === 0 ? t('确认转出并归档原资产') : t('确认续存并生成新持仓') }}</button>
      </view>
    </view>
  </view>

  <view v-if="updatingNav&&info?.floating" class="quick-nav-box">
    <view class="quick-nav-row">
      <label class="field grow"><text class="field-label">{{t('最新单位净值 / 股价（当前 {price}，自动保留上次对比）', { price: asset.price })}}</text><input v-model="newPrice" type="digit" :placeholder="t('输入最新净值')" @confirm="quickUpdateNav"/></label>
      <button class="primary" @click="quickUpdateNav">{{t('确认更新')}}</button>
    </view>
    <text v-if="navError" class="error">{{navError}}</text>
  </view>
  </view><view class="holding-detail">
  <view class="seg holding-tabs"><button v-for="name in scheduled?['资料','到账','付息']:['资料','到账']" :key="name" class="chip" :class="{on:tab===name}" :aria-pressed="tab===name" @click="tab=name">{{name==='资料'?t('资产资料'):name==='到账'?t('收益到账（{length}）', { length: receipts.length }):t('付息计划（{length}）', { length: holdingSchedules.length })}}</button></view>
  <template v-if="tab==='资料'">
    <view v-if="navChart" class="panel nav-history-panel">
      <view class="section-title">
        <text>{{t('历史净值走势（近 {length} 次）', { length: navChart.bars.length })}}</text>
        <text class="strong num" :class="navChart.pct < 0 ? 'negative' : 'positive'">{{ navChart.pct >= 0 ? '+' : '' }}{{ navChart.pct.toFixed(2) }}%</text>
      </view>
      <view class="nav-bars" role="group" :aria-label="t('历史净值走势')">
        <view v-for="pt in navChart.bars" :key="pt.date + pt.price" class="nav-bar-col">
          <text class="nav-bar-val">{{ pt.price }}</text>
          <view class="nav-bar-track"><view class="nav-bar-fill" :class="{ down: navChart.pct < 0 }" :style="{ height: pt.height + '%' }" /></view>
          <text class="nav-bar-date">{{ pt.label }}</text>
        </view>
      </view>
      <text class="meta">{{t('区间最低 {min} · 最高 {max} · 最新 {latest}', { min: navChart.min, max: navChart.max, latest: navChart.latest })}}</text>
    </view>
    <view class="metric-list"><view v-for="field in shownRows" :key="field[0]" class="pair" :class="{'wide-value':field[1].startsWith('¥')&&field[1].length>12}"><text>{{field[0]}}</text><text>{{field[1]}}</text></view></view><button class="text-btn" :aria-expanded="details" @click="details=!details">{{details?t('收起详细资料'):scheduled?t('更多合同与计息资料'):t('更多资料')}}</button>
  </template>
  <view v-if="tab==='到账'" class="section"><view class="section-title"><text>{{t('已到账收益')}}</text><text class="meta">{{t('点击可修改或删除')}}</text></view><button v-for="receipt in receipts.slice((page-1)*5,page*5)" :key="receipt.id" class="row" @click="go('receipt',{id,receipt:receipt.id})"><view class="stack"><text>{{receipt.date}}</text><text class="meta">{{t('归属 {0}{1}', { '0': (receiptPeriod(receipt)), '1': (receipt.settled?t(' · 已结清'):'') })}}</text></view><text class="strong num positive">+{{dMoney(receipt.amount)}}</text><AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/></button><ListPager v-model="page" :total="receipts.length" :size="5"/><text v-if="!receipts.length" class="empty"><image class="empty-art" :src="uiArt('empty-assets')" mode="aspectFit"/>{{t('暂未登记收益到账')}}</text></view>
  <view v-if="tab==='付息'" class="section">
    <view class="section-title"><text>{{t('近半年合同付息计划')}}</text><button class="text-btn" @click="go('payments',{id})">{{t('完整付息台账')}}</button></view>
    <button v-for="p in holdingSchedules" :key="p.due" class="row" @click="go('receipt',{id,from:p.from,to:p.due})">
      <view class="stack"><text>{{ p.due }}</text><text class="meta">{{t('计息区间 {from} 至 {due} · {2}', { from: p.from, due: p.due, '2': (p.settled ? t('已结清') : p.received > 0 ? t('部分到账') : t('待核对')) })}}</text></view>
      <text class="strong num">{{ dMoney(p.remaining || p.expected) }}</text>
      <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg"/>
    </button>
    <text v-if="!holdingSchedules.length" class="empty">{{t('当前持仓未配置周期付息计划或近期无付息节点')}}</text>
  </view>
  <button class="text-btn" @click="removing=!removing">{{t('删除资产')}}</button><view v-if="removing" class="notice"><text>{{t('同时删除该项资产的 {length} 笔到账记录，并重新计算预算。', { length: asset.receipts.length })}}</text><button class="danger" @click="remove">{{t('确认删除')}}</button></view>
</view></view><text v-else class="empty">{{t('该项资产已移除')}}</text></PageShell></template>
<style>
.holding-current{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:8px 16px;margin-bottom:12px}.holding-value,.holding-day{display:grid;gap:2px;min-width:0}.holding-day{text-align:right}
.holding-actions{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}.holding-actions .primary,.holding-actions .secondary{padding:8px 12px;font-size:14px}
.holding-daily-panel{padding:12px 0;margin-bottom:12px;border-top:1px solid var(--border);border-bottom:1px solid var(--border)}
.quote-info{color:var(--text-faint)}.quote-info .app-icon{width:18px;height:18px}
.holding-layout{display:block}
@media(min-width:1100px){.page-content>.limited.holding-layout{max-width:1180px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:28px;align-items:start}.holding-detail{border-left:1px solid var(--border);padding-left:28px}}
@media(max-width:600px){.holding-day{text-align:left}}
.mature-banner{margin-top:0}.mature-panel{margin:0 0 18px;background:var(--surface-soft)}
.holding-quote{display:grid;gap:4px;margin:0 0 12px;padding:6px 10px;border-radius:12px;background:var(--surface-soft)}.holding-quote>.line{gap:6px}
.holding-tabs{width:100%;margin:2px 0 12px}.holding-tabs .chip{flex:1}.page-content .metric-list .pair>text{flex:1}.page-content .metric-list .pair>text:first-child{max-width:46%}.metric-list .pair.wide-value{flex-direction:column;align-items:stretch;gap:5px}.metric-list .pair.wide-value>text:last-child{white-space:nowrap}
.quick-nav-box{padding:16px;margin:0 0 16px;background:var(--surface-soft);border:1px solid var(--border);border-radius:14px}.quick-nav-row{display:flex;align-items:flex-end;gap:10px}@media(max-width:480px){.quick-nav-row{flex-direction:column;align-items:stretch}}
.nav-history-panel{margin:0 0 14px;padding:16px;display:grid;gap:10px}
.nav-bars{display:flex;align-items:flex-end;gap:6px;height:126px;padding-top:4px;overflow-x:auto}
.nav-bar-col{flex:1;min-width:34px;display:flex;flex-direction:column;align-items:center;gap:4px;height:100%}
.nav-bar-val{font-size:12px;color:var(--text-muted);font-variant-numeric:tabular-nums}
.nav-bar-track{flex:1;width:100%;display:flex;align-items:flex-end;justify-content:center;border-bottom:1px solid var(--border)}
.nav-bar-fill{width:14px;max-width:70%;border-radius:5px 5px 0 0;background:var(--accent-fill)}
.nav-bar-fill.down{background:var(--negative)}
.nav-bar-date{font-size:12px;color:var(--text-muted);white-space:nowrap}
</style>
