<script setup lang="ts">
import { currentLocale, monthDay, t } from '../domain/i18n'
import { commandPaletteOpen, menu, go, back, toggleCommandPalette } from '../domain/navigation'
import { computed, ref, useSlots, watchEffect } from 'vue'
import { activeProfileName, ledger, storageMessage, today, syncStatus as status } from '../domain/store'
import { appLocked, unlockApp } from '../domain/applock'
import { appearance, applyPageAppearance } from '../domain/appearance'
import CommandPalette from './CommandPalette.vue'
import { onShow } from '@dcloudio/uni-app'
onShow(applyPageAppearance)
// #ifdef H5
import { getCurrentInstance, onMounted, onUnmounted } from 'vue'
const instance=getCurrentInstance()
let observer:MutationObserver|undefined
let resizer:ResizeObserver|undefined
function accessibleButton(button:Element){
  button.setAttribute('role','button')
  button.setAttribute('tabindex',button.hasAttribute('disabled')?'-1':'0')
}
onMounted(()=>{
  const shell=instance?.proxy?.$el as HTMLElement|undefined
  if(!shell)return
  // On H5 uni-app renders a custom uni-button, including the desktop WebView.
  shell.querySelectorAll('uni-button').forEach(accessibleButton)
  observer=new MutationObserver(changes=>{
    for(const change of changes){
      if(change.type==='attributes'){if((change.target as Element).matches('uni-button'))accessibleButton(change.target as Element);continue}
      for(const node of Array.from(change.addedNodes)){
        if(!(node instanceof Element))continue
        if(node.matches('uni-button'))accessibleButton(node)
        else node.querySelectorAll('uni-button').forEach(accessibleButton)
      }
    }
  })
  observer.observe(shell,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']})
  // A long title (often in English) keeps its room: page actions with an icon drop their label.
  const header=shell.querySelector<HTMLElement>('.page-header'), title=header?.querySelector<HTMLElement>('.title')
  if(header&&title&&typeof ResizeObserver!=='undefined'){
    const fit=()=>{
      header.classList.remove('icon-actions')
      if(title.scrollWidth>title.clientWidth+1)header.classList.add('icon-actions')
    }
    // Measure in the next frame so the class change does not resize what is being observed.
    resizer=new ResizeObserver(()=>requestAnimationFrame(fit))
    resizer.observe(header)
    const actions=header.querySelector('.page-actions')
    if(actions)resizer.observe(actions)
  }
})
onUnmounted(()=>{observer?.disconnect();resizer?.disconnect()})
// #endif
// `section` names the page inside a tab group (账本 / 资产), so sibling pages show the same tabs.
const props=defineProps<{ active: string; title: string; parent?: string; editing?: boolean; section?: string }>()
const slots=useSlots()
const moreOpen=ref(false)
const brandHeader=computed(()=>props.active==='overview'&&!props.parent)
const colorScheme=computed(()=>ledger.value.preferences.colorScheme==='red_in'?'color-red-in':'')
const mobileActive=computed(()=>['statistics'].includes(props.active)?'ledger':['budget','wishes','debts','plan'].includes(props.active)?'plan':['accounts','assets','earnings','payments'].includes(props.active)?'assets':props.active)
const mobileMenu=[{id:'overview',label:t('总览'),icon:'overview'},{id:'ledger',label:t('账本'),icon:'ledger'},{id:'entry',label:t('记一笔'),icon:'plus'},{id:'assets',label:t('资产'),icon:'trending-up'},{id:'plan',label:t('计划'),icon:'target'}]
const primaryMenu=menu.filter(item=>['overview','ledger','assets','plan'].includes(item.id))
const dateLabel=computed(()=>monthDay(today.value))
// Pages pass their Chinese title. In English the tab title follows it; uni-app writes the
// navigation bar title (pages.json) to document.title, so update that title rather than the tab.
const shownTitle=computed(()=>t(props.title))
// #ifdef H5
if(currentLocale()==='en')watchEffect(()=>{uni.setNavigationBarTitle({title:shownTitle.value})})
// #endif
// Tab labels are the page titles, so the tab you tap names the page you land on.
const sectionGroups=[
  [{id:'assets',label:t('存款与投资')},{id:'accounts',label:t('资金账户')},{id:'earnings',label:t('收益到账')},{id:'payments',label:t('付息与到期')}],
  [{id:'ledger',label:t('账本')},{id:'statistics',label:t('收支统计')},{id:'settings',label:t('导入账单')}],
]
const sectionLinks=computed(()=>props.section?sectionGroups.find(group=>group.some(item=>item.id===props.section))??[]:[])
// Sibling pages replace each other; the import tab opens settings on top.
function openSection(id:string){if(id!==props.section)go(id,id==='settings'?{tab:'backup'}:{},id!=='settings')}
const pinInput=ref(''), pinError=ref('')
function submitPinUnlock(){
  if(unlockApp(pinInput.value)){pinInput.value='';pinError.value=''}
  else{pinError.value=t('密码不正确，请重试')}
}
</script>
<template>
  <view class="shell" :class="['page-'+active,'theme-'+appearance,colorScheme,{'has-parent':parent,'is-editing':editing}]">
    <view class="sidebar">
      <view class="brand"><image src="/static/art/logo.png" mode="aspectFill"/><view>{{t('余点')}}<text class="brand-sub">MOREBIT</text></view></view>
      <button class="sidebar-create primary" :aria-label="t('记一笔')" @click="go('entry')"><AppIcon src="/static/ui/plus.svg"/><text class="create-label">{{t('记一笔')}}</text><text class="key-hint">N</text></button>
      <view class="menus" role="navigation" :aria-label="t('主导航')"><button v-for="item in primaryMenu" :key="item.id" class="navitem" :class="{on:mobileActive===item.id}" :aria-current="mobileActive===item.id?'page':undefined" :title="item.label" @click="go(item.id)"><AppIcon :src="'/static/ui/'+item.icon+'.svg'"/><text>{{item.label}}</text></button></view>
      <view class="sidebar-bottom"><button class="navitem desktop-settings" :class="{on:active==='settings'}" @click="go('settings')"><AppIcon src="/static/ui/settings.svg"/><text>{{t('设置')}}</text></button><view class="sidebar-status"><view class="status-dot"/><text>{{status}}</text></view></view>
    </view>
    <view class="main"><view class="wrap">
      <!-- One header row: title, page actions, a ⋯ menu for the rest, then search and settings. -->
      <view class="page-header" :class="{'brand-header':brandHeader}">
        <button v-if="parent" class="icon-button back-button" :aria-label="t('返回')" @click="back(parent)"><AppIcon src="/static/ui/chevron-left.svg"/></button>
        <view v-if="brandHeader" class="mobile-brand"><image src="/static/art/logo.png" mode="aspectFill"/>{{t('余点')}}</view>
        <view class="header-title"><text class="title">{{shownTitle}}</text><text class="desktop-crumb">{{dateLabel}} · {{t(activeProfileName)}}</text></view>
        <button class="header-search" :aria-label="t('搜索或一句话记账')" :title="t('命令面板 (Ctrl+K)')" @click="toggleCommandPalette(true)"><AppIcon src="/static/ui/search.svg"/><text>{{t('搜索流水、跳转或一句话记账')}}</text><text class="kbd">Ctrl K</text></button>
        <view v-if="slots.action" class="page-actions"><slot name="action"/></view>
        <view v-if="slots.more" class="more-actions" :class="{open:moreOpen}">
          <button class="icon-pill more-toggle" :aria-label="t('更多操作')" :title="t('更多操作')" :aria-expanded="moreOpen" @click="moreOpen=!moreOpen"><AppIcon src="/static/ui/ellipsis.svg"/></button>
          <view v-if="moreOpen" class="more-backdrop" @click="moreOpen=false"/>
          <view class="more-menu" role="menu" @click="moreOpen=false"><slot name="more"/></view>
        </view>
        <button v-if="!parent" class="icon-pill header-cmd" :aria-label="t('搜索')" :title="t('搜索 (Ctrl+K)')" @click="toggleCommandPalette(true)"><AppIcon src="/static/ui/search.svg"/></button>
        <button v-if="!parent" class="icon-pill header-settings" :aria-label="t('设置')" :title="t('设置')" @click="go('settings')"><AppIcon src="/static/ui/settings.svg"/></button>
      </view>
      <view v-if="storageMessage" class="notice" role="alert"><text>{{ storageMessage }}</text></view>
      <view class="page-content"><view v-if="sectionLinks.length" class="section-tabs" role="navigation" :aria-label="t('功能分栏')"><button v-for="item in sectionLinks" :key="item.id" class="chip" :class="{on:section===item.id}" :aria-current="section===item.id?'page':undefined" @click="openSection(item.id)">{{item.label}}</button></view><slot/></view>
    </view></view>
    <view class="mobile-nav" role="navigation" :aria-label="t('底部导航')"><button v-for="item in mobileMenu" :key="item.id" class="navitem" :class="{on:mobileActive===item.id,'nav-create':item.id==='entry'}" :aria-current="mobileActive===item.id?'page':undefined" :aria-label="item.id==='entry'?t('快速记账'):item.label" @click="go(item.id)"><view class="nav-icon"><AppIcon :src="'/static/ui/'+item.icon+'.svg'"/></view><text class="nav-label">{{item.label}}</text></button></view>
    <CommandPalette :open="commandPaletteOpen" @close="toggleCommandPalette(false)"/>
    <view v-if="appLocked" class="applock-mask" role="dialog" aria-modal="true" :aria-label="t('应用锁解锁')">
      <view class="panel applock-box">
        <text class="h2">{{t('余点已锁定')}}</text>
        <text class="meta">{{t('请输入应用锁数字密码以查看账本')}}</text>
        <input v-model="pinInput" password type="number" maxlength="8" :placeholder="t('输入 4-8 位密码')" @confirm="submitPinUnlock"/>
        <text v-if="pinError" class="error">{{ pinError }}</text>
        <button class="primary" @click="submitPinUnlock">{{t('解锁账本')}}</button>
      </view>
    </view>
  </view>
</template>
<style>
.shell.color-red-in{--positive:#e0563f;--negative:#0f8f6c}
.shell.theme-dark.color-red-in{--positive:#ff9a84;--negative:#5fd8ae}
.applock-mask{position:fixed;inset:0;z-index:200;background:var(--canvas);display:grid;place-items:center;padding:calc(24px + var(--app-safe-top)) max(24px,env(safe-area-inset-right,0px)) calc(24px + env(safe-area-inset-bottom,0px)) max(24px,env(safe-area-inset-left,0px));overflow:auto}
.applock-box{width:100%;max-width:340px;display:grid;gap:12px}
</style>
