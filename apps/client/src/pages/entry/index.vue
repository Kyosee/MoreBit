<script setup lang="ts">
import { t } from '../../domain/i18n'
import { computed, nextTick, ref, watch } from 'vue'
// #ifdef H5
import { h } from 'vue'
// #endif
import { onLoad } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import CategoryChooser from '../../components/CategoryChooser.vue'
import SwitchField from '../../components/SwitchField.vue'
import AmountKeypad from '../../components/AmountKeypad.vue'
import { moveDays, parseMoney, type Entry, type EntryTemplate, type Flow } from '../../domain/finance'
import { evaluateAmountExpression, extractTagsFromNote, flowLabels, saveEntry } from '../../domain/bookkeeping'
import { guessCategory } from '../../domain/categories'
import { accountForCategory, preferredAccountId } from '../../domain/accounts'
import { saveDebt } from '../../domain/debts'
import {
  applyTemplate,
  convertToBaseCents,
  CURRENCIES,
  currencySymbol,
  deleteTemplate,
  detectTemplateSuggestions,
  frequentAmounts,
  learnMerchantRule,
  matchMerchantRule,
  parseQuickSentence,
  saveTemplate,
  suggestDefaultCategory,
} from '../../domain/convenience'
import { edit, formatMoney, ledger, today, uuid } from '../../domain/store'
import { back, go, notify, savedEntry } from '../../domain/navigation'

const primaryFlows: { id: Flow; name: string }[] = [
  { id: 'expense', name: '支出' },
  { id: 'income', name: '收入' },
  { id: 'refund', name: '退款' },
  { id: 'fixed', name: '固定账单' },
]
const extraFlows: { id: Flow; name: string }[] = [
  { id: 'transfer', name: '转账' },
  { id: 'borrow', name: '借入' },
  { id: 'lend', name: '借出' },
  { id: 'collect', name: '收回' },
]

const id = ref(''), flow = ref<Flow>(ledger.value.preferences.defaultFlow ?? 'expense'), amount = ref('')
const category = ref(suggestDefaultCategory(ledger.value, flow.value))
const date = ref(today.value), note = ref(''), error = ref(''), removing = ref(false)
const amountFocus = ref(false), saved = ref(false), missing = ref(false)
const showExtraFlows = ref(false)
const keypadOpen = ref(true)
const quickSentence = ref('')
const saveAsTplOpen = ref(false)
const editingTplId = ref('')
const tplName = ref('')
const baseCurrency = computed(() => ledger.value.preferences.currency || 'CNY')
const entryCurrency = ref(baseCurrency.value)
const attachment = ref('')
const tagsText = ref('')
const moreOpen = ref(false)
const dMoney = (cents: number) => formatMoney(cents, false)

const activeAccounts = computed(() => [...(ledger.value.accounts ?? [])].filter(item => !item.archived).sort((a, b) => a.order - b.order))
const accountId = ref(ledger.value.preferences.defaultAccountId || preferredAccountId(ledger.value))
// Until you pick an account yourself, it follows the account last used for the chosen category.
const accountTouched = ref(false)
watch(category, name => {
  if (id.value || accountTouched.value || !name) return
  const used = accountForCategory(ledger.value, name, flow.value)
  if (used) accountId.value = used
}, { immediate: true })
// A refund can point at the expense it returns; picking one fills category, account, amount and note.
const refundOf = ref(''), refundQuery = ref('')
const refundCandidates = computed(() => {
  if (flow.value !== 'refund' || id.value) return []
  const since = moveDays(today.value, -30), term = refundQuery.value.trim().toLowerCase()
  return ledger.value.entries
    .filter(entry => (entry.flow === 'expense' || entry.flow === 'fixed') && entry.date >= since && entry.date <= today.value
      && (!term || [entry.note, entry.category, t(entry.category)].some(text => text.toLowerCase().includes(term))))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12)
})
function pickRefundSource(source: Entry) {
  if (refundOf.value === source.id) { refundOf.value = ''; return }
  refundOf.value = source.id
  category.value = source.category
  if (source.accountId) { accountId.value = source.accountId; accountTouched.value = true }
  amount.value = String(source.cents / 100)
  note.value = t('退款：{name}', { name: source.note || t(source.category) }).slice(0, 120)
}
// A sentence filled in and then given another category teaches that category for its note.
const parsedHint = ref<{ note: string; category: string; flow: Flow } | null>(null)
const parsedAccountLabel = computed(() => {
  const parsed = parsedSentence.value
  if (!parsed) return ''
  const find = (accountKey?: string) => activeAccounts.value.find(item => item.id === accountKey)
  if (parsed.accountId) return t(find(parsed.accountId)?.name)
  const current = find(accountId.value)
  return current ? t('账户：沿用 {name}', { name: t(current.name) }) : ''
})
const toAccountId = ref('')
const reimbursePending = ref(false)
const syncDebt = ref(true)
const existingEntry = ref<Entry | null>(null)

