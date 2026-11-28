<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, onUnmounted, ref, watch } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'

const props = withDefaults(defineProps<{
  outfit?: { head: string; neck: string }
  still?: boolean
}>(), { still: false })

const instance = getCurrentInstance()
const active = ref(true)
const inView = ref(true)
const systemStill = ref(false)
const reduced = computed(() => props.still || systemStill.value)
const lookingX = ref(0)
const lookingY = ref(0)
const breath = ref(0)
const tailAngle = ref(0)
const response = ref(0)
const eyesClosed = ref(false)
const assetError = ref(false)
const announcement = ref('棉花正安静地陪着你，可以轻轻抚摸它。')
const resting = computed(() => reduced.value || !active.value || !inView.value)
let targetX = 0
let targetY = 0
let holding = false
let moved = 0
let lastX = 0
let lastY = 0
let lastContactAt = 0
let lastStrokeAt = 0
let lastTickAt = 0
let phase = 0
let blinkUntil = 0
let nextBlinkAt = 0
let timer: ReturnType<typeof setTimeout> | undefined
let rect = { left: 0, top: 0, width: 300, height: 300 }
let media: MediaQueryList | undefined
let observer: IntersectionObserver | undefined

const headStyle = computed(() => ({
  transform: `translate3d(${lookingX.value * 6}px,${lookingY.value * 4 - breath.value * 2}px,0) rotateX(${-lookingY.value * 8}deg) rotateY(${lookingX.value * 11}deg) rotateZ(${lookingX.value * 2 + response.value * 2}deg)`,
}))
const bodyStyle = computed(() => ({
  transform: `translateY(${-breath.value * 1.5}px) scale(${1 + breath.value * 0.009},${1 + breath.value * 0.014})`,
}))
const tailStyle = computed(() => ({
  transform: `rotate(${tailAngle.value}deg)`,
}))
const state = computed(() => resting.value ? 'resting' : response.value > 0.12 ? 'petted' : 'watching')
const headPath = computed(() => `/static/portrait/head-${eyesClosed.value ? 'blink' : 'open'}.png`)

function measure() {
  if (!instance?.proxy) return
  uni.createSelectorQuery().in(instance.proxy).select('.live-portrait')
    .boundingClientRect(result => {
      if (!result || Array.isArray(result) || !result.width || !result.height) return
      rect = { left: result.left ?? 0, top: result.top ?? 0, width: result.width, height: result.height }
    }).exec()
}

function coordinates(event: unknown) {
  const source = event as {
    clientX?: number
    clientY?: number
    touches?: ArrayLike<{ clientX?: number; clientY?: number; pageX?: number; pageY?: number }>
    detail?: unknown
  }
  const touch = source.touches?.[0]
  const detail = typeof source.detail === 'object' && source.detail !== null
    ? source.detail as { x?: number; y?: number }
    : undefined
  return {
    x: touch?.clientX ?? touch?.pageX ?? source.clientX ?? detail?.x ?? rect.left + rect.width / 2,
    y: touch?.clientY ?? touch?.pageY ?? source.clientY ?? detail?.y ?? rect.top + rect.height / 2,
  }
}

function follow(event: unknown) {
  if (resting.value) return
  const point = coordinates(event)
  targetX = Math.max(-1, Math.min(1, (point.x - rect.left) / rect.width * 2 - 1))
  targetY = Math.max(-1, Math.min(1, (point.y - rect.top) / rect.height * 2 - 1))
  if (holding) {
    const now = Date.now()
    const distance = Math.hypot(point.x - lastX, point.y - lastY)
    moved += distance
    if (distance > 2 && now - lastStrokeAt > 75) {
      const speed = distance / Math.max(16, now - lastContactAt)
      respond(Math.min(1, 0.2 + speed * 0.24))
      lastStrokeAt = now
    }
    lastX = point.x
    lastY = point.y
    lastContactAt = now
  }
}

function begin(event: unknown) {
  measure()
  const point = coordinates(event)
  holding = true
  moved = 0
  lastX = point.x
  lastY = point.y
  lastContactAt = Date.now()
  follow(event)
}

function finish() {
  if (holding && moved < 12) respond(0.35)
  holding = false
}

function release() {
  holding = false
  targetX = 0
  targetY = 0
}

function respond(strength: number) {
  announcement.value = strength > 0.7 ? '棉花抬起头，尾巴轻快地摇起来。' : '棉花舒服地眯起眼，轻轻摇着尾巴。'
  if (resting.value) return
  response.value = Math.min(1, Math.max(response.value, strength) + 0.08)
  blinkUntil = Date.now() + (strength > 0.7 ? 100 : 280)
  eyesClosed.value = true
}

function keyboard(event: { key?: string; preventDefault?: () => void }) {
  if (event.key !== ' ' && event.key !== 'Enter') return
  event.preventDefault?.()
  respond(0.35)
}

function tick() {
  if (resting.value) return
  const now = Date.now()
  const elapsed = Math.min(60, now - lastTickAt || 34)
  lastTickAt = now
  const easing = 1 - Math.exp(-elapsed / 115)
  lookingX.value += (targetX - lookingX.value) * easing
  lookingY.value += (targetY - lookingY.value) * easing
  response.value *= Math.exp(-elapsed / 850)
  phase += elapsed / 1000
  breath.value = Math.sin(phase * 1.65)
  tailAngle.value = Math.sin(phase * (2.3 + response.value * 10)) * (3 + response.value * 20)
  if (now >= nextBlinkAt && now >= blinkUntil) {
    blinkUntil = now + 145
    nextBlinkAt = now + 3000 + Math.random() * 2600
  }
  eyesClosed.value = now < blinkUntil
  timer = setTimeout(tick, 34)
}

