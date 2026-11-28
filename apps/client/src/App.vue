<script setup lang="ts">
import { onLaunch, onShow } from '@dcloudio/uni-app'
import { today, scheduleSync } from './domain/store'
import { localDay } from './domain/finance'
import { go,back } from './domain/navigation'
onLaunch(()=>{
  // #ifdef H5
  window.addEventListener('keydown',event=>{
    const element=event.target as HTMLElement|null
    if(event.repeat||event.isComposing||event.altKey||event.metaKey||event.ctrlKey||element?.closest('input,textarea,select,[contenteditable=true]'))return
    if((event.key==='Enter'||event.key===' ')&&element?.matches('uni-button[role=button]:not([disabled])')){
      event.preventDefault();element.click();return
    }
    if(event.key.toLowerCase()==='n'){event.preventDefault();go('entry')}
    if(event.key==='Escape'&&getCurrentPages().length>1){event.preventDefault();back()}
  })
  // #endif
  uni.onNetworkStatusChange(result=>{if(result.isConnected)scheduleSync()})
})
onShow(() => { today.value = localDay(); scheduleSync() })
</script>
<style>
@import './theme.css';
</style>
