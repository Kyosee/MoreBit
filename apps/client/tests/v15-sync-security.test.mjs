import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { decryptDavPayload, encryptDavPayload, isEncryptedDav, sha256Hex } from '../src/domain/webdav-crypto.ts'
import { emptyDav } from '../src/domain/webdav.ts'
import { exchangeDavV2, v2IndexFile, v2ShardName } from '../src/domain/webdav-v2.ts'
import { clearAppPin, hasAppPin, lockApp, setAppPin, unlockApp, verifyAppPin, appLocked } from '../src/domain/applock.ts'
import { createShardedUniDriver } from '../src/domain/storage.ts'
import * as core from '../src/domain/core-exports.ts'

test('纯 JS WebDAV 端到端加密（无 SubtleCrypto 降级）往返、防篡改与 SHA-256 一致性', async () => {
  assert.equal(sha256Hex('morebit-test'), createHash('sha256').update('morebit-test').digest('hex'))
  const plaintext = JSON.stringify({ format: 'morebit-webdav', entries: [{ id: 'a', cents: 4200, note: '咖啡' }] })
  const sealed = await encryptDavPayload(plaintext, 'pin-9876', 10000, { forcePureJs: true })
  assert.equal(isEncryptedDav(sealed), true)
  const env = JSON.parse(sealed)
  assert.equal(env.alg, 'AES-256-CTR-HMAC-PBKDF2')
  assert.equal(sealed.includes('4200'), false)
  assert.equal(await decryptDavPayload(sealed, 'pin-9876'), plaintext)
  await assert.rejects(decryptDavPayload(sealed, 'wrong-pin'), /口令不正确/)

  // Tampering ciphertext invalidates Encrypt-then-MAC
  const tampered = { ...env, ciphertext: env.ciphertext.slice(0, -4) + 'AAAA' }
  await assert.rejects(decryptDavPayload(JSON.stringify(tampered), 'pin-9876'), /口令不正确|格式损坏/)
  assert.ok(typeof core.budget === 'function')
})

test('WebDAV v2 按年分片同步：按需写入分片、双端同步、冲突检测与 v1 自动迁移', async () => {
  const files = new Map()
  let etagCounter = 0
  let puts = []
  const transport = async req => {
    const name = req.file || 'morebit-ledger-v1.json'
    if (req.method === 'GET') {
      const item = files.get(name)
      return item ? { status: 200, body: item.body, etag: item.etag } : { status: 404, body: '', etag: null }
    }
    const existing = files.get(name)
    if (req.create && existing) return { status: 412, body: '', etag: null }
    if (!req.create && (!existing || existing.etag !== req.etag)) return { status: 412, body: '', etag: null }
    const etag = `"v-${++etagCounter}"`
    files.set(name, { body: req.body, etag })
    puts.push(name)
    return { status: 201, body: '', etag }
  }

  assert.equal(v2ShardName('entries/e1', { date: '2025-11-10' }), 'morebit-v2-2025.json')
  assert.equal(v2ShardName('entries/e2', { date: '2026-01-05' }), 'morebit-v2-2026.json')
  assert.equal(v2ShardName('accounts/a1'), 'morebit-v2-core.json')

  // Upload 2025 + 2026 entries + core pref
  const batch1 = [
    { key: 'entries/e1', value: { id: 'e1', date: '2025-12-01', cents: 1500, flow: 'expense', category: '午餐', note: '' }, base: 0, opId: 'o1' },
    { key: 'entries/e2', value: { id: 'e2', date: '2026-11-28', cents: 2800, flow: 'expense', category: '咖啡', note: '' }, base: 0, opId: 'o2' },
    { key: 'prefs/mode', value: 'spread', base: 0, opId: 'o3' },
  ]
  const r1 = await exchangeDavV2(transport, batch1, 0, {})
  assert.equal(r1.accepted.length, 3)
  assert.ok(files.has(v2IndexFile))
  assert.ok(files.has('morebit-v2-2025.json'))
  assert.ok(files.has('morebit-v2-2026.json'))
  assert.ok(files.has('morebit-v2-core.json'))

  // Incremental edit only writes 2026 shard + index (never re-writes 2025 shard!)
  puts = []
  const r2 = await exchangeDavV2(transport, [
    { key: 'entries/e3', value: { id: 'e3', date: '2026-11-29', cents: 3000, flow: 'expense', category: '晚餐', note: '' }, base: 0, opId: 'o4' },
  ], r1.document.revision, { 'entries/e1': r1.accepted[0].version })
  assert.equal(puts.includes('morebit-v2-2025.json'), false)
  assert.equal(puts.includes('morebit-v2-2026.json'), true)
  assert.equal(puts.includes(v2IndexFile), true)

  // Stale base produces conflict
  const c1 = await exchangeDavV2(transport, [
    { key: 'entries/e2', value: { id: 'e2', date: '2026-11-28', cents: 9999, flow: 'expense', category: '咖啡', note: '' }, base: 0, opId: 'stale' },
  ], r2.document.revision, {})
  assert.equal(c1.conflicts.length, 1)

  // Upgrade from legacy v1 file when v2 index is absent
  const legacyFiles = new Map([['morebit-ledger-v1.json', {
    body: JSON.stringify({ ...emptyDav(), revision: 2, records: [{ key: 'entries/leg1', value: { id: 'leg1', date: '2025-05-01', cents: 500, flow: 'expense', category: '餐饮', note: '' }, version: 1, opId: 'l1' }, { key: 'prefs/mode', value: 'cash', version: 2, opId: 'l2' }] }),
    etag: '"leg-1"',
  }]])
  const legacyTransport = async req => {
    const name = req.file || 'morebit-ledger-v1.json'
    if (req.method === 'GET') {
      const item = legacyFiles.get(name)
      return item ? { status: 200, body: item.body, etag: item.etag } : { status: 404, body: '', etag: null }
    }
    const etag = `"m-${++etagCounter}"`
    legacyFiles.set(name, { body: req.body, etag })
    return { status: 201, body: '', etag }
  }
  const migrated = await exchangeDavV2(legacyTransport, [], 0, {})
  assert.ok(legacyFiles.has(v2IndexFile))
  assert.ok(migrated.document.records.some(r => r.key === 'entries/leg1'))
})

