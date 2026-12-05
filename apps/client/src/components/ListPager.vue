<script setup lang="ts">
import { t } from '../domain/i18n'
import {computed,watch} from 'vue'
const props=defineProps<{modelValue:number;total:number;size:number}>()
const emit=defineEmits<{'update:modelValue':[value:number]}>()
const pages=computed(()=>Math.max(1,Math.ceil(props.total/props.size)))
watch(pages,count=>{if(props.modelValue>count)emit('update:modelValue',count)})
</script>
<template><view v-if="pages>1" class="list-pager" :aria-label="t('列表分页')"><button class="secondary" :disabled="modelValue<=1" @click="emit('update:modelValue',modelValue-1)">{{t('上一页')}}</button><text class="meta" aria-live="polite">{{t('{modelValue} / {pages} 页 · 共 {total} 项', { modelValue: modelValue, pages: pages, total: total })}}</text><button class="secondary" :disabled="modelValue>=pages" @click="emit('update:modelValue',modelValue+1)">{{t('下一页')}}</button></view></template>
<style>.list-pager{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:18px;margin-top:12px;border-top:1px solid var(--border)}.list-pager .secondary{font-size:12px;padding:9px 13px;min-height:44px}.list-pager .meta{text-align:center;font-size:11px}@media(max-width:375px){.list-pager{gap:6px}.list-pager .secondary{padding-inline:10px}}</style>
