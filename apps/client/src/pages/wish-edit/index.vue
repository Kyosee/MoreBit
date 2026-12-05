<script setup lang="ts">
import { t } from '../../domain/i18n'
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import { budget, day, forecast, parseMoney, saved, wishLinkedYield, type Wish } from '../../domain/finance'
import { achieveWish } from '../../domain/wishes'
import { preferredAccountId } from '../../domain/accounts'
import { edit, formatMoney, ledger, today, uuid } from '../../domain/store'
import { back, go, notify } from '../../domain/navigation'
import { wishArt, wishIcon, wishIconTone } from '../../domain/finance-art'

const dMoney = (cents: number) => formatMoney(cents)
const plainMoney = (cents: number) => formatMoney(cents, false)

const themes = [
  { image: 'headphones', name: t('降噪耳机') },
  { image: 'computer', name: t('新电脑') },
  { image: 'travel', name: t('旅行') },
  { image: 'home', name: t('家居升级') },
  { image: 'study', name: t('课程学习') },
  { image: 'gift', name: t('礼物惊喜') },
  { image: 'emergency', name: t('应急备用金') },
  { image: 'heart', name: t('自定义') },
]
const quickAllocSteps = [100, 500, 1000]
const achieveCategories = ['数码产品', '旅行住宿', '居家日用', '学习培训', '礼物', '购物', '其他']

const id = ref('')
const name = ref('')
const image = ref('heart')
const target = ref('')
const initial = ref('0')
const share = ref('0')
const moreOptions = ref(false)
const linkedHoldingId = ref('')
const deadline = ref('')
const amount = ref('')
const error = ref('')
const removeOpen = ref(false)

const achieveOpen = ref(false)
const achieveCost = ref('')
const achieveDate = ref(today.value)
const achieveCategory = ref('购物')
const achieveAccountId = ref(preferredAccountId(ledger.value))

const existing = computed(() => ledger.value.wishes.find(wish => wish.id === id.value))
const activeHoldings = computed(() => ledger.value.holdings.filter(item => item.status !== 'matured'))
const activeAccounts = computed(() => [...(ledger.value.accounts ?? [])].filter(item => !item.archived).sort((a, b) => a.order - b.order))

const wishView = computed(() => {
  if (!existing.value) return null
  const currentSaved = saved(existing.value, ledger.value, today.value)
  const linkedYield = wishLinkedYield(ledger.value, existing.value, today.value)
  const info = forecast(ledger.value, existing.value, today.value)
  const percent = existing.value.target > 0
    ? Math.min(100, Math.max(0, Math.round((currentSaved / existing.value.target) * 100)))
    : 0
  return { saved: currentSaved, linkedYield, info, percent }
})

const deadlinePreview = computed(() => {
  if (!deadline.value || !Number.isFinite(day(deadline.value))) return ''
  const daysLeft = day(deadline.value) - day(today.value)
  if (daysLeft <= 0) return t('目标截止日期应晚于今天')
  try {
    const targetCents = parseMoney(target.value)
    const init = parseMoney(initial.value || '0', true)
    const already = existing.value ? saved(existing.value, ledger.value, today.value) : init
    const gap = Math.max(0, targetCents - already)
    if (gap === 0) return t('已达成目标金额')
    const daily = Math.ceil(gap / daysLeft)
    return t('距截止还有 {days} 天 · 需日存约 {daily}（每月约 {monthly}）', { days: daysLeft, daily: plainMoney(daily), monthly: plainMoney(daily * 30) })
  } catch {
    return t('距截止还有 {days} 天', { days: daysLeft })
  }
})

onLoad(options => {
  id.value = String(options?.id || '')
  const item = existing.value
  if (item) {
    name.value = item.name
    image.value = item.image
    target.value = String(item.target / 100)
    initial.value = String(item.initial / 100)
    share.value = String(item.share)
    linkedHoldingId.value = item.linkedHoldingId || ''
    deadline.value = item.deadline || ''
  }
})

function pickTheme(preset: typeof themes[number]) {
  image.value = preset.image
  const presetNames = new Set(themes.map(theme => theme.name))
  if (!id.value && (!name.value.trim() || presetNames.has(name.value.trim()))) {
    name.value = preset.image === 'heart' ? '' : preset.name
  }
}

function addQuickAmount(yuan: number) {
  let currentCents = 0
  try {
    if (amount.value.trim()) currentCents = parseMoney(amount.value, true)
  } catch {
    currentCents = 0
  }
  const nextCents = currentCents + yuan * 100
  amount.value = nextCents % 100 === 0
    ? String(nextCents / 100)
    : (nextCents / 100).toFixed(2).replace(/0$/, '')
}

