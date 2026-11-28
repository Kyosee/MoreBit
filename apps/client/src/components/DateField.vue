<script setup lang="ts">
defineProps<{ label: string; modelValue: string; end?: string; start?: string; compact?:boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
</script>
<template><view class="field"><text v-if="!compact" class="field-label">{{label}}</text><picker mode="date" :aria-label="label" :value="modelValue" :start="start || '1900-01-01'" :end="end || '2200-12-31'" @change="emit('update:modelValue',$event.detail.value)"><view class="control">{{modelValue || '选择日期'}}</view></picker></view></template>
