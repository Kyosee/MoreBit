<script setup lang="ts">
import { t } from '../domain/i18n'
import { computed } from 'vue'
import { moveMonths } from '../domain/finance'
import { today } from '../domain/store'
import DateField from './DateField.vue'
const props=defineProps<{modelValue:string;end?:string}>()
const emit=defineEmits<{'update:modelValue':[value:string]}>()
const last=computed(()=>props.end||today.value.slice(0,7))
function select(value:string){if(/^\d{4}-(0[1-9]|1[0-2])$/.test(value)&&value>='1900-06'&&value<=last.value)emit('update:modelValue',value)}
function step(count:number){select(moveMonths(props.modelValue+'-01',count).slice(0,7))}
</script>
<template><view class="month-selector">
  <button class="icon-button" :aria-label="t('上个月')" :disabled="modelValue<='1900-06'" @click="step(-1)"><AppIcon src="/static/ui/chevron-left.svg"/></button>
  <DateField :model-value="modelValue" fields="month" :label="t('选择月份')" compact start="1900-06" :end="last" @update:modelValue="select"/>
  <button class="icon-button" :aria-label="t('下个月')" :disabled="modelValue>=last" @click="step(1)"><AppIcon src="/static/ui/chevron-right.svg"/></button>
  <button v-if="modelValue!==today.slice(0,7)" class="text-btn" @click="select(today.slice(0,7))">{{t('回本月')}}</button>
</view></template>
<style>.month-selector{display:flex;align-items:center;gap:2px;flex-wrap:wrap}.month-selector .field{width:178px}.month-selector .control{font-size:14px;font-weight:600;border-color:transparent;background:transparent;padding-inline:5px}.month-selector button[disabled]{opacity:.3}</style>
