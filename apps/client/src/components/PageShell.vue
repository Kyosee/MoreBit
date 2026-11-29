<script setup lang="ts">
import { menu, go, back } from '../domain/navigation'
import { computed } from 'vue'
import { today, syncStatus as status } from '../domain/store'
import { appearance, applyPageAppearance } from '../domain/appearance'
import { onShow } from '@dcloudio/uni-app'
onShow(applyPageAppearance)
// #ifdef H5
import { getCurrentInstance, onMounted, onUnmounted } from 'vue'
const instance=getCurrentInstance()
let observer:MutationObserver|undefined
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
})
onUnmounted(()=>observer?.disconnect())
// #endif
const props=defineProps<{ active: string; title: string; parent?: string; editing?: boolean }>()
const mobileActive=computed(()=>['statistics'].includes(props.active)?'ledger':['earnings','payments','debts'].includes(props.active)?'assets':props.active)
const mobileMenu=[{id:'overview',label:'总览',icon:'overview'},{id:'ledger',label:'账本',icon:'ledger'},{id:'entry',label:'记账',icon:'plus'},{id:'assets',label:'资产',icon:'assets'},{id:'settings',label:'我的',icon:'settings'}]
const dateLabel=computed(()=>`${Number(today.value.slice(5,7))} 月 ${Number(today.value.slice(8))} 日`)
</script>
<template>
  <view class="shell" :class="['page-'+active,'theme-'+appearance,{'has-parent':parent,'is-editing':editing}]">
    <view class="sidebar">
      <view class="brand"><image src="/static/art/icon.png" mode="aspectFit"/><view>余点<text class="brand-sub">MoreBit</text></view></view>
      <button class="sidebar-create primary" aria-label="记一笔" @click="go('entry')"><AppIcon src="/static/ui/plus.svg"/><text class="create-label">记一笔</text><text class="key-hint">N</text></button>
      <view class="menus" role="navigation" aria-label="主导航"><button v-for="item in menu" :key="item.id" class="navitem" :class="{on:active===item.id}" :aria-current="active===item.id?'page':undefined" @click="go(item.id)"><AppIcon :src="'/static/ui/'+item.icon+'.svg'"/><text>{{item.label}}</text></button></view>
      <view class="sidebar-bottom"><button class="navitem desktop-settings" :class="{on:active==='settings'}" @click="go('settings')"><AppIcon src="/static/ui/settings.svg"/><text>设置</text></button><view class="sidebar-status"><view class="status-dot"/><text>{{status}}</text></view></view>
    </view>
    <view class="main"><view class="wrap">
      <view class="topline"><view class="mobile-brand"><image src="/static/art/icon.png"/>余点</view><text class="desktop-crumb">我的生活账本</text><view class="grow"/><text class="header-date">{{dateLabel}}</text><button class="icon-button header-settings" aria-label="设置" title="设置" @click="go('settings')"><AppIcon src="/static/ui/settings.svg"/></button></view>
      <view class="titlebar"><view class="line"><button v-if="parent" class="icon-button back-button" aria-label="返回" @click="back(parent)"><AppIcon src="/static/ui/chevron-left.svg"/></button><view><text class="title">{{title}}</text></view></view><view class="page-actions"><slot name="action"/></view></view>
      <view class="page-content"><slot/></view>
    </view></view>
    <view class="mobile-nav" role="navigation" aria-label="底部导航"><button v-for="item in mobileMenu" :key="item.id" class="navitem" :class="{on:mobileActive===item.id,'nav-create':item.id==='entry'}" :aria-current="mobileActive===item.id?'page':undefined" :aria-label="item.id==='entry'?'快速记账':item.label" @click="go(item.id)"><view class="nav-icon"><AppIcon :src="'/static/ui/'+item.icon+'.svg'"/></view><text>{{item.label}}</text></button></view>
  </view>
</template>
