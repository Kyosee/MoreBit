import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { basicAuthorization, canonicalDavDirectory, DavError, emptyDav, exchangeDav, isHttpDav, maxDavBytes, mergeDav, parseDav, utf8Bytes } from '../src/domain/webdav.ts'
import { reconcileDav } from '../src/domain/ledger-sync.ts'
import { emptyLedger } from '../src/domain/finance.ts'

const record = (id, cents = 2500) => ({ id, date: '2026-11-28', cents, flow: 'expense', category: '午餐', note: '' })
const change = (id, cents = 2500, base = 0, opId = id) => ({ key: 'entries/' + id, base, opId, value: cents === null ? null : record(id, cents) })
const state = () => ({ ledger: emptyLedger(), versions: {}, pending: {}, conflicts: {}, cursor: 0 })
function dav() {
  let document = null, revision = 0
  const requests = []
  return {
    requests,
    get document() { return document && structuredClone(document) },
    set document(value) { document = value; revision++ },
    async request(request) {
      requests.push(structuredClone(request))
      if (request.method === 'GET') return { status: document ? 200 : 404, body: document ? JSON.stringify(document) : '', etag: document ? '"' + revision + '"' : null }
      if (request.create ? document !== null : request.etag !== '"' + revision + '"') return { status: 412, body: '', etag: null }
      document = parseDav(request.body); revision++
      return { status: 201, body: '', etag: '"' + revision + '"' }
    },
  }
}

test('WebDAV 首次创建、另一设备拉取、修改与删除记录', async () => {
  const server = dav(), first = change('lunch')
  const created = await exchangeDav(server.request, [first], 0)
  assert.equal(server.requests[1].create, true)
  const device = state()
  reconcileDav(device, await exchangeDav(server.request, [], 0), [])
  assert.deepEqual(device.ledger.entries, [first.value])
  const updated = await exchangeDav(server.request, [change('lunch', 2800, created.document.revision, 'edit')], device.cursor)
  reconcileDav(device, updated, [])
  assert.equal(device.ledger.entries[0].cents, 2800)
  const deleted = await exchangeDav(server.request, [change('lunch', null, updated.document.revision, 'delete')], device.cursor)
  reconcileDav(device, deleted, [])
  assert.equal(device.ledger.entries.length, 0)
  assert.equal(server.document.records[0].value, null)
})

test('两台设备的不同记录自动合并，同一条修改保留冲突直到用户选择', async () => {
  const server = dav()
  await exchangeDav(server.request, [change('a')], 0)
  const different = await exchangeDav(server.request, [change('b')], 0)
  assert.equal(different.document.records.length, 2)
  assert.equal(different.conflicts.length, 0)
  await exchangeDav(server.request, [change('a', 3000, 1, 'deviceA')], 2)
  const local = change('a', 4000, 1, 'deviceB')
  const conflict = await exchangeDav(server.request, [local], 2)
  assert.equal(conflict.conflicts[0].value.cents, 3000)
  const device = state(); device.ledger.entries = [local.value]; device.pending[local.key] = local
  reconcileDav(device, conflict, [local])
  assert.equal(device.ledger.entries[0].cents, 4000)
  assert.equal(device.conflicts[local.key].value.cents, 3000)
  const chosen = { ...local, base: conflict.conflicts[0].version, opId: 'choice' }
  const resolved = await exchangeDav(server.request, [chosen], device.cursor)
  assert.equal(resolved.conflicts.length, 0)
  assert.equal(server.document.records.find(row => row.key === local.key).value.cents, 4000)
})

test('上传已成功但响应丢失，重试不会重复写入', async () => {
  const server = dav(), batch = [change('a')]
  await assert.rejects(exchangeDav(async request => {
    const result = await server.request(request)
    if (request.method === 'PUT') throw new DavError('连接中断', true)
    return result
  }, batch, 0))
  const retry = await exchangeDav(server.request, batch, 0)
  assert.equal(retry.changed, false)
  assert.equal(retry.accepted[0].opId, 'a')
  assert.equal(server.document.records.length, 1)
  assert.equal(server.document.revision, 1)
  assert.equal(server.requests.filter(row => row.method === 'PUT').length, 1)
})

test('GET 与 PUT 之间其他设备更新时，412 后重读并合并', async () => {
  const server = dav(); let raced = false
  const result = await exchangeDav(async request => {
    if (request.method === 'PUT' && !raced) {
      raced = true
      await exchangeDav(server.request, [change('other')], 0)
    }
    return server.request(request)
  }, [change('mine')], 0)
  assert.equal(result.document.records.length, 2)
  assert.deepEqual(new Set(result.document.records.map(row => row.key)), new Set(['entries/other', 'entries/mine']))
})

test('同步期间继续编辑时，新改动留在本机并接续正确版本', async () => {
  const device = state(), sent = change('a'), edited = change('a', 5000, 0, 'newer')
  device.ledger.entries = [edited.value]; device.pending[edited.key] = edited
  const result = mergeDav(emptyDav(), [sent])
  reconcileDav(device, result, [sent])
  assert.equal(device.ledger.entries[0].cents, 5000)
  assert.equal(device.pending[edited.key].opId, 'newer')
  assert.equal(device.pending[edited.key].base, 1)
  assert.equal(Object.keys(device.conflicts).length, 0)
  const next = mergeDav(result.document, [device.pending[edited.key]])
  reconcileDav(device, next, [edited])
  assert.equal(Object.keys(device.pending).length, 0)
  assert.equal(device.ledger.entries[0].cents, 5000)
})

