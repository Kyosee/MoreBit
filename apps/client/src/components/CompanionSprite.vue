<script setup lang="ts">
import {computed,onUnmounted,ref,shallowRef,watch} from 'vue'
import {animationPath} from '../domain/art'
import type {Pet} from '../domain/finance'
import {owns} from '../domain/shop'
import {ledger} from '../domain/store'
import tracksJSON from '../domain/motion.json'

type Track={columns:number;rows:number;frames:number[]}
type Clip={id:string;body:string;clothes:string;head:string;neck:string;track:Track}
const tracks:Record<string,Track>=tracksJSON
const props=defineProps<{pet:Pet;pose:string;still:boolean}>()
const emit=defineEmits<{'bridge-end':[]}>()
const alternatives:Record<string,string>={run:'walk',jump:'walk',fly:'walk',play:'happy'}
const key=computed(()=>[props.pose,alternatives[props.pose],'idle']
  .map(pose=>props.pet+'-'+pose).find(id=>tracks[id])||'')
const stillImage=computed(()=>'/static/art/'+props.pet+'.png')
const body=animationPath(computed(()=>key.value?'/static/art/frames-'+key.value+'.png':''),computed(()=>''))
const worn=computed(()=>ledger.value.outfits.find(item=>item.id===props.pet))
const head=computed(()=>worn.value?.head&&owns(ledger.value,worn.value.head)?worn.value.head:'')
const neck=computed(()=>worn.value?.neck&&owns(ledger.value,worn.value.neck)?worn.value.neck:'')
const equipment=animationPath(computed(()=>key.value&&(head.value||neck.value)?'/static/art/worn-'+key.value+'.png':''),computed(()=>''))
const shown=shallowRef<Clip>()
const frame=ref(0)
const cached=new Map<string,Promise<boolean>>()
let revision=0
let timer:ReturnType<typeof setTimeout>|undefined

function decoded(src:string){
  let pending=cached.get(src)
  if(!pending){
    pending=new Promise<boolean>(resolve=>{
      uni.getImageInfo({src,success:()=>resolve(true),fail:()=>{cached.delete(src);resolve(false)}})
    })
    cached.set(src,pending)
  }
  return pending
}
function advance(){
  clearTimeout(timer)
  const clip=shown.value
  if(!clip||props.still)return
  timer=setTimeout(()=>{
    if(frame.value===clip.track.frames.length-1&&['ready','settle'].includes(props.pose)){
      if(clip.id===key.value)emit('bridge-end')
      return
    }
    frame.value=(frame.value+1)%clip.track.frames.length
    advance()
  },clip.track.frames[frame.value])
}
watch([key,body,equipment,head,neck],async([id,bodyPath,wearPath,headItem,neckItem])=>{
  const ticket=++revision
  if(!shown.value?.id.startsWith(props.pet+'-')){
    shown.value=undefined
    clearTimeout(timer)
  }
  if(!id||!bodyPath||((headItem||neckItem)&&!wearPath))return
  // Keep the previous fully dressed pose visible until its replacement can be drawn.
  const loaded=await Promise.all([decoded(bodyPath),...(wearPath?[decoded(wearPath)]:[])])
  if(ticket!==revision||!loaded.every(Boolean))return
  if(shown.value?.id!==id)frame.value=0
  shown.value={id,body:bodyPath,clothes:wearPath,head:headItem,neck:neckItem,track:tracks[id]}
  advance()
},{immediate:true})
watch(()=>props.still,()=>{frame.value=0;advance()})
onUnmounted(()=>{revision++;clearTimeout(timer)})

const slots=['beret','daisy','star','scarf','bow','knit']
function sheetStyle(item?:string){
  const track=shown.value?.track
  if(!track)return {}
  const block=item?slots.indexOf(item):0
  return {
    width:track.columns*(item?3:1)*100+'%',height:track.rows*(item?2:1)*100+'%',
    left:-(block%3*track.columns+frame.value%track.columns)*100+'%',
    top:-(Math.floor(block/3)*track.rows+Math.floor(frame.value/track.columns))*100+'%'
  }
}
</script>
<template>
  <view class="companion-frame" :data-frame="frame" :data-clip="shown?.id">
    <template v-if="shown">
      <image class="companion-strip" :src="shown.body" :style="sheetStyle()" mode="scaleToFill"/>
      <image v-if="shown.neck" class="outfit-layer" :data-item="shown.neck" :src="shown.clothes" :style="sheetStyle(shown.neck)" mode="scaleToFill"/>
      <image v-if="shown.head" class="outfit-layer" :data-item="shown.head" :src="shown.clothes" :style="sheetStyle(shown.head)" mode="scaleToFill"/>
    </template>
    <image v-else class="sprite-fallback" :src="stillImage" mode="aspectFit"/>
  </view>
</template>
<style>.companion-frame{position:relative;width:100%;height:100%;overflow:hidden}.companion-strip,.outfit-layer,.sprite-fallback{display:block;position:absolute;image-rendering:pixelated;pointer-events:none}.sprite-fallback{inset:0;width:100%;height:100%}</style>
