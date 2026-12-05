<script setup lang="ts">
import { getCurrentInstance, nextTick, onMounted, onUnmounted, watch } from 'vue'
import { appearance } from '../domain/appearance'
import { currentLocale, t } from '../domain/i18n'
const props = defineProps<{ points: { date: string; value: number | null }[]; selected: number; label: string; color?: string }>()
const instance = getCurrentInstance(), canvasId = 'trend-' + instance?.uid
let width = 300, observer: ResizeObserver | undefined
function draw() {
  const ctx = uni.createCanvasContext(canvasId, instance?.proxy)
  const values = props.points.flatMap(p => p.value === null ? [] : [p.value / 100])
  const dark = appearance.value === 'dark', muted = dark ? '#9daec2' : '#78889c', line = dark ? '#38465a' : '#e3e9f0'
  const left = 58, right = width - 12, top = 14, bottom = 162
  ctx.clearRect(0, 0, width, 198)
  if (!values.length) { ctx.setFillStyle(muted); ctx.setFontSize(13); ctx.fillText(t('记录后从当天开始显示'), 16, 85); ctx.draw(); return }
  const min = Math.min(...values), max = Math.max(...values), pad = Math.max((max - min) * .15, 1), low = min - pad, high = max + pad
  // Chinese groups large amounts by 万 (10,000); English by thousands.
  const unit = currentLocale() === 'en' ? { size: 1000, name: 'k' } : { size: 10000, name: '万' }
  const axis=(value:number)=>Math.abs(value)>=unit.size&&high-low>=unit.size/10?(value/unit.size).toFixed(high-low<unit.size?2:1)+unit.name:value.toFixed(high-low<2?2:Math.abs(value)<100?1:0)
  const x = (i: number) => left + (right - left) * i / Math.max(1, props.points.length - 1)
  const y = (value: number) => bottom - (value / 100 - low) / (high - low) * (bottom - top)
  ctx.setFontSize(10)
  for (let i = 0; i < 3; i++) {
    const yy = top + (bottom - top) * i / 2, value = high - (high - low) * i / 2
    ctx.setStrokeStyle(line); ctx.setLineWidth(1); ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(right, yy); ctx.stroke()
    ctx.setFillStyle(muted); ctx.setTextAlign('right'); ctx.fillText(axis(value), left - 8, yy + 4)
  }
  let previous = false
  ctx.setStrokeStyle(props.color || '#44699b'); ctx.setLineWidth(2); ctx.beginPath()
  props.points.forEach((p, i) => { if (p.value === null) { previous = false; return }; if (previous) ctx.lineTo(x(i), y(p.value)); else ctx.moveTo(x(i), y(p.value)); previous = true })
  ctx.stroke()
  props.points.forEach((p, i) => { if (p.value === null) return; ctx.beginPath(); ctx.setFillStyle(props.color || '#44699b'); ctx.arc(x(i), y(p.value), i === props.selected ? 4 : 2, 0, Math.PI * 2); ctx.fill() })
  if (props.points[props.selected]) { ctx.setStrokeStyle(muted); ctx.setLineWidth(.5); ctx.beginPath(); ctx.moveTo(x(props.selected), top); ctx.lineTo(x(props.selected), bottom); ctx.stroke() }
  for (const [index, align] of [[0, 'left'], [Math.floor((props.points.length - 1) / 2), 'center'], [props.points.length - 1, 'right']] as const) {
    ctx.setFillStyle(muted); ctx.setTextAlign(align); ctx.fillText(props.points[index]?.date.slice(5) || '', x(index), 188)
  }
  ctx.draw()
}
async function measure() {
  await nextTick()
  uni.createSelectorQuery().in(instance?.proxy).select('.trend-canvas').boundingClientRect((rect: any) => { if (rect?.width) { width = rect.width; draw() } }).exec()
}
onMounted(() => {
  void measure(); uni.onWindowResize(measure)
  // #ifdef H5
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(entries => { if (Math.abs(entries[0].contentRect.width - width) > 1) void measure() })
    observer.observe(instance?.proxy?.$el as HTMLElement)
  }
  // #endif
})
watch(() => [props.points, props.selected, appearance.value], measure)
onUnmounted(() => { observer?.disconnect(); uni.offWindowResize(measure) })
</script>
<template><view class="trend-wrap" role="img" :aria-label="label"><canvas class="trend-canvas" :canvas-id="canvasId" :id="canvasId"/></view></template>
<style>.trend-wrap{min-width:0;width:100%}.trend-canvas{width:100%;height:198px}</style>
