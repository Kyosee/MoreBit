import { t } from './i18n.ts'
import { basicAuthorization, canonicalDavDirectory, DavError, davFile, maxDavBytes, utf8Bytes, type DavConnection, type DavRequest, type DavResponse } from './webdav.ts'

type NativeBridge = { core: { invoke<T>(command: string, args: Record<string, unknown>): Promise<T> } }
function bridge(): NativeBridge | undefined {
  // #ifdef H5
  return (window as Window & { __TAURI__?: NativeBridge }).__TAURI__
  // #endif
}
export const isDesktop = () => !!bridge() && !(window as Window & { __MOREBIT_MOBILE__?: boolean }).__MOREBIT_MOBILE__
/** The desktop shell reports Chinese messages; show them in the app's language. */
function nativeError(error: unknown) {
  return new DavError(typeof error === 'string' ? t(error) : t('WebDAV 连接失败，更改已保存在本机'), typeof error === 'string' && error.includes('连接失败'))
}
async function savePassword(args: Record<string, unknown>) {
  try { await bridge()!.core.invoke('webdav_password', args) } catch (error) { throw nativeError(error) }
}
const secretKey = 'morebit.webdav.secret.v1'
const passphraseKey = 'morebit.webdav.e2e.v1'
let sessionSecret: { server: string; account: string; password: string } | undefined
let sessionPassphrase: { server: string; account: string; passphrase: string } | undefined
const same = (a: { server: string; account: string }, b: { server: string; account: string }) => a.server === b.server && a.account === b.account
export async function rememberDav(connection: DavConnection, password: string, passphrase?: string) {
  if (isDesktop()) {
    await savePassword({ server: connection.server, account: connection.account, password: connection.remember ? password : null })
    if (connection.encrypted) {
      await savePassword({ server: connection.server, account: connection.account + '#e2e', password: connection.remember && passphrase ? passphrase : null })
    }
  } else {
    try {
      if (connection.remember) uni.setStorageSync(secretKey, { server: connection.server, account: connection.account, password })
      else uni.removeStorageSync(secretKey)
      if (connection.encrypted && connection.remember && passphrase) uni.setStorageSync(passphraseKey, { server: connection.server, account: connection.account, passphrase })
      else uni.removeStorageSync(passphraseKey)
    } catch { throw new DavError(t('授权密码无法保存，请检查设备空间')) }
  }
  sessionSecret = { server: connection.server, account: connection.account, password }
  sessionPassphrase = passphrase ? { server: connection.server, account: connection.account, passphrase } : undefined
}
export async function forgetDav(connection: DavConnection) {
  sessionSecret = undefined
  sessionPassphrase = undefined
  if (isDesktop()) {
    await savePassword({ server: connection.server, account: connection.account, password: null })
    if (connection.encrypted) {
      await bridge()!.core.invoke('webdav_password', { server: connection.server, account: connection.account + '#e2e', password: null }).catch(() => {})
    }
  } else {
    uni.removeStorageSync(secretKey)
    uni.removeStorageSync(passphraseKey)
  }
}
export function hasDavPassword(connection: DavConnection) {
  return !!(sessionSecret && same(sessionSecret, connection) || connection.remember)
}
export function getSessionPassphrase(connection: DavConnection): string | undefined {
  if (sessionPassphrase && same(sessionPassphrase, connection)) return sessionPassphrase.passphrase
  if (connection.remember && !isDesktop()) {
    try {
      const saved = uni.getStorageSync(passphraseKey)
      if (saved && same(saved, connection)) return saved.passphrase
    } catch { /* ignore */ }
  }
  return undefined
}
export async function resolveDavPassphrase(connection: DavConnection): Promise<string | undefined> {
  const local = getSessionPassphrase(connection)
  if (local) return local
  if (connection.encrypted && connection.remember && isDesktop()) {
    try {
      const value = await bridge()!.core.invoke<string | null>('webdav_get_passphrase', { server: connection.server, account: connection.account + '#e2e' })
      if (value) {
        sessionPassphrase = { server: connection.server, account: connection.account, passphrase: value }
        return value
      }
    } catch { /* ignore */ }
  }
  return undefined
}
export async function requestDav(connection: DavConnection, request: DavRequest, explicitPassword?: string): Promise<DavResponse> {
  const server = canonicalDavDirectory(connection.server)
  let password = explicitPassword ?? (sessionSecret && same(sessionSecret, connection) ? sessionSecret.password : undefined)
  if (!password && connection.remember && !isDesktop()) {
    const saved = uni.getStorageSync(secretKey)
    if (saved && same(saved, connection)) password = saved.password
  }
  if (!password && !isDesktop()) throw new DavError(t('请输入授权密码以继续同步'))
  if (bridge()) {
    try { return await bridge()!.core.invoke<DavResponse>('webdav_request', { server, account: connection.account, password: password ?? null, ...request, body: request.body ?? null, etag: request.etag ?? null, create: !!request.create, file: request.file ?? null }) }
    catch (error) { throw nativeError(error) }
  }
  if (!password) throw new DavError(t('请输入授权密码以继续同步'))
  const targetFile = request.file || davFile
  const header: Record<string, string> = { Authorization: basicAuthorization(connection.account, password), 'Cache-Control': 'no-cache', Accept: 'application/json' }
  if (request.method === 'PUT') {
    header['Content-Type'] = 'application/json; charset=utf-8'
    if (request.create) header['If-None-Match'] = '*'
    else if (request.etag) header['If-Match'] = request.etag
    else throw new DavError(t('缺少云端文件版本，未上传'))
  }
  // #ifdef H5
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 20000)
  try {
    const response = await fetch(server + targetFile, { method: request.method, headers: header, body: request.body, redirect: 'error', credentials: 'omit', cache: 'no-store', signal: controller.signal })
    if (Number(response.headers.get('content-length')) > maxDavBytes) throw new DavError(t('云端账本过大，未改动本机数据'))
    const reader = response.body?.getReader(), chunks: Uint8Array[] = []
    let size = 0
    if (reader) for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.length
      if (size > maxDavBytes) { await reader.cancel(); throw new DavError(t('云端账本过大，未改动本机数据')) }
      chunks.push(chunk.value)
    }
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
    return { status: response.status, etag: response.headers.get('etag'), body: new TextDecoder().decode(bytes) }
  } catch (error) {
    if (error instanceof DavError) throw error
    throw new DavError(t('WebDAV 连接失败，请检查网络、地址与跨域设置；更改已保存在本机'), true)
  } finally { clearTimeout(timeout) }
  // #endif
  // #ifndef H5
  return new Promise((resolve, reject) => uni.request({
    url: server + targetFile, method: request.method, data: request.body, header, timeout: 20000, dataType: 'text',
    success(response) {
      const body = typeof response.data === 'string' ? response.data : JSON.stringify(response.data)
      if (utf8Bytes(body) > maxDavBytes) { reject(new DavError(t('云端账本过大，未改动本机数据'))); return }
      const etag = Object.entries(response.header).find(([key]) => key.toLowerCase() === 'etag')?.[1]
      resolve({ status: response.statusCode, body, etag: typeof etag === 'string' ? etag : null })
    },
    fail() { reject(new DavError(t('WebDAV 连接失败，请检查网络和服务地址；更改已保存在本机'), true)) },
  }))
  // #endif
}
