// Whether the user asked the system for reduced motion. Animated sprites then show their first frame and
// battles resolve without the step-by-step replay.
export const reducedMotion: boolean = (() => {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
})()
