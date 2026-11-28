<script setup lang="ts">
import { ref } from 'vue'
import PageShell from '../../components/PageShell.vue'
import Transactions from '../../components/Transactions.vue'
import { today } from '../../domain/store'
import { moveMonths } from '../../domain/finance'
import { go } from '../../domain/navigation'
const month=ref(today.value.slice(0,7)),filter=ref('全部')
function step(count:number){month.value=moveMonths(month.value+'-01',count).slice(0,7)}
</script>
<template><PageShell title="账本" active="ledger"><template #action><button class="primary" @click="go('entry')">＋ 记一笔</button></template><view class="limited"><view class="line"><view class="line"><button class="icon-button" aria-label="上个月" @click="step(-1)">‹</button><text class="strong">{{month}}</text><button class="icon-button" aria-label="下个月" @click="step(1)">›</button></view><view class="seg"><button v-for="label in ['全部','收入','支出']" :key="label" class="chip" :class="{on:filter===label}" @click="filter=label">{{label}}</button></view></view><Transactions :month="month" :filter="filter"/></view></PageShell></template>