const allTemplates = computed(() => ledger.value.templates ?? [])
const pinnedTemplates = computed(() => allTemplates.value.filter(item => item.pinned).slice(0, 6))
const templateSuggestions = computed(() => detectTemplateSuggestions(ledger.value))
const recentTags = computed(() => {
  const out: string[] = []
  const seen = new Set<string>()
  for (let i = ledger.value.entries.length - 1; i >= 0 && out.length < 8; i--) {
    for (const tag of ledger.value.entries[i].tags ?? []) {
      if (tag && !seen.has(tag)) {
        seen.add(tag)
        out.push(tag)
        if (out.length >= 8) break
      }
    }
  }
  return out
})
const parsedSentence = computed(() => parseQuickSentence(quickSentence.value, ledger.value, today.value))
const topAmounts = computed(() => frequentAmounts(ledger.value, category.value, today.value, 3))
const suggestedNoteCategory = computed(() => {
  const raw = note.value.trim()
  if (raw.length < 2 || flow.value === 'salary' || flow.value === 'adjust') return ''
  const rule = matchMerchantRule(ledger.value, flow.value, raw)
  const hit = rule?.category || guessCategory(flow.value, raw)
  if (!hit || hit === category.value || hit.startsWith('其他')) return ''
  return hit
})

const flowName = computed(() => t([...primaryFlows, ...extraFlows].find(kind => kind.id === flow.value)?.name ?? flowLabels[flow.value]))
const flowTone = computed(() => ['income', 'salary', 'refund', 'collect', 'borrow'].includes(flow.value) ? 'tone-in' : ['transfer', 'adjust'].includes(flow.value) ? 'tone-neutral' : 'tone-out')
const isExpression = computed(() => /[+\-−－＋]/.test(amount.value.trim().slice(1)))
const expressionPreview = computed(() => isExpression.value ? evaluateAmountExpression(amount.value) : null)
const recentNotes = computed(() => {
  const seen = new Set<string>()
  const out: string[] = []
  for (let i = ledger.value.entries.length - 1; i >= 0 && out.length < 4; i--) {
    const item = ledger.value.entries[i]
    if (item.category === category.value && item.note.trim() && !seen.has(item.note.trim())) {
      seen.add(item.note.trim())
      out.push(item.note.trim())
    }
  }
  return out
})

function changeFlow(next: Flow) {
  if (next === flow.value) return
  flow.value = next
  refundOf.value = ''
  if (extraFlows.some(item => item.id === next) || next === 'adjust') showExtraFlows.value = true
  category.value = suggestDefaultCategory(ledger.value, next)
  if (next === 'transfer' && activeAccounts.value.length >= 2 && (!toAccountId.value || toAccountId.value === accountId.value)) {
    toAccountId.value = activeAccounts.value.find(item => item.id !== accountId.value)?.id || ''
  }
}

function applyParsedSentence(saveNow: boolean) {
  const parsed = parsedSentence.value
  if (!parsed) return
  flow.value = parsed.flow
  amount.value = String(parsed.cents / 100)
  category.value = parsed.category
  date.value = parsed.date
  note.value = parsed.note
  tagsText.value = (parsed.tags ?? []).join(' ')
  if (parsed.accountId) { accountId.value = parsed.accountId; accountTouched.value = true }
  if (parsed.toAccountId) toAccountId.value = parsed.toAccountId
  quickSentence.value = ''
  parsedHint.value = saveNow || !parsed.note ? null : { note: parsed.note, category: parsed.category, flow: parsed.flow }
  if (saveNow) void submit()
}

