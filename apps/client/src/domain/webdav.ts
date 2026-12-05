import { t } from './i18n.ts'
import { isPausedGameRecord, isRetiredRecord, validateChange } from '../../../shared/ledger-validation.ts'
import { decryptDavPayload, encryptDavPayload, isEncryptedDav } from './webdav-crypto.ts'

export type Change = { key: string; opId: string; base: number; value: any }
export type Remote = { key: string; version: number; value: any; opId?: string }
export type DavDocument = { format: 'morebit-webdav'; version: 1; revision: number; records: Remote[] }
export type DavConnection = { provider: 'webdav'; server: string; account: string; enabled: boolean; remember: boolean; encrypted?: boolean; protocol?: 'v1' | 'v2' }
export type DavCryptoOptions = { encrypted?: boolean; passphrase?: string; iterations?: number }
export type DavResponse = { status: number; body: string; etag: string | null }
export type DavRequest = { method: 'GET' | 'PUT'; body?: string; etag?: string; create?: boolean; file?: string }
export type DavTransport = (request: DavRequest) => Promise<DavResponse>
export type SyncResult = { document: DavDocument; accepted: { key: string; version: number; opId: string }[]; conflicts: Remote[]; changed: boolean }
export const davFile = 'morebit-ledger-v1.json'
export const maxDavBytes = 8 * 1024 * 1024
// Count UTF-8 bytes without relying on TextEncoder on mini-program runtimes.
export function utf8Bytes(value: string) {
  let size = 0
  for (const character of value) {
    const point = character.codePointAt(0)!
    size += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4
  }
  return size
}
export class DavError extends Error {
  retryable: boolean
  constructor(message: string, retryable = false) { super(message); this.retryable = retryable }
}
export function isHttpDav(address: string) {
  return /^\s*http:\/\//i.test(address)
}
export function canonicalDavDirectory(address: string) {
  const raw = address.trim()
  const match = /^(https?):\/\/([A-Za-z0-9.-]+|\[[\da-fA-F:]+\])(?::(\d{1,5}))?(\/[^?#]*)?$/.exec(raw)
  if (!match || match[3] && (Number(match[3]) < 1 || Number(match[3]) > 65535) || /[\s\\\u0000-\u001f]/.test(raw)) throw new DavError(t('请输入 WebDAV 的 HTTP 或 HTTPS 文件夹地址'))
  let path: string
  try { path = decodeURIComponent(match[4] || '/') } catch { throw new DavError(t('WebDAV 地址的路径编码无效')) }
  if (/[\\\u0000-\u001f]/.test(path) || path.split('/').some(part => part === '..' || part === '.') || /\.json\/?$/i.test(path)) throw new DavError(t('请填写已有文件夹地址，不要填写账本文件名'))
  return `${match[1].toLowerCase()}://${match[2].toLowerCase()}${match[3] ? ':' + match[3] : ''}${(match[4] || '').replace(/\/+$/, '')}/`
}
export function basicAuthorization(account: string, password: string) {
  if (!account.trim() || /[:\r\n]/.test(account) || !password || /[\r\n]/.test(password)) throw new DavError(t('请填写 WebDAV 用户名和授权密码'))
  const bytes = encodeURIComponent(account + ':' + password).replace(/%([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let encoded = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes.charCodeAt(i), b = bytes.charCodeAt(i + 1), c = bytes.charCodeAt(i + 2)
    encoded += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (Number.isNaN(b) ? 0 : b >> 4)]
      + (Number.isNaN(b) ? '=' : alphabet[((b & 15) << 2) | (Number.isNaN(c) ? 0 : c >> 6)])
      + (Number.isNaN(c) ? '=' : alphabet[c & 63])
  }
  return 'Basic ' + encoded
}
export function emptyDav(): DavDocument { return { format: 'morebit-webdav', version: 1, revision: 0, records: [] } }
const equal = (a: any, b: any) => a === b || JSON.stringify(a) === JSON.stringify(b)
export function parseDav(body: string): DavDocument {
  if (utf8Bytes(body) > maxDavBytes) throw new DavError(t('云端账本过大，未改动本机数据'))
  let data: DavDocument
  try { data = JSON.parse(body) } catch { throw new DavError(t('云端账本不是有效 JSON，未覆盖文件')) }
  if (!data || data.format !== 'morebit-webdav' || data.version !== 1 || !Number.isSafeInteger(data.revision) || data.revision < 0 || !Array.isArray(data.records) || data.records.length > 50000) throw new DavError(t('云端账本格式不兼容，未改动本机数据'))
  const rows = new Map<string, Remote>()
  const seen = new Set<string>()
  for (const row of data.records) {
    if (!row || typeof row.key !== 'string' || !Number.isSafeInteger(row.version) || row.version < 1 || row.version > data.revision || seen.has(row.key)) throw new DavError(t('云端账本包含无效记录，未改动本机数据'))
    seen.add(row.key)
    if (isRetiredRecord(row.key)) continue
    if (!isPausedGameRecord(row.key) && !validateChange({ ...row, base: row.version, opId: row.opId ?? 'remote' })) throw new DavError(t('云端账本包含无效记录，未改动本机数据'))
    rows.set(row.key, row)
  }
  return { ...data, records: [...rows.values()] }
}
export function mergeDav(document: DavDocument, changes: Change[]): SyncResult {
  const result: SyncResult = { document: { ...document, records: [] }, accepted: [], conflicts: [], changed: false }
  const records = new Map(document.records.map(row => [row.key, row]))
  for (const change of changes) {
    if (!validateChange(change)) throw new DavError(t('本机有无法同步的记录，请检查后重试'))
    const remote = records.get(change.key) ?? { key: change.key, value: null, version: 0 }
    if (remote.opId === change.opId || equal(remote.value, change.value)) {
      result.accepted.push({ key: change.key, version: remote.version, opId: change.opId }); continue
    }
    if (change.base !== remote.version) { result.conflicts.push(remote); continue }
    const version = ++result.document.revision
    if (!Number.isSafeInteger(version)) throw new DavError(t('云端版本号超出支持范围'))
    records.set(change.key, { key: change.key, value: change.value, version, opId: change.opId })
    result.accepted.push({ key: change.key, version, opId: change.opId }); result.changed = true
  }
  result.document.records = [...records.values()]
  return result
}
function responseError(status: number) {
  if (status === 401 || status === 403) return new DavError(t('WebDAV 用户名、授权密码或文件夹权限不正确'))
  if (status === 409) return new DavError(t('WebDAV 文件夹不存在，请先在网盘中创建'))
  if (status === 507) return new DavError(t('WebDAV 空间不足，更改已保存在本机'))
  if (status >= 300 && status < 400) return new DavError(t('WebDAV 地址发生跳转，请填写最终文件夹地址'))
  return new DavError(t('WebDAV 返回 {status}，更改已保存在本机', { status }), status === 408 || status === 429 || status >= 500)
}
export async function readDav(request: DavTransport, crypto?: DavCryptoOptions) {
  const response = await request({ method: 'GET' })
  if (response.status === 404) return { document: emptyDav(), etag: null, missing: true }
  if (response.status !== 200) throw responseError(response.status)
  const raw = isEncryptedDav(response.body)
    ? await decryptDavPayload(response.body, crypto?.passphrase ?? '')
    : response.body
  return { document: parseDav(raw), etag: response.etag, missing: false }
}
export async function exchangeDav(request: DavTransport, changes: Change[], cursor: number, versions: Record<string, number> = {}, crypto?: DavCryptoOptions): Promise<SyncResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const remote = await readDav(request, crypto), remoteVersions = new Map(remote.document.records.map(row => [row.key, row.version]))
    if (remote.document.revision < cursor || Object.entries(versions).some(([key, version]) => !isRetiredRecord(key) && version > (remoteVersions.get(key) ?? 0))) throw new DavError(t('云端账本缺失或已回退到旧版本，请先恢复云端文件；本机账本已保留'))
    const result = mergeDav(remote.document, changes)
    if (!result.changed) return result
    if (!remote.missing && (!remote.etag || !/^"[^"\r\n]+"$/.test(remote.etag))) throw new DavError(t('服务没有提供可用的文件版本标识，暂不上传以避免覆盖其他设备；网页版需开放 ETag 响应头'))
    const plaintext = JSON.stringify(result.document)
    const body = crypto?.encrypted
      ? await encryptDavPayload(plaintext, crypto.passphrase ?? '', crypto.iterations)
      : plaintext
    if (utf8Bytes(body) > maxDavBytes) throw new DavError(t('账本超过同步大小限制，更改已保存在本机'))
    const response = await request({ method: 'PUT', body, ...(remote.missing ? { create: true } : { etag: remote.etag! }) })
    if (response.status === 412) continue
    if (![200, 201, 204].includes(response.status)) throw responseError(response.status)
    return result
  }
  throw new DavError(t('其他设备正在更新账本，稍后自动重试'), true)
}
