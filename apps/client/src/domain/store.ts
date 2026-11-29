import { computed, reactive, ref, toRaw } from 'vue'
import { emptyLedger, normalizeLedger, localDay, type Ledger } from './finance.ts'
import { applyRow, flatten, reconcileDav, type SyncState } from './ledger-sync.ts'
import { canonicalDavDirectory, basicAuthorization, DavError, exchangeDav, readDav, type DavConnection } from './webdav.ts'
import { forgetDav, hasDavPassword, rememberDav, requestDav } from './webdav-transport.ts'
import { isRetiredRecord } from '../../../shared/ledger-validation.ts'
export { flatten } from './ledger-sync.ts'
export type { Change, Remote } from './webdav.ts'

const storeKey = 'morebit.ledger.v1'
type Device = SyncState & { connection: DavConnection | null; lastSync: number }
const fresh = (): Device => ({ ledger: emptyLedger(), versions: {}, pending: {}, conflicts: {}, cursor: 0, connection: null, lastSync: 0 })
function copy<T>(value: T): T {
  const raw = toRaw(value)
  try { if (typeof structuredClone === 'function') return structuredClone(raw) } catch { /* nested proxies fall back to JSON */ }
  return JSON.parse(JSON.stringify(raw))
}
function read(): Device {
  const stored = uni.getStorageSync(storeKey)
  if (!stored) return fresh()
  const value = typeof stored === 'string' ? JSON.parse(stored) : stored
  if (!value.ledger || !Array.isArray(value.ledger.entries) || !Array.isArray(value.ledger.holdings)) throw new Error('本机账本无法读取，请保留应用数据')
  value.ledger = normalizeLedger(value.ledger)
  for (const field of ['versions', 'pending', 'conflicts']) {
    for (const key of Object.keys(value[field])) if (isRetiredRecord(key)) delete value[field][key]
  }
  value.lastSync ??= 0
  // Legacy account credentials are never sent to WebDAV; the local ledger stays intact.
  if (value.connection?.provider !== 'webdav') value.connection = null
  return value
}
export const device = reactive<Device>(read())
export const ledger = computed(() => device.ledger)
export const today = ref(localDay())
export const busy = ref(false)
export const syncMessage = ref('')
export const syncFailed = ref(false)
export const syncStatus = computed(() => {
  if (!device.connection?.enabled) return '本机账本'
  if (busy.value) return '正在同步'
  if (Object.keys(device.conflicts).length) return '有记录待核对'
  if (syncFailed.value) return '同步未完成'
  if (Object.keys(device.pending).length) return '有更改待同步'
  return device.lastSync ? '账本已同步' : '等待首次同步'
})
export function uuid(): string {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2)
}
// Serialized rows of the last installed ledger; unchanged records are never re-serialized on edit.
let snapshot: { owner: object; rows: Map<string, string> } | undefined
function serialize(data: Ledger) {
  const rows = new Map<string, string>()
  for (const [key, value] of flatten(data)) rows.set(key, JSON.stringify(value))
  return rows
}
function install(state: Device, rows?: Map<string, string>) {
  try { uni.setStorageSync(storeKey, JSON.stringify(state)) }
  catch { throw new Error('本机保存失败，请检查设备剩余空间后重试') }
  Object.assign(device, state)
  snapshot = { owner: toRaw(device.ledger), rows: rows ?? serialize(state.ledger) }
}
function diff(next: Device, before: Map<string, string>, after: Ledger) {
  const rows = new Map<string, string>()
  for (const [key, value] of flatten(after)) {
    const text = JSON.stringify(value)
    rows.set(key, text)
    if (before.get(key) === text) continue
    // Editing an unresolved conflict must not silently approve overwriting the remote version.
    next.pending[key] = { key, value, base: next.conflicts[key] ? next.pending[key]?.base ?? 0 : next.versions[key] ?? 0, opId: uuid() }
  }
  for (const key of before.keys()) {
    if (rows.has(key)) continue
    next.pending[key] = { key, value: null, base: next.conflicts[key] ? next.pending[key]?.base ?? 0 : next.versions[key] ?? 0, opId: uuid() }
  }
  return rows
}
export function edit(apply: (data: Ledger) => void) {
  const before = snapshot && snapshot.owner === toRaw(device.ledger) ? snapshot.rows : serialize(device.ledger)
  const next = copy(device), after = copy(next.ledger)
  apply(after)
  const rows = diff(next, before, after)
  next.ledger = after
  install(next, rows)
  scheduleSync()
}
/** Restores a validated backup as ordinary edits so every change still syncs. */
export function replaceLedger(imported: Ledger) {
  imported = normalizeLedger(imported)
  const before = snapshot && snapshot.owner === toRaw(device.ledger) ? snapshot.rows : serialize(device.ledger)
  const next = copy(device)
  const rows = diff(next, before, imported)
  next.ledger = imported
  install(next, rows)
  scheduleSync()
}
let connectionGeneration = 0
let connecting = false
export async function connect(address: string, username: string, password: string, remember: boolean) {
  if (busy.value || connecting) throw new Error('请等待本次同步完成')
  const server = canonicalDavDirectory(address), account = username.trim()
  basicAuthorization(account, password)
  if (device.connection?.enabled && (device.connection.server !== server || device.connection.account !== account)) throw new Error('请先断开当前连接，再关联其他 WebDAV 账本')
  const connection: DavConnection = { provider: 'webdav', server, account, enabled: true, remember }
  connecting = true; busy.value = true
  clearTimeout(timer); timer = undefined; firstQueued = 0
  try {
  await readDav(request => requestDav(connection, request, password))
  await rememberDav(connection, password)
  // Take the snapshot after asynchronous checks so edits made while connecting stay intact.
  const next = copy(device)
  if (next.connection?.server !== server || next.connection.account !== account) {
    const localPending = next.pending
    next.versions = {}; next.pending = {}; next.conflicts = {}; next.cursor = 0; next.lastSync = 0
    const defaults = flatten(emptyLedger())
    for (const [key, value] of flatten(next.ledger)) {
      if (key.startsWith('prefs/') && !localPending[key] && JSON.stringify(value) === JSON.stringify(defaults.get(key))) continue
      next.pending[key] = { key, value, base: 0, opId: uuid() }
    }
  }
  next.connection = connection
  install(next); connectionGeneration++; failures = 0
  } finally { connecting = false; busy.value = false }
  await sync()
}
export async function disconnect() {
  if (connecting) throw new Error('请等待连接检查完成')
  if (!device.connection) return
  const connection = { ...device.connection }, next = copy(device)
  next.connection!.enabled = false
  install(next); connectionGeneration++; clearTimeout(timer); timer = undefined
  syncMessage.value = '已断开 WebDAV，本机账本已保留'; syncFailed.value = false
  await forgetDav(connection)
}
let timer: ReturnType<typeof setTimeout> | undefined
let periodic: ReturnType<typeof setInterval> | undefined
let firstQueued = 0, failures = 0, active = true
let inFlight: Promise<void> | undefined
export function scheduleSync(delay = 3000) {
  if (!device.connection?.enabled) return
  clearTimeout(timer)
  if (!firstQueued) firstQueued = Date.now()
  const wait = Math.max(0, Math.min(delay, 15000 - (Date.now() - firstQueued)))
  timer = setTimeout(() => { timer = undefined; firstQueued = 0; void sync().catch(() => {}) }, wait)
}
export function resumeSync() {
  active = true
  if (!periodic) periodic = setInterval(() => scheduleSync(0), 5 * 60 * 1000)
  if (Date.now() - device.lastSync > 30000 || Object.keys(device.pending).length) scheduleSync(500)
}
export function suspendSync() {
  active = false
  clearInterval(periodic); periodic = undefined
  clearTimeout(timer); timer = undefined; firstQueued = 0
  if (Object.keys(device.pending).length) void sync().catch(() => {})
}
export function sync(): Promise<void> {
  if (inFlight) return inFlight
  if (connecting) return Promise.resolve()
  if (!device.connection?.enabled) return Promise.resolve()
  const connection = { ...device.connection }, generation = connectionGeneration
  clearTimeout(timer); timer = undefined; firstQueued = 0
  busy.value = true; syncFailed.value = false
  inFlight = Promise.resolve().then(async () => {
    try {
      if (!hasDavPassword(connection)) throw new DavError('请输入授权密码以继续同步')
      // A request already sent may finish after disconnect, but cannot alter this device.
      const transport = async (request: Parameters<typeof requestDav>[1]) => {
        if (generation !== connectionGeneration) throw new DavError('同步连接已更改')
        return requestDav(connection, request)
      }
      for (let pass = 0; pass < 4; pass++) {
        const batch = Object.values(device.pending).filter(change => !device.conflicts[change.key]).map(copy)
        const result = await exchangeDav(transport, batch, device.cursor, { ...device.versions })
        if (generation !== connectionGeneration) return
        const next = copy(device)
        reconcileDav(next, result, batch)
        next.lastSync = Date.now()
        install(next)
        if (!Object.keys(device.pending).some(key => !device.conflicts[key])) break
      }
      failures = 0
      syncMessage.value = Object.keys(device.conflicts).length ? '有记录需要核对，其他更改已同步' : '已同步'
    } catch (error) {
      if (generation !== connectionGeneration) return
      syncFailed.value = true
      syncMessage.value = error instanceof Error ? error.message : '同步失败，更改已保存在本机'
      if (active && error instanceof DavError && error.retryable) {
        const delay = [15000, 60000, 300000][Math.min(failures++, 2)]
        timer = setTimeout(() => { timer = undefined; void sync().catch(() => {}) }, delay)
      }
      throw error
    } finally {
      busy.value = false; inFlight = undefined
      if (!syncFailed.value && generation === connectionGeneration && Object.keys(device.pending).some(key => !device.conflicts[key])) scheduleSync()
    }
  })
  return inFlight
}
export function resolveConflict(key: string, keepLocal: boolean) {
  const next = copy(device), remote = next.conflicts[key]
  if (!remote) return
  if (keepLocal && next.pending[key]) {
    next.pending[key].base = remote.version; next.pending[key].opId = uuid()
  } else {
    applyRow(next.ledger, remote); delete next.pending[key]
  }
  delete next.conflicts[key]
  install(next); scheduleSync()
}
