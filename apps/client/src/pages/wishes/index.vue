<script setup lang="ts">
import { t } from '../../domain/i18n'
import { computed, ref, watch } from 'vue'
import ListPager from '../../components/ListPager.vue'
import PageShell from '../../components/PageShell.vue'
import { forecast, saved } from '../../domain/finance'
import { formatMoney, ledger, today } from '../../domain/store'
import { go } from '../../domain/navigation'
import { uiArt, wishArt, wishIcon, wishIconTone } from '../../domain/finance-art'

const dMoney = (cents: number) => formatMoney(cents)

type WishFilter = '进行中' | '已实现' | '全部'
const filter = ref<WishFilter>('进行中')
const page = ref(1)
watch(filter, () => { page.value = 1 })

const wishRows = computed(() => ledger.value.wishes.map(wish => {
  const isDone = wish.status === 'completed'
  const currentSaved = saved(wish, ledger.value, today.value)
  const info = forecast(ledger.value, wish, today.value)
  const rawRatio = wish.target > 0 ? (currentSaved / wish.target) * 100 : 0
  const barWidth = isDone ? 100 : Math.min(100, Math.max(0, rawRatio))
  const percent = isDone ? 100 : Math.min(100, Math.max(0, Math.round(rawRatio)))
  let forecastText = ''
  if (isDone) {
    forecastText = t('已于 {date} 实现心愿', { date: wish.completedDate || today.value })
  } else if (info.days === 0) {
    forecastText = t('已攒够，可点击实现心愿')
  } else if (info.daysToDeadline !== null && info.requiredDaily !== null) {
    forecastText = info.daysToDeadline <= 0
      ? t('已到目标日期')
      : t('距截止 {days} 天 · 需日存 {amount}', { days: info.daysToDeadline, amount: dMoney(info.requiredDaily) })
  } else {
    forecastText = info.days === null ? t('等待可分配结余') : t('预计还需 {days} 天', { days: info.days })
  }
  return { wish, isDone, saved: currentSaved, info, barWidth, percent, forecastText }
}))

const visibleRows = computed(() => wishRows.value.filter(row =>
  filter.value === '全部' ? true : filter.value === '已实现' ? row.isDone : !row.isDone,
))

const pagedWishes = computed(() => visibleRows.value.slice((page.value - 1) * 4, page.value * 4))
</script>

<template>
  <PageShell active="wishes" :title="t('我的心愿')">
    <template #action>
      <button class="primary" @click="go('wish-edit')">
        <AppIcon class="button-icon" src="/static/ui/plus.svg" />{{t('新建心愿')}}
      </button>
    </template>
    <view class="limited">
      <view class="toolbar wish-filter-bar">
        <view class="seg">
          <button v-for="tab in (['进行中', '已实现', '全部'] as const)" :key="tab" class="chip" :class="{ on: filter === tab }" @click="filter = tab">{{ t(String(tab)) }}</button>
        </view>
        <text class="meta">{{t('共 {length} 项', { length: visibleRows.length })}}</text>
      </view>
      <view v-if="!visibleRows.length" class="empty"><image class="empty-art" :src="uiArt('empty-wish')" mode="aspectFit"/>{{ filter === '已实现' ? t('还没有已实现的心愿') : t('还没有正在攒钱的心愿') }}</view>
      <button
        v-for="row in pagedWishes"
        :key="row.wish.id"
        class="block wish-block"
        :class="{ 'is-done': row.isDone }"
        @click="go('wish-edit', { id: row.wish.id })"
      >
        <view class="line">
          <view v-if="wishIcon(row.wish.image)" class="wish-icon-tile" :class="wishIconTone(row.wish.image)"><AppIcon :src="wishIcon(row.wish.image)" /></view>
          <image v-else class="tile-image" :src="wishArt(row.wish.image)" mode="aspectFit" />
          <view class="grow stack">
            <text class="h2">{{ t(row.wish.name) }}</text>
            <view class="wish-meta-row">
              <text class="meta">{{t('已攒 {0} / {1}', { '0': (dMoney(row.saved)), '1': (dMoney(row.wish.target)) })}}</text>
              <text class="wish-percent-badge" :class="{ done: row.percent >= 100 }">{{ row.isDone ? '已实现' : row.percent + '%' }}</text>
              <text v-if="row.wish.linkedHoldingId && !row.isDone" class="wish-yield-badge">{{t('含资产生息')}}</text>
            </view>
          </view>
          <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg" />
        </view>
        <view class="bar"><view class="bar-fill" :style="{ width: row.barWidth + '%' }" /></view>
        <text class="meta">{{ row.forecastText }}</text>
      </button>
      <ListPager v-model="page" :total="visibleRows.length" :size="4" />
    </view>
  </PageShell>
</template>

<style>
.wish-filter-bar { margin: 0 0 12px; justify-content: space-between }
.shell .wish-block { display: block; width: 100%; text-align: left; background: transparent }
.wish-block.is-done { opacity: .88 }
.wish-block:first-of-type { border-top: 0 }
.wish-block .h2 { font-size: 16px }
.wish-meta-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 2px }
.wish-percent-badge, .wish-yield-badge {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 650;
  line-height: 1.5;
  background: var(--accent-soft);
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
.wish-percent-badge.done { color: var(--positive) }
.wish-yield-badge { background: var(--blue-soft); color: var(--text-main) }
.wish-icon-tile { width: 48px; height: 48px; border-radius: 15px; display: grid; place-items: center; flex: none }
.wish-icon-tile .app-icon { width: 23px; height: 23px }
.wish-icon-tile.blue { background: var(--blue-soft); color: var(--blue-text) }
.wish-icon-tile.green { background: var(--accent-soft); color: var(--accent-strong) }
.wish-icon-tile.coral { background: var(--coral-soft); color: var(--negative) }
.wish-icon-tile.gold { background: var(--warm-soft); color: var(--warm-text) }
</style>
