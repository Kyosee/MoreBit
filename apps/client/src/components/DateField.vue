<script setup lang="ts">
import { t } from '../domain/i18n'
// #ifdef H5
import { h } from 'vue'
// #endif
const props=defineProps<{ label: string; modelValue: string; end?: string; start?: string; compact?:boolean; fields?:'day'|'month' }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
// #ifdef H5
// uni-h5's picker close timer dereferences a removed element when users save immediately.
const NativeDate=()=>h('input',{
  type:props.fields==='month'?'month':'date',class:'control native-date',value:props.modelValue,
  min:props.start||(props.fields==='month'?'1900-01':'1900-01-01'),max:props.end||(props.fields==='month'?'2200-12':'2200-12-31'),
  'aria-label':props.label,placeholder:props.fields==='month'?'YYYY-MM':'YYYY-MM-DD',
  onChange:(event:Event)=>emit('update:modelValue',(event.target as HTMLInputElement).value)
})
// #endif
</script>
<template><view class="field"><text v-if="!compact" class="field-label">{{label}}</text>
  <!-- #ifdef H5 -->
  <NativeDate/>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <picker mode="date" :fields="fields||'day'" :aria-label="label" :value="modelValue" :start="start || '1900-01-01'" :end="end || '2200-12-31'" @change="emit('update:modelValue',$event.detail.value)"><view class="control">{{modelValue || t('选择日期')}}</view></picker>
  <!-- #endif -->
</view></template>
<style>.field .native-date{font-family:inherit;max-width:100%;min-width:0;appearance:auto;-webkit-appearance:auto}.native-date::-webkit-date-and-time-value{text-align:left}</style>
