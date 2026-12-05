<script setup lang="ts">
import { t } from '../domain/i18n'
import { computed, ref, watch } from 'vue'
import { flowLabels, saveEntry, transactions } from '../domain/bookkeeping'
import { parseQuickSentence } from '../domain/convenience'
import { accountForCategory, preferredAccountId } from '../domain/accounts'
import { edit, formatMoney, ledger, today, uuid } from '../domain/store'
import { go, menu, notify } from '../domain/navigation'

const dMoney = (cents: number) => formatMoney(cents)
// A sentence without an account uses the one 记一笔 would pick, and says so before saving.
const quickAccountId = computed(() => {
  const parsed = parsedQuick.value
  if (!parsed) return ''
  return parsed.accountId || accountForCategory(ledger.value, parsed.category, parsed.flow) || ledger.value.preferences.defaultAccountId || preferredAccountId(ledger.value)
})
const quickAccountName = computed(() => t((ledger.value.accounts ?? []).find(item => item.id === quickAccountId.value)?.name))

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const query = ref('')
watch(() => props.open, value => {
  if (value) query.value = ''
})

const parsedQuick = computed(() => parseQuickSentence(query.value, ledger.value, today.value))

const pagesList = computed(() => [
  ...menu,
  { id: 'entry', label: t('记一笔'), icon: 'plus' },
  { id: 'plan', label: t('财务计划（预算/心愿/还款/周期）'), icon: 'wishes' },
  { id: 'budget', label: t('本月预算与周期账单'), icon: 'wallet' },
  { id: 'payments', label: t('付息计划'), icon: 'hand-coins' },
  { id: 'settings', label: t('账本设置'), icon: 'settings' },
].filter(item => {
  const term = query.value.trim().toLowerCase()
  return !term || item.label.toLowerCase().includes(term) || item.id.toLowerCase().includes(term)
}))

const matchedEntries = computed(() => {
  const term = query.value.trim().toLowerCase()
  if (!term) return []
  return transactions(ledger.value)
    .filter(row => [row.name, row.category, t(row.name), t(row.category), row.note, row.date, (row.cents / 100).toFixed(2)].some(v => v.toLowerCase().includes(term)))
    .slice(0, 6)
})

function quickRecord() {
  const parsed = parsedQuick.value
  if (!parsed) return
  try {
    edit(data => {
      saveEntry(data, {
        id: uuid(),
        date: parsed.date,
        cents: parsed.cents,
        flow: parsed.flow,
        category: parsed.category,
        note: parsed.note,
        tags: parsed.tags,
        accountId: quickAccountId.value || undefined,
        toAccountId: parsed.toAccountId,
      }, today.value)
    })
    notify(t('已快速记入：{category} {1}', { category: t(parsed.category), '1': formatMoney(parsed.cents, false) }))
    emit('close')
  } catch (problem) {
    notify((problem as Error).message)
  }
}

function jump(pageId: string, args?: Record<string, string>) {
  emit('close')
  go(pageId, args)
}

function submitTop() {
  if (parsedQuick.value) { quickRecord(); return }
  if (pagesList.value.length) { jump(pagesList.value[0].id); return }
  if (matchedEntries.value.length) {
    const first = matchedEntries.value[0]
    jump(first.assetId ? 'receipt' : 'entry', first.assetId ? { id: first.assetId, receipt: first.id } : { id: first.id })
  }
}
</script>

<template>
  <view v-if="open" class="palette-backdrop" @click="emit('close')">
    <view class="panel palette-modal" @click.stop>
      <view class="palette-head">
        <AppIcon src="/static/ui/search.svg" />
        <input
          v-model="query"
          class="palette-input"
          :focus="open"
          :placeholder="t('输入页面名、搜索流水，或直接一句话记账（如：午饭28）')"
          @confirm="submitTop"
        />
        <button class="text-btn" @click="emit('close')">{{t('关闭')}}</button>
      </view>

      <view v-if="parsedQuick" class="palette-section">
        <button class="primary palette-quick-btn" @click="quickRecord">
          {{t('快速记一笔：{0} · {category} {2}（{date}）', { '0': t(flowLabels[parsedQuick.flow]), category: t(parsedQuick.category), '2': (formatMoney(parsedQuick.cents, false)), date: parsedQuick.date })}}<template v-if="quickAccountName"> · {{quickAccountName}}</template><template v-if="parsedQuick.tags?.length"> · {{ parsedQuick.tags.map(t=>'#'+t).join(' ') }}</template>
        </button>
      </view>

      <view v-if="pagesList.length" class="palette-section">
        <text class="meta palette-label">{{t('跳转页面')}}</text>
        <view class="palette-list">
          <button v-for="item in pagesList.slice(0, 6)" :key="item.id" class="row palette-row" @click="jump(item.id)">
            <AppIcon :src="'/static/ui/' + item.icon + '.svg'" />
            <text class="grow">{{ item.label }}</text>
            <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg" />
          </button>
        </view>
      </view>

      <view v-if="matchedEntries.length" class="palette-section">
        <text class="meta palette-label">{{t('匹配流水')}}</text>
        <view class="palette-list">
          <button
            v-for="row in matchedEntries"
            :key="row.key"
            class="row palette-row"
            @click="jump(row.assetId ? 'receipt' : 'entry', row.assetId ? { id: row.assetId, receipt: row.id } : { id: row.id })"
          >
            <view class="grow stack">
              <text class="strong">{{ t(row.name) }}</text>
              <text class="meta">{{ row.date }} · {{ t(row.category) }}</text>
            </view>
            <text class="num strong">{{ dMoney(row.cents) }}</text>
          </button>
        </view>
      </view>
    </view>
  </view>
</template>

<style>
.palette-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(16, 24, 32, .45);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: calc(24px + var(--app-safe-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) calc(24px + env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px));
}
.palette-modal {
  width: 100%;
  max-width: 560px;
  max-height: calc(100vh - 48px - var(--app-safe-top, 0px) - env(safe-area-inset-bottom, 0px));
  overflow-y: auto;
  padding: 18px 20px;
}
.palette-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border);
}
.palette-head .app-icon {
  width: 18px;
  height: 18px;
  flex: none;
  opacity: .7;
}
.palette-input {
  flex: 1;
  min-width: 0;
  min-height: 36px;
  font-size: 14px;
}
.palette-section {
  margin-top: 14px;
}
.palette-label {
  font-size: 12px;
  margin-bottom: 4px;
}
.palette-quick-btn {
  width: 100%;
  justify-content: flex-start;
  text-align: left;
  font-size: 13px;
}
.palette-row {
  min-height: 44px;
  padding: 8px 6px;
}
.palette-row .app-icon {
  width: 17px;
  height: 17px;
  opacity: .75;
}
</style>
