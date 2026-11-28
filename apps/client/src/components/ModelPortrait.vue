<script setup lang="ts">
import {computed,getCurrentInstance,onMounted,onUnmounted,ref,watch} from 'vue'
import {onHide,onShow} from '@dcloudio/uni-app'
import type {SamoyedScene} from '../domain/samoyed3d.mjs'
const props=defineProps<{outfit:{head:string;neck:string};still:boolean}>()
const angle=ref(22),live=ref(false),systemStill=ref(false),greeting=ref(false)
const instance=getCurrentInstance(),reduced=computed(()=>props.still||systemStill.value)
const index=computed(()=>Math.round(((angle.value%360)+360)%360/15)%24)
const turntableStyle=computed(()=>({left:-(index.value%6)*100+'%',top:-Math.floor(index.value/6)*100+'%'}))
let model:SamoyedScene|undefined,down=false,moved=false,lastX=0,travel=0,alive=true,returnTimer:ReturnType<typeof setTimeout>|undefined
let media:MediaQueryList|undefined
function rotate(value:number){angle.value=value;model?.angle(angle.value)}
function dragStart(x:number){down=true;lastX=x;travel=0;moved=false}
function drag(x:number){if(!down)return;const step=x-lastX;travel+=Math.abs(step);moved=travel>5;lastX=x;rotate(angle.value+step*.75)}
function touchX(e:any){return Number(e.touches?.[0]?.clientX??e.clientX??e.detail?.x??0)}
function rest(){down=false}
function pet(){
  model?.pet()
  clearTimeout(returnTimer)
  greeting.value=true
  returnTimer=setTimeout(()=>{greeting.value=false},850)
}
function finish(){if(!down)return;down=false;if(!moved)pet()}
function reset(){rotate(0)}
function setMotion(){systemStill.value=!!media?.matches}
watch(()=>props.outfit,value=>model?.outfit(value),{deep:true})
watch(reduced,value=>model?.still(value))
function visibility(){model?.active(!document.hidden)}
onShow(()=>model?.active(true));onHide(()=>{rest();model?.active(false)})
onMounted(async()=>{
  // #ifdef H5
  media=window.matchMedia('(prefers-reduced-motion: reduce)');setMotion();media.addEventListener('change',setMotion)
  window.addEventListener('mouseup',finish);window.addEventListener('blur',rest);document.addEventListener('visibilitychange',visibility)
  const mount=(instance?.proxy?.$el as HTMLElement)?.querySelector<HTMLElement>('.model-canvas')
  if(!mount)return
  try{const {mountSamoyed}=await import('../domain/samoyed3d.mjs');if(!alive)return
    model=mountSamoyed(mount,props.outfit,reduced.value,()=>{live.value=true});model.angle(angle.value,true)
  }catch{live.value=false}
  // #endif
})
onUnmounted(()=>{
  alive=false;clearTimeout(returnTimer);model?.dispose()
  // #ifdef H5
  media?.removeEventListener('change',setMotion);window.removeEventListener('mouseup',finish);window.removeEventListener('blur',rest);document.removeEventListener('visibilitychange',visibility)
  // #endif
})
</script>
<template><view class="model-view">
  <view class="model-stage" :data-engine="live?'webgl':'atlas'" :data-angle="angle" :data-petted="greeting" role="button" tabindex="0" aria-label="旋转或抚摸棉花"
    @mousedown="dragStart(touchX($event))" @mousemove="drag(touchX($event))" @mouseup="finish" @mouseleave="rest"
    @touchstart="dragStart(touchX($event))" @touchmove.stop.prevent="drag(touchX($event))" @touchend="finish" @touchcancel="rest"
    @keydown.left.prevent="rotate(angle-15)" @keydown.right.prevent="rotate(angle+15)" @keydown.enter.prevent="pet">
    <view class="model-canvas"/>
    <view v-if="!live" class="model-turntable" :class="{'turntable-petted':greeting&&!reduced}"><image class="model-views" src="/static/portrait/samoyed-turns.png" :style="turntableStyle" mode="scaleToFill"/>
      <image v-if="outfit.neck" class="model-views" :src="'/static/portrait/turns-'+outfit.neck+'.png'" :style="turntableStyle" mode="scaleToFill"/>
      <image v-if="outfit.head" class="model-views" :src="'/static/portrait/turns-'+outfit.head+'.png'" :style="turntableStyle" mode="scaleToFill"/>
    </view>
  </view>
  <view class="toolbar"><button class="secondary icon-button" title="向左旋转" aria-label="向左旋转" @click="rotate(angle-30)"><image src="/static/ui/rotate-ccw.svg"/></button><button class="secondary" @click="reset">正面</button><button class="secondary icon-button" title="向右旋转" aria-label="向右旋转" @click="rotate(angle+30)"><image class="turn-right" src="/static/ui/rotate-ccw.svg"/></button><button class="secondary" @click="pet">摸摸棉花</button></view>
  <text class="portrait-status" aria-live="polite">{{greeting?'棉花贴近了你的手。':''}}</text>
</view></template>
<style>
.model-stage{width:100%;aspect-ratio:1;position:relative;overflow:hidden;touch-action:none;cursor:grab}.model-stage:active{cursor:grabbing}
.model-canvas,.model-turntable{position:absolute;inset:0;overflow:hidden;pointer-events:none}.model-views{position:absolute;width:600%;height:400%;image-rendering:pixelated}.model-view>.toolbar{justify-content:center}
.turn-right{transform:scaleX(-1)}.turntable-petted{transform-origin:50% 84%;animation:turntable-nuzzle .65s ease-in-out}.portrait-status{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
@keyframes turntable-nuzzle{0%,100%{transform:none}30%{transform:translateY(1%) scale(1.015,.985) rotate(-2deg)}68%{transform:translateY(-.6%) rotate(1deg)}}
</style>
