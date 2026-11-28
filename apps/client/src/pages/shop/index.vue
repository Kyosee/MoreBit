<script setup lang="ts">
import {computed} from 'vue'
import PageShell from '../../components/PageShell.vue'
import {headwear,neckwear} from '../../domain/finance'
import {buy,coinPurse,owns,prices,type Item} from '../../domain/shop'
import {edit,ledger} from '../../domain/store'
import {go,notify} from '../../domain/navigation'
const purse=computed(()=>coinPurse(ledger.value))
const names={...headwear,...neckwear}
const items=(Object.keys(prices) as Item[]).sort((a,b)=>prices[a]-prices[b])
function exchange(id:Item){try{edit(data=>buy(data,id));notify('已放入衣柜')}catch(error){notify((error as Error).message)}}
</script>
<template><PageShell active="room" title="小屋商店" parent="room"><template #action><button class="secondary" @click="go('wardrobe')">打开衣柜</button></template><view class="limited">
  <view class="summary-band"><text class="field-label">我的金币</text><text class="amount">{{purse.balance}}</text><text class="meta">记账或确认零支出每天得 10 枚，累计每 7 天再得 10 枚。</text></view>
  <view v-for="id in items" :key="id" class="row"><image class="tile-image" :src="'/static/art/wear-'+id+'.png'" mode="aspectFit"/><view class="grow"><text class="name">{{names[id]}}</text><text class="meta">{{prices[id]?prices[id]+' 枚金币':'初始服饰'}}</text></view>
    <text v-if="owns(ledger,id)" class="meta">已拥有</text><button v-else class="secondary" :disabled="purse.balance<prices[id]" @click="exchange(id)">{{purse.balance>=prices[id]?'兑换':'还差 '+(prices[id]-purse.balance)+' 枚'}}</button>
  </view></view></PageShell></template>
