import { t } from './i18n.ts'
import { isPausedGameRecord, isRetiredRecord, validateChange } from '../../../shared/ledger-validation.ts'
import { decryptDavPayload, encryptDavPayload, isEncryptedDav } from './webdav-crypto.ts'
import {
  DavError,
  davFile,
  emptyDav,
  maxDavBytes,
  mergeDav,
  parseDav,
  utf8Bytes,
  type Change,
  type DavCryptoOptions,
  type DavTransport,
  type Remote,
  type SyncResult,
} from './webdav.ts'

export const v2IndexFile = 'morebit-v2-index.json'

export type DavV2ShardMeta = { revision: number; keys: number }
export type DavV2Index = {
  format: 'morebit-webdav-v2-index'
  version: 2
  revision: number
  shards: Record<string, DavV2ShardMeta>
}

export function emptyDavV2Index(): DavV2Index {
  return { format: 'morebit-webdav-v2-index', version: 2, revision: 0, shards: {} }
}

export function v2ShardName(key: string, value?: unknown): string {
  const [group] = key.split('/')
  if (group === 'entries') {
    const date = value && typeof value === 'object' ? String((value as { date?: unknown }).date || '') : ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return `morebit-v2-${date.slice(0, 4)}.json`
    return 'morebit-v2-misc.json'
  }
  return 'morebit-v2-core.json'
}

function responseError(status: number) {
  if (status === 401 || status === 403) return new DavError(t('WebDAV 用户名、授权密码或文件夹权限不正确'))
  if (status === 409) return new DavError(t('WebDAV 文件夹不存在，请先在网盘中创建'))
  if (status === 507) return new DavError(t('WebDAV 空间不足，更改已保存在本机'))
  if (status >= 300 && status < 400) return new DavError(t('WebDAV 地址发生跳转，请填写最终文件夹地址'))
  return new DavError(t('WebDAV 返回 {status}，更改已保存在本机', { status }), status === 408 || status === 429 || status >= 500)
}

function parseV2Index(raw: string): DavV2Index {
  if (utf8Bytes(raw) > maxDavBytes) throw new DavError(t('云端索引过大，未改动本机数据'))
  let parsed: DavV2Index
  try { parsed = JSON.parse(raw) } catch { throw new DavError(t('云端索引不是有效 JSON，未改动本机数据')) }
  if (
    !parsed
    || parsed.format !== 'morebit-webdav-v2-index'
    || parsed.version !== 2
    || !Number.isSafeInteger(parsed.revision)
    || parsed.revision < 0
    || !parsed.shards
    || typeof parsed.shards !== 'object'
    || Array.isArray(parsed.shards)
  ) {
    throw new DavError(t('云端 v2 索引格式不兼容，未改动本机数据'))
  }
  return parsed
}

async function readJsonDoc(request: DavTransport, file: string, crypto?: DavCryptoOptions): Promise<{ body: string; etag: string | null; missing: boolean }> {
  const res = await request({ method: 'GET', file })
  if (res.status === 404) return { body: '', etag: null, missing: true }
  if (res.status !== 200) throw responseError(res.status)
  const body = isEncryptedDav(res.body) ? await decryptDavPayload(res.body, crypto?.passphrase ?? '') : res.body
  return { body, etag: res.etag, missing: false }
}

async function writeJsonDoc(request: DavTransport, file: string, plaintext: string, etag: string | null, missing: boolean, crypto?: DavCryptoOptions): Promise<boolean> {
  if (!missing && (!etag || !/^"[^"\r\n]+"$/.test(etag))) {
    throw new DavError(t('服务没有提供可用的文件版本标识，暂不上传以避免覆盖其他设备'))
  }
  const body = crypto?.encrypted ? await encryptDavPayload(plaintext, crypto.passphrase ?? '', crypto.iterations) : plaintext
  if (utf8Bytes(body) > maxDavBytes) throw new DavError(t('账本分片超过同步大小限制，更改已保存在本机'))
  const res = await request({ method: 'PUT', file, body, ...(missing ? { create: true } : { etag: etag! }) })
  if (res.status === 412) return false
  if (![200, 201, 204].includes(res.status)) throw responseError(res.status)
  return true
}

