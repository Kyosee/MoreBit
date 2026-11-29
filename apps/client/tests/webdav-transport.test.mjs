import test from 'node:test'
import assert from 'node:assert/strict'

test('手机端 WebDAV 使用原生请求，密码只在明确开启时保存，断开后清除', async () => {
  const storage = new Map(), calls = []
  globalThis.uni = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: key => storage.delete(key) }
  globalThis.window = { __MOREBIT_MOBILE__: true, __TAURI__: { core: { invoke: async (command, args) => { calls.push({ command, args }); return { status: 200, body: '{}', etag: '"1"' } } } } }
  const transport = await import('../src/domain/webdav-transport.ts')
  const connection = { server: 'https://dav.example.test/book/', account: 'test', remember: false }
  assert.equal(transport.isDesktop(), false)
  await assert.rejects(transport.requestDav(connection, { method: 'GET' }), /授权密码/)
  assert.equal(calls.length, 0)
  await transport.rememberDav(connection, 'test-only')
  assert.equal(storage.size, 0)
  await transport.requestDav(connection, { method: 'GET' })
  assert.equal(calls.at(-1).command, 'webdav_request')
  assert.equal(calls.at(-1).args.password, 'test-only')
  await transport.forgetDav(connection)
  connection.remember = true
  await transport.rememberDav(connection, 'saved-test-only')
  assert.equal(storage.size, 1)
  // A new module represents a restart with no in-memory credential.
  const restarted = await import('../src/domain/webdav-transport.ts?restart')
  await restarted.requestDav(connection, { method: 'GET' })
  assert.equal(calls.at(-1).args.password, 'saved-test-only')
  await assert.rejects(restarted.requestDav({ ...connection, account: 'different' }, { method: 'GET' }), /授权密码/)
  await restarted.forgetDav(connection)
  assert.equal(storage.size, 0)
  assert.ok(calls.every(call => call.command === 'webdav_request'))
})

test('桌面 WebDAV 继续使用系统凭据库，不读取网页或手机端保存的密码', async () => {
  const calls = []
  globalThis.uni = { getStorageSync: () => { throw Error('Desktop must not read web credentials') } }
  globalThis.window = { __MOREBIT_MOBILE__: false, __TAURI__: { core: { invoke: async (command, args) => { calls.push({ command, args }); return { status: 200, body: '{}' } } } } }
  const transport = await import('../src/domain/webdav-transport.ts?desktop')
  const connection = { server: 'https://dav.example.test/book/', account: 'test', remember: true }
  assert.equal(transport.isDesktop(), true)
  await transport.requestDav(connection, { method: 'GET' })
  assert.equal(calls.at(-1).args.password, null)
  await transport.rememberDav(connection, 'test-only')
  assert.equal(calls.at(-1).command, 'webdav_password')
  await transport.forgetDav(connection)
  assert.equal(calls.at(-1).args.password, null)
})
