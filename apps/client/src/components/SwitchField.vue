<script setup lang="ts">
defineProps<{label:string;modelValue:boolean;tip?:string}>()
const emit=defineEmits<{ 'update:modelValue':[value:boolean] }>()
function toggle(event:Event){emit('update:modelValue',(event as unknown as {detail:{value:boolean}}).detail.value)}
</script>
<template><view class="switch-field full"><view class="switch-line"><switch :checked="modelValue" :aria-label="label" color="#426391" @change="toggle"/><text>{{label}}</text></view><text v-if="tip" class="meta switch-tip">{{tip}}</text></view></template>
<style>.switch-tip{display:block;margin-top:6px;line-height:1.6}.switch-field{min-width:0}.switch-line>text{flex:1}</style>
