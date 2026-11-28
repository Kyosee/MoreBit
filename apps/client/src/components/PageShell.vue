<script setup lang="ts">
import { menu, go, back } from '../domain/navigation'
import { today } from '../domain/store'
defineProps<{ active: string; title: string; parent?: string }>()
</script>
<template>
  <view class="shell">
    <view class="sidebar">
      <view class="brand"><image src="/static/art/icon.png" mode="aspectFit"/><view>余点<text class="brand-sub">MoreBit</text></view></view>
      <view class="menus"><button v-for="item in menu" :key="item.id" class="navitem" :class="{on:active===item.id}" @click="go(item.id)"><image :src="'/static/ui/'+item.icon+'.svg'"/><text>{{item.label}}</text></button></view>
      <button class="navitem desktop-settings" :class="{on:active==='settings'}" @click="go('settings')"><image src="/static/ui/settings.svg"/><text>设置</text></button>
    </view>
    <view class="main"><view class="wrap">
      <view class="topline"><view class="mobile-brand"><image src="/static/art/icon.png"/>余点</view><text class="desktop-crumb">我的账本　/　{{title}}</text><view class="grow"/><text>{{today.replaceAll('-',' / ')}}</text><button class="icon-button" aria-label="设置" title="设置" @click="go('settings')"><image src="/static/ui/settings.svg"/></button></view>
      <view class="titlebar"><view class="line"><button v-if="parent" class="icon-button" aria-label="返回" @click="back(parent)">‹</button><text class="title">{{title}}</text></view><slot name="action"/></view>
      <slot/>
    </view></view>
    <view class="mobile-nav"><button v-for="item in menu" :key="item.id" class="navitem" :class="{on:active===item.id}" @click="go(item.id)"><image :src="'/static/ui/'+item.icon+'.svg'"/><text>{{item.label}}</text></button></view>
  </view>
</template>
