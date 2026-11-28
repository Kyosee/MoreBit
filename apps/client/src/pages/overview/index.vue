<script setup lang="ts">
import { computed } from 'vue'
import PageShell from '../../components/PageShell.vue'
import RoomScene from '../../components/RoomScene.vue'
import Transactions from '../../components/Transactions.vue'
import { budget, money, animals, saved, valuation, forecast } from '../../domain/finance'
import { edit, ledger, today } from '../../domain/store'
import { go } from '../../domain/navigation'
const numbers=computed(()=>budget(ledger.value,today.value))
const mode=computed(()=>ledger.value.preferences.mode)
const total=computed(()=>ledger.value.holdings.filter(asset=>asset.start<=today.value).reduce((sum,asset)=>sum+valuation(asset,today.value).value,0))
const wish=computed(()=>ledger.value.wishes.find(w=>saved(w)<w.target) || ledger.value.wishes[0])
function choose(value:'cash'|'spread'){edit(data=>{data.preferences.mode=value})}
</script>
<template><PageShell title="本月总览" active="overview"><template #action><button class="primary" @click="go('entry')">＋ 记一笔</button></template>
  <view class="split"><view><view class="summary-band"><view class="section-title"><text>本月还能花</text><view class="seg"><button class="chip" :class="{on:mode==='cash'}" @click="choose('cash')">按到账</button><button class="chip" :class="{on:mode==='spread'}" @click="choose('spread')">按日均摊</button></view></view>
  <text class="amount">{{numbers.configured?money(numbers[mode]):'待设置'}}</text><view class="line"><text class="meta">{{mode==='spread'?'本月预计未到账 '+money(numbers.pending):'按实际到账与本月预留计算'}}</text><button class="text-btn" @click="go('budget')">{{numbers.configured?'预算明细':'设置预算'}} ›</button></view>
  <view class="stats"><view class="stat"><text class="meta">本月已花</text><text class="value">{{money(numbers.spent+numbers.fixedPaid)}}</text></view><view class="stat"><text class="meta">今日固定收益估算</text><text class="value positive">{{money(numbers.daily)}}</text></view></view></view>
  <button class="row" @click="go('assets')"><view class="stack"><text class="name">我的资产</text><text class="meta">存款与理财 · {{ledger.holdings.length}} 项</text></view><text class="strong">{{money(total)}} ›</text></button></view>
  <view class="section"><view class="section-title"><text>{{animals[ledger.preferences.pet]}}的小屋</text><button class="text-btn" @click="go('room')">进小屋 ›</button></view><button style="display:block;width:100%" aria-label="进入伙伴小屋" @click="go('room')"><RoomScene/></button><button class="text-btn" @click="go('portrait')">摸摸棉花 · 2.5D / 3D ›</button></view></view>
  <view class="split"><view class="section block"><view class="section-title"><text>最近流水</text><button class="text-btn" @click="go('ledger')">全部流水 ›</button></view><Transactions :month="today.slice(0,7)" :limit="3"/></view>
  <view class="section block"><view class="section-title"><text>我的心愿</text><button class="text-btn" @click="go('wishes')">查看心愿 ›</button></view><template v-if="wish"><view class="row"><text class="name">{{wish.name}}</text><text>{{money(saved(wish))}} / {{money(wish.target)}}</text></view><view class="bar"><view class="bar-fill" :style="{width:Math.min(100,100*saved(wish)/wish.target)+'%'}"/></view><text class="meta">还差 {{money(forecast(ledger,wish,today).gap)}}</text></template><button v-else class="secondary" @click="go('wish-edit')">＋ 添加第一个心愿</button></view></view>
</PageShell></template>
