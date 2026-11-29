<script setup lang="ts">
import {computed,ref} from 'vue'
import {categoryIcon,groupsFor,matchingCategories,quickCategories} from '../domain/categories'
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
function groupOf(name:string){return Object.keys(groups.value).find(key=>groups.value[key].includes(name)) || '自定义'}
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
  <view class="field full category-field" :class="{expanded}">
    <view class="line category-heading">
      <text class="field-label">{{expanded?'选择分类':'常用分类'}}</text>
      <button class="text-btn category-toggle" :aria-expanded="expanded" @click="toggle">
        <AppIcon :src="expanded?'/static/ui/chevron-up.svg':'/static/ui/layout-grid.svg'" aria-hidden="true"/>
        {{expanded?'收起':'全部分类'}}
      </button>
    </view>
    <template v-if="expanded">
      <view class="category-search">
        <AppIcon src="/static/ui/search.svg" aria-hidden="true"/>
        <input v-model="query" aria-label="搜索分类" maxlength="24" placeholder="搜索分类" confirm-type="search" @confirm="confirmSearch"/>
        <button v-if="query" class="clear-search" aria-label="清除搜索" @click="query=''">×</button>
      </view>
      </template><view class="category-browser"><scroll-view v-if="expanded&&!term&&Object.keys(groups).length>1" scroll-y class="category-groups" aria-label="分类分组">
        <button v-for="(_,name) in groups" :key="name" :aria-pressed="currentGroup===name" :class="{current:currentGroup===name}" @click="group=name">{{name}}</button>
      </scroll-view>
    <scroll-view :scroll-y="expanded" class="category-items"><view class="category-grid">
      <button v-for="item in expanded?choices:quick" :key="item" class="category-tile" :class="{selected:modelValue===item}" :aria-pressed="modelValue===item" @click="select(item)">
        <view class="category-icon" :class="{'warm-icon':['餐饮','旅行','人情'].includes(groupOf(item)),'blue-icon':['出行','文娱','学习'].includes(groupOf(item))}"><AppIcon :src="categoryIcon(item,flow)" aria-hidden="true"/></view><text>{{item}}</text>
      </button>
    </view></scroll-view></view>
    <button v-if="expanded&&term&&!choices.includes(term)" class="new-category text-btn" @click="select(term)">
      <AppIcon src="/static/ui/plus.svg" aria-hidden="true"/>新建「{{term}}」
    </button>
  </view>
</template>
<style>
.category-heading{margin-bottom:9px}.category-heading .field-label{margin:0}.category-toggle{gap:7px;font-size:12px!important;min-height:40px}.category-toggle image,.new-category image,.category-toggle .app-icon,.new-category .app-icon{width:16px;height:16px}.category-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}.category-tile{width:100%;min-width:0;min-height:68px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:7px 3px;border-radius:11px;font-size:12px;text-align:center;white-space:normal;overflow:visible;overflow-wrap:anywhere}.category-icon{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:11px;background:var(--accent-soft)}.category-icon image,.category-icon .app-icon{width:18px;height:18px;opacity:.85}.warm-icon{background:var(--warm-soft)}.blue-icon{background:var(--blue-soft)}.category-tile.selected{background:var(--accent-soft);color:var(--accent);font-weight:650;box-shadow:inset 0 0 0 1px var(--accent)}.category-tile.selected .category-icon{background:var(--accent-soft)}.category-tile:active,.category-groups button:active{background:var(--accent-soft)}.category-search{position:relative;margin:3px 0 12px}.category-search>image,.category-search>.app-icon{position:absolute;z-index:1;left:11px;top:14px;width:16px;height:16px;pointer-events:none}.category-search input{padding-left:36px;padding-right:40px}.clear-search{position:absolute;top:0;right:0;width:42px;height:44px;font-size:21px}.category-browser{display:flex;gap:10px}.category-items{flex:1;min-width:0}.expanded .category-items,.category-groups{height:220px}.category-groups{width:66px;flex:none;background:var(--surface-soft);border-radius:9px}.category-groups button{display:block;width:100%;padding:11px 5px;min-height:43px;color:var(--text-muted);font-size:12px;border-radius:7px}.category-groups .current{color:var(--accent);background:var(--accent-soft);font-weight:650}.expanded .category-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.new-category{gap:6px;font-size:12px!important}.category-items:focus-visible{outline:2px solid var(--accent)}
@media(max-width:375px){.category-grid{gap:4px}.category-tile{font-size:11px;min-height:64px}.category-browser{gap:6px}.category-groups{width:55px}}
</style>