function synchronize() {
  clearTimeout(timer)
  if (resting.value) {
    release()
    lookingX.value = 0
    lookingY.value = 0
    breath.value = 0
    tailAngle.value = 0
    response.value = 0
    eyesClosed.value = false
    return
  }
  lastTickAt = Date.now()
  nextBlinkAt = lastTickAt + 2200
  measure()
  tick()
}

function show() { active.value = true }
function hide() { active.value = false; release() }
function motionChanged() { systemStill.value = media?.matches ?? false }
function visibilityChanged() { active.value = !document.hidden }

watch(resting, synchronize)
onShow(show)
onHide(hide)
onMounted(() => {
  synchronize()
  // #ifdef H5
  media = window.matchMedia('(prefers-reduced-motion: reduce)')
  motionChanged()
  media.addEventListener('change', motionChanged)
  document.addEventListener('visibilitychange', visibilityChanged)
  window.addEventListener('blur', release)
  window.addEventListener('mouseup', finish)
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(entries => {
      inView.value = entries[0]?.isIntersecting ?? true
    })
    const element = instance?.proxy?.$el
    if (element instanceof Element) observer.observe(element)
  }
  // #endif
})
onUnmounted(() => {
  clearTimeout(timer)
  holding = false
  // #ifdef H5
  media?.removeEventListener('change', motionChanged)
  observer?.disconnect()
  document.removeEventListener('visibilitychange', visibilityChanged)
  window.removeEventListener('blur', release)
  window.removeEventListener('mouseup', finish)
  // #endif
})
</script>

<template>
  <view
    class="live-portrait"
    :data-state="state"
    :data-look-x="lookingX.toFixed(2)"
    :data-look-y="lookingY.toFixed(2)"
    :data-response="response.toFixed(2)"
    role="button"
    tabindex="0"
    aria-label="轻轻抚摸萨摩耶棉花"
    @mouseenter="measure"
    @mousemove="follow"
    @mousedown="begin"
    @mouseup="finish"
    @mouseleave="release"
    @touchstart="begin"
    @touchmove.stop.prevent="follow"
    @touchend="finish"
    @touchcancel="release"
    @keydown="keyboard"
  >
    <image v-if="assetError" class="portrait-fallback" src="/static/art/samoyed.png" mode="aspectFit"/>
    <view v-else class="portrait-rig">
      <view class="portrait-shadow"/>
      <image class="portrait-tail" src="/static/portrait/tail.png" :style="tailStyle" mode="aspectFit" @error="assetError=true"/>
      <image class="portrait-body" src="/static/portrait/body.png" :style="bodyStyle" mode="aspectFit" @error="assetError=true"/>
      <view class="portrait-head-rig" :style="headStyle">
        <image v-if="outfit?.neck" class="portrait-worn" :src="'/static/portrait/worn-'+outfit.neck+'.png'" mode="aspectFit"/>
        <image v-if="outfit?.head==='beret'" class="portrait-worn" src="/static/portrait/worn-beret-back.png" mode="aspectFit"/>
        <image class="portrait-head" :src="headPath" mode="aspectFit" @error="assetError=true"/>
        <image v-if="outfit?.head" class="portrait-worn" :src="'/static/portrait/worn-'+outfit.head+'.png'" mode="aspectFit"/>
        <image v-if="outfit?.head" class="portrait-worn" :src="'/static/portrait/foreground-'+outfit.head+'.png'" mode="aspectFit"/>
      </view>
    </view>
    <text class="portrait-announcement" aria-live="polite">{{ announcement }}</text>
  </view>
</template>

<style scoped>
.live-portrait{position:relative;width:100%;height:100%;min-height:360rpx;overflow:hidden;perspective:700px;touch-action:none;outline:none;cursor:grab;-webkit-user-select:none;user-select:none}
.live-portrait:active{cursor:grabbing}.live-portrait:focus-visible{outline:2px solid #8f9c73;outline-offset:4px;border-radius:24px}
.portrait-rig{position:absolute;left:9.1%;top:0;width:81.8%;height:100%;pointer-events:none}
.portrait-body,.portrait-tail,.portrait-head,.portrait-worn,.portrait-fallback{display:block;position:absolute;pointer-events:none;image-rendering:pixelated}
.portrait-body{inset:0;width:100%;height:100%;transform-origin:38% 95%}
.portrait-tail{inset:0;width:100%;height:100%;transform-origin:70% 89%}
.portrait-head-rig{position:absolute;inset:0;width:100%;height:100%;transform-origin:32% 51%;transform-style:preserve-3d;pointer-events:none}
.portrait-head,.portrait-worn{inset:0;width:100%;height:100%}
.portrait-shadow{position:absolute;left:8%;top:92%;width:64%;height:5%;border-radius:50%;background:#6c56311a;filter:blur(5px)}
.portrait-fallback{inset:0;width:100%;height:100%}
.portrait-announcement{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
@media(prefers-reduced-motion:reduce){.portrait-body,.portrait-tail,.portrait-head-rig{transform:none!important}}
</style>