test('401、损坏文件、版本回退、云端丢失及没有 ETag 都不会覆盖云端', async () => {
  const good = mergeDav(emptyDav(), [change('a')]).document
  for (const response of [
    { status: 401, body: '', etag: null },
    { status: 200, body: '{bad', etag: '"a"' },
    { status: 404, body: '', etag: null },
    { status: 200, body: JSON.stringify(emptyDav()), etag: '"a"' },
    { status: 200, body: JSON.stringify(good), etag: null },
    { status: 200, body: JSON.stringify(good), etag: 'W/"a"' },
  ]) {
    const methods = []
    await assert.rejects(exchangeDav(async request => { methods.push(request.method); return response }, [change('b')], 1, { 'entries/a': 1 }))
    assert.deepEqual(methods, ['GET'])
  }
  const full = mergeDav(good, [change('b')]).document
  full.records = full.records.filter(row => row.key !== 'entries/a')
  await assert.rejects(exchangeDav(async () => ({ status: 200, body: JSON.stringify(full), etag: '"a"' }), [], 1, { 'entries/a': 1 }), /回退/)
})

test('损坏记录、重复记录、超限 Unicode 账本拒绝解析', () => {
  const good = mergeDav(emptyDav(), [change('a')]).document
  assert.throws(() => parseDav(JSON.stringify({ ...good, records: [...good.records, good.records[0]] })), /无效记录/)
  assert.throws(() => parseDav(JSON.stringify({ ...good, records: [{ ...good.records[0], value: { ...record('a'), cents: -1 } }] })), /无效记录/)
  assert.throws(() => parseDav('汉'.repeat(Math.floor(maxDavBytes / 3) + 1)), /过大/)
  assert.equal(utf8Bytes('记账🐈'), Buffer.byteLength('记账🐈'))
})

test('URL 不泄漏凭据且 UTF-8 Basic Auth 编码正确', () => {
  assert.equal(canonicalDavDirectory(' https://DAV.Example.com/账本/ '), 'https://dav.example.com/账本/')
  assert.equal(canonicalDavDirectory('http://192.168.1.10:5244/dav'), 'http://192.168.1.10:5244/dav/')
  assert.equal(canonicalDavDirectory('http://NAS.Local/MoreBit/'), 'http://nas.local/MoreBit/')
  assert.equal(canonicalDavDirectory('http://dav.example.com/'), 'http://dav.example.com/')
  assert.equal(isHttpDav('http://192.168.1.10:5244/dav/'), true)
  assert.equal(isHttpDav('https://dav.example.com/'), false)
  for (const url of ['https://name:password@dav.example.com/', 'ftp://dav.example.com/', 'https://dav.example.com/?key=secret', 'https://dav.example.com/%2e%2e/', 'https://dav.example.com/a\\b/', 'https://dav.example.com/data.json', 'https://dav.example.com:99999/']) assert.throws(() => canonicalDavDirectory(url))
  assert.equal(basicAuthorization('账号', '测试😀'), 'Basic ' + Buffer.from('账号:测试😀').toString('base64'))
  assert.throws(() => basicAuthorization('a:b', 'test'))
  const remote = JSON.stringify(mergeDav(emptyDav(), [change('a')]).document)
  for (const secret of ['password', 'account', 'server', 'Authorization']) assert.equal(remote.includes(secret), false)
})



test('真实 HTTP WebDAV 通道携带授权头与条件写入，第二设备可拉取', async t => {
  const backend = dav(), seen = []
  const server = createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk)
    seen.push({ method: req.method, url: req.url, headers: req.headers })
    const result = await backend.request({ method: req.method, body: Buffer.concat(chunks).toString(), create: req.headers['if-none-match'] === '*', etag: req.headers['if-match'] })
    res.writeHead(result.status, result.etag ? { ETag: result.etag } : {}); res.end(result.body)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) }))
  // The same browser transport runs in Node with an isolated storage stub.
  globalThis.window = {}
  globalThis.uni = { getStorageSync: () => undefined }
  const { requestDav } = await import('../src/domain/webdav-transport.ts')
  const connection = { provider: 'webdav', enabled: true, remember: false, server: 'http://127.0.0.1:' + server.address().port + '/dav/', account: 'test-user' }
  const transport = request => requestDav(connection, request, 'test-secret')
  await exchangeDav(transport, [change('a')], 0)
  const second = await exchangeDav(transport, [change('b')], 0)
  assert.equal(second.document.records.length, 2)
  assert.equal(seen[1].headers['if-none-match'], '*')
  assert.equal(seen[3].headers['if-match'], '"1"')
  assert.equal(seen[0].headers.authorization, basicAuthorization('test-user', 'test-secret'))
  assert.equal(seen.every(row => row.url === '/dav/morebit-ledger-v1.json'), true)
  assert.equal(JSON.stringify(backend.document).includes('test-secret'), false)
})
