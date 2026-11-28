<script setup lang="ts">
import {computed,ref} from 'vue'
import {categoryGroups,commonExpenses,defaultFixed,incomeCategories} from '../domain/categories'
import type {Flow} from '../domain/finance'
import {ledger} from '../domain/store'
const props=defineProps<{modelValue:string;flow:Flow}>()
const emit=defineEmits<{ 'update:modelValue':[name:string] }>()
const expanded=ref(false),query=ref(''),group=ref('全部')
const incoming=computed(()=>props.flow==='income'||props.flow==='refund')
const recent=computed(()=>[...new Set([...ledger.value.entries].reverse().filter(item=>item.flow===props.flow).map(item=>item.category))])
const quick=computed(()=>[...new Set([props.modelValue,...recent.value,...(incoming.value?incomeCategories:props.flow==='fixed'?defaultFixed:commonExpenses)])].slice(0,8))
const groups=computed(()=>incoming.value?{'收入与退款':props.flow==='refund'?['退款','消费退货','报销','其他退款']:incomeCategories}:categoryGroups)
const visible=computed(()=>Object.entries(groups.value).flatMap(([name,items])=>{if(!query.value&&group.value!=='全部'&&group.value!==name)return [];return items.filter(item=>!query.value||item.includes(query.value.trim())||name.includes(query.value.trim()))}))
const matches=computed(()=>[...new Set([...visible.value,...(query.value?recent.value.filter(item=>item.includes(query.value.trim())):[])])])
function select(name:string){emit('update:modelValue',name);query.value='';expanded.value=false;group.value='全部'}
</script>
<template><view class="field full"><view class="line"><text class="field-label">分类</text><button class="text-btn" @click="expanded=!expanded">{{expanded?'收起':'全部分类'}} {{expanded?'⌃':'⌄'}}</button></view>
  <view v-if="!expanded" class="choices"><button v-for="item in quick" :key="item" class="chip" :class="{on:modelValue===item}" @click="select(item)">{{item}}</button></view>
  <view v-else><input v-model="query" maxlength="24" placeholder="搜索或新建分类" @confirm="query.trim() && select(query.trim())"/>
  <view v-if="!incoming && !query" class="toolbar choices"><button v-for="kind in ['全部',...Object.keys(groups)]" :key="kind" class="chip" :class="{on:group===kind}" @click="group=kind">{{kind}}</button></view>
  <view class="choices"><button v-for="item in matches" :key="item" class="chip" :class="{on:modelValue===item}" @click="select(item)">{{item}}</button><button v-if="query.trim()&&!matches.includes(query.trim())" class="secondary" @click="select(query.trim())">＋ 使用「{{query.trim()}}」</button></view></view>
</view></template>
