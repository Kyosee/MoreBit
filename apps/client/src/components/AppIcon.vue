<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ src: string }>()
// #ifdef H5
const icons = import.meta.glob('../static/ui/*.svg', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>
const markup = computed(() => {
  const raw = icons['..' + props.src] || icons['../static/ui/tag.svg'] || ''
  return raw.replace(/<svg\b([^>]*)>/, (_, attrs) => '<svg' + attrs.replace(/\s+(?:width|height)="[^"]*"/g, '') + '>')
})
// #endif
</script>
<template>
  <!-- #ifdef H5 -->
  <view class="app-icon" aria-hidden="true" v-html="markup"/>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <image class="app-icon native-icon" :src="src" mode="aspectFit" aria-hidden="true"/>
  <!-- #endif -->
</template>
