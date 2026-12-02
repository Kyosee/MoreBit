import test from 'node:test'
import assert from 'node:assert/strict'
import { toRaw } from 'vue'
import { emptyLedger } from '../src/domain/finance.ts'

const settle = () => new Promise(resolve => setImmediate(resolve))
const mirrorKey = 'morebit.ledger.v1'
const entry = (id, date, cents = 1000) => ({ id, date, cents, flow: 'expense', category: '午餐', note: '' })

test('edit() 只为改动的记录生成待同步变更，并延后写入本机镜像', async t => {
  const storage = new Map()
  globalThis.uni = {
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key),
    // Present in mini-program and app runtimes; selects the sharded storage driver.
    getStorageInfoSync: () => ({ currentSize: 1, limitSize: 10240 }),
  }
  const store = await import('../src/domain/store.ts')
  await settle()
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-11-28T02:00:00Z') })
  store.today.value = '2026-11-28'

  const seed = emptyLedger()
  seed.entries.push(entry('e1', '2026-11-01'), entry('e2', '2026-11-02'), entry('e3', '2026-11-03'))
  store.replaceLedger(seed)
  await settle()
  // Treat the seed as already synced so later pending rows come from the edits alone.
  Object.assign(store.device, { pending: {}, versions: { 'entries/e1': 1, 'entries/e2': 1, 'entries/e3': 1 } })
  storage.delete(mirrorKey)

  store.edit(data => { data.entries.push(entry('new', '2026-11-28', 2500)) })
  const firstKeys = Object.keys(store.device.pending).sort()
  assert.deepEqual(firstKeys, ['entries/new'])
  assert.equal(store.device.ledger.game, undefined)

  const pendingBefore = toRaw(store.device.pending)
  store.edit(data => { data.entries.find(row => row.id === 'e1').cents = 1200 })
  assert.equal('entries/e1' in pendingBefore, false, 'the previously installed pending map is not mutated')
  assert.equal(store.device.pending['entries/e1'].value.cents, 1200)
  assert.equal(store.device.pending['entries/e1'].base, 1)
  assert.ok(store.device.pending['entries/new'], 'earlier pending changes are kept')
  assert.equal(store.device.pending['entries/e2'], undefined)
  assert.equal(store.device.pending['entries/e3'], undefined)

  // The driver received the rows; the uni mirror waits for the debounce or an explicit flush.
  await settle()
  assert.ok(String(storage.get('mb.r.entries.2026')).includes('"entries/new"'))
  assert.match(String(storage.get('mb.meta')), /entries\/e1/)
  assert.equal(storage.get(mirrorKey), undefined)
  store.flushLocalMirror()
  assert.equal(JSON.parse(storage.get(mirrorKey)).migratedTo, 'sharded')

  storage.delete(mirrorKey)
  store.edit(data => { data.zeroDays.push('2026-11-27') })
  t.mock.timers.tick(799)
  assert.equal(storage.get(mirrorKey), undefined)
  t.mock.timers.tick(1)
  assert.equal(JSON.parse(storage.get(mirrorKey)).migratedTo, 'sharded')

  // Continuous edits still write the mirror within the maximum wait.
  storage.delete(mirrorKey)
  let edits = 0
  for (let i = 0; i < 8 && storage.get(mirrorKey) === undefined; i++) {
    store.edit(data => { data.entries.push(entry('burst' + i, '2026-11-20')) })
    t.mock.timers.tick(700)
    edits++
  }
  assert.ok(storage.get(mirrorKey), 'mirror written despite edits every 700 ms')
  assert.ok(edits <= 5, 'within about 3 seconds of the first queued edit')
  store.flushLocalMirror()
})

test('没有存储驱动时 edit() 仍同步写入完整本机账本', async () => {
  const storage = new Map()
  globalThis.uni = {
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key),
  }
  const store = await import('../src/domain/store.ts?no-driver')
  store.today.value = '2026-11-28'
  store.edit(data => { data.entries.push(entry('only', '2026-11-28')) })
  const saved = JSON.parse(storage.get(mirrorKey))
  assert.deepEqual(saved.ledger.entries.map(row => row.id), ['only'])
  assert.ok(saved.pending['entries/only'])
  assert.equal(saved.ledger.game, undefined, 'financial edits only affect ledger data')
  store.flushLocalMirror()
  assert.equal(JSON.parse(storage.get(mirrorKey)).ledger.entries.length, 1)
})

test('分片保存中断后以完整备用账本重启恢复，含删除与后续新增', async () => {
  const data = new Map()
  let rejectWrites = false
  globalThis.uni = {
    getStorageSync: key => data.get(key), removeStorageSync: key => data.delete(key),
    setStorageSync: (key, value) => {
      if (rejectWrites && key.startsWith('mb.')) throw new Error('分片暂时只读')
      data.set(key, value)
    },
    getStorageInfoSync: () => ({ currentSize: 12, limitSize: 10240 }),
  }
  const store = await import('../src/domain/store.ts?write-failure')
  await store.storageReady
  store.edit(l => l.entries.push(entry('old', '2026-11-21')))
  await settle()
  rejectWrites = true
  store.edit(l => { l.entries = [entry('replacement', '2026-11-22')] })
  await settle()
  store.flushLocalMirror()
  assert.match(store.storageMessage.value, /备用副本/)
  assert.equal(JSON.parse(data.get(mirrorKey)).restorePrimary, true)
  rejectWrites = false
  const reopened = await import('../src/domain/store.ts?recover-after-restart')
  await reopened.storageReady
  assert.deepEqual(reopened.ledger.value.entries.map(r => r.id), ['replacement'])
  assert.equal(JSON.parse(data.get(mirrorKey)).migratedTo, 'sharded')
  reopened.edit(l => l.entries.push(entry('next', '2026-11-23')))
  const other = await reopened.createLedgerProfile('另一账本')
  await reopened.switchLedgerProfile('default')
  assert.deepEqual(reopened.ledger.value.entries.map(r => r.id).sort(), ['next', 'replacement'])
  await reopened.deleteLedgerProfile(other.id)
})