function save() {
  try {
    if (!name.value.trim()) throw Error(t('请输入心愿名称'))
    const percent = Number(share.value)
    if (
      !share.value.trim()
      || !Number.isInteger(percent)
      || percent < 0
      || percent > 100
      || ledger.value.wishes.filter(item => item.id !== id.value).reduce((sum, item) => sum + item.share, percent) > 100
    ) throw Error(t('所有心愿的结余分配比例合计最多 100%'))
    if (deadline.value && !Number.isFinite(day(deadline.value))) throw Error(t('请选择有效的目标截止日期'))
    const prev = existing.value
    const item: Wish = {
      ...(prev ? { ...prev } : {}),
      id: id.value || uuid(),
      name: name.value.trim(),
      target: parseMoney(target.value),
      initial: parseMoney(initial.value || '0', true),
      share: percent,
      image: image.value,
      allocations: prev?.allocations ?? [],
      linkedHoldingId: linkedHoldingId.value || undefined,
      linkedSince: linkedHoldingId.value
        ? (prev?.linkedHoldingId === linkedHoldingId.value && prev.linkedSince ? prev.linkedSince : today.value)
        : undefined,
      deadline: deadline.value || undefined,
    }
    edit(data => {
      const pos = data.wishes.findIndex(wish => wish.id === item.id)
      if (id.value && pos < 0) throw Error(t('该心愿已移除'))
      if (pos >= 0) data.wishes[pos] = item
      else data.wishes.push(item)
    })
    notify(t('心愿已保存'))
    back('wishes')
  } catch (problem) {
    error.value = (problem as Error).message
  }
}

function allocate(takeOut: boolean) {
  try {
    const cents = parseMoney(amount.value)
    edit(data => {
      const item = data.wishes.find(wish => wish.id === id.value)
      if (!item) throw Error(t('心愿已移除'))
      if (takeOut && cents > saved(item, data, today.value)) throw Error(t('转出金额超过已攒金额'))
      if (!takeOut && cents > budget(data, today.value).cash) throw Error(t('本月已到账可花余额不足'))
      item.allocations.push({ id: uuid(), date: today.value, cents: takeOut ? -cents : cents })
    })
    amount.value = ''
    error.value = ''
    notify(takeOut ? t('已转回可花余额') : t('已为心愿留出'))
  } catch (problem) {
    error.value = (problem as Error).message
  }
}

function openAchieve() {
  if (!wishView.value) return
  achieveCost.value = String((wishView.value.saved || existing.value?.target || 0) / 100)
  achieveDate.value = today.value
  const img = existing.value?.image || ''
  achieveCategory.value = img === 'travel'
    ? '旅行住宿'
    : ['computer', 'headphones'].includes(img)
      ? '数码产品'
      : img === 'home'
        ? '居家日用'
        : img === 'study'
          ? '学习培训'
          : img === 'gift'
            ? '礼物'
            : img === 'emergency'
              ? '其他'
              : '购物'
  achieveOpen.value = !achieveOpen.value
  error.value = ''
}

function confirmAchieve() {
  if (!existing.value) return
  try {
    const costCents = parseMoney(achieveCost.value)
    edit(data => {
      achieveWish(
        data,
        existing.value!.id,
        {
          date: achieveDate.value,
          actualCostCents: costCents,
          category: achieveCategory.value,
          accountId: achieveAccountId.value || undefined,
          entryId: uuid(),
          releaseAllocId: uuid(),
        },
        today.value,
      )
    })
    achieveOpen.value = false
    notify(t('恭喜！已实现心愿并记入流水'))
    back('wishes')
  } catch (problem) {
    error.value = (problem as Error).message
  }
}

function remove() {
  try {
    edit(data => { data.wishes = data.wishes.filter(wish => wish.id !== id.value) })
    back('wishes')
  } catch (problem) {
    error.value = (problem as Error).message
  }
}
</script>

