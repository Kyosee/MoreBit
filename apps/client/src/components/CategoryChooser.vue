<script setup lang="ts">
import { t } from '../domain/i18n'
import { computed, ref } from 'vue'
import { categoryIcon, groupsFor, matchingCategories, quickCategories } from '../domain/categories'
import type { Flow } from '../domain/finance'
import { ledger } from '../domain/store'

const props = defineProps<{ modelValue: string; flow: Flow }>()
const emit = defineEmits<{ 'update:modelValue': [name: string] }>()
const expanded = ref(false), query = ref(''), group = ref('')
const term = computed(() => query.value.trim())
const hiddenGroups = computed(() => new Set(ledger.value.preferences.hiddenGroups ?? []))
const pinned = computed(() => ledger.value.preferences.pinnedCategories ?? [])
const recent = computed(() => [...new Set([...ledger.value.entries].reverse().filter(entry => entry.flow === props.flow).map(entry => entry.category))])
const groups = computed(() => {
  const rawPresets = groupsFor(props.flow)
  const presets: Record<string, string[]> = {}
  for (const [key, items] of Object.entries(rawPresets)) {
    if (!term.value && hiddenGroups.value.has(key)) continue
    presets[key] = items
  }
  const visibleBase = Object.keys(presets).length ? presets : rawPresets
  const known = new Set(Object.values(visibleBase).flat())
  const custom = [...new Set([props.modelValue, ...recent.value])].filter(name => name && !known.has(name))
  return custom.length ? { ...visibleBase, 自定义: custom } : visibleBase
})
// The quick grid keeps its order while you choose; a category picked from the full list joins at the front.
const baseQuick = quickCategories(props.flow, props.modelValue, props.flow === 'expense' ? [...pinned.value, ...recent.value] : recent.value)
const quick = computed(() => !props.modelValue || baseQuick.includes(props.modelValue) ? baseQuick : [props.modelValue, ...baseQuick.slice(0, 7)])
const currentGroup = computed(() => groups.value[group.value] ? group.value : Object.keys(groups.value)[0])
const choices = computed(() => term.value ? matchingCategories(groupsFor(props.flow), term.value) : groups.value[currentGroup.value])
function groupOf(name: string) { return Object.keys(groups.value).find(key => groups.value[key].includes(name)) || '自定义' }
function toggle() {
  expanded.value = !expanded.value
  if (expanded.value) group.value = groupOf(props.modelValue)
  query.value = ''
}
function select(name: string) { emit('update:modelValue', name); expanded.value = false; query.value = '' }
function confirmSearch() {
  if (!term.value) return
  select(choices.value.find(name => name === term.value) || choices.value[0] || term.value)
}
</script>
<template>
  <view class="field full category-field" :class="{expanded}">
    <view class="line category-heading">
      <text class="field-label">{{expanded?t('选择分类'):t('常用分类')}}</text>
      <button class="text-btn category-toggle" :aria-expanded="expanded" @click="toggle">
        <AppIcon :src="expanded?'/static/ui/chevron-up.svg':'/static/ui/layout-grid.svg'" aria-hidden="true"/>
        {{expanded?t('收起'):t('全部分类')}}
      </button>
    </view>
    <template v-if="expanded">
      <view class="category-search">
        <AppIcon src="/static/ui/search.svg" aria-hidden="true"/>
        <input v-model="query" :aria-label="t('搜索分类')" maxlength="24" :placeholder="t('搜索分类')" confirm-type="search" @confirm="confirmSearch"/>
        <button v-if="query" class="clear-search" :aria-label="t('清除搜索')" @click="query=''">×</button>
      </view>
    </template><view class="category-browser"><scroll-view v-if="expanded&&!term&&Object.keys(groups).length>1" scroll-y class="category-groups" :aria-label="t('分类分组')">
      <button v-for="(_,name) in groups" :key="name" :aria-pressed="currentGroup===name" :class="{current:currentGroup===name}" @click="group=name">{{t(name)}}</button>
    </scroll-view>
    <scroll-view :scroll-y="expanded" class="category-items"><view class="category-grid">
      <button v-for="item in expanded?choices:quick" :key="item" class="category-tile" :class="{selected:modelValue===item}" :aria-pressed="modelValue===item" @click="select(item)">
        <view class="category-icon" :class="{'warm-icon':['餐饮','旅行','人情'].includes(groupOf(item)),'blue-icon':['出行','文娱','学习'].includes(groupOf(item))}"><AppIcon :src="categoryIcon(item,flow)" aria-hidden="true"/></view><text>{{t(item)}}</text>
      </button>
    </view></scroll-view></view>
    <button v-if="expanded&&term&&!choices.includes(term)" class="new-category text-btn" @click="select(term)">
      <AppIcon src="/static/ui/plus.svg" aria-hidden="true"/>{{t('新建「{term}」', { term: term })}}
    </button>
  </view>
</template>
<style>
.category-heading{margin-bottom:8px}
.category-heading .field-label{margin:0}
.category-toggle{gap:6px;font-size:12px!important;min-height:36px}
.category-toggle .app-icon,.new-category .app-icon{width:16px;height:16px}
.category-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.category-tile{width:100%;min-width:0;min-height:68px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:4px;padding:6px 2px;border-radius:16px;font-size:12px;font-weight:600;color:var(--text-main);text-align:center;white-space:normal;overflow-wrap:anywhere;transition:background-color .14s ease}
.category-icon{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:13px;background:var(--accent-soft);color:var(--accent-strong);transition:transform .14s ease,box-shadow .14s ease}
.category-icon .app-icon{width:19px;height:19px}
.warm-icon{background:var(--coral-soft);color:var(--negative)}
.blue-icon{background:var(--blue-soft);color:var(--blue-text)}
.category-tile.selected{color:var(--accent-strong);font-weight:800}
.category-tile.selected .category-icon{background:var(--accent-fill);color:#fff;box-shadow:var(--primary-shadow);transform:scale(1.06)}
.category-tile:active{background:var(--surface-soft)}
.category-search{position:relative;margin:2px 0 10px}
.category-search>.app-icon{position:absolute;z-index:1;left:12px;top:50%;transform:translateY(-50%);width:16px;height:16px;pointer-events:none;color:var(--text-faint)}
.category-search input{width:100%;height:42px;padding-left:36px;padding-right:40px;border-radius:12px;background:var(--surface-soft)}
.clear-search{position:absolute;top:0;right:0;display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;font-size:20px;color:var(--text-muted)}
.category-browser{display:flex;gap:10px}
.category-items{flex:1;min-width:0}
.expanded .category-items,.category-groups{height:240px}
.category-groups{width:70px;flex:none;background:var(--surface-soft);border-radius:14px;padding:4px}
.category-groups button{display:block;width:100%;padding:10px 4px;min-height:40px;color:var(--text-muted);font-size:12px;border-radius:10px}
.category-groups .current{color:var(--accent-strong);background:var(--surface);font-weight:800;box-shadow:0 1px 3px rgba(29,42,64,.08)}
.expanded .category-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.new-category{gap:6px;font-size:12px!important}
.category-items:focus-visible{outline:2px solid var(--accent)}
@media(max-width:375px){.category-grid{gap:4px}.category-tile{font-size:12px;min-height:64px}.category-icon{width:36px;height:36px}.category-browser{gap:6px}.category-groups{width:58px}}
</style>
