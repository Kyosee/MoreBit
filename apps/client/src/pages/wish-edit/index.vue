<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import { budget, forecast, money, parseMoney, saved, type Wish } from '../../domain/finance'
import { edit, ledger, today, uuid } from '../../domain/store'
import { back, go, notify } from '../../domain/navigation'

const themes = [
  { image: 'headphones', name: '降噪耳机' },
  { image: 'computer', name: '新电脑' },
  { image: 'travel', name: '旅行' },
  { image: 'heart', name: '自定义' },
]
const quickAllocSteps = [100, 500, 1000]

const id = ref('')
const name = ref('')
const image = ref('heart')
const target = ref('')
const initial = ref('0')
const share = ref(String(Math.max(0, 100 - ledger.value.wishes.reduce((sum, wish) => sum + wish.share, 0))))
const amount = ref('')
const error = ref('')
const removeOpen = ref(false)

const existing = computed(() => ledger.value.wishes.find(wish => wish.id === id.value))
const wishView = computed(() => {
  if (!existing.value) return null
  const currentSaved = saved(existing.value)
  const info = forecast(ledger.value, existing.value, today.value)
  const percent = existing.value.target > 0
    ? Math.min(100, Math.max(0, Math.round((currentSaved / existing.value.target) * 100)))
    : 0
  return { saved: currentSaved, info, percent }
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
  }
})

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
    if (!name.value.trim()) throw Error('请输入心愿名称')
    const percent = Number(share.value)
    if (
      !share.value.trim()
      || !Number.isInteger(percent)
      || percent < 0
      || percent > 100
      || ledger.value.wishes.filter(item => item.id !== id.value).reduce((sum, item) => sum + item.share, percent) > 100
    ) throw Error('所有心愿的结余分配比例合计最多 100%')
    const item: Wish = {
      id: id.value || uuid(),
      name: name.value.trim(),
      target: parseMoney(target.value),
      initial: parseMoney(initial.value || '0', true),
      share: percent,
      image: image.value,
      allocations: existing.value?.allocations ?? [],
    }
    edit(data => {
      const pos = data.wishes.findIndex(wish => wish.id === item.id)
      if (id.value && pos < 0) throw Error('该心愿已移除')
      if (pos >= 0) data.wishes[pos] = item
      else data.wishes.push(item)
    })
    notify('心愿已保存')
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
      if (!item) throw Error('心愿已移除')
      if (takeOut && cents > saved(item)) throw Error('转出金额超过已攒金额')
      if (!takeOut && cents > budget(data, today.value).cash) throw Error('本月已到账可花余额不足')
      item.allocations.push({ id: uuid(), date: today.value, cents: takeOut ? -cents : cents })
    })
    amount.value = ''
    error.value = ''
    notify(takeOut ? '已转回可花余额' : '已为心愿留出')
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
  <PageShell active="wishes" :title="id ? '心愿计划' : '新建心愿'" parent="wishes" editing>
    <view class="limited">
      <view v-if="existing && wishView" class="section wish-alloc-section">
        <image class="tile-image" :src="'/static/art/' + existing.image + '.png'" mode="aspectFit" />
        <view class="wish-saved-head">
          <text class="amount">{{ money(wishView.saved) }}</text>
          <text class="wish-edit-percent">{{ wishView.percent }}%</text>
        </view>
        <text class="meta">还差 {{ money(wishView.info.gap) }} · 已覆盖近 30 天中的 {{ wishView.info.covered }} 天</text>
        <button v-if="wishView.info.covered < 30" class="text-btn" @click="go('budget')">
          设置每月计划储蓄 <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg" />
        </button>

        <view class="alloc-input-group">
          <label class="field alloc-input">
            <text class="field-label">本次拨款（元）</text>
            <input v-model="amount" type="digit" placeholder="0.00" />
          </label>
          <view class="choices quick-alloc-chips" aria-label="快捷拨款金额">
            <button v-for="step in quickAllocSteps" :key="step" class="chip" @click="addQuickAmount(step)">
              +{{ step }} 元
            </button>
          </view>
        </view>

        <view class="toolbar">
          <button class="primary" @click="allocate(false)">存入心愿</button>
          <button class="secondary" @click="allocate(true)">转出</button>
        </view>
      </view>

      <view class="form-grid">
        <view class="choices full">
          <button
            v-for="preset in themes"
            :key="preset.image"
            class="chip"
            :class="{ on: image === preset.image }"
            @click="image = preset.image; name = preset.image === 'heart' ? '' : preset.name"
          >
            {{ preset.name }}
          </button>
        </view>
        <label class="field">
          <text class="field-label">心愿名称</text>
          <input v-model="name" maxlength="60" placeholder="想攒钱买什么？" />
        </label>
        <label class="field">
          <text class="field-label">目标金额（元）</text>
          <input v-model="target" type="digit" />
        </label>
        <label class="field">
          <text class="field-label">开始时已攒（元）</text>
          <input v-model="initial" type="digit" />
        </label>
        <label class="field">
          <text class="field-label">结余分配比例（%）</text>
          <input v-model="share" type="number" />
        </label>
      </view>

      <text v-if="error" class="error">{{ error }}</text>
      <view class="toolbar">
        <button class="primary" @click="save">保存心愿</button>
        <button v-if="id" class="text-btn" @click="removeOpen = !removeOpen">删除心愿</button>
      </view>
      <view v-if="removeOpen" class="notice">
        <text>心愿和拨款记录将一并删除，本月预算会重新计算。</text>
        <button class="danger" @click="remove">确认删除</button>
      </view>
    </view>
  </PageShell>
</template>

<style>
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
.alloc-input-group { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 12px; margin-top: 14px }
.alloc-input { flex: 1 1 200px }
.quick-alloc-chips { padding-bottom: 4px }
@media (max-width: 480px) {
  .alloc-input-group { flex-direction: column; align-items: stretch; gap: 10px }
  .alloc-input { flex: none }
  .quick-alloc-chips { padding-bottom: 0 }
}
</style>
