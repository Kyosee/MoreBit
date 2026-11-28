<script setup lang="ts">
import {computed,ref} from 'vue'
import PageShell from '../../components/PageShell.vue'
import RoomScene from '../../components/RoomScene.vue'
import {animals,headwear,neckwear,type Outfit} from '../../domain/finance'
import {owns} from '../../domain/shop'
import {edit,ledger} from '../../domain/store'
import {go,notify} from '../../domain/navigation'
const pet=computed(()=>ledger.value.preferences.pet)
const poses=[['idle','待机'],['walk','走动'],['eat','进食'],['happy','开心']] as const
const previewPose=ref('idle'),flipped=ref(false)
const worn=computed(()=>ledger.value.outfits.find(item=>item.id===pet.value)||{id:pet.value,head:'',neck:''})
const slots=[{id:'head',name:'头饰',items:headwear},{id:'neck',name:'颈饰',items:neckwear}] as const
function wear(slot:'head'|'neck',id:string){
  try{edit(data=>{
    const outfit:Outfit={id:pet.value,head:'',neck:'',...data.outfits.find(item=>item.id===pet.value)}
    if(slot==='head'){const item=id as Outfit['head'];if(item&&(!Object.hasOwn(headwear,item)||!owns(data,item)))throw Error('请先在商店兑换');outfit.head=item}
    else{const item=id as Outfit['neck'];if(item&&(!Object.hasOwn(neckwear,item)||!owns(data,item)))throw Error('请先在商店兑换');outfit.neck=item}
    data.outfits=data.outfits.filter(item=>item.id!==pet.value)
    if(outfit.head||outfit.neck)data.outfits.push(outfit)
  })}catch(error){notify((error as Error).message)}
}
</script>
<template><PageShell active="room" :title="animals[pet]+'的衣柜'" parent="room"><template #action><button class="secondary" @click="go('shop')">小屋商店</button></template>
  <view class="split"><view><RoomScene fitting :preview-pose="previewPose" :flipped="flipped"/>
    <view class="fitting-tools"><view class="seg" aria-label="试穿动作"><button v-for="[pose,label] in poses" :key="pose" class="chip" :class="{on:previewPose===pose}" :aria-pressed="previewPose===pose" @click="previewPose=pose">{{label}}</button></view>
      <button class="icon-button" title="左右翻转" aria-label="左右翻转" :aria-pressed="flipped" @click="flipped=!flipped"><image src="/static/ui/flip-horizontal.svg"/></button></view>
  </view><view><view v-for="slot in slots" :key="slot.id" class="section"><text class="field-label">{{slot.name}}</text>
    <view class="choices"><button class="chip" :class="{on:!worn[slot.id]}" :aria-pressed="!worn[slot.id]" @click="wear(slot.id,'')">不穿戴</button>
      <template v-for="(name,id) in slot.items" :key="id"><button v-if="owns(ledger,id)" class="secondary wearable" :class="{worn:worn[slot.id]===id}" :aria-pressed="worn[slot.id]===id" @click="wear(slot.id,id)"><image :src="'/static/art/wear-'+id+'.png'" mode="aspectFit"/>{{name}}</button></template>
    </view></view></view></view>
</PageShell></template>
<style>.wearable{gap:6px}.wearable image{width:28px;height:28px;image-rendering:pixelated}.wearable.worn{background:#dceadf;border-color:#487f64}.fitting-tools{margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:4px;flex-wrap:wrap}</style>
