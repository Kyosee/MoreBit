<script setup lang="ts">
import {computed,ref} from 'vue'
import PageShell from '../../components/PageShell.vue'
import RoomScene from '../../components/RoomScene.vue'
import {animals,careDays,species,type Pet} from '../../domain/finance'
import {families,habits} from '../../domain/habitat'
import {coinPurse} from '../../domain/shop'
import {edit,ledger,today} from '../../domain/store'
import {go,notify} from '../../domain/navigation'
const group=ref(Object.keys(families).find(key=>families[key].includes(ledger.value.preferences.pet))||'猫咪'),replay=ref(0)
const pets=computed(()=>families[group.value])
const days=computed(()=>careDays(ledger.value)), logged=computed(()=>ledger.value.entries.some(item=>item.date===today.value)),zero=computed(()=>ledger.value.zeroDays.includes(today.value))
const hasSpending=computed(()=>ledger.value.entries.some(item=>item.date===today.value&&['expense','fixed'].includes(item.flow)))
const purse=computed(()=>coinPurse(ledger.value))
function confirmZero(){try{const before=purse.value.balance;edit(data=>{if(data.entries.some(item=>item.date===today.value&&['fixed','expense'].includes(item.flow)))throw Error('今天已有支出记录');if(!data.zeroDays.includes(today.value))data.zeroDays.push(today.value)});const earned=purse.value.balance-before;notify('今天已记为零支出'+(earned?'，金币 +'+earned:''))}catch(problem){notify((problem as Error).message)}}
function choose(pet:Pet){edit(data=>{data.preferences.pet=pet})}
function furnish(gift:'plant'|'cushion'){edit(data=>{if(careDays(data)>=3&&!data.preferences.gift)data.preferences.gift=gift})}
</script>
<template><PageShell active="room" :title="animals[ledger.preferences.pet]+'的小屋'"><template #action><button class="secondary" @click="go('portrait')"><image class="portrait-icon" src="/static/art/samoyed.png" mode="aspectFit"/>摸摸棉花 · 2.5D / 3D</button></template><view class="split"><view><RoomScene :replay="replay"/><view class="line"><text class="meta">{{zero?'今日零支出':logged?'今天已记账':'今天还没记账'}} · 陪伴 {{days}} 天</text><button v-if="logged||zero" class="text-btn" @click="replay++">再看一次</button></view><view class="toolbar"><button class="primary" @click="go('entry')">＋ 记一笔</button><button v-if="!zero&&!hasSpending" class="secondary" @click="confirmZero">今日零支出</button></view></view>
  <view><view class="section-title"><text>我的伙伴</text></view><view class="toolbar choices"><button v-for="name in Object.keys(families)" :key="name" class="chip" :class="{on:name===group}" @click="group=name">{{name}}</button></view>
  <view class="pet-grid"><button v-for="pet in pets" :key="pet" class="pet-tile" :class="{on:pet===ledger.preferences.pet}" @click="choose(pet)"><image class="pixel" :src="'/static/art/'+pet+'.png'" mode="aspectFit"/><text class="strong">{{animals[pet]}}</text><text class="meta">{{species[pet]}}</text></button></view>
  <text class="meta">{{animals[ledger.preferences.pet]}}{{habits[ledger.preferences.pet].label}}</text>
  <view class="toolbar"><button class="secondary" @click="go('wardrobe')">伙伴衣柜</button><button class="secondary" @click="go('shop')">小屋商店 · {{purse.balance}} 金币</button></view>
  <view class="section block"><text class="h2">小屋布置</text><text v-if="ledger.preferences.gift" class="meta">已放置{{ledger.preferences.gift==='plant'?'窗台绿植':'软垫'}}</text><text v-else-if="days<3" class="meta">再陪伴 {{3-days}} 天可选一份礼物</text><view v-else class="toolbar"><button class="secondary" @click="furnish('plant')">窗台绿植</button><button class="secondary" @click="furnish('cushion')">软垫</button></view></view></view></view></PageShell></template>
<style>.portrait-icon{width:28px;height:28px;margin-right:6px;image-rendering:pixelated}</style>
