import { t } from './i18n.ts'
import { computed, reactive, ref, toRaw } from 'vue'
import { displayMoney, emptyLedger, normalizeLedger, localDay, type Ledger } from './finance.ts'
import { applyRow, flatten, reconcileDav, type SyncState } from './ledger-sync.ts'
import { canonicalDavDirectory, basicAuthorization, DavError, exchangeDav, readDav, utf8Bytes, type DavConnection } from './webdav.ts'
import { exchangeDavV2, readDavV2Check } from './webdav-v2.ts'
import { forgetDav, hasDavPassword, rememberDav, requestDav, resolveDavPassphrase } from './webdav-transport.ts'
import { ensureMonthlySnapshot } from './accounts.ts'
import { capturePortfolio } from './portfolio.ts'
import { clearShardedUniStorage, createIdbDriver, createShardedUniDriver, deleteIdbDatabase, SCHEMA_VERSION, type DeviceMeta, type StorageDriver } from './storage.ts'
import { isPausedGameRecord, isRetiredRecord } from '../../../shared/ledger-validation.ts'
export { flatten } from './ledger-sync.ts'
export type { Change, Remote } from './webdav.ts'

const profilesIndexKey = 'morebit.profiles.v1'
export type LedgerProfile = { id: string; name: string }
const defaultProfile: LedgerProfile = { id: 'default', name: '我的生活账本' }
const storageKeyForProfile = (id: string) => (id === 'default' ? 'morebit.ledger.v1' : `morebit.ledger.v1.${id}`)
const dbNameForProfile = (id: string) => (id === 'default' ? 'morebit-ledger-db' : `morebit-ledger-db-${id}`)

function readProfileIndex(): { activeId: string; list: LedgerProfile[] } {
  try {
    const raw = uni.getStorageSync(profilesIndexKey)
    if (raw) {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (parsed && Array.isArray(parsed.list) && parsed.list.length > 0 && typeof parsed.activeId === 'string') {
        const list = parsed.list.filter((p: any) => p && typeof p.id === 'string' && typeof p.name === 'string')
        if (list.length > 0) {
          const activeId = list.some((p: LedgerProfile) => p.id === parsed.activeId) ? parsed.activeId : list[0].id
          return { activeId, list }
        }
      }
    }
  } catch { /* fallback to default profile */ }
  return { activeId: defaultProfile.id, list: [{ ...defaultProfile }] }
}

