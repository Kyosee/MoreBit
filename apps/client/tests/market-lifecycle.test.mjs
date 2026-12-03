import test from 'node:test'
import assert from 'node:assert/strict'

test('自动行情节流、前后台取消、切换账本、人工修正和部分失败', async t => {
  const storage = new Map()
  globalThis.window = {}
  globalThis.uni = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: key => storage.delete(key) }
  const store = await import('../src/domain/store.ts')
  await store.storageReady
  const market = await import('../src/domain/market-refresh.ts')
  const settle = () => new Promise(resolve => setImmediate(resolve))
  const binding = { kind: 'money', code: '000693', name: '现金基金', auto: true }
  const holding = { id: 'h1', type: 'wealth', name: '备用金', institution: '基金', principal: 1000000, rate: 0, rateUnknown: true, start: '2026-12-01', end: '', basis: 0, certificate: '存单', renew: 0, reminder: null, include: false, method: 'reference', face: 0, units: 0, price: 0, previous: null, priceDate: '2026-12-03', receipts: [], quote: binding }
  store.today.value = '2026-12-03'
  store.edit(data => { data.holdings = [structuredClone(holding)] })
  let calls = 0, rate = '1.2', release, blocked, fail = false
  const originalFetch = globalThis.fetch
  globalThis.fetch = async url => {
    calls++
    if (blocked) await blocked
    if (fail) return new Response('{}', { status: 503 })
    const data = url.includes('DetailInformation') ? { Success: true, Datas: { FCODE: '000693', FTYPE: '货币型' } }
      : { Success: true, Datas: [{ FCODE: '000693', SHORTNAME: '现金基金', PDATE: '2026-12-02', NAV: '0.3', ACCNAV: rate }] }
    return new Response(JSON.stringify(data))
  }
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-03T02:00:00Z') })
  t.after(() => { market.suspendMarketQuotes(); store.suspendSync(); store.flushLocalMirror(); t.mock.timers.reset(); globalThis.fetch = originalFetch })

  await market.refreshMarketQuotes(); assert.equal(calls, 2); assert.equal(store.ledger.value.holdings[0].rate, 1.2)
  await market.refreshMarketQuotes(); assert.equal(calls, 2, '五分钟内不重复请求')
  market.resumeMarketQuotes(); t.mock.timers.tick(300000); await settle(); await market.refreshMarketQuotes()
  assert.equal(calls, 4)
  market.suspendMarketQuotes(); t.mock.timers.tick(300000); await settle(); assert.equal(calls, 4)

  rate = '2'; blocked = new Promise(resolve => { release = resolve })
  const request = market.refreshMarketQuotes(true); await settle()
  store.edit(data => { data.holdings[0].rate = 3 })
  release(); blocked = undefined; await request
  assert.equal(store.ledger.value.holdings[0].rate, 3, '手工修改不被请求覆盖')

  blocked = new Promise(resolve => { release = resolve })
  const background = market.refreshMarketQuotes(true); await settle(); market.suspendMarketQuotes()
  release(); blocked = undefined; await background
  assert.equal(store.ledger.value.holdings[0].rate, 3)

  blocked = new Promise(resolve => { release = resolve })
  const switching = market.refreshMarketQuotes(true); await settle()
  store.activeProfileId.value = 'another'; store.activeProfileId.value = 'default'
  release(); blocked = undefined; await switching
  assert.equal(store.ledger.value.holdings[0].rate, 3, '即使切换后返回原账本，旧请求也丢弃')

  fail = true; await market.refreshMarketQuotes(true)
  assert.equal(store.ledger.value.holdings[0].rate, 3); assert.ok(market.marketErrors.value.h1)
  assert.equal(market.marketRefreshing.value, false)
  fail = false; await market.refreshMarketQuotes(true)
  assert.equal(store.ledger.value.holdings[0].rate, 2); assert.equal(market.marketErrors.value.h1, '')
})
