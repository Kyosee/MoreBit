import { t } from './i18n.ts'
import { utf8Bytes, type Change, type DavConnection, type Remote } from './webdav.ts'

export const SCHEMA_VERSION = 2

export type DeviceMeta = {
  versions: Record<string, number>
  pending: Record<string, Change>
  conflicts: Record<string, Remote>
  cursor: number
  connection: DavConnection | null
  lastSync: number
  schema: number
}

export interface StorageDriver {
  readonly kind: 'indexeddb' | 'sharded-uni'
  loadAll(): Promise<{ rows: Map<string, unknown>; meta: Partial<DeviceMeta> | null }>
  putRows(changes: { key: string; value: unknown | null }[]): Promise<void>
  putMeta(meta: Partial<DeviceMeta>): Promise<void>
  usage(): Promise<{ used: number; limit: number | null }>
}

export type UniStorageApi = {
  getStorageSync(key: string): any
  setStorageSync(key: string, value: any): void
  removeStorageSync?(key: string): void
  getStorageInfoSync?(): { currentSize?: number; limitSize?: number }
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error(t('IndexedDB 请求失败')))
  })
}

function idbDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error(t('IndexedDB 事务失败')))
    tx.onabort = () => reject(tx.error ?? new Error(t('IndexedDB 事务中止')))
  })
}

export function createIdbDriver(dbName = 'morebit-ledger-db'): StorageDriver {
  let dbPromise: Promise<IDBDatabase> | undefined
  let metaCache: Record<string, unknown> | undefined
  function openDb(): Promise<IDBDatabase> {
    if (dbPromise) return dbPromise
    dbPromise = new Promise((resolve, reject) => {
      const req = globalThis.indexedDB.open(dbName, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains('rows')) db.createObjectStore('rows')
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta')
      }
      req.onsuccess = () => {
        const db = req.result
        db.onversionchange = () => { db.close(); dbPromise = undefined }
        resolve(db)
      }
      req.onerror = () => {
        dbPromise = undefined
        reject(req.error ?? new Error(t('无法打开本机数据库')))
      }
    })
    return dbPromise
  }

  return {
    kind: 'indexeddb',
    async loadAll() {
      const db = await openDb()
      const tx = db.transaction(['rows', 'meta'], 'readonly')
      const rowStore = tx.objectStore('rows')
      const metaStore = tx.objectStore('meta')
      const [keys, values, meta] = await Promise.all([
        idbRequest(rowStore.getAllKeys()),
        idbRequest(rowStore.getAll()),
        idbRequest(metaStore.get('device')),
      ])
      await idbDone(tx)
      const rows = new Map<string, unknown>()
      for (let i = 0; i < keys.length; i++) {
        rows.set(String(keys[i]), values[i])
      }
      metaCache = meta && typeof meta === 'object' ? { ...(meta as Record<string, unknown>) } : {}
      return { rows, meta: meta && typeof meta === 'object' ? (meta as Partial<DeviceMeta>) : null }
    },
    async putRows(changes) {
      if (!changes.length) return
      const db = await openDb()
      const tx = db.transaction(['rows'], 'readwrite')
      const store = tx.objectStore('rows')
      for (const change of changes) {
        if (change.value === null) store.delete(change.key)
        else store.put(change.value, change.key)
      }
      await idbDone(tx)
    },
    async putMeta(meta) {
      const db = await openDb()
      const tx = db.transaction(['meta'], 'readwrite')
      const store = tx.objectStore('meta')
      // Only this driver writes the meta record, so the last merged value replaces a re-read.
      const prev = metaCache ?? await idbRequest(store.get('device'))
      const merged = { ...(prev && typeof prev === 'object' ? prev : {}), ...meta }
      store.put(merged, 'device')
      await idbDone(tx)
      metaCache = merged
    },
    async usage() {
      try {
        const estimate = await globalThis.navigator?.storage?.estimate?.()
        if (estimate && typeof estimate.usage === 'number') {
          return { used: estimate.usage, limit: typeof estimate.quota === 'number' ? estimate.quota : null }
        }
      } catch { /* ignore */ }
      return { used: 0, limit: null }
    },
  }
}

