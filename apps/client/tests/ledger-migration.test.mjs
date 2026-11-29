import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyLedger } from '../src/domain/finance.ts'
import { exportLedgerJson, parseLedgerBackup } from '../src/domain/backup.ts'
import { flatten, applyRow } from '../src/domain/ledger-sync.ts'
import { parseDav, mergeDav, exchangeDav } from '../src/domain/webdav.ts'

const entry = { id: 'lunch', date: '2026-11-28', cents: 2800, flow: 'expense', category: '午餐', note: '' }
const legacy = () => ({ ...emptyLedger(), entries: [entry], zeroDays: ['2026-11-27'], preferences: { mode: 'spread', pet: 'cat', gift: 'plant', reduceMotion: true }, outfits: [{ id: 'cat', head: 'beret', neck: '' }], purchases: [{ id: 'beret', coins: [] }], rewardDays: ['2026-11-28'], haven: { residents: ['cat'], theme: 'sunlit_wood' } })
const retired = ['prefs/pet', 'prefs/gift', 'prefs/reduceMotion', 'outfits/cat', 'purchases/beret', 'rewards/2026-11-28', 'haven/residents']
function assertFinancial(data) {
  assert.deepEqual(data.entries, [entry])
  assert.deepEqual(data.zeroDays, ['2026-11-27'])
  assert.deepEqual(data.preferences, { mode: 'spread' })
  for (const field of ['outfits', 'purchases', 'rewardDays', 'haven']) assert.equal(field in data, false, field)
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
  const storage = new Map([['morebit.ledger.v1', JSON.stringify({ ledger: legacy(), versions: { 'prefs/pet': 1 }, pending: { 'entries/lunch': pendingEntry, 'prefs/pet': { key: 'prefs/pet', value: 'cat', base: 1, opId: 'pet' } }, conflicts: { 'outfits/cat': { key: 'outfits/cat', value: null, version: 2 } }, cursor: 2, connection: null, lastSync: 0 })]])
  globalThis.uni = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value) }
  const store = await import('../src/domain/store.ts')
  assertFinancial(store.ledger.value)
  assert.deepEqual(Object.keys(store.device.pending), ['entries/lunch'])
  assert.deepEqual(store.device.versions, {})
  assert.deepEqual(store.device.conflicts, {})
  store.edit(data => { data.preferences.mode = 'spread' })
  assertFinancial(JSON.parse(storage.get('morebit.ledger.v1')).ledger)
})
