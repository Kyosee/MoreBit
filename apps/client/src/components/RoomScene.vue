<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
import { ledger, today } from '../domain/store'
import { animals } from '../domain/finance'
import { reaction, reactionCaption } from '../domain/categories'
import { chooseVisit, isBird, visitText, type Spot } from '../domain/habitat'
import { animationPath } from '../domain/art'
const props=defineProps<{replay?:number}>()
const pref=computed(()=>ledger.value.preferences)
const latest=computed(()=>[...ledger.value.entries].reverse().find(item=>item.date===today.value))
const lit=computed(()=>!!latest.value || ledger.value.zeroDays.includes(today.value))
const action=computed(()=>latest.value ? reaction(latest.value.note,latest.value.category) : 'happy')
const playing=ref(false),active=ref(true),systemStill=ref(false)
const still=computed(()=>pref.value.reduceMotion||systemStill.value)
const x=ref(46),bottom=ref(15),direction=ref(1),duration=ref(0),spot=ref<Spot>('rug'),pose=ref('idle')
const bird=computed(()=>isBird(pref.value.pet))
let handle:ReturnType<typeof setTimeout>|undefined
function wander(){
  clearTimeout(handle)
  if(!active.value||still.value)return
  const next=chooseVisit(pref.value.pet,pref.value.gift,spot.value)
  direction.value=next.x<x.value?1:-1
  duration.value=Math.round(700+Math.abs(next.x-x.value)*(bird.value?20:38))
  spot.value=next.spot;pose.value='walk';x.value=next.x;bottom.value=next.bottom
  handle=setTimeout(()=>{
    const playsWithObject=next.spot==='rug'&&['cat','otter'].includes(pref.value.pet)
    pose.value=playsWithObject?'play':next.pose
    handle=setTimeout(wander,next.pause+Math.floor(Math.random()*1000))
  },duration.value)
}
function start(reward:boolean){
  clearTimeout(handle);playing.value=reward&&lit.value;pose.value='idle';duration.value=0
  if(!active.value)return
  if(playing.value){
    x.value=47;bottom.value=15;direction.value=1
    handle=setTimeout(()=>{playing.value=false;wander()},3400)
  }else if(!still.value) handle=setTimeout(wander,2100)
}
watch([()=>latest.value?.id,()=>props.replay,lit],()=>start(true),{immediate:true})
watch([()=>pref.value.pet,still],()=>start(false))
onShow(()=>{active.value=true;start(true)})
onHide(()=>{active.value=false;clearTimeout(handle)})
let media:MediaQueryList|undefined
function changeMotion(){systemStill.value=media?.matches??false}
onMounted(()=>{
  // #ifdef H5
  media=window.matchMedia('(prefers-reduced-motion: reduce)');changeMotion();media.addEventListener('change',changeMotion)
  // #endif
})
onUnmounted(()=>{clearTimeout(handle);media?.removeEventListener('change',changeMotion)})
const motion=computed(()=>playing.value ? (['hotpot','meal','coffee'].includes(action.value)?'eat':'happy') : pose.value)
const petSrc=computed(()=>'/static/art/'+pref.value.pet+(still.value?'.png':'-'+motion.value+'.gif'))
const shownPet=animationPath(petSrc,computed(()=>'/static/art/'+pref.value.pet+'.png'))
const accessory=computed(()=>{
  if(action.value==='hotpot')return '/static/art/hotpot.png'
  const id=action.value==='book'?'reading':action.value==='ticket'?'transit':action.value
  return '/static/art/action-'+id+(still.value?'.png':'.gif')
})
const caption=computed(()=>animals[pref.value.pet]+(playing.value?reactionCaption[action.value]:pose.value==='walk'?(bird.value?'正飞向另一边':'正在小屋里散步'):visitText[spot.value]))
const shownAccessory=animationPath(computed(()=>playing.value&&action.value!=='happy'?accessory.value:''),computed(()=>accessory.value.replace(/\.gif$/,'.png')))
</script>
<template><view class="room-scene" :aria-label="caption" :data-pose="motion" :data-spot="spot">
  <image class="room-bg" src="/static/art/room.png" mode="aspectFill"/>
  <image v-if="lit" class="room-lamp" src="/static/art/lamp.png" mode="aspectFit"/>
  <image class="room-bowl" src="/static/art/bowl.png" mode="aspectFit"/>
  <image v-if="pref.gift" class="room-gift" :src="'/static/art/'+pref.gift+'.png'" mode="aspectFit"/>
  <view class="room-actor" :style="{left:x+'%',bottom:bottom+'%',transitionDuration:duration+'ms'}"><view class="facing" :style="{transform:'scaleX('+direction+')'}"><image v-if="active" class="room-sprite" :class="{flying:bird && motion==='walk'&&!still,hopping:pref.pet==='rabbit' && motion==='walk'&&!still}" :src="shownPet" mode="aspectFit"/></view></view>
  <image v-if="playing && action!=='happy'" class="room-prop" :src="shownAccessory" mode="aspectFit"/>
</view></template>
<style>
.room-actor{position:absolute;width:24%;height:42%;transform:translateX(-50%);transition-property:left,bottom;transition-timing-function:ease-in-out}
.facing,.room-sprite{display:block;width:100%;height:100%}.room-bowl{position:absolute;left:19%;bottom:11%;width:10%;height:15%}
.flying{animation:wingbeat .48s ease-in-out infinite alternate}.hopping{animation:hop .46s ease-in-out infinite}
@keyframes wingbeat{from{transform:translateY(0)}to{transform:translateY(-5%)}}
@keyframes hop{0%,100%{transform:translateY(0)}50%{transform:translateY(-8%)}}
@media(prefers-reduced-motion:reduce){.room-actor{transition:none!important}.flying,.hopping{animation:none}}
</style>
