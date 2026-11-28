<script setup lang="ts">
import {computed,ref} from 'vue'
import {onLoad} from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import LivePortrait from '../../components/LivePortrait.vue'
import ModelPortrait from '../../components/ModelPortrait.vue'
import {ledger} from '../../domain/store'
import {owns} from '../../domain/shop'
const mode=ref('live')
onLoad(options=>{if(options?.mode==='3d')mode.value='3d'})
const outfit=computed(()=>{
  const worn=ledger.value.outfits.find(record=>record.id==='samoyed')
  return {head:worn?.head&&owns(ledger.value,worn.head)?worn.head:'',neck:worn?.neck&&owns(ledger.value,worn.neck)?worn.neck:''}
})
</script>
<template><PageShell active="room" title="摸摸棉花" parent="room"><template #action><view class="seg"><button class="chip" :class="{on:mode==='live'}" :aria-pressed="mode==='live'" @click="mode='live'">2.5D 近景</button><button class="chip" :class="{on:mode==='3d'}" :aria-pressed="mode==='3d'" @click="mode='3d'">3D 自由转身</button></view></template><view class="portrait-view"><LivePortrait v-if="mode==='live'" :outfit="outfit" :still="ledger.preferences.reduceMotion"/><ModelPortrait v-else :outfit="outfit" :still="ledger.preferences.reduceMotion"/></view></PageShell></template>
<style>.portrait-view{width:min(100%,520px);aspect-ratio:1;margin:0 auto}.portrait-view .live-portrait{width:100%;height:100%;min-height:0}</style>
