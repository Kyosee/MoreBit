<script setup lang="ts">
defineProps<{ label:string; options: string[]; index: number }>()
const emit = defineEmits<{ choose:[value:number] }>()
</script>
<template><view class="field"><text class="field-label">{{label}}</text><picker :range="options" :value="index" @change="emit('choose',Number($event.detail.value))"><view class="control">{{options[index] || '请选择'}}　⌄</view></picker></view></template>