<template>
  <PageShell active="wishes" :title="id ? t('心愿计划') : t('新建心愿')" parent="wishes" editing>
    <view class="limited">
      <view v-if="existing && existing.status === 'completed'" class="notice wish-done-card">
        <view v-if="wishIcon(existing.image)" class="wish-icon-tile" :class="wishIconTone(existing.image)"><AppIcon :src="wishIcon(existing.image)" /></view>
        <image v-else class="tile-image" :src="wishArt(existing.image)" mode="aspectFit" />
        <text class="h2">{{t('纪念卡 · {name}', { name: t(existing.name) })}}</text>
        <text class="meta">{{t('已于 {completedDate} 达成心愿！累计攒下 {1}。', { completedDate: existing.completedDate, '1': (dMoney(existing.completedSavedCents ?? existing.target)) })}}</text>
        <view class="toolbar">
          <button v-if="existing.completedEntryId" class="secondary" @click="go('entry', { id: existing.completedEntryId })">{{t('查看关联支出流水')}}</button>
          <button class="text-btn" @click="removeOpen = !removeOpen">{{t('删除心愿记录')}}</button>
        </view>
        <view v-if="removeOpen" class="notice">
          <text>{{t('仅删除心愿卡片，已记入账本的支出流水会保留。')}}</text>
          <button class="danger" @click="remove">{{t('确认删除')}}</button>
        </view>
      </view>

      <template v-else>
        <view v-if="existing && wishView" class="section wish-alloc-section">
          <view v-if="wishIcon(existing.image)" class="wish-icon-tile" :class="wishIconTone(existing.image)"><AppIcon :src="wishIcon(existing.image)" /></view>
          <image v-else class="tile-image" :src="wishArt(existing.image)" mode="aspectFit" />
          <view class="wish-saved-head">
            <text class="amount">{{ dMoney(wishView.saved) }}</text>
            <text class="wish-edit-percent">{{ wishView.percent }}%</text>
          </view>
          <text class="meta">
            {{t('还差 {0} · 已覆盖近 30 天中的 {covered} 天', { '0': (dMoney(wishView.info.gap)), covered: wishView.info.covered })}}
            <template v-if="wishView.linkedYield > 0">{{' '+t('· 其中关联资产收益 {0}', { '0': (dMoney(wishView.linkedYield)) })}}</template>
          </text>
          <button v-if="wishView.info.covered < 30" class="text-btn" @click="go('budget')">
            {{t('设置每月计划储蓄')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg" />
          </button>

          <view class="alloc-input-group">
            <label class="field alloc-input">
              <text class="field-label">{{t('本次拨款（元）')}}</text>
              <input v-model="amount" type="digit" placeholder="0.00" />
            </label>
            <view class="choices quick-alloc-chips" :aria-label="t('快捷拨款金额')">
              <button v-for="step in quickAllocSteps" :key="step" class="chip" @click="addQuickAmount(step)">
                {{t('+{step} 元', { step: step })}}
              </button>
            </view>
          </view>

          <view class="toolbar">
            <button class="primary" @click="allocate(false)">{{t('存入心愿')}}</button>
            <button class="secondary" @click="allocate(true)">{{t('转出')}}</button>
            <button class="secondary" @click="openAchieve">{{ achieveOpen ? t('收起实现') : t('实现心愿') }}</button>
          </view>

          <view v-if="achieveOpen" class="panel wish-achieve-panel">
            <view class="section-title">
              <text>{{t('一步实现心愿')}}</text>
              <button class="text-btn" @click="achieveOpen = false">{{t('取消')}}</button>
            </view>
            <text class="meta">{{t('自动释放已攒拨款并记一笔实际消费（不重复冲击本月可花预算），同时把心愿归档为纪念卡。')}}</text>
            <view class="form-grid">
              <label class="field">
                <text class="field-label">{{t('实际花费金额（元）')}}</text>
                <input v-model="achieveCost" type="digit" placeholder="0.00" />
              </label>
              <DateField v-model="achieveDate" :label="t('购买 / 实现日期')" :end="today" />
              <view class="field full">
                <text class="field-label">{{t('支出分类')}}</text>
                <view class="choices">
                  <button v-for="cat in achieveCategories" :key="cat" class="chip" :class="{ on: achieveCategory === cat }" @click="achieveCategory = cat">{{ t(cat) }}</button>
                </view>
              </view>
              <view v-if="activeAccounts.length" class="field full">
                <text class="field-label">{{t('付款账户（可选）')}}</text>
                <view class="choices">
                  <button v-for="acct in activeAccounts" :key="acct.id" class="chip" :class="{ on: achieveAccountId === acct.id }" @click="achieveAccountId = achieveAccountId === acct.id ? '' : acct.id">{{ t(acct.name) }}</button>
                </view>
              </view>
              <view class="toolbar full">
                <button class="primary" @click="confirmAchieve">{{t('确认实现心愿')}}</button>
              </view>
            </view>
          </view>
        </view>

        <view class="form-grid">
          <view class="wish-themes full">
            <button
              v-for="preset in themes"
              :key="preset.image"
              class="wish-theme"
              :class="{ on: image === preset.image }"
              @click="pickTheme(preset)"
            >
              <view v-if="wishIcon(preset.image)" class="wish-theme-icon" :class="wishIconTone(preset.image)"><AppIcon :src="wishIcon(preset.image)" /></view>
              <image v-else :src="wishArt(preset.image)" mode="aspectFit" />
              <text>{{ preset.name }}</text>
            </button>
          </view>
          <label class="field">
            <text class="field-label">{{t('心愿名称')}}</text>
            <input v-model="name" maxlength="60" :placeholder="t('想攒钱买什么？')" />
          </label>
          <label class="field">
            <text class="field-label">{{t('目标金额（元）')}}</text>
            <input v-model="target" type="digit" />
          </label>
          <button class="text-btn full" :aria-expanded="moreOptions" @click="moreOptions=!moreOptions">{{moreOptions?t('收起储蓄设置'):t('补充已攒金额、截止日与自动分配（选填）')}}</button>
          <text class="meta full">{{t('心愿是存钱目标，进度不会重复加入总资产。保存目标后就能记录每次存入。')}}</text>
          <template v-if="moreOptions">
          <label class="field">
            <text class="field-label">{{t('开始时已攒（元）')}}</text>
            <input v-model="initial" type="digit" />
          </label>
          <label class="field">
            <text class="field-label">{{t('结余分配比例（%）')}}</text>
            <input v-model="share" type="number" />
            <text class="meta">{{t('0 表示手动存入。填写比例后，计划结余按此比例分配给心愿，不会从银行卡自动扣款。')}}</text>
          </label>
          <view class="field">
            <DateField v-model="deadline" :label="t('目标截止日期（选填）')" />
            <button v-if="deadline" class="text-btn" @click="deadline = ''">{{t('清除截止日')}}</button>
            <text v-if="deadlinePreview" class="meta">{{ deadlinePreview }}</text>
          </view>
          <view v-if="activeHoldings.length" class="field full">
            <text class="field-label">{{t('关联生息资产（选填，该资产后续到账收益将自动计入心愿进度）')}}</text>
            <view class="choices">
              <button
                v-for="asset in activeHoldings"
                :key="asset.id"
                class="chip"
                :class="{ on: linkedHoldingId === asset.id }"
                @click="linkedHoldingId = linkedHoldingId === asset.id ? '' : asset.id"
              >
                {{ t(asset.name) }}
              </button>
            </view>
          </view>
          </template>
        </view>

        <text v-if="error" class="error">{{ error }}</text>
        <view class="toolbar sticky-save">
          <button class="primary" @click="save">{{t('保存心愿')}}</button>
          <button v-if="id" class="text-btn" @click="removeOpen = !removeOpen">{{t('删除心愿')}}</button>
        </view>
        <view v-if="removeOpen" class="notice">
          <text>{{t('心愿和拨款记录将一并删除，本月预算会重新计算。')}}</text>
          <button class="danger" @click="remove">{{t('确认删除')}}</button>
        </view>
      </template>
    </view>
  </PageShell>
</template>

<style>
.wish-done-card { display: flex; flex-direction: column; gap: 10px; margin-top: 0 }
.wish-alloc-section { margin-top: 0 }
.wish-saved-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 10px; margin-top: 6px }
.wish-edit-percent {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 650;
  background: var(--accent-soft);
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
.wish-achieve-panel { margin: 14px 0 20px; background: var(--surface-soft) }
.wish-achieve-panel .meta { margin-bottom: 14px }
.alloc-input-group { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 12px; margin-top: 14px }
.alloc-input { flex: 1 1 200px }
.quick-alloc-chips { padding-bottom: 4px }
@media (max-width: 480px) {
  .alloc-input-group { flex-direction: column; align-items: stretch; gap: 10px }
  .alloc-input { flex: none }
  .quick-alloc-chips { padding-bottom: 0 }
}
.wish-themes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.wish-theme{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 4px 10px;border-radius:18px;background:var(--surface-soft);border:2px solid transparent;font-size:12px;font-weight:700;color:var(--text-muted)}
.wish-theme image{width:52px;height:52px}
.wish-theme-icon,.wish-icon-tile{width:52px;height:52px;border-radius:16px;display:grid;place-items:center;flex:none}
.wish-theme-icon .app-icon,.wish-icon-tile .app-icon{width:24px;height:24px}
.wish-theme-icon.blue,.wish-icon-tile.blue{background:var(--blue-soft);color:var(--blue-text)}
.wish-theme-icon.green,.wish-icon-tile.green{background:var(--accent-soft);color:var(--accent-strong)}
.wish-theme-icon.coral,.wish-icon-tile.coral{background:var(--coral-soft);color:var(--negative)}
.wish-theme-icon.gold,.wish-icon-tile.gold{background:var(--warm-soft);color:var(--warm-text)}
.wish-theme.on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-strong)}
</style>
