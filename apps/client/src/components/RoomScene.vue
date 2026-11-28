<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, getCurrentInstance } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
import { ledger, today } from '../domain/store'
import { animals } from '../domain/finance'
import { reaction, reactionCaption } from '../domain/categories'
import { chooseVisit, isBird, travelTo, visitText, type Point, type Spot, type TravelMode } from '../domain/habitat'
import { animationPath } from '../domain/art'
import CompanionSprite from './CompanionSprite.vue'
import tracks from '../domain/motion.json'

const props=defineProps<{replay?:number;fitting?:boolean;previewPose?:string;flipped?:boolean}>()
const instance=getCurrentInstance()
const pref=computed(()=>ledger.value.preferences)
const latest=computed(()=>[...ledger.value.entries].reverse().find(item=>item.date===today.value))
const lit=computed(()=>!!latest.value || ledger.value.zeroDays.includes(today.value))
const action=computed(()=>latest.value ? reaction(latest.value.note,latest.value.category,latest.value.flow) : 'happy')
const active=ref(true),systemStill=ref(false),playing=ref(false)
const still=computed(()=>pref.value.reduceMotion||systemStill.value)
const x=ref(48),bottom=ref(22),direction=ref(1)
const spot=ref<Spot>('rug'),pose=ref('idle'),moving=ref<TravelMode|null>(null)
const duration=ref(0),cycles=ref(1)
const travelFacing=ref(1),braking=ref(0)
const bird=computed(()=>isBird(pref.value.pet))
let timer:ReturnType<typeof setTimeout>|undefined
let lastRest=''
let nextPhase:(()=>void)|undefined
let segment:{from:Point;to:Point;time:number;ms:number}|undefined
function moveTo(point:Point,ms:number){
  segment={from:{x:x.value,bottom:bottom.value},to:point,time:Date.now(),ms}
  duration.value=ms;x.value=point.x;bottom.value=point.bottom
}
function interrupt(){
  clearTimeout(timer);nextPhase=undefined
  if(segment){
    const t=segment.ms?Math.min(1,Math.max(0,(Date.now()-segment.time)/segment.ms)):1
    x.value=segment.from.x+(segment.to.x-segment.from.x)*t
    bottom.value=segment.from.bottom+(segment.to.bottom-segment.from.bottom)*t
  }
  segment=undefined;duration.value=0;moving.value=null;braking.value=0
}
function bridgeEnd(){
  const next=nextPhase
  if(!next)return
  nextPhase=undefined;clearTimeout(timer);next()
}
function transition(name:'ready'|'settle',next:()=>void){
  moving.value=null;pose.value=name;nextPhase=next
  // A cached portrait can stand in while a mini-program subpackage downloads.
  timer=setTimeout(bridgeEnd,1400)
}

