<script setup lang="ts">
import { onHide, onLaunch, onShow } from '@dcloudio/uni-app'
import { today, scheduleSync, resumeSync, suspendSync } from './domain/store'
import { localDay } from './domain/finance'
import { go,back } from './domain/navigation'
import { initializeAppearance } from './domain/appearance'
// #ifdef H5
import { prepareNavigation } from './domain/navigation'
// #endif
onLaunch(()=>{
  initializeAppearance()
  // #ifdef H5
  prepareNavigation(getApp().$router)
  // Chromium's connection API may report no effective-type change when a link comes back.
  window.addEventListener('online',()=>scheduleSync(1000))
  window.addEventListener('keydown',event=>{
    const element=event.target as HTMLElement|null
    if(event.repeat||event.isComposing||event.altKey||event.metaKey||event.ctrlKey||element?.closest('input,textarea,select,[contenteditable=true]'))return
    if((event.key==='Enter'||event.key===' ')&&element?.matches('uni-button[role=button]:not([disabled])')){
      event.preventDefault();element.click();return
    }
    if(event.key.toLowerCase()==='n'){event.preventDefault();go('entry')}
    if(event.key==='/'){
      const search=document.querySelector<HTMLInputElement>('.search-ledger input,.category-search input')
      if(search){event.preventDefault();search.focus()}
    }
    if(event.key==='Escape'&&getCurrentPages().length>1){event.preventDefault();back()}
  })
  // #endif
  uni.onNetworkStatusChange(result=>{if(result.isConnected)scheduleSync(1000)})
})
onShow(() => { today.value = localDay(); resumeSync() })
onHide(suspendSync)
</script>
<style>
@import './appearance.css';
@import './theme.css';
</style>