function parseTagsInput(raw: string, noteText: string): string[] {
  const manual = raw
    .split(/[\s,，;；]+/)
    .map(item => item.replace(/^#/, '').trim())
    .filter(item => item && item.length <= 24)
  return [...new Set([...manual, ...extractTagsFromNote(noteText)])].slice(0, 10)
}

function appendTagChip(tag: string) {
  const current = parseTagsInput(tagsText.value, '')
  if (current.includes(tag)) {
    tagsText.value = current.filter(item => item !== tag).join(' ')
  } else {
    tagsText.value = [...current, tag].slice(0, 10).join(' ')
  }
}

function editTemplateItem(tpl: EntryTemplate) {
  useTemplate(tpl, false)
  editingTplId.value = tpl.id
  tplName.value = tpl.name
  saveAsTplOpen.value = true
  error.value = ''
}

function cancelEditTemplate() {
  editingTplId.value = ''
  tplName.value = ''
  saveAsTplOpen.value = false
}

function removeTemplateItem(tplId: string) {
  if (editingTplId.value === tplId) cancelEditTemplate()
  edit(data => deleteTemplate(data, tplId))
  notify(t('已删除快捷模板'))
}

function adoptTemplateSuggestion(s: Omit<EntryTemplate, 'id' | 'pinned'>) {
  try {
    edit(data => saveTemplate(data, { ...s, id: uuid(), pinned: true }))
    notify(t('已存为置顶模板：{name}', { name: t(s.name) }))
  } catch (problem) {
    error.value = (problem as Error).message
  }
}

function useTemplate(tpl: EntryTemplate, saveNow = false) {
  if (saveNow) {
    try {
      edit(data => { applyTemplate(data, tpl.id, today.value, uuid()) })
      notify(t('已一键记入：{name}', { name: t(tpl.name) }))
      const target = ledger.value.preferences.afterSave
      if (target === 'overview') go('overview')
      else if (target !== 'stay') back('ledger')
    } catch (problem) {
      error.value = (problem as Error).message
    }
    return
  }
  flow.value = tpl.flow
  amount.value = String(tpl.cents / 100)
  category.value = tpl.category
  note.value = tpl.note
  if (tpl.accountId) { accountId.value = tpl.accountId; accountTouched.value = true }
}
function fillSuggestion(s: Omit<EntryTemplate, 'id' | 'pinned'>) {
  flow.value = s.flow
  amount.value = String(s.cents / 100)
  category.value = s.category
  note.value = s.note
  if (s.accountId) { accountId.value = s.accountId; accountTouched.value = true }
}

function saveCurrentAsTemplate() {
  try {
    const cents = resolveCents(amount.value)
    const name = tplName.value.trim() || note.value.trim() || category.value
    const wasEdit = Boolean(editingTplId.value)
    const targetId = editingTplId.value || uuid()
    edit(data => {
      saveTemplate(data, {
        id: targetId,
        name,
        flow: flow.value,
        cents,
        category: category.value,
        note: note.value.trim(),
        accountId: accountId.value || undefined,
        pinned: true,
      })
    })
    saveAsTplOpen.value = false
    editingTplId.value = ''
    tplName.value = ''
    notify(wasEdit ? t('快捷模板已更新') : t('已保存为置顶快捷模板'))
  } catch (problem) {
    error.value = (problem as Error).message
  }
}

function resolveCents(raw: string): number {
  if (/[+\-−－＋]/.test(raw.trim().slice(1))) {
    const evaluated = evaluateAmountExpression(raw)
    if (evaluated === null) throw new Error(t('请检查加减算式，结果需大于零且最多两位小数'))
    return evaluated
  }
  return parseMoney(raw)
}
onLoad(options => {
  if (!options?.id) {
    if (options?.accountId) { accountId.value = String(options.accountId); accountTouched.value = true }
    if (options?.toAccountId) toAccountId.value = String(options.toAccountId)
    if (options?.amount) amount.value = String(options.amount)
    if (options?.note) note.value = String(options.note)
    if (options?.category) category.value = String(options.category)
    if (options?.flow && [...primaryFlows, ...extraFlows].some(item => item.id === options.flow)) {
      changeFlow(options.flow as Flow)
      if (options?.category) category.value = String(options.category)
    }
    amountFocus.value = true
    return
  }
  const entry = ledger.value.entries.find(item => item.id === options.id)
  if (!entry) { missing.value = true; error.value = t('该笔记录已移除'); return }
  existingEntry.value = entry
  id.value = entry.id; flow.value = entry.flow
  entryCurrency.value = entry.currency || baseCurrency.value
  const initialDisplayCents = entry.currency && entry.originalCents !== undefined ? entry.originalCents : entry.cents
  amount.value = String(initialDisplayCents / 100)
  category.value = entry.category; date.value = entry.date; note.value = entry.note
  tagsText.value = (entry.tags ?? []).join(' ')
  accountId.value = entry.accountId || ''
  toAccountId.value = entry.toAccountId || ''
  reimbursePending.value = entry.reimburse === 'pending'
  attachment.value = entry.attachment || ''
  if (extraFlows.some(item => item.id === entry.flow) || entry.flow === 'adjust') showExtraFlows.value = true
})

// #ifdef H5
function onReceiptFileChange(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, 480 / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const dataUrl = canvas.toDataURL('image/jpeg', 0.65)
      if (dataUrl.length <= 50000) attachment.value = dataUrl
      else notify(t('图片过大，未能压缩至 50KB 内'))
    }
    img.src = String(reader.result)
  }
  reader.readAsDataURL(file)
}
const AttachmentPicker = () => h('input', {
  id: 'morebit-receipt-img',
  type: 'file',
  accept: 'image/*',
  style: 'display:none',
  onChange: onReceiptFileChange,
})
function pickAttachment() {
  (document.getElementById('morebit-receipt-img') as HTMLInputElement | null)?.click()
}
// #endif

