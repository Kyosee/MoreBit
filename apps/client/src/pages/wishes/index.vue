<script setup lang="ts">
import { computed, ref } from 'vue'
import ListPager from '../../components/ListPager.vue'
import PageShell from '../../components/PageShell.vue'
import { forecast, money, saved } from '../../domain/finance'
import { ledger, today } from '../../domain/store'
import { go } from '../../domain/navigation'

const page = ref(1)

const wishRows = computed(() => ledger.value.wishes.map(wish => {
  const currentSaved = saved(wish)
  const info = forecast(ledger.value, wish, today.value)
  const rawRatio = wish.target > 0 ? (currentSaved / wish.target) * 100 : 0
  const barWidth = Math.min(100, Math.max(0, rawRatio))
  const percent = Math.min(100, Math.max(0, Math.round(rawRatio)))
  const forecastText = info.days === 0
    ? '已攒够'
    : info.days === null
      ? '等待可分配结余'
      : `预计还需 ${info.days} 天`
  return { wish, saved: currentSaved, info, barWidth, percent, forecastText }
}))

const pagedWishes = computed(() => wishRows.value.slice((page.value - 1) * 4, page.value * 4))
</script>

<template>
  <PageShell active="wishes" title="我的心愿">
    <template #action>
      <button class="primary" @click="go('wish-edit')">
        <AppIcon class="button-icon" src="/static/ui/plus.svg" />新建心愿
      </button>
    </template>
    <view class="limited">
      <view v-if="!wishRows.length" class="empty">还没有正在攒钱的心愿</view>
      <button
        v-for="row in pagedWishes"
        :key="row.wish.id"
        class="block wish-block"
        @click="go('wish-edit', { id: row.wish.id })"
      >
        <view class="line">
          <image class="tile-image" :src="'/static/art/' + row.wish.image + '.png'" mode="aspectFit" />
          <view class="grow stack">
            <text class="h2">{{ row.wish.name }}</text>
            <view class="wish-meta-row">
              <text class="meta">已攒 {{ money(row.saved) }} / {{ money(row.wish.target) }}</text>
              <text class="wish-percent-badge" :class="{ done: row.percent >= 100 }">{{ row.percent }}%</text>
            </view>
          </view>
          <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg" />
        </view>
        <view class="bar"><view class="bar-fill" :style="{ width: row.barWidth + '%' }" /></view>
        <text class="meta">{{ row.forecastText }}</text>
      </button>
      <ListPager v-model="page" :total="wishRows.length" :size="4" />
    </view>
  </PageShell>
</template>

<style>
.shell .wish-block { display: block; width: 100%; text-align: left; background: transparent }
.wish-block:first-of-type { border-top: 0 }
.wish-block .h2 { font-size: 16px }
.wish-meta-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 2px }
.wish-percent-badge {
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
</style>
