import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyLedger } from '../src/domain/finance.ts'
import { emptyDav, parseDav } from '../src/domain/webdav.ts'

test('同步生命周期：延迟合并、前后台、网络恢复、缺少密码重试与连接期间记账', async t => {
  const storage = new Map()
  globalThis.window = {}
  globalThis.uni = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: key => storage.delete(key) }
  let document = null, tag = 0, status = 200, requests = [], gate, release
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_url, options) => {
    requests.push(options.method)
    if (gate) { const hold = gate; gate = undefined; await hold }
    if (status !== 200) return new Response('', { status })
    if (options.method === 'GET') return new Response(document ? JSON.stringify(document) : '', { status: document ? 200 : 404, headers: document ? { ETag: '"' + tag + '"' } : {} })
    if (document ? options.headers['If-Match'] !== '"' + tag + '"' : options.headers['If-None-Match'] !== '*') return new Response('', { status: 412 })
    document = parseDav(options.body); tag++
    return new Response('', { status: 201 })
  }
  const store = await import('../src/domain/store.ts')
  t.after(() => { store.suspendSync(); t.mock.timers.reset(); globalThis.fetch = originalFetch })
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1800000000000 })
  const settle = () => new Promise(resolve => setImmediate(resolve))
  const connection = { provider: 'webdav', server: 'https://dav.example.test/book/', account: 'test', enabled: true, remember: false }
  Object.assign(store.device, { ledger: emptyLedger(), pending: {}, versions: {}, conflicts: {}, cursor: 0, lastSync: 0, connection })

  // A missing password must not leave an already-rejected inFlight promise stuck forever.
  await assert.rejects(store.sync(), /授权密码/)
  await assert.rejects(store.sync(), /授权密码/)
  assert.equal(store.busy.value, false)
  await store.connect(connection.server, connection.account, 'test-only', false)
  assert.equal(store.syncFailed.value, false)
  const edit = (id, cents = 1000) => store.edit(data => data.entries.push({ id, date: '2026-11-28', cents, flow: 'expense', category: '午餐', note: '' }))
  requests = []; edit('a'); t.mock.timers.tick(2000); await settle()
  assert.equal(requests.length, 0)
  edit('b'); t.mock.timers.tick(2999); await settle(); assert.equal(requests.length, 0)
  t.mock.timers.tick(1); await settle(); await store.sync()
  assert.equal(Object.keys(store.device.pending).length, 0)
  assert.equal(document.records.filter(row => row.key.startsWith('entries/')).length, 2)
  assert.equal(requests.filter(method => method === 'PUT').length, 1)

  requests = []; store.resumeSync(); t.mock.timers.tick(300000); await settle(); await store.sync()
  assert.ok(requests.includes('GET'))
  store.suspendSync(); requests = []; t.mock.timers.tick(300000); await settle()
  assert.equal(requests.length, 0)
  store.resumeSync(); t.mock.timers.tick(500); await settle(); await store.sync()
  assert.ok(requests.includes('GET'))
  requests = []; store.scheduleSync(1000); t.mock.timers.tick(999); await settle(); assert.equal(requests.length, 0)
  t.mock.timers.tick(1); await settle(); await store.sync(); assert.ok(requests.includes('GET'))

  status = 401; edit('offline')
  await assert.rejects(store.sync(), /授权密码/)
  assert.equal(store.device.ledger.entries.some(row => row.id === 'offline'), true)
  assert.ok(store.device.pending['entries/offline'])
  requests = []; t.mock.timers.tick(60000); await settle(); assert.equal(requests.length, 0)
  status = 200; await store.sync(); assert.equal(store.device.pending['entries/offline'], undefined)

  gate = new Promise(resolve => { release = resolve })
  const connecting = store.connect(connection.server, connection.account, 'test-only', false)
  await settle(); edit('during-connect'); release(); await connecting
  assert.equal(store.device.ledger.entries.some(row => row.id === 'during-connect'), true)
  assert.equal(document.records.some(row => row.key === 'entries/during-connect'), true)

  edit('while-disconnecting'); gate = new Promise(resolve => { release = resolve })
  const inFlight = store.sync(); await settle(); await store.disconnect()
  const before = JSON.stringify(store.device); release(); await inFlight
  assert.equal(JSON.stringify(store.device), before)
  assert.equal(store.device.connection.enabled, false)
  assert.equal(store.device.ledger.entries.some(row => row.id === 'while-disconnecting'), true)
  assert.equal(JSON.stringify(document || emptyDav()).includes('test-only'), false)
})