async function submit(another = false) {
  if (saved.value || missing.value) return
  try {
    const rawCents = resolveCents(amount.value)
    const isForeign = entryCurrency.value !== baseCurrency.value
    const cents = isForeign ? convertToBaseCents(rawCents, entryCurrency.value, ledger.value.preferences) : rawCents
    const wasUpdated = !!id.value
    const entryId = id.value || uuid()
    const trimmedNote = note.value.trim().slice(0, 120)
    const parsedTags = parseTagsInput(tagsText.value, trimmedNote)
    const record: Entry = {
      ...(existingEntry.value ? { ...existingEntry.value } : {}),
      id: entryId,
      flow: flow.value,
      cents,
      ...(isForeign ? { currency: entryCurrency.value, originalCents: rawCents } : { currency: undefined, originalCents: undefined }),
      ...(attachment.value ? { attachment: attachment.value } : { attachment: undefined }),
      date: date.value,
      category: category.value,
      note: trimmedNote,
      tags: parsedTags.length ? parsedTags : undefined,
      accountId: accountId.value || undefined,
      toAccountId: flow.value === 'transfer' ? (toAccountId.value || undefined) : undefined,
      reimburse: flow.value === 'expense'
        ? (reimbursePending.value ? 'pending' : (existingEntry.value?.reimburse === 'pending' || existingEntry.value?.reimburse === 'done' ? 'done' : undefined))
        : undefined,
      refundOf: flow.value === 'refund' ? (refundOf.value || existingEntry.value?.refundOf || undefined) : undefined,
    }
    saved.value = true
    edit(data => {
      if (!wasUpdated && flow.value === 'borrow' && syncDebt.value) {
        const debtId = 'debt-' + entryId
        saveDebt(data, {
          id: debtId,
          name: record.note || record.category,
          institution: record.note || t('亲友'),
          kind: 'personal',
          totalCents: cents,
          remainingCents: cents,
          monthlyCents: 0,
          totalPeriods: 0,
          paidPeriods: 0,
          dueDay: Number(date.value.slice(8, 10)) || 10,
          apr: 0,
          note: t('借入流水同步创建'),
          active: true,
          records: [],
          repayMethod: 'custom',
        })
        record.debtId = debtId
      }
      saveEntry(data, record, today.value, wasUpdated)
      const hint = parsedHint.value
      if (!wasUpdated && hint && hint.flow === record.flow && hint.category !== record.category && record.note) {
        learnMerchantRule(data, hint.note.split(/\s+/)[0], record.flow, record.category, uuid())
      }
    })
    parsedHint.value = null
    notify(id.value ? t('流水已更新') : t('流水已保存'))
    const stayHere = another || (!wasUpdated && ledger.value.preferences.afterSave === 'stay')
    if (!stayHere) {
      if (!wasUpdated && ledger.value.preferences.afterSave === 'overview') go('overview')
      else {
        savedEntry.value = { id: entryId, created: !wasUpdated }
        back('ledger')
      }
      return
    }
    amount.value = ''; note.value = ''; tagsText.value = ''; error.value = ''; amountFocus.value = false; reimbursePending.value = false; attachment.value = ''
    await nextTick()
    amountFocus.value = true; saved.value = false
  } catch (problem) {
    saved.value = false; error.value = (problem as Error).message
  }
}
function remove() {
  try {
    edit(data => { data.entries = data.entries.filter(item => item.id !== id.value) })
    back('ledger')
  } catch (problem) {
    error.value = (problem as Error).message
  }
}
</script>
<template>
<PageShell active="ledger" :title="id?t('编辑流水'):t('记一笔')" parent="ledger" editing><view class="entry-surface" :class="{'keypad-closed':!keypadOpen}">
  <view class="entry-main">
    <view v-if="flow!=='salary'&&flow!=='adjust'" class="entry-flows">
      <view class="seg entry-flow-seg"><button v-for="kind in primaryFlows" :key="kind.id" class="chip" :class="{on:flow===kind.id}" :aria-pressed="flow===kind.id" @click="changeFlow(kind.id)">{{t(kind.name)}}</button><button class="chip entry-more-flow" :class="{on:showExtraFlows||extraFlows.some(k=>k.id===flow)}" :aria-expanded="showExtraFlows" @click="showExtraFlows=!showExtraFlows">{{t('更多')}}<AppIcon class="inline-chevron" :src="showExtraFlows?'/static/ui/chevron-up.svg':'/static/ui/chevron-down.svg'"/></button></view>
      <view v-if="showExtraFlows" class="seg entry-flow-seg entry-extra-seg">
        <button v-for="kind in extraFlows" :key="kind.id" class="chip" :class="{on:flow===kind.id}" :aria-pressed="flow===kind.id" @click="changeFlow(kind.id)">{{t(kind.name)}}</button>
      </view>
    </view>

    <view v-if="!id" class="quick-sentence-box">
      <view class="quick-sentence-row">
        <AppIcon class="quick-sentence-icon" src="/static/ui/wand-sparkles.svg"/>
        <input v-model="quickSentence" :placeholder="t('一句话记账：昨天打车32.5微信')" @confirm="applyParsedSentence(true)" />
        <button v-if="parsedSentence&&(parsedSentence.accountId||!activeAccounts.length)" class="primary quick-parse-btn" @click="applyParsedSentence(true)">{{t('保存')}}</button>
        <button v-else-if="parsedSentence" class="primary quick-parse-btn" @click="applyParsedSentence(false)">{{t('填入确认')}}</button>
      </view>
      <view v-if="parsedSentence" class="quick-parse-preview">
        <text class="meta">{{t(flowLabels[parsedSentence.flow])}} · {{t(parsedSentence.category)}} · {{dMoney(parsedSentence.cents)}} · {{parsedSentence.date}}<template v-if="parsedAccountLabel"> · {{parsedAccountLabel}}</template><template v-if="parsedSentence.note"> · {{t('备注「{note}」', { note: parsedSentence.note })}}</template><template v-if="parsedSentence.tags?.length"> · {{parsedSentence.tags.map(tag=>'#'+tag).join(' ')}}</template></text>
        <button v-if="parsedSentence.accountId||!activeAccounts.length" class="text-btn" @click="applyParsedSentence(false)">{{t('填入微调')}}</button>
      </view>
    </view>

    <scroll-view v-if="!id && pinnedTemplates.length" scroll-x class="entry-templates"><view class="entry-template-row">
      <button v-for="tpl in pinnedTemplates" :key="tpl.id" class="tpl-chip" @click="useTemplate(tpl, true)"><text class="strong">{{t(tpl.name)}}</text><text class="num">{{dMoney(tpl.cents)}}</text></button>
    </view></scroll-view>
    <!-- Without pinned templates, frequent combinations fill the form; the pin keeps one for one-tap saving. -->
    <scroll-view v-else-if="!id && templateSuggestions.length" scroll-x class="entry-templates"><view class="entry-template-row">
      <text class="entry-chip-label">{{t('常记')}}</text>
      <view v-for="s in templateSuggestions.slice(0, 4)" :key="s.category+'-'+s.cents" class="tpl-chip suggestion-chip"><button class="suggestion-fill" @click="fillSuggestion(s)"><text class="strong">{{t(s.name)}}</text><text class="num">{{dMoney(s.cents)}}</text></button><button class="suggestion-pin" :aria-label="t('置顶为一键模板')" :title="t('置顶为一键模板')" @click="adoptTemplateSuggestion(s)"><AppIcon src="/static/ui/star.svg"/></button></view>
    </view></scroll-view>

    <view v-if="refundCandidates.length||refundQuery" class="refund-picker">
      <view class="line"><text class="field-label">{{t('退的是哪一笔？')}}</text><input v-model="refundQuery" class="refund-search" maxlength="40" :placeholder="t('搜索近 30 天的支出')"/></view>
      <scroll-view scroll-x class="entry-chip-scroll"><view class="entry-chip-row">
        <button v-for="source in refundCandidates" :key="source.id" class="chip refund-chip" :class="{on:refundOf===source.id}" :aria-pressed="refundOf===source.id" @click="pickRefundSource(source)">{{t(source.note||source.category)}} · {{dMoney(source.cents)}} · {{source.date.slice(5)}}</button>
        <text v-if="!refundCandidates.length" class="meta">{{t('没有匹配的支出')}}</text>
      </view></scroll-view>
    </view>

    <CategoryChooser v-if="flow!=='salary'&&flow!=='adjust'" :key="flow" v-model="category" :flow="flow"/>

    <view class="entry-details">
      <view class="entry-detail-row">
        <AppIcon class="entry-detail-icon" src="/static/ui/calendar.svg"/>
        <view class="entry-date">
          <button v-for="(label,i) in ['今天','昨天','前天']" :key="label" class="chip" :class="{on:date===moveDays(today,-i)}" :aria-pressed="date===moveDays(today,-i)" @click="date=moveDays(today,-i)">{{t(String(label))}}</button>
          <DateField v-model="date" :label="t('选择其他日期')" compact :end="today"/>
        </view>
      </view>
      <view v-if="activeAccounts.length" class="entry-detail-row">
        <AppIcon class="entry-detail-icon" src="/static/ui/wallet.svg"/>
        <view class="grow">
          <scroll-view scroll-x class="entry-chip-scroll"><view class="entry-chip-row">
            <text v-if="flow==='transfer'" class="entry-chip-label">{{t('转出')}}</text>
            <button v-for="acct in activeAccounts" :key="'a-'+acct.id" class="chip" :class="{on:accountId===acct.id}" @click="accountId=accountId===acct.id?'':acct.id;accountTouched=true">{{t(acct.name)}}</button>
          </view></scroll-view>
          <scroll-view v-if="flow==='transfer'" scroll-x class="entry-chip-scroll"><view class="entry-chip-row">
            <text class="entry-chip-label">{{t('转入')}}</text>
            <button v-for="acct in activeAccounts" :key="'b-'+acct.id" class="chip" :class="{on:toAccountId===acct.id}" :disabled="acct.id===accountId" @click="toAccountId=toAccountId===acct.id?'':acct.id">{{t(acct.name)}}</button>
          </view></scroll-view>
        </view>
      </view>
      <view class="entry-detail-row entry-note-row">
        <AppIcon class="entry-detail-icon" src="/static/ui/pencil.svg"/>
        <view class="grow">
          <input v-model="note" class="entry-note-input" maxlength="120" :placeholder="t('备注（也可直接写 #标签，如：#日本旅行）')" @confirm="submit()"/>
          <view v-if="suggestedNoteCategory||recentNotes.length" class="recent-notes">
            <button v-if="suggestedNoteCategory" class="chip note-chip suggest" @click="category=suggestedNoteCategory">{{t('改为「{suggestedNoteCategory}」', { suggestedNoteCategory: suggestedNoteCategory })}}</button>
            <button v-for="item in recentNotes" :key="item" class="chip note-chip" @click="note=item">{{item}}</button>
          </view>
        </view>
      </view>
      <view v-if="moreOpen||tagsText" class="entry-detail-row entry-note-row">
        <AppIcon class="entry-detail-icon" src="/static/ui/tag.svg"/>
        <view class="grow">
          <input v-model="tagsText" class="entry-note-input" maxlength="120" :placeholder="t('专项标签（空格分隔，如：日本旅行 报销）')" />
          <view v-if="recentTags.length" class="recent-notes">
            <button v-for="tag in recentTags" :key="tag" class="chip note-chip" :class="{suggest: parseTagsInput(tagsText, '').includes(tag)}" @click="appendTagChip(tag)">#{{tag}}</button>
          </view>
        </view>
      </view>
      <SwitchField v-if="flow==='expense'&&(moreOpen||reimbursePending)" v-model="reimbursePending" :label="t('这是待报销或代付')" :tip="t('账户会扣款，但暂不计入个人消费和预算；收到报销后再核销。')"/>
      <SwitchField v-if="flow==='borrow'&&!id" v-model="syncDebt" :label="t('同步加入还款计划')" :tip="t('打开后为这笔借入建立待还记录；借入本金不算收入。')"/>
    </view>

    <view class="entry-more">
      <button class="text-btn entry-more-toggle" :aria-expanded="moreOpen" @click="moreOpen=!moreOpen"><AppIcon src="/static/ui/sliders-horizontal.svg"/>{{moreOpen?t('收起更多选项'):t('报销、标签与更多选项')}}</button>
      <view v-if="moreOpen" class="entry-more-body">
        <view class="field"><text class="field-label">{{t('币种')}}</text><view class="choices">
          <button v-for="c in CURRENCIES" :key="c.code" class="chip" :class="{on: entryCurrency === c.code}" @click="entryCurrency = c.code">{{ c.code }}</button>
        </view></view>
        <view class="choices">
          <!-- #ifdef H5 -->
          <AttachmentPicker />
          <button class="secondary compact-btn" @click="pickAttachment">{{ attachment ? t('更换小票附图') : t('添加小票附图') }}</button>
          <!-- #endif -->
          <button v-if="attachment" class="text-btn" @click="attachment = ''">{{t('移除附图')}}</button>
          <button v-if="!id&&!missing" class="secondary compact-btn" @click="editingTplId='';saveAsTplOpen=!saveAsTplOpen">{{t('存为快捷模板')}}</button>
        </view>
        <image v-if="attachment" class="receipt-preview" :src="attachment" mode="aspectFit" />
        <view v-if="saveAsTplOpen" class="quick-sentence-row tpl-save-box">
          <input v-model="tplName" maxlength="60" :placeholder="editingTplId ? t('修改模板名称后点更新') : t('模板名称（留空用备注或分类）')" />
          <button class="secondary" @click="saveCurrentAsTemplate">{{ editingTplId ? t('更新模板') : t('保存') }}</button>
          <button v-if="editingTplId" class="text-btn" @click="cancelEditTemplate">{{t('取消')}}</button>
        </view>
        <view v-if="allTemplates.length" class="field">
          <text class="field-label">{{t('已保存快捷模板（点模板填入，点「改」原地编辑，点 × 删除）')}}</text>
          <view class="choices">
            <view v-for="tpl in allTemplates" :key="'mgr-'+tpl.id" class="tpl-mgr-pill">
              <button class="chip" :class="{on: editingTplId === tpl.id}" @click="useTemplate(tpl, false)">{{t(tpl.name)}} · {{dMoney(tpl.cents)}}</button>
              <button class="text-btn" @click="editTemplateItem(tpl)">{{t('改')}}</button>
              <button class="text-btn" @click="removeTemplateItem(tpl.id)">×</button>
            </view>
          </view>
        </view>
        <view v-if="!id && templateSuggestions.length && pinnedTemplates.length" class="field">
          <text class="field-label">{{t('常记组合推荐（一键存为模板）')}}</text>
          <view class="choices">
            <button v-for="s in templateSuggestions" :key="s.category+'-'+s.cents" class="chip note-chip suggest" @click="adoptTemplateSuggestion(s)">+ {{t(s.name)}} · {{dMoney(s.cents)}}</button>
          </view>
        </view>
      </view>
    </view>

    <view v-if="id" class="entry-danger">
      <button class="text-btn" @click="removing=!removing"><AppIcon src="/static/ui/trash-2.svg"/>{{t('删除这笔流水')}}</button>
      <button v-if="removing" class="danger" @click="remove">{{t('确认删除')}}</button>
    </view>
  </view>

  <view class="entry-dock">
    <view class="entry-amount" :class="flowTone">
      <view class="entry-amount-cat"><text class="entry-amount-flow">{{flowName}}</text><text class="entry-amount-name">{{flow==='salary'?t('工资'):flow==='adjust'?t('余额校准'):t(category)}}</text></view>
      <view class="entry-amount-value">
        <text class="entry-currency">{{ currencySymbol(entryCurrency) }}</text>
        <input v-model="amount" type="text" :inputmode="keypadOpen?'none':'decimal'" :aria-label="t('金额（元）')" placeholder="0.00" :style="{width:Math.max(4,(amount||'0.00').length)+1+'ch'}" :focus="amountFocus" @blur="amountFocus=false" @confirm="submit()"/>
      </view>
      <button class="icon-button entry-kb-toggle" :aria-label="keypadOpen?t('收起键盘'):t('打开计算键盘')" @click="keypadOpen=!keypadOpen"><AppIcon :src="keypadOpen?'/static/ui/chevron-down.svg':'/static/ui/chevron-up.svg'"/></button>
    </view>
    <view v-if="isExpression||topAmounts.length" class="entry-amount-hints">
      <text v-if="isExpression" class="calc-preview" :class="{invalid:expressionPreview===null}">{{expressionPreview!==null?'= '+dMoney(expressionPreview):t('继续输入完成算式')}}</text>
      <template v-else><button v-for="cents in topAmounts" :key="cents" class="chip note-chip" @click="amount=String(cents/100)">{{dMoney(cents)}}</button></template>
    </view>
    <text v-if="error" class="error" role="alert">{{error}}</text>
    <AmountKeypad v-if="keypadOpen && !missing" v-model="amount" :confirm-label="id?t('保存'):t('完成')" :show-another="!id" :disabled="saved||missing" @confirm="submit()" @another="submit(true)" />
    <view v-else class="entry-submit">
      <button v-if="!id&&!missing" class="secondary" :disabled="saved" @click="submit(true)">{{t('再记一笔')}}</button>
      <button class="primary" :disabled="saved||missing" @click="submit()">{{id?t('保存修改'):t('保存')}}</button>
    </view>
  </view>
