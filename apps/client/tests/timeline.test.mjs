import test from 'node:test'
import assert from 'node:assert/strict'
import { createTimeline } from '../src/domain/timeline.ts'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

test('steps run after their delay', async () => {
  const tl = createTimeline()
  const fired = []
  tl.later(() => fired.push('b'), 30)
  tl.later(() => fired.push('a'), 5)
  await sleep(60)
  assert.deepEqual(fired, ['a', 'b'])
})

test('a pause holds pending steps for as long as it lasts', async () => {
  const tl = createTimeline()
  const start = Date.now()
  let at = 0
  tl.later(() => { at = Date.now() - start }, 40)
  tl.pause()
  assert.equal(tl.paused, true)
  await sleep(80)
  assert.equal(at, 0, 'nothing runs while paused')
  tl.resume()
  await sleep(80)
  assert.ok(at >= 110, `ran after the delay plus the pause (${at} ms)`)
})

test('a step added during a pause starts counting at resume', async () => {
  const tl = createTimeline()
  tl.pause()
  await sleep(40)
  let ran = false
  tl.later(() => { ran = true }, 30)
  await sleep(40)
  assert.equal(ran, false)
  const resumed = Date.now()
  tl.resume()
  while (!ran) await sleep(2)
  assert.ok(Date.now() - resumed >= 25, 'counted from resume, not from when it was added')
})

test('flush runs pending steps at once in due order and clear drops them', async () => {
  const tl = createTimeline()
  const fired = []
  tl.later(() => fired.push('late'), 500)
  tl.later(() => fired.push('early'), 100)
  tl.flush()
  assert.deepEqual(fired, ['early', 'late'])
  tl.later(() => fired.push('dropped'), 5)
  tl.clear()
  await sleep(30)
  assert.deepEqual(fired, ['early', 'late'])
})
