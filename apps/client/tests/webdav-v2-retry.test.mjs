import test from 'node:test'
import assert from 'node:assert/strict'
import { davFile, emptyDav } from '../src/domain/webdav.ts'
import { exchangeDavV2, v2IndexFile } from '../src/domain/webdav-v2.ts'

const yearFile = year => `morebit-v2-${year}.json`
const failure = status => ({ status, body: '', etag: null })

function memoryDav() {
  const files = new Map()
  let sequence = 0
  const disk = {
    beforePut: null,
    read: file => JSON.parse(files.get(file)?.body || 'null'),
    async request(req) {
      if (req.method === 'GET') {
        const current = files.get(req.file)
        return current ? { status: 200, ...current } : failure(404)
      }
      const forced = await disk.beforePut?.(req)
      if (forced) return failure(forced)
      const current = files.get(req.file)
      if (req.create ? current : !current || current.etag !== req.etag) return failure(412)
      const etag = `"v${++sequence}"`
      files.set(req.file, { body: req.body, etag })
      return { status: 201, body: '', etag }
    },
  }
  return disk
}

function entry(id, year, opId, base = 0, cents = 100) {
  return { key: 'entries/' + id, base, opId,
    value: { id, date: year + '-01-01', cents, flow: 'expense', category: '午餐', note: '' } }
}

test('分片已上传、索引写失败后，重试使已有同步游标的设备能拉到记录', async () => {
  for (const year of [2025, 2026]) {
    const disk = memoryDav()
    const { document } = await exchangeDavV2(disk.request, [entry('first', 2025, 'seed')], 0)
    const batch = [entry('new', year, 'create')]
    disk.beforePut = req => req.file === v2IndexFile ? 503 : null
    await assert.rejects(exchangeDavV2(disk.request, batch, document.revision), /503/)
    disk.beforePut = null
    const restored = await exchangeDavV2(disk.request, batch, document.revision)
    const other = await exchangeDavV2(disk.request, [], document.revision)
    assert.equal(restored.accepted.length, 1)
    assert.equal(other.document.records.find(r => r.key === 'entries/new')?.opId, 'create')
    assert.ok(other.document.revision > document.revision)
  }
})

test('另一设备抢先公布其他年份后，412 重试仍产生可供后续游标拉取的索引版本', async () => {
  const disk = memoryDav()
  const seed = await exchangeDavV2(disk.request, [entry('first', 2025, 'seed')], 0)
  const cursor = seed.document.revision
  let intermediate
  disk.beforePut = async req => {
    if (req.file !== v2IndexFile) return
    disk.beforePut = null
    intermediate = await exchangeDavV2(disk.request, [entry('other', 2025, 'other')], cursor)
  }
  const retried = await exchangeDavV2(disk.request, [entry('new', 2026, 'create')], cursor)
  const later = await exchangeDavV2(disk.request, [], intermediate.document.revision)
  assert.equal(retried.accepted.length, 1)
  assert.equal(later.document.records.find(r => r.key === 'entries/new')?.opId, 'create')
  assert.ok(later.document.revision > intermediate.document.revision)
  assert.ok(disk.read(yearFile(2025)).records.some(r => r.opId === 'other'))
})

test('跨年目标写失败时至少有一份流水，重新同步后只保留目标年份', async () => {
  const disk = memoryDav()
  const seed = await exchangeDavV2(disk.request, [entry('move', 2025, 'seed')], 0)
  const batch = [entry('move', 2026, 'move', seed.accepted[0].version)]
  disk.beforePut = req => req.file === yearFile(2026) ? 503 : null
  await assert.rejects(exchangeDavV2(disk.request, batch, seed.document.revision), /503/)
  assert.ok(disk.read(yearFile(2025)).records.some(r => r.key === 'entries/move'))
  disk.beforePut = null
  const retry = await exchangeDavV2(disk.request, batch, seed.document.revision)
  assert.equal(retry.conflicts.length, 0)
  assert.equal(retry.accepted.length, 1)
  assert.equal(disk.read(yearFile(2025)).records.length, 0)
  assert.equal(disk.read(yearFile(2026)).records[0].opId, 'move')
  const other = await exchangeDavV2(disk.request, [], seed.document.revision)
  assert.equal(other.document.records.find(r => r.key === 'entries/move')?.opId, 'move')
})