const initialProfiles = readProfileIndex()
export const ledgerProfiles = ref<LedgerProfile[]>(initialProfiles.list)
export const activeProfileId = ref<string>(initialProfiles.activeId)
export const activeProfileName = computed(() => ledgerProfiles.value.find(p => p.id === activeProfileId.value)?.name ?? defaultProfile.name)
const currentStoreKey = () => storageKeyForProfile(activeProfileId.value)
const legacyMirrorLimitBytes = 1500 * 1024
type Device = SyncState & { connection: DavConnection | null; lastSync: number }
const fresh = (): Device => ({ ledger: emptyLedger(), versions: {}, pending: {}, conflicts: {}, cursor: 0, connection: null, lastSync: 0 })
function copy<T>(value: T): T {
  const raw = toRaw(value)
  try { if (typeof structuredClone === 'function') return structuredClone(raw) } catch { /* nested proxies fall back to JSON */ }
  return JSON.parse(JSON.stringify(raw))
}
function cleanRetired(state: Device) {
  for (const field of ['versions', 'pending', 'conflicts'] as const) {
    for (const key of Object.keys(state[field])) if (isRetiredRecord(key) || isPausedGameRecord(key)) delete state[field][key]
  }
}
let restorePrimary = false
function read(key = currentStoreKey()): Device {
  restorePrimary = false
  const stored = uni.getStorageSync(key)
  if (!stored) return fresh()
  const value = typeof stored === 'string' ? JSON.parse(stored) : stored
  if (value && (value.migratedTo === 'idb' || value.migratedTo === 'sharded')) return fresh()
  if (!value.ledger || !Array.isArray(value.ledger.entries) || !Array.isArray(value.ledger.holdings)) throw new Error(t('本机账本无法读取，请保留应用数据'))
  restorePrimary = value.restorePrimary === true
  delete value.restorePrimary
  if (value.ledger.game) {
    const archive = key + '.paused-game'
    if (!uni.getStorageSync(archive)) uni.setStorageSync(archive, JSON.stringify(value.ledger.game))
  }
  value.ledger = normalizeLedger(value.ledger)
  cleanRetired(value)
  value.lastSync ??= 0
  // Legacy account credentials are never sent to WebDAV; the local ledger stays intact.
  if (value.connection?.provider !== 'webdav') value.connection = null
  return value
}
export const device = reactive<Device>(read())
export const syncPending = computed(() => device.pending)
export const syncConflicts = computed(() => device.conflicts)
const hasQueuedSync = () => Object.keys(syncPending.value).some(key => !syncConflicts.value[key])
export const ledger = computed(() => device.ledger)
export const masked = computed(() => Boolean(ledger.value.preferences.privacyMode))
export const activeCurrency = computed(() => ledger.value.preferences.currency || 'CNY')
export function formatMoney(cents: number, respectPrivacy = true): string {
  return displayMoney(cents, respectPrivacy && masked.value, activeCurrency.value)
}
export const today = ref(localDay())
export const busy = ref(false)
export const syncMessage = ref('')
export const syncFailed = ref(false)
export const storageStats = ref<{ driver: 'legacy-uni' | 'indexeddb' | 'sharded-uni'; usedBytes: number; limitBytes: number | null }>({
  driver: typeof globalThis.indexedDB !== 'undefined'
    ? 'indexeddb'
    : (typeof uni !== 'undefined' && typeof (uni as any).getStorageInfoSync === 'function' ? 'sharded-uni' : 'legacy-uni'),
  usedBytes: 0,
  limitBytes: null,
})
export const storageMessage = ref('')
let storageLoading = false
let storageReadFailed = false
export const storageWarning = computed(() => Boolean(storageStats.value.limitBytes && storageStats.value.usedBytes / storageStats.value.limitBytes >= 0.7))
export const syncStatus = computed(() => {
  if (!device.connection?.enabled) return t('本机账本')
  if (busy.value) return t('正在同步')
  if (Object.keys(syncConflicts.value).length) return t('有记录待核对')
  if (syncFailed.value) return t('同步未完成')
  if (hasQueuedSync()) return t('有更改待同步')
  return device.lastSync ? t('账本已同步') : t('等待首次同步')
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

let driver: StorageDriver | undefined
let writeQueue: Promise<void> = Promise.resolve()
let localWrites = 0

// Installed versions, pending, conflicts and connection objects are replaced on every change and
// never mutated in place (edit() copies pending, sync paths deep-copy the device), so the queued
// driver write can share them; the driver clones or serializes them when it runs.
function metaOf(state: Device): DeviceMeta {
  const raw = toRaw(state)
  return {
    versions: toRaw(raw.versions),
    pending: toRaw(raw.pending),
    conflicts: toRaw(raw.conflicts),
    cursor: raw.cursor,
    connection: raw.connection ? toRaw(raw.connection) : null,
    lastSync: raw.lastSync,
    schema: SCHEMA_VERSION,
  }
}

// With a storage driver the uni storage copy only speeds up the first render, so it is written
// shortly after the last change instead of on every edit. Without a driver it stays synchronous.
const mirrorDelayMs = 800, mirrorMaxWaitMs = 3000
let mirrorTimer: ReturnType<typeof setTimeout> | undefined
let mirrorKey: string | undefined
let mirrorFirstQueued = 0
function writeMirror(key: string, state: Device, activeDriver: StorageDriver) {
  if (restorePrimary) {
    try {
      uni.setStorageSync(key, JSON.stringify({ ...state, restorePrimary: true }))
      storageMessage.value = t('主存储写入失败，本次修改已存到备用副本。下次保存或打开账本时会重试。')
    } catch {
      storageMessage.value = t('本机保存失败，请保持此页面打开并在设置中导出 JSON 备份。')
    }
    return
  }
  if (activeDriver.kind === 'indexeddb') {
    const json = JSON.stringify(state)
    if (utf8Bytes(json) <= legacyMirrorLimitBytes) {
      try { uni.setStorageSync(key, json) } catch { /* IDB remains authoritative */ }
      return
    }
  }
  const marker = activeDriver.kind === 'sharded-uni' ? 'sharded' : 'idb'
  try { uni.setStorageSync(key, JSON.stringify({ migratedTo: marker, schema: SCHEMA_VERSION })) } catch { /* ignore */ }
}
function scheduleMirror(key: string) {
  mirrorKey = key
  clearTimeout(mirrorTimer)
  if (!mirrorFirstQueued) mirrorFirstQueued = Date.now()
  const wait = Math.max(0, Math.min(mirrorDelayMs, mirrorMaxWaitMs - (Date.now() - mirrorFirstQueued)))
  mirrorTimer = setTimeout(flushLocalMirror, wait)
}
function cancelLocalMirror() {
  clearTimeout(mirrorTimer); mirrorTimer = undefined; mirrorKey = undefined; mirrorFirstQueued = 0
}
/** Writes a pending uni storage mirror now. Call before the app is hidden or the profile changes. */
export function flushLocalMirror() {
  const key = mirrorKey
  cancelLocalMirror()
  if (key && driver) writeMirror(key, toRaw(device) as Device, driver)
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pagehide', flushLocalMirror)
}

async function restoreRows(owner: StorageDriver, existing: Map<string, unknown>, state: Device) {
  const rows = flatten(state.ledger)
  const changes = [...rows].map(([key, value]) => ({ key, value }))
  for (const key of existing.keys()) {
    if (!rows.has(key) && !isPausedGameRecord(key) && !isRetiredRecord(key)) changes.push({ key, value: null })
  }
  await owner.putRows(changes)
  await owner.putMeta(metaOf(state))
}

function enqueueDriverWrite(changes: { key: string; value: unknown | null }[], meta: DeviceMeta) {
  if (!driver) return
  const owner = driver, key = currentStoreKey(), revision = localWrites
  writeQueue = writeQueue.then(async () => {
    try {
      if (restorePrimary) {
        const loaded = await owner.loadAll()
        await restoreRows(owner, loaded.rows, toRaw(device) as Device)
        if (revision === localWrites) {
          restorePrimary = false
          storageMessage.value = ''
          writeMirror(key, toRaw(device) as Device, owner)
        }
      } else {
        await owner.putRows(changes)
        await owner.putMeta(meta)
      }
    } catch {
      restorePrimary = true
      writeMirror(key, toRaw(device) as Device, owner)
      return
    }
    const usage = await owner.usage()
    if (driver === owner) storageStats.value = { driver: owner.kind, usedBytes: usage.used, limitBytes: usage.limit }
  })
}

function createRuntimeDriver(profileId: string): StorageDriver | undefined {
  if (typeof globalThis.indexedDB !== 'undefined') return createIdbDriver(dbNameForProfile(profileId))
  if (typeof uni !== 'undefined' && typeof (uni as any).getStorageInfoSync === 'function') {
    return createShardedUniDriver(uni as any, 480 * 1024, profileId === 'default' ? 'mb' : `mb.${profileId}`)
  }
  return undefined
}

export async function hydrateStorage(profileId = activeProfileId.value): Promise<void> {
  storageReadFailed = false
  if (!driver) driver = createRuntimeDriver(profileId)
  if (!driver) return
  const owner = driver
  storageLoading = true
  try {
    const loaded = await owner.loadAll()
    if (driver !== owner || activeProfileId.value !== profileId) return
    if (restorePrimary || !loaded.rows.size) {
      try {
        await restoreRows(owner, loaded.rows, toRaw(device) as Device)
        if (restorePrimary) {
          restorePrimary = false
          writeMirror(currentStoreKey(), toRaw(device) as Device, owner)
        }
      } catch {
        restorePrimary = true
        writeMirror(currentStoreKey(), toRaw(device) as Device, owner)
      }
    } else {
      const next = fresh()
      for (const [key, value] of loaded.rows) {
        if (isRetiredRecord(key)) continue
        applyRow(next.ledger, { key, version: 0, value })
      }
      next.ledger = normalizeLedger(next.ledger)
      if (loaded.meta) {
        next.versions = loaded.meta.versions ?? {}
        next.pending = loaded.meta.pending ?? {}
        next.conflicts = loaded.meta.conflicts ?? {}
        next.cursor = loaded.meta.cursor ?? 0
        next.lastSync = loaded.meta.lastSync ?? 0
        next.connection = loaded.meta.connection?.provider === 'webdav' ? loaded.meta.connection : null
      }
      cleanRetired(next)
      Object.assign(device, next)
      snapshot = { owner: toRaw(device.ledger), rows: serialize(next.ledger) }
    }
    const usage = await owner.usage()
    if (driver === owner) storageStats.value = { driver: owner.kind, usedBytes: usage.used, limitBytes: usage.limit }
  } catch {
    if (driver === owner) {
      storageReadFailed = true
      storageMessage.value = t('本机账本读取失败，请保留应用数据并重新打开账本。')
    }
  } finally {
    if (driver === owner) storageLoading = false
  }
}

export let storageReady = hydrateStorage()

function saveProfileIndex() {
  uni.setStorageSync(profilesIndexKey, JSON.stringify({ activeId: activeProfileId.value, list: ledgerProfiles.value }))
}

export async function switchLedgerProfile(profileId: string): Promise<void> {
  if (!ledgerProfiles.value.some(p => p.id === profileId)) throw new Error(t('未找到该账本档案'))
  await storageReady
  await writeQueue
  if (restorePrimary && driver) {
    enqueueDriverWrite([], metaOf(device))
    await writeQueue
    if (restorePrimary) throw new Error(storageMessage.value)
  }
  // The pending mirror belongs to the profile being left; write it before the device changes.
  flushLocalMirror()
  clearTimeout(timer); timer = undefined; firstQueued = 0; connectionGeneration++
  const next = read(storageKeyForProfile(profileId))
  activeProfileId.value = profileId
  saveProfileIndex()
  storageMessage.value = ''
  syncFailed.value = false
  syncMessage.value = ''
  snapshot = undefined
  Object.assign(device, next)
  driver = createRuntimeDriver(profileId)
  storageReady = hydrateStorage(profileId)
  await storageReady
}

export async function createLedgerProfile(name: string): Promise<LedgerProfile> {
  const clean = name.trim()
  if (!clean || clean.length > 30) throw new Error(t('账本名称需在 1 到 30 字之间'))
  const profile: LedgerProfile = { id: 'p_' + uuid().replace(/[^A-Za-z0-9]/g, '').slice(0, 10), name: clean }
  ledgerProfiles.value = [...ledgerProfiles.value, profile]
  saveProfileIndex()
  await switchLedgerProfile(profile.id)
  return profile
}

export function renameLedgerProfile(profileId: string, name: string) {
  const clean = name.trim()
  if (!clean || clean.length > 30) throw new Error(t('账本名称需在 1 到 30 字之间'))
  ledgerProfiles.value = ledgerProfiles.value.map(p => (p.id === profileId ? { ...p, name: clean } : p))
  saveProfileIndex()
}

export async function deleteLedgerProfile(profileId: string): Promise<void> {
  if (profileId === 'default' || ledgerProfiles.value.length <= 1) throw new Error(t('默认生活账本不可删除'))
  await storageReady
  await writeQueue
  if (activeProfileId.value === profileId) await switchLedgerProfile('default')
  ledgerProfiles.value = ledgerProfiles.value.filter(p => p.id !== profileId)
  try { uni.removeStorageSync?.(storageKeyForProfile(profileId)) } catch { /* ignore */ }
  if (typeof uni !== 'undefined') {
    clearShardedUniStorage(uni as any, `mb.${profileId}`)
  }
  saveProfileIndex()
  await deleteIdbDatabase(dbNameForProfile(profileId))
}

function install(state: Device, rows?: Map<string, string>, dirtyKeys?: { key: string; value: unknown | null }[]) {
  if (storageLoading) throw new Error(t('正在读取本机账本，请稍后再试'))
  if (storageReadFailed) throw new Error(storageMessage.value)
  localWrites++
  const key = currentStoreKey()
  if (!driver) {
    // uni storage is the only persistence here, so the write stays synchronous.
    try { uni.setStorageSync(key, JSON.stringify(state)) }
    catch { throw new Error(t('本机保存失败，请检查设备剩余空间后重试')) }
  } else {
    if (mirrorKey && mirrorKey !== key) flushLocalMirror()
    scheduleMirror(key)
  }
  const prevRows = snapshot?.rows ?? new Map<string, string>()
  const nextRows = rows ?? serialize(state.ledger)
  const changes = dirtyKeys ?? (() => {
    const list: { key: string; value: unknown | null }[] = []
    for (const [key, text] of nextRows) {
      if (prevRows.get(key) !== text) list.push({ key, value: JSON.parse(text) })
    }
    for (const key of prevRows.keys()) {
      if (!nextRows.has(key)) list.push({ key, value: null })
    }
    return list
  })()
  Object.assign(device, state)
  snapshot = { owner: toRaw(device.ledger), rows: nextRows }
  enqueueDriverWrite(changes, metaOf(state))
}

function diff(next: Device, before: Map<string, string>, after: Ledger) {
  const rows = new Map<string, string>()
  const dirty: { key: string; value: unknown | null }[] = []
  for (const [key, value] of flatten(after)) {
    const text = JSON.stringify(value)
    rows.set(key, text)
    if (before.get(key) === text) continue
    dirty.push({ key, value: copy(value) })
    // Editing an unresolved conflict must not silently approve overwriting the remote version.
    next.pending[key] = { key, value, base: next.conflicts[key] ? next.pending[key]?.base ?? 0 : next.versions[key] ?? 0, opId: uuid() }
  }
  for (const key of before.keys()) {
    if (rows.has(key)) continue
    dirty.push({ key, value: null })
    next.pending[key] = { key, value: null, base: next.conflicts[key] ? next.pending[key]?.base ?? 0 : next.versions[key] ?? 0, opId: uuid() }
  }
  return { rows, dirty }
}

export function edit(apply: (data: Ledger) => void) {
  const current = toRaw(device) as Device
  const prevLedger = toRaw(current.ledger)
  const before = snapshot && snapshot.owner === prevLedger ? snapshot.rows : serialize(prevLedger)
  // Only the ledger is deep-copied. diff() replaces whole pending entries in its own copy of the
  // map and only reads versions, conflicts and connection, so those objects can be shared.
  const next: Device = { ...current, pending: { ...current.pending } }
  const after = normalizeLedger(copy(prevLedger))
  apply(after)
  capturePortfolio(after, today.value, prevLedger)
  if ((after.holdings.length > 0 || (after.accounts?.length ?? 0) > 0 || (after.debts?.length ?? 0) > 0)) {
    ensureMonthlySnapshot(after, today.value)
  }
  const { rows, dirty } = diff(next, before, after)
  next.ledger = after
  install(next, rows, dirty)
  scheduleSync()
}
/** Restores a validated backup as ordinary edits so every change still syncs. */
export function replaceLedger(imported: Ledger) {
  imported = normalizeLedger(imported)
  const before = snapshot && snapshot.owner === toRaw(device.ledger) ? snapshot.rows : serialize(device.ledger)
  const next = copy(device)
  const { rows, dirty } = diff(next, before, imported)
  next.ledger = imported
  install(next, rows, dirty)
  scheduleSync()
}
let connectionGeneration = 0
let connecting = false
export async function connect(address: string, username: string, password: string, remember: boolean, encrypted = false, passphrase = '', protocol: 'v1' | 'v2' = 'v1') {
  if (busy.value || connecting) throw new Error(t('请等待本次同步完成'))
  const server = canonicalDavDirectory(address), account = username.trim()
  basicAuthorization(account, password)
  if (encrypted && !passphrase.trim()) throw new Error(t('开启端到端加密时请填写加密口令'))
  if (device.connection?.enabled && (device.connection.server !== server || device.connection.account !== account)) throw new Error(t('请先断开当前连接，再关联其他 WebDAV 账本'))
  const connection: DavConnection = { provider: 'webdav', server, account, enabled: true, remember, ...(encrypted ? { encrypted: true } : {}), ...(protocol === 'v2' ? { protocol: 'v2' } : {}) }
  const generation = connectionGeneration
  connecting = true; busy.value = true
  clearTimeout(timer); timer = undefined; firstQueued = 0
  try {
    if (protocol === 'v2') {
      await readDavV2Check(request => requestDav(connection, request, password), encrypted ? { encrypted: true, passphrase } : undefined)
    } else {
      await readDav(request => requestDav(connection, request, password), encrypted ? { encrypted: true, passphrase } : undefined)
    }
    if (generation !== connectionGeneration) throw new DavError(t('账本已切换，请在当前账本重新连接'))
    await rememberDav(connection, password, encrypted ? passphrase : undefined)
    if (generation !== connectionGeneration) throw new DavError(t('账本已切换，请在当前账本重新连接'))
    // Take the snapshot after asynchronous checks so edits made while connecting stay intact.
    const next = copy(device)
    if (next.connection?.server !== server || next.connection.account !== account || Boolean(next.connection?.encrypted) !== encrypted || (next.connection?.protocol ?? 'v1') !== protocol) {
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
  if (connecting) throw new Error(t('请等待连接检查完成'))
  if (!device.connection) return
  const connection = { ...device.connection }, next = copy(device)
  next.connection!.enabled = false
  install(next); connectionGeneration++; clearTimeout(timer); timer = undefined
  syncMessage.value = t('已断开 WebDAV，本机账本已保留'); syncFailed.value = false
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
  if (Date.now() - device.lastSync > 30000 || hasQueuedSync()) scheduleSync(500)
}
export function suspendSync() {
  active = false
  clearInterval(periodic); periodic = undefined
  clearTimeout(timer); timer = undefined; firstQueued = 0
  if (hasQueuedSync()) void sync().catch(() => {})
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
      if (!hasDavPassword(connection)) throw new DavError(t('请输入授权密码以继续同步'))
      // A request already sent may finish after disconnect, but cannot alter this device.
      const transport = async (request: Parameters<typeof requestDav>[1]) => {
        if (generation !== connectionGeneration) throw new DavError(t('同步连接已更改'))
        return requestDav(connection, request)
      }
      const passphrase = connection.encrypted ? await resolveDavPassphrase(connection) : undefined
      const cryptoOpts = connection.encrypted ? { encrypted: true, passphrase } : undefined
      for (let pass = 0; pass < 4; pass++) {
        const batch = Object.values(device.pending).filter(change => !device.conflicts[change.key]).map(copy)
        const result = connection.protocol === 'v2'
          ? await exchangeDavV2(transport, batch, device.cursor, { ...device.versions }, cryptoOpts)
          : await exchangeDav(transport, batch, device.cursor, { ...device.versions }, cryptoOpts)
        if (generation !== connectionGeneration) return
        const next = copy(device)
        reconcileDav(next, result, batch)
        next.lastSync = Date.now()
        install(next)
        if (!Object.keys(device.pending).some(key => !device.conflicts[key])) break
      }
      failures = 0
      syncMessage.value = Object.keys(syncConflicts.value).length ? t('有记录需要核对，其他更改已同步') : t('已同步')
    } catch (error) {
      if (generation !== connectionGeneration) return
      syncFailed.value = true
      syncMessage.value = error instanceof Error ? error.message : t('同步失败，更改已保存在本机')
      if (active && error instanceof DavError && error.retryable) {
        const delay = [15000, 60000, 300000][Math.min(failures++, 2)]
        timer = setTimeout(() => { timer = undefined; void sync().catch(() => {}) }, delay)
      }
      throw error
    } finally {
      busy.value = false; inFlight = undefined
      if (!syncFailed.value && hasQueuedSync()) scheduleSync()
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