const META_KEY = 'mb.meta'
const SHARDS_KEY = 'mb.shards'

function logicalShardFor(key: string, value: unknown): string {
  const [group] = key.split('/')
  if (group === 'entries') {
    const date = value && typeof value === 'object' ? String((value as { date?: unknown }).date || '') : ''
    const year = /^\d{4}/.test(date) ? date.slice(0, 4) : 'misc'
    return `entries.${year}`
  }
  return group || 'misc'
}

export async function deleteIdbDatabase(dbName: string): Promise<void> {
  if (typeof globalThis.indexedDB === 'undefined' || typeof globalThis.indexedDB.deleteDatabase !== 'function') return
  await new Promise<void>(resolve => {
    try {
      const req = globalThis.indexedDB.deleteDatabase(dbName)
      req.onsuccess = () => resolve()
      req.onerror = () => resolve()
      req.onblocked = () => resolve()
    } catch {
      resolve()
    }
  })
}

export function clearShardedUniStorage(api: UniStorageApi, keyPrefix: string): void {
  const metaKey = keyPrefix === 'mb' ? META_KEY : `${keyPrefix}.meta`
  const shardsKey = keyPrefix === 'mb' ? SHARDS_KEY : `${keyPrefix}.shards`
  try {
    const rawIndex = api.getStorageSync(shardsKey)
    if (rawIndex) {
      const parsed = typeof rawIndex === 'string' ? JSON.parse(rawIndex) : rawIndex
      if (parsed && typeof parsed === 'object') {
        for (const keys of Object.values(parsed as Record<string, string[]>)) {
          if (Array.isArray(keys)) {
            for (const sk of keys) api.removeStorageSync?.(sk)
          }
        }
      }
    }
  } catch { /* ignore */ }
  try { api.removeStorageSync?.(shardsKey) } catch { /* ignore */ }
  try { api.removeStorageSync?.(metaKey) } catch { /* ignore */ }
}

