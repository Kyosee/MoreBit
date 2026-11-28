<script setup lang="ts">
import {computed,ref} from 'vue'
import {groupsFor,matchingCategories,quickCategories} from '../domain/categories'
import type {Flow} from '../domain/finance'
import {ledger} from '../domain/store'

const props=defineProps<{modelValue:string;flow:Flow}>()
const emit=defineEmits<{ 'update:modelValue':[name:string] }>()
const expanded=ref(false),query=ref(''),group=ref('')
const term=computed(()=>query.value.trim())
const recent=computed(()=>[...new Set([...ledger.value.entries].reverse().filter(entry=>entry.flow===props.flow).map(entry=>entry.category))])
const groups=computed(()=>{
  const presets=groupsFor(props.flow)
  const known=new Set(Object.values(presets).flat())
  const custom=[...new Set([props.modelValue,...recent.value])].filter(name=>name&&!known.has(name))
  return custom.length ? {...presets,自定义:custom} : presets
})
const quick=computed(()=>quickCategories(props.flow,props.modelValue,recent.value))
const currentGroup=computed(()=>groups.value[group.value] ? group.value : Object.keys(groups.value)[0])
const choices=computed(()=>term.value ? matchingCategories(groups.value,term.value) : groups.value[currentGroup.value])
const groupIcons:Record<string,string>={
  餐饮:'utensils',生鲜:'salad',出行:'train-front',旅行:'plane',居家:'house',购物:'shopping-bag',文娱:'ticket',运动:'dumbbell',
  健康:'heart-pulse',学习:'book-open',家庭:'baby',养宠:'paw-print',人情:'gift',收入:'wallet',退款:'rotate-ccw'
}
const itemIcons:Record<string,string>={
  早餐:'croissant',午餐:'utensils',晚餐:'soup',外卖:'package-open',咖啡:'coffee',奶茶:'milk',买菜生鲜:'shopping-basket',
  日用品:'shopping-bag',夜宵:'moon',兼职:'hand-coins',利息分红:'hand-coins',红包:'gift',礼金:'gift',共享单车:'bike'
}
function groupOf(name:string){return Object.keys(groups.value).find(key=>groups.value[key].includes(name)) || '自定义'}
function icon(name:string){return '/static/ui/'+(itemIcons[name]||groupIcons[groupOf(name)]||'tag')+'.svg'}
function toggle(){
  expanded.value=!expanded.value
  if(expanded.value)group.value=groupOf(props.modelValue)
  query.value=''
}
function select(name:string){emit('update:modelValue',name);expanded.value=false;query.value=''}
function confirmSearch(){
  if(!term.value)return
  select(choices.value.find(name=>name===term.value)||choices.value[0]||term.value)
}
</script>
<template>
  <view class="field full category-field">
    <view class="line category-heading">
      <text class="field-label">{{expanded?'选择分类':'常用分类'}}</text>
      <button class="text-btn category-toggle" :aria-expanded="expanded" @click="toggle">
        <image :src="expanded?'/static/ui/chevron-up.svg':'/static/ui/layout-grid.svg'" aria-hidden="true"/>
        {{expanded?'收起':'全部分类'}}
      </button>
    </view>
    <template v-if="expanded">
      <view class="category-search">
        <image src="/static/ui/search.svg" aria-hidden="true"/>
        <input v-model="query" aria-label="搜索分类" maxlength="24" placeholder="搜索分类" confirm-type="search" @confirm="confirmSearch"/>
        <button v-if="query" class="clear-search" aria-label="清除搜索" @click="query=''">×</button>
      </view>
      <view v-if="!term && Object.keys(groups).length>1" class="category-groups" aria-label="分类分组">
        <button v-for="(_,name) in groups" :key="name" :aria-pressed="currentGroup===name" :class="{current:currentGroup===name}" @click="group=name">{{name}}</button>
      </view>
    </template>
    <view class="category-grid">
      <button v-for="item in expanded?choices:quick" :key="item" class="category-tile" :class="{selected:modelValue===item}" :aria-pressed="modelValue===item" @click="select(item)">
        <view class="category-icon" :class="{'warm-icon':['餐饮','旅行','人情'].includes(groupOf(item)),'blue-icon':['出行','文娱','学习'].includes(groupOf(item))}"><image :src="icon(item)" aria-hidden="true"/></view><text>{{item}}</text>
      </button>
    </view>
    <button v-if="expanded&&term&&!choices.includes(term)" class="new-category text-btn" @click="select(term)">
      <image src="/static/ui/plus.svg" aria-hidden="true"/>新建「{{term}}」
    </button>
  </view>
</template>
<style>
.category-heading{margin-bottom:4px}.category-heading .field-label{margin:0}.category-toggle{gap:7px}.category-toggle image,.new-category image{width:17px;height:17px}
.category-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}.category-tile{width:100%;min-width:0;min-height:58px;display:flex;align-items:center;gap:8px;padding:7px 5px;border-radius:6px;font-size:14px;text-align:left;white-space:normal;overflow:visible;overflow-wrap:anywhere}
.category-icon{width:31px;height:31px;flex:none;display:grid;place-items:center;border-radius:50%;background:#e9eee9}.category-icon image{width:18px;height:18px;opacity:.77}
.warm-icon{background:#f4e6cf}.blue-icon{background:#e1ebf3}
.category-tile.selected{background:#e3efe6;color:#194d40;font-weight:650;box-shadow:inset 0 0 0 1px #86aa94}.category-tile.selected .category-icon{background:#ccdfcf}
.category-tile:active,.category-groups button:active{background:#e3ebe3}
.category-search{position:relative;margin:3px 0 10px}.category-search>image{position:absolute;z-index:1;left:11px;top:14px;width:16px;height:16px;pointer-events:none}.category-search input{padding-left:36px;padding-right:40px}
.clear-search{position:absolute;top:0;right:0;width:42px;height:44px;font-size:21px}.category-groups{display:flex;flex-wrap:wrap;gap:2px 4px;margin-bottom:7px;padding-bottom:8px;border-bottom:1px solid #d8e2d7}
.category-groups button{padding:7px 10px;min-height:38px;color:#57695e;font-size:14px}.category-groups .current{color:#205542;background:#deeadf;border-radius:4px;font-weight:650}.new-category{gap:6px}
@media(max-width:690px){.category-tile{flex-direction:column;gap:4px;text-align:center;padding:5px 2px;font-size:13px;justify-content:flex-start}.category-groups button{min-height:42px}}
</style>
