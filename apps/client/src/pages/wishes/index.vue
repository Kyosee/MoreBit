<script setup lang="ts">
import PageShell from '../../components/PageShell.vue'
import {forecast,money,saved} from '../../domain/finance'
import {ledger,today} from '../../domain/store'
import {go} from '../../domain/navigation'
</script>
<template><PageShell active="wishes" title="我的心愿"><template #action><button class="primary" @click="go('wish-edit')">＋ 新建心愿</button></template><view class="limited"><view v-if="!ledger.wishes.length" class="empty">还没有正在攒钱的心愿</view>
  <button v-for="wish in ledger.wishes" :key="wish.id" class="block" style="display:block;width:100%;text-align:left" @click="go('wish-edit',{id:wish.id})"><view class="line"><image class="tile-image" :src="'/static/art/'+wish.image+'.png'" mode="aspectFit"/><view class="grow stack"><text class="h2">{{wish.name}}</text><text class="meta">已攒 {{money(saved(wish))}} / {{money(wish.target)}}</text></view><text>›</text></view><view class="bar"><view class="bar-fill" :style="{width:Math.min(100,100*saved(wish)/wish.target)+'%'}"/></view><text class="meta">{{forecast(ledger,wish,today).days===0?'已攒够':forecast(ledger,wish,today).days===null?'等待可分配结余':'预计还需 '+forecast(ledger,wish,today).days+' 天'}}</text></button>
</view></PageShell></template>
