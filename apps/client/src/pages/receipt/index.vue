<script setup lang="ts">
import {computed,ref} from 'vue'
import {onLoad} from '@dcloudio/uni-app'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import SwitchField from '../../components/SwitchField.vue'
import {day,isNav,parseMoney} from '../../domain/finance'
import {edit,ledger,today,uuid} from '../../domain/store'
import {back,notify} from '../../domain/navigation'
const id=ref(''),date=ref(today.value),period=ref(today.value),amount=ref(''),settled=ref(false),error=ref('')
onLoad(options=>{id.value=String(options?.id||'')})
const asset=computed(()=>ledger.value.holdings.find(item=>item.id===id.value))
function submit(){try{const cents=parseMoney(amount.value);edit(data=>{const holding=data.holdings.find(item=>item.id===id.value);if(!holding)throw Error('资产已移除');if(!Number.isFinite(day(date.value))||!Number.isFinite(day(period.value))||date.value>today.value||date.value<holding.start||period.value<holding.start||period.value>date.value)throw Error('归属日应在起始日与实际到账日之间');holding.receipts.push({id:uuid(),amount:cents,date:date.value,period:period.value,settled:!isNav(holding)&&settled.value})});notify('收益已到账');back('assets')}catch(problem){error.value=(problem as Error).message}}
</script>
<template><PageShell active="assets" title="登记收益到账" parent="assets">
  <view v-if="asset" class="limited form-grid"><text class="strong full">{{asset.name}}</text>
    <label class="field full"><text class="field-label">实收利息或分红（元）</text><input v-model="amount" type="digit" placeholder="0.00"/></label>
    <DateField v-model="date" label="到账日" :start="asset.start" :end="today"/><DateField v-model="period" label="收益归属日" :start="asset.start" :end="date"/>
    <SwitchField v-if="!isNav(asset)" v-model="settled" label="该归属月已全部结清"/>
    <text v-if="error" class="error full">{{error}}</text><button class="primary full" @click="submit">确认到账</button>
  </view><text v-else>该项资产已移除</text>
</PageShell></template>