test('旧账本迁移在写索引前断线，空批次重试沿用成功上传的分片及编辑', async () => {
  const disk = memoryDav()
  const original = entry('legacy', 2025, 'old')
  await disk.request({ method: 'PUT', file: davFile, create: true, body: JSON.stringify({
    ...emptyDav(), revision: 1, records: [{ key: original.key, value: original.value, version: 1, opId: 'old' }],
  }) })
  disk.beforePut = req => req.file === v2IndexFile ? 503 : null
  await assert.rejects(exchangeDavV2(disk.request, [entry('legacy', 2025, 'edited', 1, 500)], 1), /503/)
  disk.beforePut = null
  const migrated = await exchangeDavV2(disk.request, [], 1)
  assert.equal(migrated.document.records.find(r => r.key === original.key)?.value.cents, 500)
  assert.equal(disk.read(yearFile(2025)).records[0].opId, 'edited')
})

test('两笔流水互换年份，每个条件写位置断线都可重试，增量拉取保留两笔', async () => {
  async function arrange() {
    const disk = memoryDav()
    const first = await exchangeDavV2(disk.request, [entry('a', 2025, 'a0'), entry('b', 2026, 'b0')], 0)
    const batch = [entry('a', 2026, 'a1', first.accepted[0].version), entry('b', 2025, 'b1', first.accepted[1].version)]
    return { disk, first, batch }
  }
  const control = await arrange()
  let steps = 0
  control.disk.beforePut = () => { steps++ }
  await exchangeDavV2(control.disk.request, control.batch, control.first.document.revision)
  for (let failAt = 1; failAt <= steps; failAt++) {
    const { disk, first, batch } = await arrange()
    let step = 0
    disk.beforePut = () => ++step === failAt ? 503 : null
    await assert.rejects(exchangeDavV2(disk.request, batch, first.document.revision), /503/)
    const partial = [2025, 2026].flatMap(year => disk.read(yearFile(year)).records)
    for (const key of ['entries/a', 'entries/b']) assert.ok(partial.some(row => row.key === key), 'step ' + failAt)
    disk.beforePut = null
    const retried = await exchangeDavV2(disk.request, batch, first.document.revision)
    assert.equal(retried.accepted.length, 2)
    assert.equal(retried.conflicts.length, 0)
    assert.deepEqual(disk.read(yearFile(2025)).records.map(row => row.opId), ['b1'])
    assert.deepEqual(disk.read(yearFile(2026)).records.map(row => row.opId), ['a1'])
    const other = await exchangeDavV2(disk.request, [], first.document.revision)
    assert.deepEqual(other.document.records.map(row => row.opId).sort(), ['a1', 'b1'])
  }
})

test('两台设备同时将同一笔流水改到不同年份，只接受先写入的设备', async () => {
  const disk = memoryDav()
  const seed = await exchangeDavV2(disk.request, [entry('move', 2025, 'seed')], 0)
  const cursor = seed.document.revision
  const base = seed.accepted[0].version
  let winner
  disk.beforePut = async req => {
    if (req.file !== yearFile(2025)) return
    disk.beforePut = null
    winner = await exchangeDavV2(disk.request, [entry('move', 2027, 'winner', base)], cursor)
  }
  const loser = await exchangeDavV2(disk.request, [entry('move', 2026, 'loser', base)], cursor)
  assert.equal(winner.accepted.length, 1)
  assert.deepEqual(loser.accepted, [])
  assert.deepEqual(loser.conflicts.map(row => row.opId), ['winner'])
  assert.equal(disk.read(yearFile(2025)).records.length, 0)
  assert.equal(disk.read(yearFile(2026)), null)
  assert.deepEqual(disk.read(yearFile(2027)).records.map(row => row.opId), ['winner'])
})

test('同一笔流水在两个年份具有相同版本但内容不同，保留两个远端副本', async () => {
  const disk = memoryDav()
  const original = entry('legacy', 2025, 'a')
  const conflicting = entry('legacy', 2026, 'b')
  for (const change of [original, conflicting]) {
    await disk.request({ method: 'PUT', file: yearFile(change.value.date.slice(0, 4)), create: true,
      body: JSON.stringify({ ...emptyDav(), revision: 1, records: [
        { key: change.key, value: change.value, opId: change.opId, version: 1 },
      ] }) })
  }
  await disk.request({ method: 'PUT', file: v2IndexFile, create: true,
    body: JSON.stringify({ format: 'morebit-webdav-v2-index', version: 2, revision: 1,
      shards: { [yearFile(2025)]: { revision: 1, keys: 1 }, [yearFile(2026)]: { revision: 1, keys: 1 } } }) })
  disk.beforePut = () => assert.fail('冲突副本应当原样保留')
  await assert.rejects(exchangeDavV2(disk.request, [], 0), /冲突版本/)
})