</view></PageShell>
</template>
<style>
.entry-surface{max-width:1000px;margin:0 auto;display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:20px;align-items:start}
.entry-main{display:grid;gap:14px;min-width:0;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card);padding:20px;box-shadow:var(--card-shadow)}
.entry-main>*{min-width:0}
.entry-flows{display:grid;gap:6px}
.entry-flow-seg{display:flex;width:100%}
.entry-flow-seg>.chip{flex:1;min-height:38px;font-size:14px;padding-inline:6px}
.entry-more-flow{gap:2px}
.entry-more-flow .inline-chevron{width:14px;height:14px}
.quick-sentence-box{background:var(--surface-soft);border-radius:16px;padding:6px 6px 6px 12px}
.quick-sentence-row{display:flex;gap:8px;align-items:center}
.quick-sentence-icon{width:18px;height:18px;color:var(--accent)}
.quick-sentence-row input{flex:1;min-width:0;min-height:40px;height:40px;background:transparent;font-size:14px}
.quick-parse-btn{min-height:36px!important;padding:6px 14px!important;font-size:13px!important;flex:none}
.quick-parse-preview{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 6px 2px 0}
.refund-picker{display:grid;gap:6px;padding:10px 12px;border-radius:16px;background:var(--surface-soft)}
.refund-picker .field-label{margin:0;flex:none}
.refund-search{flex:1;min-width:0;height:36px;min-height:36px;padding:0 10px;border-radius:10px;background:var(--surface);font-size:13px}
.refund-chip{background:var(--surface)!important;max-width:240px;overflow:hidden;text-overflow:ellipsis}
.refund-chip.on{background:var(--accent-soft)!important;color:var(--accent-strong)!important}
.entry-templates{width:100%;white-space:nowrap}
.entry-template-row{display:inline-flex;gap:8px}
.entry-templates .uni-scroll-view{scrollbar-width:none}.entry-templates .uni-scroll-view::-webkit-scrollbar{display:none}
.tpl-chip{display:inline-flex;flex-direction:column;align-items:flex-start;gap:1px;padding:8px 14px;border-radius:14px;background:var(--surface-soft);font-size:12px;line-height:1.3}
.tpl-chip .num{color:var(--text-muted);font-size:12px}
.entry-template-row>*{flex:none}.entry-template-row .entry-chip-label{white-space:nowrap;align-self:center}
.suggestion-chip{flex-direction:row;align-items:center;gap:4px;padding:0 4px 0 0;white-space:nowrap}
.suggestion-fill{display:inline-flex;flex-direction:column;align-items:flex-start;gap:1px;padding:8px 6px 8px 14px;min-height:44px;font-size:12px;line-height:1.3}
.suggestion-pin{display:inline-flex;align-items:center;justify-content:center;width:32px;height:44px;color:var(--text-faint)}.suggestion-pin .app-icon{width:15px;height:15px}
.entry-details{display:grid;gap:2px;border-top:1px solid var(--border);padding-top:8px}
.entry-detail-row{display:flex;align-items:flex-start;gap:10px;padding:6px 0;min-width:0}
.entry-detail-icon{width:18px;height:18px;margin-top:10px;color:var(--text-faint);flex:none}
.entry-date{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.entry-date .chip{min-height:38px;background:var(--surface-soft);color:var(--text-muted);border-radius:12px}
.entry-date .chip.on{background:var(--accent-soft);color:var(--accent-strong)}
.entry-date>.field{width:170px}
.entry-chip-scroll{width:100%;white-space:nowrap}
.entry-chip-row{display:inline-flex;align-items:center;gap:6px;padding:2px 0}
.entry-chip-row .chip{min-height:36px;background:var(--surface-soft);color:var(--text-muted);border-radius:12px}
.entry-chip-row .chip.on{background:var(--accent-soft);color:var(--accent-strong)}
.entry-chip-label{font-size:12px;font-weight:700;color:var(--text-muted);padding-right:2px}
.entry-note-input{width:100%;height:40px;min-height:40px;padding:0 12px;border-radius:12px;background:var(--surface-soft);font-size:14px}
.recent-notes{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-top:8px}
.note-chip{min-height:32px!important;padding:4px 12px!important;font-size:12px!important;background:var(--surface-soft);color:var(--text-main);max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:999px}
.note-chip.suggest{background:var(--accent-soft);color:var(--accent-strong)}
.entry-more{border-top:1px solid var(--border);padding-top:6px}
.entry-more-toggle{gap:6px;font-size:13px}
.entry-more-toggle .app-icon{width:16px;height:16px}
.entry-more-body{display:grid;gap:12px;padding-top:8px}
.receipt-preview{max-height:140px;width:100%;border-radius:12px}
.tpl-save-box{padding:8px 8px 8px 12px;background:var(--surface-soft);border-radius:14px}
.tpl-save-box input{flex:1;min-width:0;height:40px;background:transparent}
.tpl-mgr-pill{display:inline-flex;align-items:center;gap:2px}
.entry-danger{display:flex;align-items:center;gap:10px;color:var(--negative)}
.entry-danger .text-btn{color:var(--negative);gap:6px}
.entry-danger .app-icon{width:16px;height:16px}

.entry-dock{position:sticky;top:16px;display:grid;gap:10px;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card);padding:14px;box-shadow:var(--card-shadow)}
.entry-amount{display:flex;align-items:center;gap:10px;padding:4px 6px 4px 14px;min-height:56px;border-radius:18px;background:var(--surface-soft)}
.entry-amount-cat{display:flex;flex-direction:column;min-width:0;max-width:40%}
.entry-amount-flow{font-size:12px;font-weight:700;color:var(--text-muted)}
.entry-amount-name{font-size:15px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.entry-amount-value{flex:1;min-width:0;display:flex;align-items:baseline;justify-content:flex-end;gap:2px}
.entry-currency{font-size:18px;font-weight:800;color:var(--text-muted)}
.entry-amount-value input{flex:none;min-width:0;max-width:100%;height:46px;min-height:46px;font-size:34px;font-weight:800;text-align:right;font-variant-numeric:tabular-nums;background:transparent;border:0;padding:0;letter-spacing:-1px}
.entry-amount.tone-out .entry-amount-value input{color:var(--text-main)}
.entry-amount.tone-in .entry-amount-value input{color:var(--positive)}
.entry-amount.tone-neutral .entry-amount-value input{color:var(--blue-text)}
.entry-kb-toggle{width:36px;height:36px;min-height:36px}
.entry-amount-hints{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:0 4px}
.calc-preview{font-size:13px;font-weight:800;color:var(--accent-strong)}
.calc-preview.invalid{color:var(--text-muted);font-weight:500}
.entry-dock .error{margin:0 4px}
.entry-submit{display:flex;gap:10px}
.entry-submit>.primary{flex:1;min-height:50px;font-size:16px}
.entry-submit>.secondary{min-height:50px}

@media(max-width:900px){
  .entry-surface{grid-template-columns:minmax(0,1fr);gap:12px}
  .entry-main{padding:16px;gap:12px}
  .entry-dock{position:sticky;top:auto;bottom:0;z-index:8;margin:0 -16px;border-radius:24px 24px 0 0;border-bottom:0;padding:10px 12px calc(10px + env(safe-area-inset-bottom));box-shadow:0 -8px 24px rgba(29,42,64,.1)}
}
@media(max-width:600px){
  .entry-main{background:transparent;border:0;box-shadow:none;padding:0}
  .entry-flow-seg>.chip{font-size:13px}
  .entry-date>.field{width:150px}
  .entry-amount-value input{font-size:30px;height:44px;min-height:44px}
}
@media(max-width:380px){.entry-date>.field{width:128px}.entry-flow-seg>.chip{font-size:12px;padding-inline:4px}}
</style>
