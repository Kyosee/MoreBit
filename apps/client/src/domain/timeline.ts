/**
 * setTimeout with pause and resume, so a hit-stop can freeze every pending step of a battle replay and the
 * events of a sprite animation, then continue them where they stopped.
 */
export interface Timeline {
  later(fn: () => void, ms: number): void
  pause(): void
  resume(): void
  /** Drop every pending step without running it. */
  clear(): void
  /** Run every pending step now, in due order. */
  flush(): void
  readonly paused: boolean
}

export function createTimeline(now: () => number = Date.now): Timeline {
  type Entry = { fn: () => void; due: number; handle?: ReturnType<typeof setTimeout> }
  let entries: Entry[] = []
  let pausedAt = 0

  function arm(entry: Entry) {
    entry.handle = setTimeout(() => {
      entries = entries.filter(e => e !== entry)
      entry.fn()
    }, Math.max(0, entry.due - now()))
  }

  return {
    later(fn, ms) {
      // While paused the clock is stopped at pausedAt; resume() shifts every due time by the pause.
      const entry: Entry = { fn, due: (pausedAt || now()) + Math.max(0, ms) }
      entries.push(entry)
      if (!pausedAt) arm(entry)
    },
    pause() {
      if (pausedAt) return
      pausedAt = now() || 1
      entries.forEach(e => clearTimeout(e.handle))
    },
    resume() {
      if (!pausedAt) return
      const shift = now() - pausedAt
      pausedAt = 0
      entries.forEach(e => { e.due += shift; arm(e) })
    },
    clear() {
      entries.forEach(e => clearTimeout(e.handle))
      entries = []
    },
    flush() {
      const list = entries.sort((a, b) => a.due - b.due)
      entries = []
      list.forEach(e => clearTimeout(e.handle))
      list.forEach(e => e.fn())
    },
    get paused() {
      return Boolean(pausedAt)
    },
  }
}
