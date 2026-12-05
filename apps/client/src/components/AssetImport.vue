<script setup lang="ts">
import { t } from '../domain/i18n'
import { computed, onUnmounted, ref } from 'vue'
import { parseAssetText, ocrRows, type AssetDraft } from '../domain/asset-import'
import { recognizeAssetImage } from '../domain/asset-ocr'
import { today } from '../domain/store'
const emit=defineEmits<{draft:[draft:AssetDraft]}>()
const text=ref(''), status=ref(''), error=ref(''), busy=ref(false), textOpen=ref(false), imageUrls=ref<string[]>([])
const canImage=computed(()=>typeof window!=='undefined'&&typeof Worker==='function'&&typeof OffscreenCanvas==='function')
let abort:AbortController|undefined
let operation=0
function cancel(){operation++;abort?.abort();busy.value=false;status.value=t('已取消，已识别文字和填写内容仍保留')}
function releaseImage(){imageUrls.value.forEach(url=>URL.revokeObjectURL(url));imageUrls.value=[]}
onUnmounted(()=>{cancel();releaseImage()})
function applyText(){error.value='';emit('draft',parseAssetText(text.value,today.value))}
function previewImage(url:string){uni.previewImage({urls:imageUrls.value,current:url})}
const imageTypes=['image/png','image/jpeg','image/webp']
function sniffImage(b:Uint8Array){
  if(b[0]===0x89&&b[1]===0x50&&b[2]===0x4e&&b[3]===0x47)return 'image/png'
  if(b[0]===0xff&&b[1]===0xd8&&b[2]===0xff)return 'image/jpeg'
  if(String.fromCharCode(...b.subarray(0,4))==='RIFF'&&String.fromCharCode(...b.subarray(8,12))==='WEBP')return 'image/webp'
  return ''
}
// Android picker files are backed by a content URI that can stop being readable later, so keep
// our own copy at selection time. Some pickers also report an empty type; check the bytes instead.
async function readImage(file:File):Promise<Blob>{
  let buffer:ArrayBuffer
  try{buffer=await file.arrayBuffer()}catch{throw Error(t('无法读取所选图片，请重新选择'))}
  const type=imageTypes.includes(file.type)?file.type:sniffImage(new Uint8Array(buffer,0,Math.min(12,buffer.byteLength)))
  if(!type)throw Error(t('请选择 PNG、JPEG 或 WebP 图片'))
  return new Blob([buffer],{type})
}
async function chooseImage(){
  // #ifdef H5
  const input=document.createElement('input');input.type='file';input.accept=imageTypes.join(',');input.multiple=true
  input.onchange=async()=>{
    const files=Array.from(input.files??[]);if(!files.length)return
    if(files.length+imageUrls.value.length>4){error.value=t('同一笔资产最多补充4张截图，请先清除旧图');return}
    if(files.some(file=>file.size>20*1024*1024)){error.value=t('每张截图请小于20MB，或裁切成单笔持仓');return}
    let images:Blob[]
    try{images=await Promise.all(files.map(readImage))}catch(problem){error.value=(problem as Error).message;return}
    const version=++operation;busy.value=true;error.value='';abort=new AbortController()
    try{
      for(let i=0;i<images.length;i++){
        const image=images[i];imageUrls.value.push(URL.createObjectURL(image))
        const lines=await recognizeAssetImage(image,message=>{if(version===operation)status.value=t('第 {0}/{length} 张 · {message}', { '0': (i+1), length: images.length, message: message })},abort.signal)
        if(version!==operation)return
        text.value=[text.value,ocrRows(lines).join('\n')].filter(Boolean).join('\n')
      }
      if(!text.value.trim())throw Error(t('没有识别到文字，可裁切清晰的单笔持仓详情后重试'))
      status.value=t('文字已识别，请核对草稿');applyText()
    }catch(problem){if(version===operation){status.value='';error.value=(problem as Error).message;textOpen.value=true}}
    finally{if(version===operation)busy.value=false}
  }
  input.click()
  // #endif
}
</script>
<template><view class="asset-import">
  <view class="line"><view class="grow"><text class="strong">{{t('截图自动填写')}}</text><text class="meta">{{t('同一笔持仓最多4张，识别后核对保存。原图不写入账本或同步。')}}</text></view><button v-if="!busy&&canImage" class="primary" @click="chooseImage">{{imageUrls.length?t('补充截图'):t('选择截图')}}</button><button v-if="busy" class="secondary" @click="cancel">{{t('取消识别')}}</button></view>
  <text v-if="!canImage" class="meta">{{t('当前平台可粘贴系统提取的图片文字，或直接手动填写。')}}</text>
  <text v-else class="meta import-help">{{t('首次使用下载轻量中文模型，之后可使用已缓存模型。支持银行与理财的单笔持仓详情。')}}</text>
  <text v-if="status" class="meta" role="status">{{status}}</text><text v-if="error" class="error" role="alert">{{error}}</text>
  <button class="text-btn" :aria-expanded="textOpen" @click="textOpen=!textOpen">{{textOpen?t('收起识别文字'):t('粘贴 / 修改识别文字')}}</button>
  <view v-if="textOpen" class="field"><textarea v-model="text" maxlength="20000" :placeholder="t('粘贴从截图提取的文字，或修改识别结果')"/><button class="secondary" :disabled="busy||!text.trim()" @click="applyText">{{t('整理成待核对草稿')}}</button></view>
  <view v-if="imageUrls.length" class="import-original"><text class="meta">{{t('点击原图放大核对')}}</text><image v-for="url in imageUrls" :key="url" :src="url" mode="widthFix" @click="previewImage(url)"/><button v-if="!busy" class="text-btn" @click="releaseImage();text='';status='';error=''">{{t('清除原图和识别文字')}}</button></view>
</view></template>
<style>.asset-import{padding:18px;background:var(--accent-soft);border:1px solid var(--border);border-radius:16px;margin-bottom:18px}.asset-import .strong,.asset-import>.meta,.asset-import .grow>.meta{display:block}.asset-import>.line{align-items:flex-start;flex-wrap:wrap}.import-help{margin-top:10px;font-size:12px}.asset-import textarea{width:100%;min-height:150px;background:var(--surface);padding:12px;border-radius:10px}.import-original{margin-top:12px}.import-original image{display:block;width:100%;max-width:320px;max-height:360px;object-fit:contain;margin-top:8px}.asset-import>.error{display:block;margin-top:8px}</style>