export function createShardedUniDriver(api: UniStorageApi, maxShardBytes = 480 * 1024, keyPrefix = 'mb'): StorageDriver {
  const metaKey = keyPrefix === 'mb' ? META_KEY : `${keyPrefix}.meta`
  const shardsKey = keyPrefix === 'mb' ? SHARDS_KEY : `${keyPrefix}.shards`
  let shardIndex: Record<string, string[]> = {}
  const keyToShard = new Map<string, string>()
  const shardData = new Map<string, Record<string, unknown>>()
  let metaCache: Record<string, unknown> | undefined
  let loaded = false

  function ensureLoaded() {
    if (loaded) return
    const rawIndex = api.getStorageSync(shardsKey)
    if (rawIndex) {
      shardIndex = typeof rawIndex === 'string' ? JSON.parse(rawIndex) : rawIndex
    }
    keyToShard.clear()
    shardData.clear()
    for (const [logical, storageKeys] of Object.entries(shardIndex)) {
      const bucket: Record<string, unknown> = {}
      for (const sk of storageKeys) {
        const raw = api.getStorageSync(sk)
        if (!raw) throw new Error(t('本机存储分片缺失，请保留应用数据'))
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
        if (parsed && typeof parsed === 'object') {
          for (const [rowKey, rowValue] of Object.entries(parsed)) {
            bucket[rowKey] = rowValue
            keyToShard.set(rowKey, logical)
          }
        }
      }
      shardData.set(logical, bucket)
    }
    loaded = true
  }

  function flushLogicalShard(logical: string, obsolete: string[]) {
    const bucket = shardData.get(logical) ?? {}
    const entries = Object.entries(bucket)
    const oldKeys = shardIndex[logical] ?? []
    const newKeys: string[] = []
    if (entries.length) {
      const fullJson = JSON.stringify(bucket)
      if (utf8Bytes(fullJson) <= maxShardBytes) {
        const sk = `${keyPrefix}.r.${logical}`
        api.setStorageSync(sk, fullJson)
        newKeys.push(sk)
      } else {
        let part: Record<string, unknown> = {}
        let partBytes = 2
        let partIdx = 0
        for (const [rowKey, rowVal] of entries) {
          const itemBytes = utf8Bytes(JSON.stringify(rowKey) + ':' + JSON.stringify(rowVal)) + 1
          if (Object.keys(part).length > 0 && partBytes + itemBytes > maxShardBytes) {
            const sk = `${keyPrefix}.r.${logical}.${partIdx++}`
            api.setStorageSync(sk, JSON.stringify(part))
            newKeys.push(sk)
            part = {}
            partBytes = 2
          }
          part[rowKey] = rowVal
          partBytes += itemBytes
        }
        if (Object.keys(part).length > 0) {
          const sk = `${keyPrefix}.r.${logical}.${partIdx}`
          api.setStorageSync(sk, JSON.stringify(part))
          newKeys.push(sk)
        }
      }
    }
    const newSet = new Set(newKeys)
    for (const oldKey of oldKeys) {
      if (!newSet.has(oldKey)) obsolete.push(oldKey)
    }
    if (newKeys.length) shardIndex[logical] = newKeys
    else delete shardIndex[logical]
  }

  return {
    kind: 'sharded-uni',
    async loadAll() {
      ensureLoaded()
      const rows = new Map<string, unknown>()
      for (const bucket of shardData.values()) {
        for (const [k, v] of Object.entries(bucket)) rows.set(k, v)
      }
      const rawMeta = api.getStorageSync(metaKey)
      const meta = rawMeta ? (typeof rawMeta === 'string' ? JSON.parse(rawMeta) : rawMeta) : null
      return { rows, meta }
    },
    async putRows(changes) {
      ensureLoaded()
      if (!changes.length) return
      const dirtyShards = new Set<string>()
      for (const change of changes) {
        const oldLogical = keyToShard.get(change.key)
        if (change.value === null) {
          if (oldLogical) {
            const bucket = shardData.get(oldLogical)
            if (bucket) delete bucket[change.key]
            keyToShard.delete(change.key)
            dirtyShards.add(oldLogical)
          }
          continue
        }
        const nextLogical = logicalShardFor(change.key, change.value)
        if (oldLogical && oldLogical !== nextLogical) {
          const oldBucket = shardData.get(oldLogical)
          if (oldBucket) delete oldBucket[change.key]
          dirtyShards.add(oldLogical)
        }
        let nextBucket = shardData.get(nextLogical)
        if (!nextBucket) {
          nextBucket = {}
          shardData.set(nextLogical, nextBucket)
        }
        nextBucket[change.key] = change.value
        keyToShard.set(change.key, nextLogical)
        dirtyShards.add(nextLogical)
      }
      const obsolete: string[] = []
      try {
        for (const logical of dirtyShards) flushLogicalShard(logical, obsolete)
        api.setStorageSync(shardsKey, JSON.stringify(shardIndex))
      } catch (error) {
        loaded = false
        shardIndex = {}
        throw error
      }
      for (const key of obsolete) api.removeStorageSync?.(key)
    },
    async putMeta(meta) {
      // Only this driver writes the meta key, so the last merged value replaces a re-parse.
      if (!metaCache) {
        const rawPrev = api.getStorageSync(metaKey)
        metaCache = rawPrev ? (typeof rawPrev === 'string' ? JSON.parse(rawPrev) : rawPrev) : {}
      }
      const merged = { ...metaCache, ...meta }
      api.setStorageSync(metaKey, JSON.stringify(merged))
      metaCache = merged
    },
    async usage() {
      try {
        const info = api.getStorageInfoSync?.()
        if (info && typeof info.currentSize === 'number') {
          return {
            used: info.currentSize * 1024,
            limit: typeof info.limitSize === 'number' ? info.limitSize * 1024 : null,
          }
        }
      } catch { /* ignore */ }
      return { used: 0, limit: null }
    },
  }
}
