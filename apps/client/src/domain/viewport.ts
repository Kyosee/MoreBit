import { ref } from 'vue'

export interface Viewport {
  width: number
  height: number
}

function measure(): Viewport {
  try {
    if (typeof window !== 'undefined' && window.innerWidth > 0) return { width: window.innerWidth, height: window.innerHeight }
    const info = uni.getWindowInfo()
    return { width: info.windowWidth, height: info.windowHeight }
  } catch {
    return { width: 390, height: 844 }
  }
}

/** The window size in px, kept current on resize and rotation, for layers that are sized in script (sprites). */
export const viewport = ref<Viewport>(measure())

function update() {
  const next = measure()
  if (next.width !== viewport.value.width || next.height !== viewport.value.height) viewport.value = next
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('resize', update, { passive: true })
} else {
  try { uni.onWindowResize(update) } catch { /* no resize events on this platform */ }
}