test('本地应用锁 PIN 设置校验与小程序分片驱动 70% 容量检测', async () => {
  const storage = new Map()
  globalThis.uni = {
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, val) => storage.set(key, val),
    removeStorageSync: key => storage.delete(key),
    getStorageInfoSync: () => ({ currentSize: 7500, limitSize: 10240 }),
  }

  await assert.rejects(setAppPin('12'), /4 至 8 位/)
  await setAppPin('2468')
  assert.equal(hasAppPin(), true)
  assert.equal(verifyAppPin('2468'), true)
  assert.equal(verifyAppPin('0000'), false)
  lockApp()
  assert.equal(appLocked.value, true)
  assert.equal(unlockApp('1111'), false)
  assert.equal(unlockApp('2468'), true)
  assert.equal(appLocked.value, false)
  assert.throws(() => clearAppPin(), /原密码不正确/)
  assert.throws(() => clearAppPin('1111'), /原密码不正确/)
  clearAppPin('2468')
  assert.equal(hasAppPin(), false)

  const driver = createShardedUniDriver(globalThis.uni, 4096, 'mb.p_test')
  await driver.putRows([{ key: 'entries/x1', value: { id: 'x1', date: '2026-11-28', cents: 100, flow: 'expense', category: '餐饮', note: '' } }])
  const usage = await driver.usage()
  assert.ok(usage.limit && usage.used / usage.limit >= 0.7)
})

test('跨端读取已有的 GCM 和早期 CTR 密文，微信使用平台随机源', async t => {
  const old = {"format":"morebit-webdav-e2e","version":1,"alg":"AES-256-CTR-HMAC-PBKDF2","kdf":"PBKDF2-SHA256","iterations":10000,"salt":"ko9NcK59DlC7RePRNqEv1A==","iv":"pwc25kVNZ4KJblQkOQn2dg==","ciphertext":"StRk/0NxgrYn","mac":"0D0sWJVLXAZ0vxVphDJMCgNNwUeAXmhdIWF3htUy5hY="}
  assert.equal(await decryptDavPayload(JSON.stringify(old), 'sample-fixture'), '旧分片')
  const sealed = await encryptDavPayload('桌面账本', 'example', 10000)
  t.mock.getter(globalThis, 'crypto', () => undefined)
  assert.equal(await decryptDavPayload(sealed, 'example'), '桌面账本')
  await assert.rejects(decryptDavPayload(sealed, 'incorrect'), /口令不正确/)
  await assert.rejects(encryptDavPayload('test', 'example', 10000), /安全随机数/)
  globalThis.wx = { getRandomValues: ({ length, success }) => success({ randomValues: new Uint8Array(length).fill(5).buffer }) }
  t.after(() => { delete globalThis.wx })
  const mini = await encryptDavPayload('微信账本', 'example', 10000)
  assert.equal(await decryptDavPayload(mini, 'example'), '微信账本')
})