function visit(target:Point,arrive:()=>void){
  const journey=travelTo(pref.value.pet,{x:x.value,bottom:bottom.value},target)
  travelFacing.value=target.x>=x.value?1:-1
  transition('ready',()=>{
    direction.value=travelFacing.value;cycles.value=journey.cycles;moving.value=journey.mode
    moveTo({x:target.x-travelFacing.value*journey.skid,bottom:target.bottom},journey.duration)
    timer=setTimeout(()=>{
      braking.value=journey.skid
      moveTo(target,journey.skid?260:0)
      transition('settle',()=>{segment=undefined;braking.value=0;duration.value=0;arrive()})
    },journey.duration)
  })
}
function wander(){
  if(!active.value||still.value||props.fitting)return
  const next=chooseVisit(pref.value.pet,pref.value.gift,spot.value)
  spot.value=next.spot
  visit(next,()=>{
    if(next.spot==='bowl')direction.value=-1
    if(next.spot==='gift'||next.spot==='shelf')direction.value=1
    if(next.spot==='window')direction.value=-1
    pose.value=next.pose
    if(next.spot==='rug'||next.spot==='window'&&next.pose==='idle'){
      const options=['idle','groom','stretch','sniff','play'].filter(key=>key!==lastRest&&Object.hasOwn(tracks,pref.value.pet+'-'+key))
      pose.value=options.length?options[Math.floor(Math.random()*options.length)]:'idle'
      lastRest=pose.value
    }
    timer=setTimeout(wander,next.pause+Math.floor(Math.random()*900))
  })
}
function start(reward:boolean){
  interrupt();pose.value='idle';playing.value=false
  if(!active.value)return
  if(!props.fitting&&reward&&lit.value){
    const respond=()=>{
      playing.value=true;direction.value=1
      if(!still.value)timer=setTimeout(()=>{playing.value=false;wander()},3200)
    }
    if(!still.value&&Math.hypot(x.value-47,bottom.value-15)>10)visit({x:47,bottom:15},respond)
    else respond()
  }else if(!still.value&&!props.fitting)timer=setTimeout(wander,1600)
}
function show(){active.value=true;start(true)}
function hide(){active.value=false;interrupt();playing.value=false}
watch([()=>latest.value?.id,action,()=>props.replay,lit],()=>start(true),{immediate:true})
watch([()=>pref.value.pet,still],()=>start(false))
onShow(show);onHide(hide)
let media:MediaQueryList|undefined
function changeMotion(){systemStill.value=media?.matches??false}
function visibility(){
  const element=instance?.proxy?.$el as HTMLElement|undefined
  if(document.hidden||!element?.getClientRects().length)hide()
  else show()
}
onMounted(()=>{
  // #ifdef H5
  media=window.matchMedia('(prefers-reduced-motion: reduce)');changeMotion();media.addEventListener('change',changeMotion)
  document.addEventListener('visibilitychange',visibility)
  // #endif
})
onUnmounted(()=>{
  hide()
  // #ifdef H5
  media?.removeEventListener('change',changeMotion);document.removeEventListener('visibilitychange',visibility)
  // #endif
})
const motion=computed(()=>props.fitting ? props.previewPose||'idle' : playing.value ? (['hotpot','meal','coffee'].includes(action.value)?'eat':'happy') : moving.value||pose.value)
const accessory=computed(()=>{
  if(action.value==='hotpot')return '/static/art/hotpot.png'
  const id=action.value==='book'?'reading':action.value==='ticket'?'transit':action.value
  return '/static/art/action-'+id+(still.value?'.png':'.gif')
})
const travelText:Record<TravelMode,string>={walk:'正在散步',run:'正小跑过去',jump:'轻轻跳过去',fly:'正拍翅飞过去'}
const caption=computed(()=>animals[pref.value.pet]+(playing.value?reactionCaption[action.value]:moving.value?travelText[moving.value]:visitText[spot.value]))
const shownAccessory=animationPath(computed(()=>playing.value&&action.value!=='happy'?accessory.value:''),computed(()=>accessory.value.replace(/\.gif$/,'.png')))
</script>
<template>
  <view class="room-scene" role="img" :aria-label="caption" :data-pose="motion" :data-spot="spot">
    <image class="room-bg" src="/static/art/room.png" mode="aspectFill"/>
    <image v-if="lit" class="room-lamp" src="/static/art/lamp.png" mode="aspectFit"/>
    <image class="room-bowl" src="/static/art/bowl.png" mode="aspectFit"/>
    <image v-if="pref.gift" class="room-gift" :src="'/static/art/'+pref.gift+'.png'" mode="aspectFit"/>
    <view class="room-actor" :class="{bird,fitting:props.fitting,braking:braking>0}" :style="{left:x+'%',bottom:bottom+'%',transitionDuration:duration+'ms'}">
      <view class="pet-shadow" :class="{'in-flight':moving==='fly'}"/>
      <view class="facing" :style="{transform:'scaleX('+(props.fitting?(props.flipped?-1:1):pose==='ready'?travelFacing:direction)+')'}">
        <view v-if="braking" class="skid" :style="{width:(braking*5)+'%'}"/>
        <view class="pet-motion" :class="moving||''" :style="{animationDuration:duration/cycles+'ms',animationIterationCount:cycles}">
          <CompanionSprite v-if="active" :pet="pref.pet" :pose="motion" :still="still" @bridge-end="bridgeEnd"/>
        </view>
      </view>
    </view>
    <image v-if="playing && action!=='happy'" class="room-prop" :src="shownAccessory" mode="aspectFit"/>
  </view>
</template>
<style>
.room-actor{position:absolute;width:24%;height:42%;transform:translateX(-50%);transition-property:left,bottom;transition-timing-function:linear}
.room-actor.bird{width:15%;height:26%}.facing,.pet-motion,.room-sprite{display:block;width:100%;height:100%}
.room-actor.fitting{height:73%;width:41%;bottom:12%!important}.room-actor.braking{transition-timing-function:ease-out}
.skid{position:absolute;left:12%;bottom:7%;height:2px;background:#bb8955;box-shadow:-4px -2px #d9b984,-1px 3px #d5ac74;transform-origin:right;animation:room-skid .36s ease-out forwards}
@keyframes room-skid{0%{opacity:0;transform:scaleX(.1)}25%{opacity:.85;transform:scaleX(.65)}70%{opacity:.6;transform:scaleX(1)}100%{opacity:0;transform:translateX(-9%) scaleX(1)}}
.room-bowl{position:absolute;left:19%;bottom:11%;width:10%;height:15%}.room-scene .room-prop{left:50%;bottom:13%}
.pet-shadow{position:absolute;bottom:5%;left:30%;width:40%;height:5%;border-radius:50%;background:#5e432b30}.pet-shadow.in-flight{opacity:0}
.pet-motion{transform-origin:50% 95%}.pet-motion.jump{animation-name:room-leap;animation-timing-function:linear}
.pet-motion.fly{animation-name:room-flight;animation-timing-function:ease-in-out}
@keyframes room-leap{0%,100%{transform:translateY(0) scale(1)}12%{transform:translateY(0) scale(1.035,.94)}30%{transform:translateY(-14%) scale(.98,1.03)}48%{transform:translateY(-20%)}67%{transform:translateY(-14%)}84%{transform:translateY(0) scale(1.04,.93)}}
@keyframes room-flight{0%,100%{transform:translateY(0)}24%{transform:translateY(-14%)}62%{transform:translateY(-20%)}86%{transform:translateY(-7%)}}
@media(prefers-reduced-motion:reduce){.room-actor{transition:none!important}.pet-motion{animation:none!important}}
</style>