export async function readDavV2Check(request: DavTransport, crypto?: DavCryptoOptions) {
  const idx = await readJsonDoc(request, v2IndexFile, crypto)
  if (!idx.missing) {
    return { index: parseV2Index(idx.body), etag: idx.etag, missing: false, fromV1: false }
  }
  const v1 = await readJsonDoc(request, davFile, crypto)
  if (!v1.missing) {
    const doc = parseDav(v1.body)
    return { index: { ...emptyDavV2Index(), revision: doc.revision }, etag: null, missing: true, fromV1: true }
  }
  return { index: emptyDavV2Index(), etag: null, missing: true, fromV1: false }
}

type LoadedShard = {
  revision: number
  rows: Map<string, Remote>
  etag: string | null
  missing: boolean
}

const financeShard = (name: string) => /^morebit-v2-(?:core|misc|\d{4})\.json$/.test(name)
const rollback = () => new DavError(t('云端账本缺失或已回退到旧版本，请先恢复云端文件；本机账本已保留'))

export async function exchangeDavV2(
  request: DavTransport,
  changes: Change[],
  cursor: number,
  versions: Record<string, number> = {},
  crypto?: DavCryptoOptions,
): Promise<SyncResult> {
  if (changes.some(ch => !validateChange(ch))) throw new DavError(t('本机有无法同步的记录，请检查后重试'))
  let didWrite = false
  let collisions = 0
  while (collisions < 3) {
    const raw = await readJsonDoc(request, v2IndexFile, crypto)
    const index = raw.missing ? emptyDavV2Index() : parseV2Index(raw.body)
    const seeds = new Map<string, Remote[]>()
    let migrating = false
    if (raw.missing) {
      const legacy = await readJsonDoc(request, davFile, crypto)
      if (!legacy.missing) {
        const doc = parseDav(legacy.body)
        index.revision = doc.revision
        migrating = true
        for (const row of doc.records) {
          const name = v2ShardName(row.key, row.value)
          const rows = seeds.get(name) ?? []
          rows.push(row)
          seeds.set(name, rows)
        }
      }
    }
    if (index.revision < cursor) throw rollback()

    const names = new Set(seeds.keys())
    const indexed = Object.entries(index.shards).filter(([name]) => financeShard(name))
    for (const [name, meta] of indexed) {
      if (!cursor || meta.revision > cursor) names.add(name)
    }
    for (const change of changes) {
      names.add(v2ShardName(change.key, change.value))
      if (change.key.startsWith('entries/') && (change.base > 0 || change.value === null)) {
        for (const [name] of indexed) if (name !== 'morebit-v2-core.json') names.add(name)
      }
    }

    const loaded = new Map<string, LoadedShard>()
    const dirty = new Set<string>()
    const publish = new Set<string>()
    let revision = index.revision
    // An interrupted move can leave its newest row in the old year. Follow its date even
    // when the new year's file has not been added to the index yet.
    for (const name of names) {
      const res = await readJsonDoc(request, name, crypto)
      const doc = res.missing ? emptyDav() : parseDav(res.body)
      const meta = index.shards[name]
      if (meta && (res.missing || doc.revision < meta.revision)) throw rollback()
      if (!res.missing && (!meta || doc.revision > meta.revision)) publish.add(name)
      revision = Math.max(revision, doc.revision)
      const rows = new Map(doc.records.map(row => [row.key, row]))
      for (const row of seeds.get(name) ?? []) {
        if (!rows.has(row.key)) {
          rows.set(row.key, row)
          dirty.add(name)
        }
      }
      loaded.set(name, { revision: doc.revision, rows, etag: res.etag, missing: res.missing })
      for (const row of rows.values()) {
        if (row.value !== null && row.key.startsWith('entries/')) names.add(v2ShardName(row.key, row.value))
      }
    }

    const latest = new Map<string, { name: string; row: Remote }>()
    for (const [name, { rows }] of loaded) {
      for (const row of rows.values()) {
        const prior = latest.get(row.key)
        if (prior?.row.version === row.version && JSON.stringify(prior.row.value) !== JSON.stringify(row.value)) {
          throw new DavError(t('云端不同年份有同一笔流水的冲突版本，已保留两份记录'))
        }
        if (!prior || row.version > prior.row.version ||
          (row.version === prior.row.version && name === v2ShardName(row.key, row.value))) {
          latest.set(row.key, { name, row })
        }
      }
    }
    if (cursor > 0) {
      for (const [key, version] of Object.entries(versions)) {
        if (isRetiredRecord(key) || isPausedGameRecord(key)) continue
        const known = latest.get(key)
        const coreLoaded = !key.startsWith('entries/') && loaded.has(v2ShardName(key))
        if ((known || coreLoaded) && version > (known?.row.version ?? 0)) throw rollback()
      }
    }

    // Copy the latest row before dropping any source copy. Publishing each stage also lets
    // a different device finish the move after a disconnect, including opposite year moves.
    let repeat = false
    for (const { name, row } of latest.values()) {
      if (!row.key.startsWith('entries/') || row.value === null) continue
      const target = v2ShardName(row.key, row.value)
      if (name !== target) {
        loaded.get(target)!.rows.set(row.key, row)
        dirty.add(target)
        repeat = true
      }
    }

    if (!repeat) {
      const unpublished = new Set([...publish, ...dirty])
      for (const [name, shard] of loaded) {
        for (const [key] of shard.rows) {
          const owner = latest.get(key)!
          if (owner.name === name) continue
          repeat = true
          // Wait for the destination's index entry to be durable before removing this copy.
          if (unpublished.has(owner.name)) continue
          shard.rows.delete(key)
          dirty.add(name)
        }
      }
    }

    const accepted: SyncResult['accepted'] = []
    const conflicts: Remote[] = []
    if (!repeat) {
      const groups = new Map<string, Change[]>()
      for (const change of changes) {
        // Compare against the original owner with its ETag. Two devices moving the same
        // row to different years must compete on that same file before either can copy it.
        const name = latest.get(change.key)?.name ?? v2ShardName(change.key, change.value)
        const group = groups.get(name) ?? []
        group.push(change)
        groups.set(name, group)
      }
      for (const [name, batch] of groups) {
        const shard = loaded.get(name)!
        const merged = mergeDav({ ...emptyDav(), revision, records: [...shard.rows.values()] }, batch)
        accepted.push(...merged.accepted)
        conflicts.push(...merged.conflicts)
        if (!merged.changed) continue
        revision = merged.document.revision
        dirty.add(name)
        shard.rows = new Map(merged.document.records.map(row => [row.key, row]))
        for (const change of batch) {
          const row = shard.rows.get(change.key)
          if (!row) continue
          latest.set(row.key, { name, row })
          if (row.key.startsWith('entries/') && row.value !== null && v2ShardName(row.key, row.value) !== name) repeat = true
        }
      }
    }

    for (const name of dirty) publish.add(name)
    if (publish.size || migrating) {
      const commit = Math.max(index.revision + 1, revision)
      if (!Number.isSafeInteger(commit)) throw new DavError(t('云端版本号超出支持范围'))
      let raced = false
      for (const name of publish) {
        const shard = loaded.get(name)!
        if (dirty.has(name) || shard.revision < commit) {
          const doc = { ...emptyDav(), revision: commit, records: [...shard.rows.values()] }
          if (!await writeJsonDoc(request, name, JSON.stringify(doc), shard.etag, shard.missing, crypto)) {
            raced = true
            break
          }
        }
        index.shards[name] = { revision: commit, keys: shard.rows.size }
      }
      index.revision = commit
      if (raced || !await writeJsonDoc(request, v2IndexFile, JSON.stringify(index), raw.etag, raw.missing, crypto)) {
        collisions++
        continue
      }
      didWrite = true
    }
    if (repeat) continue
    return {
      document: { ...emptyDav(), revision: index.revision, records: [...latest.values()].map(item => item.row) },
      accepted, conflicts, changed: didWrite,
    }
  }
  throw new DavError(t('其他设备正在更新账本，稍后自动重试'), true)
}
