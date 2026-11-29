<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import CategoryChooser from '../../components/CategoryChooser.vue'
import { money, moveDays, parseMoney, type Flow } from '../../domain/finance'
import { evaluateAmountExpression, saveEntry } from '../../domain/bookkeeping'
import { edit, ledger, today, uuid } from '../../domain/store'
import { back, notify } from '../../domain/navigation'

const flows: { id: Flow; name: string }[] = [
  { id: 'expense', name: '支出' },
  { id: 'income', name: '收入' },
  { id: 'refund', name: '退款' },
  { id: 'fixed', name: '固定账单' },
]
const id = ref(''), flow = ref<Flow>('expense'), amount = ref('')
const category = ref([...ledger.value.entries].reverse().find(item => item.flow === 'expense')?.category || '午餐')
const date = ref(today.value), note = ref(''), error = ref(''), removing = ref(false)
const amountFocus = ref(false), saved = ref(false), missing = ref(false)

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
  category.value = [...ledger.value.entries].reverse().find(item => item.flow === next)?.category || ({ expense: '午餐', income: '工资', refund: '退款', fixed: '房租', salary: '工资' }[next])
}
function appendOperator(op: '+' | '-') {
  const trimmed = amount.value.trim()
  if (!trimmed || /[+\-−－＋.]$/.test(trimmed)) return
  amount.value = trimmed + op
  amountFocus.value = true
}
function resolveCents(raw: string): number {
  if (/[+\-−－＋]/.test(raw.trim().slice(1))) {
    const evaluated = evaluateAmountExpression(raw)
    if (evaluated === null) throw new Error('请检查加减算式，结果需大于零且最多两位小数')
    return evaluated
  }
  return parseMoney(raw)
}
onLoad(options => {
  if (!options?.id) {
    if (options?.flow && flows.some(item => item.id === options.flow)) changeFlow(options.flow as Flow)
    amountFocus.value = true
    return
  }
  const entry = ledger.value.entries.find(item => item.id === options.id)
  if (!entry) { missing.value = true; error.value = '该笔记录已移除'; return }
  id.value = entry.id; flow.value = entry.flow; amount.value = String(entry.cents / 100); category.value = entry.category; date.value = entry.date; note.value = entry.note
})
async function submit(another = false) {
  if (saved.value || missing.value) return
  try {
    const cents = resolveCents(amount.value)
    const record = { id: id.value || uuid(), flow: flow.value, cents, date: date.value, category: category.value, note: note.value.trim().slice(0, 120) }
    const wasUpdated = !!id.value
    saved.value = true
    edit(data => {
      saveEntry(data, record, today.value, wasUpdated)
    })
    notify(id.value ? '流水已更新' : '流水已保存')
    if (!another) { back('ledger'); return }
    amount.value = ''; note.value = ''; error.value = ''; amountFocus.value = false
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
<template><PageShell active="ledger" :title="id?'编辑流水':'记一笔'" parent="ledger" editing><view class="limited form-grid entry-surface">
  <view v-if="flow!=='salary'" class="seg full"><button v-for="kind in flows" :key="kind.id" class="chip" :class="{on:flow===kind.id}" :aria-pressed="flow===kind.id" @click="changeFlow(kind.id)">{{kind.name}}</button></view>
  <view class="field full entry-amount">
    <view class="entry-amount-head">
      <text class="field-label">金额（元，支持 28+15 算式）</text>
      <view class="calc-ops">
        <button class="calc-chip" type="button" aria-label="加号" @click="appendOperator('+')">＋</button>
        <button class="calc-chip" type="button" aria-label="减号" @click="appendOperator('-')">−</button>
      </view>
    </view>
    <input v-model="amount" type="text" inputmode="decimal" aria-label="金额（元）" placeholder="0.00" :focus="amountFocus" @blur="amountFocus=false" @confirm="submit()"/>
    <text v-if="isExpression" class="calc-preview" :class="{invalid:expressionPreview===null}">{{expressionPreview!==null?'算式合计 = '+money(expressionPreview):'继续输入数字完成算式…'}}</text>
  </view>
  <CategoryChooser v-if="flow!=='salary'" :key="flow" v-model="category" :flow="flow"/>
  <view class="field full"><text class="field-label">发生日期</text><view class="entry-date">
    <button v-for="(label,i) in ['今天','昨天']" :key="label" class="chip" :class="{on:date===moveDays(today,-i)}" :aria-pressed="date===moveDays(today,-i)" @click="date=moveDays(today,-i)">{{label}}</button>
    <DateField v-model="date" label="选择其他日期" compact :end="today"/>
  </view></view>
  <view class="field full">
    <text class="field-label">备注（选填）</text>
    <input v-model="note" maxlength="120" placeholder="例如，午饭吃火锅" @confirm="submit()"/>
    <view v-if="recentNotes.length" class="recent-notes">
      <text class="meta">常用：</text>
      <button v-for="item in recentNotes" :key="item" class="chip note-chip" @click="note=item">{{item}}</button>
    </view>
  </view>
  <text v-if="error" class="error full" role="alert">{{error}}</text><view class="toolbar full entry-submit"><button class="primary" :disabled="saved||missing" @click="submit()">保存流水</button><button v-if="!id&&!missing" class="secondary" :disabled="saved" @click="submit(true)">保存并再记一笔</button><button v-if="id" class="text-btn" @click="removing=!removing">删除</button><button v-if="removing" class="danger" @click="remove">确认删除这笔流水</button></view>
</view></PageShell></template>
<style>
.entry-surface{max-width:700px}.entry-surface>.seg{justify-content:space-between;max-width:440px;width:100%;margin:0 auto}.entry-surface>.seg>.chip{flex:1;font-size:13px}.entry-surface .entry-amount{background:var(--accent-soft);border:1px solid var(--border);border-radius:15px;padding:18px 21px 12px}
.entry-amount-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.entry-amount .field-label{font-size:11px;color:var(--text-muted);margin:0}.calc-ops{display:flex;gap:6px}.calc-chip{min-width:34px;min-height:28px;padding:2px 9px;border-radius:8px;border:1px solid var(--border);background:var(--surface);color:var(--accent);font-weight:700;font-size:15px}
.entry-amount input{height:59px;min-height:59px;font-size:42px;line-height:1.3;font-variant-numeric:tabular-nums;font-family:"Aptos","Segoe UI",sans-serif;font-weight:600;padding:0;border:0;background:transparent;color:var(--accent);letter-spacing:-1px}.entry-amount input:focus-within{background:transparent}
.calc-preview{display:block;font-size:12px;font-weight:600;color:var(--accent);margin-top:4px}.calc-preview.invalid{color:var(--text-muted);font-weight:400}
.entry-date{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.entry-date .chip{min-height:42px;background:var(--surface-soft);color:var(--text-muted)}.entry-date .chip.on{background:var(--accent-soft);color:var(--accent);box-shadow:none}.entry-date>.field{width:190px}
.recent-notes{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-top:9px}.recent-notes .meta{font-size:11px}.note-chip{min-height:30px;padding:3px 10px;font-size:11px!important;background:var(--surface-soft)!important;color:var(--text-main)!important;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.entry-submit{margin:6px 0 0;gap:10px}.entry-submit>.primary{flex:1;min-height:48px}.entry-submit>.secondary{min-height:48px;color:var(--text-muted);background:var(--surface-soft);border-color:var(--border)}
@media(max-width:480px){.entry-surface .entry-amount{padding:15px 17px 9px}.entry-amount input{height:55px;min-height:55px;font-size:38px}.entry-surface>.seg>.chip{font-size:12px;padding-inline:10px}.entry-submit>.secondary{font-size:12px;padding-inline:11px}.entry-date>.field{width:159px}.entry-date{gap:5px}.entry-date>.chip{font-size:12px;padding-inline:10px}.entry-surface .form-grid{gap:17px}}
</style>
