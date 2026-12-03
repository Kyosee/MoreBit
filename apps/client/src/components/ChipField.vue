<script setup lang="ts">
defineProps<{label:string;options:string[];index:number}>()
const emit=defineEmits<{choose:[index:number]}>()
</script>
<template><view class="field full"><text class="field-label">{{label}}</text><view class="choices"><button v-for="(item,idx) in options" :key="item" class="chip" :class="{on:idx===index}" :aria-pressed="idx===index" @click="emit('choose',idx)">{{item}}</button></view></view></template>
