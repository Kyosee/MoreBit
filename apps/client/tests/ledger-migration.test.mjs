import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyLedger } from '../src/domain/finance.ts'
import { exportLedgerJson, parseLedgerBackup } from '../src/domain/backup.ts'
import { flatten, applyRow, reconcileDav } from '../src/domain/ledger-sync.ts'
import { parseDav, mergeDav, exchangeDav } from '../src/domain/webdav.ts'

import { exchangeDavV2, v2IndexFile } from '../src/domain/webdav-v2.ts'

const entry = { id: 'lunch', date: '2026-11-28', cents: 2800, flow: 'expense', category: '午餐', note: '' }
const legacy = () => ({ ...emptyLedger(), entries: [entry], zeroDays: ['2026-11-27'], preferences: { mode: 'spread', gameEnabled: true, pet: 'cat', gift: 'plant', reduceMotion: true }, game: { profile: { rank: 4 } }, street: { block: 3 }, outfits: [{ id: 'cat', head: 'beret', neck: '' }], purchases: [{ id: 'beret', coins: [] }], rewardDays: ['2026-11-28'], haven: { residents: ['cat'], theme: 'sunlit_wood' } })
const retired = ['prefs/pet', 'prefs/gift', 'prefs/reduceMotion', 'outfits/cat', 'purchases/beret', 'rewards/2026-11-28', 'haven/residents']
function assertFinancial(data) {
  assert.deepEqual(data.entries, [entry])
  assert.deepEqual(data.zeroDays, ['2026-11-27'])
  assert.deepEqual(data.preferences, { mode: 'spread' })
  for (const field of ['outfits', 'purchases', 'rewardDays', 'haven', 'game', 'street']) assert.equal(field in data, false, field)
  assert.equal([...flatten(data).keys()].some(key => retired.includes(key)), false)
}

test('新账本和旧备份只导出财务数据，保留流水、零支出与预算偏好', () => {
  assert.deepEqual(emptyLedger().preferences, { mode: 'cash' })
  const raw = JSON.stringify({ format: 'morebit-backup', version: 1, ledger: legacy() })
  assertFinancial(parseLedgerBackup(raw))
  assertFinancial(JSON.parse(exportLedgerJson(legacy())).ledger)
  assertFinancial(parseLedgerBackup(exportLedgerJson(legacy())))
})

test('旧 WebDAV 中的已移除记录不阻断同步，也不会重新写入账本', async () => {
  const records = [...flatten(legacy())].filter(([key]) => !retired.includes(key)).map(([key, value], index) => ({ key, value, version: index + 1 }))
  const extra = retired.map((key, index) => ({ key, value: { obsolete: true }, version: records.length + index + 1 }))
  const raw = JSON.stringify({ format: 'morebit-webdav', version: 1, revision: records.length + extra.length, records: [...records, ...extra] })
  const parsed = parseDav(raw)
  assert.equal(parsed.records.some(row => retired.includes(row.key)), false)
  const restored = emptyLedger()
  parsed.records.forEach(row => applyRow(restored, row))
  assertFinancial(restored)
  const edited = { key: 'entries/lunch', value: { ...entry, cents: 3500 }, base: parsed.records.find(row => row.key === 'entries/lunch').version, opId: 'edit' }
  const merged = mergeDav(parsed, [edited])
  assert.equal(merged.document.records.find(row => row.key === edited.key).value.cents, 3500)
  assert.equal(merged.document.records.some(row => retired.includes(row.key)), false)
  const result = await exchangeDav(async () => ({ status: 200, body: raw, etag: '"old"' }), [], parsed.revision, { 'prefs/pet': extra[0].version })
  assert.equal(result.conflicts.length, 0)
  const damaged = structuredClone(parsed)
  damaged.records.find(row => row.key === 'entries/lunch').value.cents = -1
  assert.throws(() => parseDav(JSON.stringify(damaged)), /无效记录/)
})

test('升级已有本机账本时清除旧同步队列，保留财务待同步更改', async () => {
  const pendingEntry = { key: 'entries/lunch', value: entry, base: 0, opId: 'local' }
  const storage = new Map([['morebit.ledger.v1', JSON.stringify({ ledger: legacy(), versions: { 'prefs/pet': 1, 'game/profile': 1 }, pending: { 'entries/lunch': pendingEntry, 'prefs/gameEnabled': { key: 'prefs/gameEnabled', base: 0, value: true, opId: 'old' }, 'prefs/pet': { key: 'prefs/pet', value: 'cat', base: 1, opId: 'pet' } }, conflicts: { 'outfits/cat': { key: 'outfits/cat', value: null, version: 2 } }, cursor: 2, connection: null, lastSync: 0 })]])
  globalThis.uni = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value) }
  const store = await import('../src/domain/store.ts')
  assertFinancial(store.ledger.value)
  assert.deepEqual(Object.keys(store.device.pending), ['entries/lunch'])
  assert.deepEqual(store.device.versions, {})
  assert.deepEqual(store.device.conflicts, {})
  assert.deepEqual(JSON.parse(storage.get('morebit.ledger.v1.paused-game')), legacy().game)
  store.edit(data => { data.preferences.mode = 'spread' })
  assertFinancial(JSON.parse(storage.get('morebit.ledger.v1')).ledger)
})

test('财务记账在两种 WebDAV 协议中保留已有的预览存档', async () => {
  const paused = [{ key: 'game/profile', version: 1, value: { rank: 4 } }, { key: 'prefs/gameEnabled', version: 2, value: true }]
  const doc = { format: 'morebit-webdav', version: 1, revision: 2, records: paused }
  for (const v2 of [false, true]) {
    const core = v2 ? 'morebit-v2-core.json' : 'morebit-ledger-v1.json'
    const sidecar = 'morebit-v2-street.json'
    const files = new Map([[core, doc]])
    if (v2) files.set(v2IndexFile, { format: 'morebit-webdav-v2-index', version: 2, revision: 2, shards: {
      [core]: { revision: 2, keys: 2 }, [sidecar]: { revision: 1, keys: 1 },
    } })
    const request = async req => {
      const file = req.file || core
      assert.notEqual(file, sidecar)
      if (req.method === 'PUT') {
        files.set(file, JSON.parse(req.body))
        return { status: 201, etag: '"2"', body: '' }
      }
      return files.has(file) ? { status: 200, etag: '"1"', body: JSON.stringify(files.get(file)) } : { status: 404, etag: null, body: '' }
    }
    const change = { key: 'prefs/mode', value: 'spread', base: 0, opId: 'finance' }
    const result = await (v2 ? exchangeDavV2 : exchangeDav)(request, [change], 0)
    const local = { ledger: emptyLedger(), versions: {}, pending: {}, conflicts: {}, cursor: 0 }
    reconcileDav(local, result, [change])
    assert.deepEqual(local.ledger.preferences, { mode: 'spread' })
    assert.deepEqual(Object.keys(local.versions), [change.key])
    assert.deepEqual(files.get(core).records.filter(r => paused.some(p => p.key === r.key)), paused)
    if (v2) assert.deepEqual(files.get(v2IndexFile).shards[sidecar], { revision: 1, keys: 1 })
  }
})
