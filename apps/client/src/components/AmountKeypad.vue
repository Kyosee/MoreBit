<script setup lang="ts">
import { t } from '../domain/i18n'
import { computed } from 'vue'
import { evaluateAmountExpression } from '../domain/bookkeeping'

const props = defineProps<{
  modelValue: string
  confirmLabel?: string
  showAnother?: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [value: string]
  confirm: []
  another: []
}>()

const hasExpr = computed(() => /[+\-−－＋]/.test(props.modelValue.trim().slice(1)))

function pressDigit(char: string) {
  let current = props.modelValue
  if (char === '.') {
    const tail = current.split(/[+\-]/).pop() ?? ''
    if (tail.includes('.')) return
    current = tail === '' ? current + '0.' : current + '.'
  } else {
    current = current + char
  }
  emit('update:modelValue', current)
}

function pressOp(op: '+' | '-') {
  const trimmed = props.modelValue.trim()
  if (!trimmed || /[+\-−－＋.]$/.test(trimmed)) return
  emit('update:modelValue', trimmed + op)
}

function backspace() {
  if (!props.modelValue) return
  emit('update:modelValue', props.modelValue.slice(0, -1))
}

function clearAll() {
  emit('update:modelValue', '')
}

function evaluate() {
  const evaluated = evaluateAmountExpression(props.modelValue)
  if (evaluated !== null) {
    emit('update:modelValue', (evaluated / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1'))
  }
}
</script>

<template>
  <view class="keypad-wrap" :aria-label="t('数字计算键盘')">
    <view class="keypad-grid">
      <button type="button" class="kp-btn" @click="pressDigit('7')">7</button>
      <button type="button" class="kp-btn" @click="pressDigit('8')">8</button>
      <button type="button" class="kp-btn" @click="pressDigit('9')">9</button>
      <button type="button" class="kp-btn kp-op" :aria-label="t('退格，长按清空')" @click="backspace" @longpress="clearAll">⌫</button>

      <button type="button" class="kp-btn" @click="pressDigit('4')">4</button>
      <button type="button" class="kp-btn" @click="pressDigit('5')">5</button>
      <button type="button" class="kp-btn" @click="pressDigit('6')">6</button>
      <button type="button" class="kp-btn kp-op" :aria-label="t('加')" @click="pressOp('+')">＋</button>

      <button type="button" class="kp-btn" @click="pressDigit('1')">1</button>
      <button type="button" class="kp-btn" @click="pressDigit('2')">2</button>
      <button type="button" class="kp-btn" @click="pressDigit('3')">3</button>
      <button type="button" class="kp-btn kp-op" :aria-label="t('减')" @click="pressOp('-')">−</button>

      <button type="button" class="kp-btn" @click="pressDigit('.')">.</button>
      <button type="button" class="kp-btn" @click="pressDigit('0')">0</button>
      <!-- With "save and add another" this key takes the place of 清空; long-press ⌫ still clears. -->
      <button v-if="hasExpr" type="button" class="kp-btn kp-op" @click="evaluate()">=</button>
      <button v-else-if="showAnother" type="button" class="kp-btn kp-op kp-another" :disabled="disabled" :title="t('保存并再记一笔')" :aria-label="t('保存并再记一笔')" @click="emit('another')">{{t('再记')}}</button>
      <button v-else type="button" class="kp-btn kp-op" @click="clearAll()">{{t('清空')}}</button>
      <button type="button" class="kp-btn kp-done" :disabled="disabled" @click="hasExpr ? evaluate() : emit('confirm')">
        {{ hasExpr ? t('等于') : (confirmLabel || t('完成')) }}
      </button>
    </view>
  </view>
</template>

<style>
.keypad-wrap{display:grid;gap:6px}
.keypad-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.kp-btn{display:flex;align-items:center;justify-content:center;padding:0;line-height:1;height:46px;border-radius:14px;background:var(--surface-soft);font-size:21px;font-weight:700;color:var(--text-main);font-variant-numeric:tabular-nums;transition:background-color .12s ease,transform .08s ease}
.kp-btn:active{background:var(--accent-soft);transform:scale(.97)}
.kp-btn.kp-op{color:var(--accent-strong);font-size:18px}
.kp-btn.kp-done{background:var(--accent-fill);color:var(--on-accent);font-size:16px;font-weight:800;box-shadow:var(--primary-shadow)}
.shell .kp-btn.kp-done[disabled]{background:var(--accent-fill);color:var(--on-accent)}
.kp-btn.kp-another{font-size:15px}
@media(max-width:600px){.kp-btn{height:44px}}
@media(max-height:700px){.kp-btn{height:40px;font-size:19px}}
</style>