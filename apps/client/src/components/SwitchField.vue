<script setup lang="ts">
defineProps<{label:string;modelValue:boolean}>()
const emit=defineEmits<{ 'update:modelValue':[value:boolean] }>()
function toggle(event:Event){emit('update:modelValue',(event as unknown as {detail:{value:boolean}}).detail.value)}
</script>
<template><view class="switch-line full"><switch :checked="modelValue" color="#286955" @change="toggle"/><text>{{label}}</text></view></template>
